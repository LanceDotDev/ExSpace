// (a) Does: Pools hypervelocity rounds and steps swept Physics.Raycast hit segments each FixedUpdate.
// (b) Reads: SpawnRound calls from TurretController, hitMask layers, and collider hits on TargetDrone objects.
// (c) Modifies: Pooled tracer transforms/visibility and TargetDrone HP via ApplyDamage on swept impact.

using UnityEngine;
using OrbitalSim.GameAI.EnemyAI;

namespace OrbitalSim.Physics.WeaponsPhysics
{
    /// <summary>
    /// Manages hypervelocity PDC/railgun projectiles using swept Physics.Raycast segments
    /// (prevPos -> currPos) so fast rounds never tunnel through ship or drone colliders.
    /// </summary>
    public sealed class SweptBallisticsManager : MonoBehaviour
    {
        private struct ProjectileInstance
        {
            public bool active;
            public Vector3 position;
            public Vector3 velocity;
            public float lifeRemaining;
            public float damage;
            public Transform visual;
        }

        [Header("Ballistic Pool")]
        [SerializeField] private int poolSize = 48;
        [SerializeField] private float projectileLifetimeSec = 2.5f;
        [SerializeField] private LayerMask hitMask = ~0;

        private ProjectileInstance[] _pool;
        private int _cursor;

        private void Awake()
        {
            _pool = new ProjectileInstance[poolSize];
            for (int i = 0; i < poolSize; i++)
            {
                GameObject tracer = GameObject.CreatePrimitive(PrimitiveType.Capsule);
                tracer.name = $"TracerBolt_{i:00}";
                tracer.transform.SetParent(transform, false);
                tracer.transform.localScale = new Vector3(0.18f, 1.8f, 0.18f);
                if (tracer.TryGetComponent<Collider>(out Collider col))
                {
                    Destroy(col);
                }
                tracer.SetActive(false);

                _pool[i] = new ProjectileInstance
                {
                    active = false,
                    visual = tracer.transform
                };
            }
        }

        public void SpawnRound(Vector3 worldPos, Vector3 worldVelocity, float damage)
        {
            if (_pool == null || _pool.Length == 0) return;

            ref ProjectileInstance slot = ref _pool[_cursor];
            _cursor = (_cursor + 1) % _pool.Length;

            slot.active = true;
            slot.position = worldPos;
            slot.velocity = worldVelocity;
            slot.lifeRemaining = projectileLifetimeSec;
            slot.damage = damage;

            slot.visual.position = worldPos;
            if (worldVelocity.sqrMagnitude > 0.01f)
            {
                slot.visual.rotation = Quaternion.LookRotation(worldVelocity.normalized) * Quaternion.Euler(90f, 0f, 0f);
            }
            slot.visual.gameObject.SetActive(true);
        }

        private void FixedUpdate()
        {
            if (_pool == null) return;
            float dt = Time.fixedDeltaTime;

            for (int i = 0; i < _pool.Length; i++)
            {
                ref ProjectileInstance p = ref _pool[i];
                if (!p.active) continue;

                p.lifeRemaining -= dt;
                if (p.lifeRemaining <= 0f)
                {
                    p.active = false;
                    p.visual.gameObject.SetActive(false);
                    continue;
                }

                Vector3 prevPos = p.position;
                Vector3 nextPos = prevPos + p.velocity * dt;
                Vector3 step = nextPos - prevPos;
                float dist = step.magnitude;

                if (dist > 0.001f &&
                    UnityEngine.Physics.Raycast(prevPos, step / dist, out RaycastHit hit, dist, hitMask, QueryTriggerInteraction.Collide))
                {
                    if (hit.collider.TryGetComponent<TargetDrone>(out TargetDrone drone))
                    {
                        drone.ApplyDamage(p.damage);
                    }
                    else
                    {
                        TargetDrone parentDrone = hit.collider.GetComponentInParent<TargetDrone>();
                        if (parentDrone != null) parentDrone.ApplyDamage(p.damage);
                    }

                    p.active = false;
                    p.visual.gameObject.SetActive(false);
                    continue;
                }

                p.position = nextPos;
                p.visual.position = nextPos;
            }
        }
    }
}
