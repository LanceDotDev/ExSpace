// (a) Does: Pools hypervelocity rounds and steps zero-GC swept Physics.RaycastNonAlloc hit segments.
// (b) Reads: SpawnSweptRound calls, FloatingOrigin shifts, hitMask layers, and TargetDrone colliders.
// (c) Modifies: Pooled tracer visuals/positions and TargetDrone HP via ApplyBallisticDamage on impact.

using UnityEngine;
using UnityEngine.Rendering;
using OrbitalSim.Core.FloatingOrigin;
using OrbitalSim.GameAI.EnemyAI;

namespace OrbitalSim.Physics.WeaponsPhysics
{
    /// <summary>
    /// Manages hypervelocity PDC/railgun projectiles using zero-allocation swept raycast segments
    /// (prevPos -> currPos) so fast rounds never tunnel and stay synced across FloatingOrigin shifts.
    /// </summary>
    public sealed class SweptBallisticsManager : MonoBehaviour
    {
        private struct ProjectileSlot
        {
            public bool active;
            public Vector3 position;
            public Vector3 velocity;
            public float lifeRemaining;
            public float damage;
            public Transform shooterRoot;
            public Transform visualTransform;
            public GameObject visualObject;
        }

        [Header("Scene Dependencies")]
        [SerializeField] private FloatingOrigin floatingOrigin;

        [Header("Ballistic Pool")]
        [SerializeField] private int poolSize = 48;
        [SerializeField] private float projectileLifetimeSec = 2.5f;
        [SerializeField] private LayerMask hitMask = ~0;

        private static readonly Quaternion CapsuleAlignRotation = Quaternion.Euler(90f, 0f, 0f);

        private ProjectileSlot[] _pool;
        private RaycastHit[] _raycastHitBuffer;
        private int _ringCursor;

        private void Awake()
        {
            if (floatingOrigin == null)
            {
                floatingOrigin = FindFirstObjectByType<FloatingOrigin>();
            }
            _raycastHitBuffer = new RaycastHit[8];
            InitializeProjectilePool();
        }

        private void OnEnable()
        {
            if (floatingOrigin != null)
            {
                floatingOrigin.OriginShifted += HandleOriginShift;
            }
        }

        private void OnDisable()
        {
            if (floatingOrigin != null)
            {
                floatingOrigin.OriginShifted -= HandleOriginShift;
            }
        }

        /// <summary>
        /// Spawns a swept ballistic round inheriting shooter velocity, ignoring collisions with shooterRoot.
        /// </summary>
        public void SpawnSweptRound(
            Vector3 worldPos,
            Vector3 worldVelocity,
            float damage,
            Transform shooterRoot = null)
        {
            if (_pool == null || _pool.Length == 0) return;

            ref ProjectileSlot slot = ref _pool[_ringCursor];
            _ringCursor = (_ringCursor + 1) % _pool.Length;

            slot.active = true;
            slot.position = worldPos;
            slot.velocity = worldVelocity;
            slot.lifeRemaining = projectileLifetimeSec;
            slot.damage = damage;
            slot.shooterRoot = shooterRoot;

            slot.visualTransform.position = worldPos;
            if (worldVelocity.sqrMagnitude > 0.01f)
            {
                slot.visualTransform.rotation = Quaternion.LookRotation(worldVelocity.normalized) * CapsuleAlignRotation;
            }
            slot.visualObject.SetActive(true);
        }

        private void FixedUpdate()
        {
            AdvanceActiveProjectiles(Time.fixedDeltaTime);
        }

        /// <summary>Pre-allocates pooled capsule tracer visuals once at Awake to avoid runtime GC spikes.</summary>
        private void InitializeProjectilePool()
        {
            _pool = new ProjectileSlot[Mathf.Max(1, poolSize)];
            for (int i = 0; i < _pool.Length; i++)
            {
                GameObject tracer = GameObject.CreatePrimitive(PrimitiveType.Capsule);
                tracer.name = $"TracerBolt_{i:00}";
                tracer.transform.SetParent(transform, false);
                tracer.transform.localScale = new Vector3(0.18f, 1.8f, 0.18f);

                if (tracer.TryGetComponent(out Collider col))
                {
                    Destroy(col);
                }

                if (tracer.TryGetComponent(out Renderer rend))
                {
                    rend.shadowCastingMode = ShadowCastingMode.Off;
                    rend.receiveShadows = false;
                }

                tracer.SetActive(false);

                _pool[i] = new ProjectileSlot
                {
                    active = false,
                    visualTransform = tracer.transform,
                    visualObject = tracer
                };
            }
        }

        /// <summary>Steps every active projectile forward and performs swept non-allocating collision checks.</summary>
        private void AdvanceActiveProjectiles(float dt)
        {
            if (_pool == null) return;

            for (int i = 0; i < _pool.Length; i++)
            {
                ref ProjectileSlot round = ref _pool[i];
                if (!round.active) continue;

                round.lifeRemaining -= dt;
                if (round.lifeRemaining <= 0f)
                {
                    DeactivateProjectile(ref round);
                    continue;
                }

                Vector3 prevPos = round.position;
                Vector3 nextPos = prevPos + round.velocity * dt;
                Vector3 step = nextPos - prevPos;
                float dist = step.magnitude;

                if (dist > 0.001f && TryFindNearestExternalHit(prevPos, step / dist, dist, round.shooterRoot, out RaycastHit hit))
                {
                    ApplyHitDamage(hit.collider, round.damage);
                    DeactivateProjectile(ref round);
                    continue;
                }

                round.position = nextPos;
                round.visualTransform.position = nextPos;
            }
        }

        /// <summary>
        /// Performs a zero-allocation RaycastNonAlloc and returns the closest hit not belonging to shooterRoot.
        /// </summary>
        private bool TryFindNearestExternalHit(
            Vector3 origin,
            Vector3 direction,
            float distance,
            Transform shooterRoot,
            out RaycastHit closestHit)
        {
            int hitCount = UnityEngine.Physics.RaycastNonAlloc(
                origin,
                direction,
                _raycastHitBuffer,
                distance,
                hitMask,
                QueryTriggerInteraction.Collide);

            bool found = false;
            float bestDist = float.MaxValue;
            closestHit = default;

            for (int i = 0; i < hitCount; i++)
            {
                RaycastHit candidate = _raycastHitBuffer[i];
                Collider col = candidate.collider;
                if (col == null) continue;
                if (shooterRoot != null && col.transform.IsChildOf(shooterRoot)) continue;

                if (candidate.distance < bestDist)
                {
                    bestDist = candidate.distance;
                    closestHit = candidate;
                    found = true;
                }
            }

            return found;
        }

        /// <summary>Applies ballistic damage to a struck TargetDrone collider or its parent assembly.</summary>
        private static void ApplyHitDamage(Collider hitCollider, float damage)
        {
            if (hitCollider.TryGetComponent(out TargetDrone drone))
            {
                drone.ApplyBallisticDamage(damage);
                return;
            }

            TargetDrone parentDrone = hitCollider.GetComponentInParent<TargetDrone>();
            if (parentDrone != null)
            {
                parentDrone.ApplyBallisticDamage(damage);
            }
        }

        /// <summary>Keeps in-flight projectile simulation coordinates aligned after a FloatingOrigin shift.</summary>
        private void HandleOriginShift(Vector3 shiftDelta)
        {
            if (_pool == null) return;
            for (int i = 0; i < _pool.Length; i++)
            {
                if (!_pool[i].active) continue;
                _pool[i].position -= shiftDelta;
                _pool[i].visualTransform.position = _pool[i].position;
            }
        }

        /// <summary>Marks a projectile slot inactive and hides its pooled tracer visual.</summary>
        private static void DeactivateProjectile(ref ProjectileSlot round)
        {
            round.active = false;
            round.shooterRoot = null;
            if (round.visualObject != null)
            {
                round.visualObject.SetActive(false);
            }
        }
    }
}
