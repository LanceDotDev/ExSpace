// (a) Does: Tracks 64-bit DoubleVector3 orbital position, recenters the scene beyond 2,000m, and spawns reference cubes.
// (b) Reads: Player ship Transform position, thresholdMeters, and greybox reference field settings.
// (c) Modifies: Scene root GameObject positions, playerShip Rigidbody.position, OriginOffset, and ShiftCount.

using System.Collections.Generic;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace OrbitalSim.Core.FloatingOrigin
{
    /// <summary>
    /// Tracks true 64-bit orbital coordinates (DoubleVector3) and recenters the Unity scene
    /// whenever the player ship exceeds thresholdMeters (default 2,000m) from (0,0,0).
    /// Also generates a deterministic field of stationary greybox reference cubes for visual velocity cues.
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

        public DoubleVector3 OriginOffset { get; private set; }
        public int ShiftCount { get; private set; }

        public DoubleVector3 TrueOrbitalPosition =>
            playerShip != null
                ? OriginOffset + playerShip.position
                : OriginOffset;

        private void Awake()
        {
            OriginOffset = DoubleVector3.Zero;
            ShiftCount = 0;

            if (spawnReferenceCubesOnAwake)
            {
                SpawnReferenceCubeField();
            }
        }

        private void LateUpdate()
        {
            if (playerShip == null) return;

            Vector3 localPos = playerShip.position;
            if (localPos.magnitude <= thresholdMeters) return;

            RecenterOrigin(localPos);
        }

        private void RecenterOrigin(Vector3 shiftDelta)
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

            // Ensure Rigidbody physics interpolation stays synced with shifted transform
            if (playerShip.TryGetComponent<Rigidbody>(out Rigidbody rb))
            {
                rb.position = playerShip.position;
            }

            ShiftCount++;
        }

        private void SpawnReferenceCubeField()
        {
            if (referenceCubesParent == null)
            {
                GameObject container = new GameObject("ReferenceCubes");
                referenceCubesParent = container.transform;
            }

            // Deterministic seeded RNG so cube positions are reproducible across Play sessions
            System.Random rng = new System.Random(1984);

            // Guarantee a primary target cube directly ahead along +Z at 1,500m and 3,000m
            CreateReferenceCube("RefCube_Forward_1500m", new Vector3(0f, 0f, 1500f), cubeSizeMeters * 1.6f);
            CreateReferenceCube("RefCube_Forward_3000m", new Vector3(80f, 25f, 3000f), cubeSizeMeters * 2.0f);

            List<Vector3> placed = new List<Vector3>(cubeCount)
            {
                new Vector3(0f, 0f, 1500f),
                new Vector3(80f, 25f, 3000f)
            };

            int attempts = 0;
            while (placed.Count < cubeCount && attempts < cubeCount * 12)
            {
                attempts++;
                float z = LerpRange(rng, -2000f, maxFieldRangeMeters);
                float x = LerpRange(rng, -2800f, 2800f);
                float y = LerpRange(rng, -1600f, 1600f);
                Vector3 candidate = new Vector3(x, y, z);

                // Keep clear of initial spawn area
                if (candidate.magnitude < minSpacingMeters) continue;

                bool tooClose = false;
                for (int i = 0; i < placed.Count; i++)
                {
                    if ((placed[i] - candidate).sqrMagnitude < minSpacingMeters * minSpacingMeters)
                    {
                        tooClose = true;
                        break;
                    }
                }

                if (tooClose) continue;

                placed.Add(candidate);
                float size = cubeSizeMeters * (0.7f + (float)rng.NextDouble() * 1.1f);
                CreateReferenceCube($"RefCube_{placed.Count:00}", candidate, size);
            }
        }

        private void CreateReferenceCube(string cubeName, Vector3 worldPos, float size)
        {
            GameObject cube = GameObject.CreatePrimitive(PrimitiveType.Cube);
            cube.name = cubeName;
            cube.transform.SetParent(referenceCubesParent, false);
            cube.transform.position = worldPos;
            cube.transform.localScale = new Vector3(size, size, size);

            if (cube.TryGetComponent<Collider>(out Collider col))
            {
                col.isTrigger = true;
            }
        }

        private static float LerpRange(System.Random rng, float min, float max)
        {
            return min + (float)rng.NextDouble() * (max - min);
        }
    }
}
