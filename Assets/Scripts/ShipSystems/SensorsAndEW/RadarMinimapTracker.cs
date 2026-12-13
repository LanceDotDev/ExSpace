// (a) Does: Scans enemies and collectibles into ship-relative 3D radar blips for minimap rendering.
// (b) Reads: Player ship Transform, TargetDrone list, CollectibleObject list, and radarRangeMeters.
// (c) Modifies: Preallocated ActiveBlips buffer in LateUpdate without runtime heap allocations.

using System.Collections.Generic;
using UnityEngine;
using OrbitalSim.Core.Collectibles;
using OrbitalSim.GameAI.EnemyAI;
using OrbitalSim.GameAI.WeaponsTracking;

namespace OrbitalSim.ShipSystems.SensorsAndEW
{
    public enum RadarBlipType
    {
        Enemy = 0,
        Collectible = 1
    }

    public struct RadarBlipData
    {
        public RadarBlipType type;
        public Vector2 normalizedPlanePos; // x: starboard (+), y: forward (+) in [-1, 1]
        public float normalizedElevation;  // y: dorsal (+) / ventral (-) in [-1, 1]
        public float distanceMeters;
        public bool outOfRange;
        public bool isLockedTarget;
    }

    /// <summary>
    /// Computes ship-relative radar blips for moving enemies and collectible objects
    /// with zero per-frame managed allocations.
    /// </summary>
    public sealed class RadarMinimapTracker : MonoBehaviour
    {
        [Header("Scene References")]
        [SerializeField] private Transform playerShip;
        [SerializeField] private TurretController turretController;
        [SerializeField] private float radarRangeMeters = 2500f;

        private readonly List<TargetDrone> _enemies = new List<TargetDrone>(16);
        private readonly List<CollectibleObject> _collectibles = new List<CollectibleObject>(16);
        private readonly List<RadarBlipData> _blips = new List<RadarBlipData>(32);

        /// <summary>Read-only list of ship-relative radar blips updated each LateUpdate.</summary>
        public IReadOnlyList<RadarBlipData> ActiveBlips => _blips;

        /// <summary>Count of intact enemy blips currently tracked.</summary>
        public int ActiveEnemyCount { get; private set; }

        /// <summary>Count of uncollected pickup blips currently tracked.</summary>
        public int ActiveCollectibleCount { get; private set; }

        private void Start()
        {
            RefreshSensorTargets();
        }

        private void LateUpdate()
        {
            UpdateRadarSweep();
        }

        /// <summary>Populates enemy and collectible caches once at Start (never in FixedUpdate).</summary>
        public void RefreshSensorTargets()
        {
            _enemies.Clear();
            _enemies.AddRange(FindObjectsByType<TargetDrone>(FindObjectsSortMode.None));

            _collectibles.Clear();
            _collectibles.AddRange(FindObjectsByType<CollectibleObject>(FindObjectsSortMode.None));
        }

        /// <summary>Transforms world positions of enemies and collectibles into ship-relative radar coordinates.</summary>
        private void UpdateRadarSweep()
        {
            _blips.Clear();
            ActiveEnemyCount = 0;
            ActiveCollectibleCount = 0;

            if (playerShip == null) return;

            float safeRange = Mathf.Max(100f, radarRangeMeters);
            float invRange = 1f / safeRange;
            float invElevRange = 1f / (safeRange * 0.45f);
            TargetDrone locked = turretController != null ? turretController.CurrentTarget : null;

            for (int i = 0; i < _enemies.Count; i++)
            {
                TargetDrone enemy = _enemies[i];
                if (enemy == null || enemy.IsDestroyed) continue;
                ActiveEnemyCount++;
                _blips.Add(BuildBlip(enemy.transform.position, RadarBlipType.Enemy, invRange, invElevRange, safeRange, enemy == locked));
            }

            for (int i = 0; i < _collectibles.Count; i++)
            {
                CollectibleObject pod = _collectibles[i];
                if (pod == null || pod.IsCollected) continue;
                ActiveCollectibleCount++;
                _blips.Add(BuildBlip(pod.transform.position, RadarBlipType.Collectible, invRange, invElevRange, safeRange, false));
            }
        }

        /// <summary>Converts a single world-space contact into normalized ship-relative radar coordinates.</summary>
        private RadarBlipData BuildBlip(
            Vector3 worldPos,
            RadarBlipType type,
            float invRange,
            float invElevRange,
            float safeRange,
            bool isLocked)
        {
            Vector3 localOffset = playerShip.InverseTransformPoint(worldPos);
            float dist = localOffset.magnitude;

            // Unity ship-local: +X is starboard (right), +Z is forward (up on radar), +Y is dorsal
            Vector2 planar = new Vector2(localOffset.x * invRange, localOffset.z * invRange);
            bool outOfRange = dist > safeRange || planar.sqrMagnitude > 1f;
            if (planar.sqrMagnitude > 1f)
            {
                planar.Normalize();
            }

            return new RadarBlipData
            {
                type = type,
                normalizedPlanePos = planar,
                normalizedElevation = Mathf.Clamp(localOffset.y * invElevRange, -1f, 1f),
                distanceMeters = dist,
                outOfRange = outOfRange,
                isLockedTarget = isLocked
            };
        }
    }
}
