// (a) Does: Slew-tracks the nearest TargetDrone with quadratic lead & high-G penalty and fires swept rounds.
// (b) Reads: InputSystem FireTurret (LMB/F), ship linearVelocity, GForceSolver TotalFeltGs, and cached targets.
// (c) Modifies: Turret yawBase/pitchCradle rotations and spawns rounds in SweptBallisticsManager.

using System.Collections.Generic;
using UnityEngine;
using UnityEngine.InputSystem;
using OrbitalSim.GameAI.EnemyAI;
using OrbitalSim.Physics.FlightAndMomentum;
using OrbitalSim.Physics.GForces;
using OrbitalSim.Physics.WeaponsPhysics;

namespace OrbitalSim.GameAI.WeaponsTracking
{
    /// <summary>
    /// Dorsal PDC gun turret using automated AI quadratic lead tracking by default (manual trigger LMB/F)
    /// and switching to direct mouse-cursor tracking when holding C for Free-Look Gun Override.
    /// </summary>
    public sealed class TurretController : MonoBehaviour
    {
        [Header("References")]
        [SerializeField] private ShipFlightController shipFlightController;
        [SerializeField] private Rigidbody shipRigidbody;
        [SerializeField] private GForceSolver gForceSolver;
        [SerializeField] private SweptBallisticsManager ballistics;
        [SerializeField] private Camera flightCamera;
        [SerializeField] private Transform yawBase;
        [SerializeField] private Transform pitchCradle;
        [SerializeField] private Transform muzzlePoint;

        [Header("Targets (Auto-populated at Start if empty)")]
        [SerializeField] private List<TargetDrone> registeredTargets = new List<TargetDrone>();

        [Header("Weapon Specs")]
        [SerializeField] private bool forceManualCursorAim = false;
        [SerializeField] private float muzzleSpeedMps = 1150f;
        [SerializeField] private float roundsPerSecond = 8.33f;
        [SerializeField] private float damagePerRound = 35f;
        [SerializeField] private float baseSlewDegPerSec = 309f;
        [SerializeField] private float ratedSafeG = 4.5f;

        private InputAction _fireAction;
        private float _fireCooldownSec;

        /// <summary>Currently locked active target drone, if any remain intact.</summary>
        public TargetDrone CurrentTarget { get; private set; }

        /// <summary>Predicted world-space intercept point for CurrentTarget so players can lead moving shots.</summary>
        public Vector3 CurrentLeadPointWorld { get; private set; }

        /// <summary>Count of intact target drones remaining in this turret's registry.</summary>
        public int ActiveTargetCount { get; private set; }

        private void Awake()
        {
            if (shipFlightController == null)
            {
                shipFlightController = GetComponentInParent<ShipFlightController>();
            }
            if (flightCamera == null)
            {
                flightCamera = Camera.main;
            }
            _fireAction = new InputAction("FireTurret", InputActionType.Button);
            _fireAction.AddBinding("<Mouse>/leftButton");
            _fireAction.AddBinding("<Keyboard>/f");
            _fireCooldownSec = 0f;
        }

        private void Start()
        {
            if (registeredTargets.Count == 0)
            {
                RefreshTargetRegistry();
            }
        }

        private void OnEnable()
        {
            _fireAction?.Enable();
        }

        private void OnDisable()
        {
            _fireAction?.Disable();
        }

        private void OnDestroy()
        {
            _fireAction?.Dispose();
        }

        /// <summary>Registers a dynamically spawned TargetDrone without per-frame scene searches.</summary>
        public void RegisterTarget(TargetDrone drone)
        {
            if (drone != null && !registeredTargets.Contains(drone))
            {
                registeredTargets.Add(drone);
            }
        }

        /// <summary>Removes a despawned TargetDrone from this turret's target list.</summary>
        public void UnregisterTarget(TargetDrone drone)
        {
            if (drone != null)
            {
                registeredTargets.Remove(drone);
            }
        }

        /// <summary>Rebuilds the local target list once at startup or wave reset (never called in FixedUpdate).</summary>
        public void RefreshTargetRegistry()
        {
            registeredTargets.Clear();
            TargetDrone[] sceneDrones = FindObjectsByType<TargetDrone>(FindObjectsSortMode.None);
            for (int i = 0; i < sceneDrones.Length; i++)
            {
                if (sceneDrones[i] != null)
                {
                    registeredTargets.Add(sceneDrones[i]);
                }
            }
        }

        private void FixedUpdate()
        {
            float dt = Time.fixedDeltaTime;
            _fireCooldownSec = Mathf.Max(0f, _fireCooldownSec - dt);

            CurrentTarget = AcquireNearestActiveTarget();
            Vector3 shipVel = shipRigidbody != null ? shipRigidbody.linearVelocity : Vector3.zero;
            Vector3 muzzlePos = muzzlePoint != null ? muzzlePoint.position : transform.position;

            if (CurrentTarget != null)
            {
                CurrentLeadPointWorld = SolveQuadraticInterceptPoint(
                    muzzlePos,
                    shipVel,
                    CurrentTarget.transform.position,
                    CurrentTarget.CurrentVelocity,
                    muzzleSpeedMps);
            }

            if (yawBase != null && pitchCradle != null)
            {
                bool useManualCursor = forceManualCursorAim ||
                    (shipFlightController != null && shipFlightController.IsFreeLookGunAimHeld);

                Vector3 aimPointWorld = useManualCursor
                    ? ResolvePlayerMouseAimPoint(muzzlePos)
                    : (CurrentTarget != null ? CurrentLeadPointWorld : muzzlePos + transform.forward * 400f);

                SlewTurretTowardWorldPoint(aimPointWorld, dt);
            }

            TryFireBurstRound(shipVel);
        }

        /// <summary>
        /// Projects the War Thunder mouse-aim ray out to target convergence distance so players
        /// must manually place their aim reticle on the Lead Pip to hit moving enemies.
        /// </summary>
        private Vector3 ResolvePlayerMouseAimPoint(Vector3 muzzlePos)
        {
            if (flightCamera != null && Mouse.current != null && Application.isFocused)
            {
                Ray ray = flightCamera.ScreenPointToRay(Mouse.current.position.ReadValue());
                float convDist = CurrentTarget != null
                    ? Mathf.Clamp(Vector3.Distance(muzzlePos, CurrentTarget.transform.position), 60f, 2400f)
                    : 420f;
                return ray.origin + ray.direction * convDist;
            }
            return muzzlePos + transform.forward * 420f;
        }

        /// <summary>Selects the nearest intact TargetDrone from the cached registry with zero allocations.</summary>
        private TargetDrone AcquireNearestActiveTarget()
        {
            TargetDrone nearest = null;
            float bestDistSq = float.MaxValue;
            Vector3 origin = transform.position;
            int aliveCount = 0;

            for (int i = 0; i < registeredTargets.Count; i++)
            {
                TargetDrone candidate = registeredTargets[i];
                if (candidate == null || candidate.IsDestroyed) continue;

                aliveCount++;
                float dSq = (candidate.transform.position - origin).sqrMagnitude;
                if (dSq < bestDistSq)
                {
                    bestDistSq = dSq;
                    nearest = candidate;
                }
            }

            ActiveTargetCount = aliveCount;
            return nearest;
        }

        /// <summary>
        /// Solves exact quadratic ballistic intercept time t for relative velocity and muzzle speed,
        /// returning the predicted impact point in world space.
        /// </summary>
        private static Vector3 SolveQuadraticInterceptPoint(
            Vector3 shooterPos,
            Vector3 shooterVel,
            Vector3 targetPos,
            Vector3 targetVel,
            float projSpeed)
        {
            Vector3 relPos = targetPos - shooterPos;
            Vector3 relVel = targetVel - shooterVel;

            float a = relVel.sqrMagnitude - projSpeed * projSpeed;
            float b = 2f * Vector3.Dot(relPos, relVel);
            float c = relPos.sqrMagnitude;

            float t;
            if (Mathf.Abs(a) < 1e-4f)
            {
                t = Mathf.Abs(b) > 1e-4f ? -c / b : relPos.magnitude / Mathf.Max(1f, projSpeed);
            }
            else
            {
                float discriminant = b * b - 4f * a * c;
                if (discriminant < 0f)
                {
                    t = relPos.magnitude / Mathf.Max(1f, projSpeed);
                }
                else
                {
                    float sqrtDisc = Mathf.Sqrt(discriminant);
                    float t1 = (-b - sqrtDisc) / (2f * a);
                    float t2 = (-b + sqrtDisc) / (2f * a);
                    t = (t1 > 0f && (t1 < t2 || t2 <= 0f)) ? t1 : t2;
                }
            }

            float clampedTime = Mathf.Clamp(t > 0f ? t : relPos.magnitude / Mathf.Max(1f, projSpeed), 0f, 5f);
            return targetPos + relVel * clampedTime;
        }

        /// <summary>Rotates yawBase and pitchCradle smoothly toward worldAimPoint under current G-load limits.</summary>
        private void SlewTurretTowardWorldPoint(Vector3 worldAimPoint, float dt)
        {
            // Express target in the turret mount's local frame so dorsal, ventral, and side mounts aim identically
            Vector3 toTargetLocal = transform.InverseTransformPoint(worldAimPoint);

            float maxStepDeg = baseSlewDegPerSec * ComputeGLoadSlewMultiplier() * dt;
            float desiredYawDeg = Mathf.Atan2(toTargetLocal.x, toTargetLocal.z) * Mathf.Rad2Deg;
            float horizDist = Mathf.Sqrt(toTargetLocal.x * toTargetLocal.x + toTargetLocal.z * toTargetLocal.z);
            float desiredPitchDeg = Mathf.Clamp(
                -Mathf.Atan2(toTargetLocal.y, Mathf.Max(0.01f, horizDist)) * Mathf.Rad2Deg,
                -75f,
                10f);

            Quaternion targetYawRot = Quaternion.Euler(0f, desiredYawDeg, 0f);
            Quaternion targetPitchRot = Quaternion.Euler(desiredPitchDeg, 0f, 0f);
            yawBase.localRotation = Quaternion.RotateTowards(yawBase.localRotation, targetYawRot, maxStepDeg);
            pitchCradle.localRotation = Quaternion.RotateTowards(pitchCradle.localRotation, targetPitchRot, maxStepDeg);
        }

        /// <summary>Reduces turret servo slew rate linearly when ship G-load exceeds ratedSafeG.</summary>
        private float ComputeGLoadSlewMultiplier()
        {
            if (gForceSolver == null) return 1f;
            float gLoad = gForceSolver.TotalFeltGs;
            return gLoad > ratedSafeG
                ? Mathf.Clamp(1f - (gLoad - ratedSafeG) * 0.14f, 0.25f, 1f)
                : 1f;
        }

        /// <summary>Fires a swept projectile when fire input is held and the weapon cycle cooldown reaches zero.</summary>
        private void TryFireBurstRound(Vector3 shipVelocity)
        {
            if (_fireAction == null || !_fireAction.IsPressed() || _fireCooldownSec > 0f || ballistics == null)
            {
                return;
            }

            Transform muzzle = muzzlePoint != null ? muzzlePoint : transform;
            Transform shooterRoot = shipRigidbody != null ? shipRigidbody.transform : transform.root;
            Vector3 roundVelocity = shipVelocity + muzzle.forward * muzzleSpeedMps;

            ballistics.SpawnSweptRound(
                muzzle.position + muzzle.forward * 1.5f,
                roundVelocity,
                damagePerRound,
                shooterRoot);

            _fireCooldownSec = 1f / Mathf.Max(0.1f, roundsPerSecond);
        }
    }
}
