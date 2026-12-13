// (a) Does: Slew-tracks the nearest TargetDrone with ballistic lead & high-G penalty and fires swept rounds.
// (b) Reads: InputSystem FireTurret (LMB/F), ship linearVelocity, GForceSolver TotalFeltGs, and TargetDrones.
// (c) Modifies: Turret yawBase/pitchCradle local rotations and spawns projectiles in SweptBallisticsManager.

using UnityEngine;
using UnityEngine.InputSystem;
using OrbitalSim.GameAI.EnemyAI;
using OrbitalSim.Physics.GForces;
using OrbitalSim.Physics.WeaponsPhysics;

namespace OrbitalSim.GameAI.WeaponsTracking
{
    /// <summary>
    /// Dorsal PDC gun turret that tracks/leads active TargetDrones (with high-G slew penalty)
    /// and fires swept rounds inheriting ship Rigidbody.linearVelocity via the New Input System.
    /// </summary>
    public sealed class TurretController : MonoBehaviour
    {
        [Header("References")]
        [SerializeField] private Rigidbody shipRigidbody;
        [SerializeField] private GForceSolver gForceSolver;
        [SerializeField] private SweptBallisticsManager ballistics;
        [SerializeField] private Transform yawBase;
        [SerializeField] private Transform pitchCradle;
        [SerializeField] private Transform muzzlePoint;

        [Header("Weapon Specs")]
        [SerializeField] private float muzzleSpeedMps = 1150f;
        [SerializeField] private float roundsPerSecond = 7f;
        [SerializeField] private float damagePerRound = 35f;
        [SerializeField] private float baseSlewDegPerSec = 180f;
        [SerializeField] private float ratedSafeG = 4.5f;

        private InputAction _fireAction;
        private float _cooldown;

        private void Awake()
        {
            _fireAction = new InputAction("FireTurret", InputActionType.Button);
            _fireAction.AddBinding("<Mouse>/leftButton");
            _fireAction.AddBinding("<Keyboard>/f");
            _cooldown = 0f;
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

        private void FixedUpdate()
        {
            float dt = Time.fixedDeltaTime;
            _cooldown = Mathf.Max(0f, _cooldown - dt);

            TargetDrone target = FindNearestTarget();
            Vector3 shipVel = shipRigidbody != null ? shipRigidbody.linearVelocity : Vector3.zero;

            if (target != null && yawBase != null && pitchCradle != null)
            {
                Vector3 muzzlePos = muzzlePoint != null ? muzzlePoint.position : transform.position;
                Vector3 leadPoint = SolveLeadPoint(muzzlePos, shipVel, target.transform.position, target.CurrentVelocity, muzzleSpeedMps);
                Vector3 toTargetLocal = transform.parent != null
                    ? transform.parent.InverseTransformPoint(leadPoint) - transform.localPosition
                    : leadPoint - transform.position;

                float gLoad = gForceSolver != null ? gForceSolver.TotalFeltGs : 0f;
                float gPenalty = gLoad > ratedSafeG ? Mathf.Clamp(1f - (gLoad - ratedSafeG) * 0.14f, 0.25f, 1f) : 1f;
                float maxStep = baseSlewDegPerSec * gPenalty * dt;

                float desiredYaw = Mathf.Atan2(toTargetLocal.x, toTargetLocal.z) * Mathf.Rad2Deg;
                float horiz = Mathf.Sqrt(toTargetLocal.x * toTargetLocal.x + toTargetLocal.z * toTargetLocal.z);
                float desiredPitch = -Mathf.Atan2(toTargetLocal.y, Mathf.Max(0.01f, horiz)) * Mathf.Rad2Deg;
                desiredPitch = Mathf.Clamp(desiredPitch, -70f, 10f);

                Quaternion targetYawRot = Quaternion.Euler(0f, desiredYaw, 0f);
                Quaternion targetPitchRot = Quaternion.Euler(desiredPitch, 0f, 0f);
                yawBase.localRotation = Quaternion.RotateTowards(yawBase.localRotation, targetYawRot, maxStep);
                pitchCradle.localRotation = Quaternion.RotateTowards(pitchCradle.localRotation, targetPitchRot, maxStep);
            }

            if (_fireAction != null && _fireAction.IsPressed() && _cooldown <= 0f && ballistics != null)
            {
                Transform muzzle = muzzlePoint != null ? muzzlePoint : transform;
                Vector3 roundVelocity = shipVel + muzzle.forward * muzzleSpeedMps;
                ballistics.SpawnRound(muzzle.position + muzzle.forward * 1.5f, roundVelocity, damagePerRound);
                _cooldown = 1f / Mathf.Max(0.1f, roundsPerSecond);
            }
        }

        private TargetDrone FindNearestTarget()
        {
            TargetDrone[] drones = FindObjectsByType<TargetDrone>(FindObjectsSortMode.None);
            TargetDrone best = null;
            float bestDistSq = float.MaxValue;
            Vector3 origin = transform.position;

            for (int i = 0; i < drones.Length; i++)
            {
                if (drones[i] == null || drones[i].IsDestroyed) continue;
                float dSq = (drones[i].transform.position - origin).sqrMagnitude;
                if (dSq < bestDistSq)
                {
                    bestDistSq = dSq;
                    best = drones[i];
                }
            }
            return best;
        }

        private static Vector3 SolveLeadPoint(
            Vector3 shooterPos,
            Vector3 shooterVel,
            Vector3 targetPos,
            Vector3 targetVel,
            float projSpeed)
        {
            Vector3 relPos = targetPos - shooterPos;
            Vector3 relVel = targetVel - shooterVel;
            float t = Mathf.Clamp(relPos.magnitude / Mathf.Max(1f, projSpeed), 0f, 4f);
            return targetPos + relVel * t;
        }
    }
}
