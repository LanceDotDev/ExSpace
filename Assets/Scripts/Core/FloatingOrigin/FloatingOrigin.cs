// (a) Does: Tracks 64-bit orbital coordinates, recenters the scene beyond 2,000m, and spawns reference cubes.
// (b) Reads: Player ship Transform position, thresholdMeters, and greybox reference field settings.
// (c) Modifies: Scene root transforms, physics sync, OriginOffset, ShiftCount, and OriginShifted listeners.

using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;

namespace OrbitalSim.Core.FloatingOrigin
{
    /// <summary>
    /// Tracks true 64-bit orbital coordinates (DoubleVector3) and recenters the Unity scene
    /// whenever the player ship exceeds thresholdMeters (default 2,000m) from (0,0,0).
    /// Raises OriginShifted so world-space simulation pools (e.g., SweptBallisticsManager) stay synced.
    /// </summary>
    public sealed class FloatingOrigin : MonoBehaviour
    {
        [Header("Origin Tracking")]
        [SerializeField] private Transform playerShip;
        [SerializeField] private float thresholdMeters = 2000f;

        [Header("Greybox Reference Cube Field")]
        [SerializeField] private bool spawnReferenceCubesOnAwake = true;
        [SerializeField] private Transform referenceCubesParent;
        [SerializeField] private int cubeCount = 48;
        [SerializeField] private float minSpacingMeters = 500f;
        [SerializeField] private float maxFieldRangeMeters = 8000f;
        [SerializeField] private float cubeSizeMeters = 18f;

        private readonly List<GameObject> _rootCache = new List<GameObject>(32);
        private Rigidbody _playerRigidbody;
        private float _sqrThresholdMeters;

        /// <summary>Invoked immediately after the scene shifts by -shiftDelta so decoupled world-space pools stay synced.</summary>
        public event Action<Vector3> OriginShifted;

        /// <summary>Accumulated 64-bit world coordinate of Unity's current (0,0,0) origin.</summary>
        public DoubleVector3 OriginOffset { get; private set; }

        /// <summary>Total number of origin recentering shifts performed since Awake/reset.</summary>
        public int ShiftCount { get; private set; }

        /// <summary>True 64-bit orbital position of the player ship in meters.</summary>
        public DoubleVector3 TrueOrbitalPosition =>
            playerShip != null
                ? OriginOffset + playerShip.position
                : OriginOffset;

        private void Awake()
        {
            ResetOriginState();

            if (playerShip != null)
            {
                playerShip.TryGetComponent(out _playerRigidbody);
            }

            if (spawnReferenceCubesOnAwake)
            {
                GenerateReferenceCubeField();
            }
        }

        private void OnValidate()
        {
            thresholdMeters = Mathf.Max(250f, thresholdMeters);
            _sqrThresholdMeters = thresholdMeters * thresholdMeters;
        }

        private void LateUpdate()
        {
            if (playerShip == null) return;

            Vector3 localPos = playerShip.position;
            // Compare squared magnitude to avoid sqrt every rendered frame
            if (localPos.sqrMagnitude <= _sqrThresholdMeters) return;

            RecenterSceneAroundPlayer(localPos);
        }

        /// <summary>Resets accumulated 64-bit origin counters for Fast Enter Play Mode safety.</summary>
        public void ResetOriginState()
        {
            OriginOffset = DoubleVector3.Zero;
            ShiftCount = 0;
            _sqrThresholdMeters = thresholdMeters * thresholdMeters;
        }

        /// <summary>
        /// Shifts all active scene root GameObjects by -shiftDelta so the player returns near (0,0,0),
        /// syncs physics colliders, and notifies world-space simulation listeners.
        /// </summary>
        private void RecenterSceneAroundPlayer(Vector3 shiftDelta)
        {
            OriginOffset += DoubleVector3.FromVector3(shiftDelta);

            Scene activeScene = gameObject.scene;
            _rootCache.Clear();
            activeScene.GetRootGameObjects(_rootCache);

            for (int i = 0; i < _rootCache.Count; i++)
            {
                GameObject root = _rootCache[i];
                if (root == null) continue;
                root.transform.position -= shiftDelta;
            }

            if (_playerRigidbody != null)
            {
                _playerRigidbody.position = playerShip.position;
            }

            // Ensure swept Physics.Raycasts see shifted collider transforms immediately
            UnityEngine.Physics.SyncTransforms();

            ShiftCount++;
            OriginShifted?.Invoke(shiftDelta);
        }

        /// <summary>
        /// Generates a deterministic field of stationary greybox cubes spaced 500-2,000m+ apart
        /// so velocity, drift, and FloatingOrigin recentering remain clearly readable.
        /// </summary>
        private void GenerateReferenceCubeField()
        {
            if (referenceCubesParent == null)
            {
                GameObject container = new GameObject("ReferenceCubes");
                referenceCubesParent = container.transform;
            }

            // Deterministic seeded RNG so cube positions are reproducible across Play sessions
            System.Random rng = new System.Random(1984);

            // Guarantee primary forward markers along +Z at 1,500m and 3,000m
            SpawnReferenceCube("RefCube_Forward_1500m", new Vector3(0f, 0f, 1500f), cubeSizeMeters * 1.6f);
            SpawnReferenceCube("RefCube_Forward_3000m", new Vector3(80f, 25f, 3000f), cubeSizeMeters * 2.0f);

            List<Vector3> placedPositions = new List<Vector3>(cubeCount)
            {
                new Vector3(0f, 0f, 1500f),
                new Vector3(80f, 25f, 3000f)
            };

            float sqrMinSpacing = minSpacingMeters * minSpacingMeters;
            int attempts = 0;

            while (placedPositions.Count < cubeCount && attempts < cubeCount * 12)
            {
                attempts++;
                float z = SampleDeterministicRange(rng, -2000f, maxFieldRangeMeters);
                float x = SampleDeterministicRange(rng, -2800f, 2800f);
                float y = SampleDeterministicRange(rng, -1600f, 1600f);
                Vector3 candidate = new Vector3(x, y, z);

                if (candidate.sqrMagnitude < sqrMinSpacing) continue;

                bool tooClose = false;
                for (int i = 0; i < placedPositions.Count; i++)
                {
                    if ((placedPositions[i] - candidate).sqrMagnitude < sqrMinSpacing)
                    {
                        tooClose = true;
                        break;
                    }
                }

                if (tooClose) continue;

                placedPositions.Add(candidate);
                float size = cubeSizeMeters * (0.7f + (float)rng.NextDouble() * 1.1f);
                SpawnReferenceCube($"RefCube_{placedPositions.Count:00}", candidate, size);
            }
        }

        /// <summary>Creates a trigger-only greybox cube primitive without shadow-casting overhead.</summary>
        private void SpawnReferenceCube(string cubeName, Vector3 worldPos, float size)
        {
            GameObject cube = GameObject.CreatePrimitive(PrimitiveType.Cube);
            cube.name = cubeName;
            cube.transform.SetParent(referenceCubesParent, false);
            cube.transform.position = worldPos;
            cube.transform.localScale = new Vector3(size, size, size);

            if (cube.TryGetComponent(out Collider col))
            {
                col.isTrigger = true;
            }

            if (cube.TryGetComponent(out Renderer rend))
            {
                rend.shadowCastingMode = ShadowCastingMode.Off;
                rend.receiveShadows = false;
            }
        }

        /// <summary>Returns a deterministic random float in [min, max] using System.Random.</summary>
        private static float SampleDeterministicRange(System.Random rng, float min, float max)
        {
            return min + (float)rng.NextDouble() * (max - min);
        }
    }
}
