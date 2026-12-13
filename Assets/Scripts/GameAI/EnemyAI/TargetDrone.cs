// (a) Does: Drives greybox patrolling/static target drones and handles HP depletion on projectile hits.
// (b) Reads: Serialized patrol radius/speed settings and incoming ApplyBallisticDamage amounts.
// (c) Modifies: Relative Transform position deltas, CurrentVelocity readout, CurrentHp, and IsDestroyed.

using UnityEngine;

namespace OrbitalSim.GameAI.EnemyAI
{
    /// <summary>
    /// Greybox armored target drone / hulk for Level 1 & Level 3 ballistics range testing.
    /// Uses incremental offset deltas so FloatingOrigin scene shifts never teleport patrolling drones.
    /// </summary>
    public sealed class TargetDrone : MonoBehaviour
    {
        [SerializeField] private float maxHp = 120f;
        [SerializeField] private float orbitRadiusMeters = 20f;
        [SerializeField] private float orbitSpeedRadSec = 0.4f;

        private Vector3 _currentPatrolOffset;
        private float _patrolPhaseRad;
        private float _patrolElapsedSec;

        /// <summary>Current remaining hull integrity in hit points.</summary>
        public float CurrentHp { get; private set; }

        /// <summary>Maximum hull integrity in hit points.</summary>
        public float MaxHp => maxHp;

        /// <summary>True once hull integrity reaches zero.</summary>
        public bool IsDestroyed { get; private set; }

        /// <summary>Instantaneous world-space patrol velocity vector (m/s) for turret lead calculation.</summary>
        public Vector3 CurrentVelocity { get; private set; }

        private void Awake()
        {
            ResetTargetState();
        }

        private void FixedUpdate()
        {
            StepPatrolMotion(Time.fixedDeltaTime);
        }

        /// <summary>Restores HP and resets patrol phase counters for Fast Enter Play Mode safety.</summary>
        public void ResetTargetState()
        {
            CurrentHp = Mathf.Max(1f, maxHp);
            IsDestroyed = false;
            CurrentVelocity = Vector3.zero;
            _currentPatrolOffset = Vector3.zero;
            _patrolElapsedSec = 0f;
            _patrolPhaseRad = transform.GetSiblingIndex() * 1.3f;
        }

        /// <summary>Applies incoming projectile damage and deactivates the drone when HP reaches zero.</summary>
        public void ApplyBallisticDamage(float damageAmount)
        {
            if (IsDestroyed || damageAmount <= 0f) return;

            CurrentHp = Mathf.Max(0f, CurrentHp - damageAmount);
            if (CurrentHp <= 0f)
            {
                IsDestroyed = true;
                CurrentVelocity = Vector3.zero;
                gameObject.SetActive(false);
            }
        }

        /// <summary>
        /// Advances the drone along its deterministic Lissajous patrol using relative position deltas,
        /// keeping patrol motion immune to FloatingOrigin scene recentering shifts.
        /// </summary>
        private void StepPatrolMotion(float dt)
        {
            if (IsDestroyed || orbitRadiusMeters <= 0.05f)
            {
                CurrentVelocity = Vector3.zero;
                return;
            }

            _patrolElapsedSec += dt;
            float t = _patrolElapsedSec * orbitSpeedRadSec + _patrolPhaseRad;

            Vector3 nextOffset = new Vector3(
                Mathf.Cos(t) * orbitRadiusMeters,
                Mathf.Sin(t * 0.7f) * (orbitRadiusMeters * 0.35f),
                Mathf.Sin(t) * (orbitRadiusMeters * 0.4f));

            Vector3 stepDelta = nextOffset - _currentPatrolOffset;
            transform.position += stepDelta;
            _currentPatrolOffset = nextOffset;
            CurrentVelocity = dt > 0f ? stepDelta / dt : Vector3.zero;
        }
    }
}
