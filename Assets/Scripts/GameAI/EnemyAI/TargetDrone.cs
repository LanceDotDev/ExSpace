// (a) Does: Drives greybox patrolling/static target drones and handles HP depletion on projectile hits.
// (b) Reads: Serialized patrol radius/speed settings and incoming ApplyDamage amounts from ballistics.
// (c) Modifies: Drone Transform position, CurrentVelocity readout, IsDestroyed state, and active state.

using UnityEngine;

namespace OrbitalSim.GameAI.EnemyAI
{
    /// <summary>
    /// Greybox armored target drone / hulk for Level 1 & Level 3 ballistics range testing.
    /// </summary>
    public sealed class TargetDrone : MonoBehaviour
    {
        [SerializeField] private float maxHp = 120f;
        [SerializeField] private float orbitRadiusMeters = 20f;
        [SerializeField] private float orbitSpeedRadSec = 0.4f;

        private Vector3 _anchorOffset;
        private Vector3 _prevPos;
        private float _hp;
        private float _phase;

        public bool IsDestroyed { get; private set; }
        public Vector3 CurrentVelocity { get; private set; }

        private void Awake()
        {
            _hp = maxHp;
            IsDestroyed = false;
            _anchorOffset = transform.position;
            _prevPos = transform.position;
            _phase = (transform.GetSiblingIndex() * 1.3f);
        }

        private void FixedUpdate()
        {
            if (IsDestroyed || orbitRadiusMeters <= 0.05f)
            {
                CurrentVelocity = Vector3.zero;
                return;
            }

            float t = Time.time * orbitSpeedRadSec + _phase;
            Vector3 offset = new Vector3(
                Mathf.Cos(t) * orbitRadiusMeters,
                Mathf.Sin(t * 0.7f) * (orbitRadiusMeters * 0.35f),
                Mathf.Sin(t) * (orbitRadiusMeters * 0.4f));

            Vector3 nextPos = _anchorOffset + offset;
            CurrentVelocity = (nextPos - _prevPos) / Time.fixedDeltaTime;
            _prevPos = nextPos;
            transform.position = nextPos;
        }

        public void ApplyDamage(float amount)
        {
            if (IsDestroyed) return;
            _hp = Mathf.Max(0f, _hp - amount);
            if (_hp <= 0f)
            {
                IsDestroyed = true;
                gameObject.SetActive(false);
            }
        }
    }
}
