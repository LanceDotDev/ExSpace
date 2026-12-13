// (a) Does: Represents an orbital collectible pod (fuel/salvage) that replenishes ship propellant on pickup.
// (b) Reads: Trigger collider overlap with ShipFlightController and serialized propellantRewardKg.
// (c) Modifies: Collectible IsCollected state, GameObject visibility, and ShipFlightController propellant.

using UnityEngine;
using OrbitalSim.Physics.FlightAndMomentum;

namespace OrbitalSim.Core.Collectibles
{
    /// <summary>
    /// Greybox collectible fuel/salvage pod tracked by RadarMinimapTracker.
    /// Grants propellant mass upon trigger overlap with the player ship.
    /// </summary>
    [RequireComponent(typeof(Collider))]
    public sealed class CollectibleObject : MonoBehaviour
    {
        [Header("Collectible Reward")]
        [SerializeField] private string displayName = "Fuel Cell";
        [SerializeField] private float propellantRewardKg = 1200f;
        [SerializeField] private float spinDegPerSec = 55f;

        /// <summary>Human-readable pod label for radar/HUD notifications.</summary>
        public string DisplayName => displayName;

        /// <summary>True once the player ship has collected this object.</summary>
        public bool IsCollected { get; private set; }

        private void Awake()
        {
            if (TryGetComponent(out Collider col))
            {
                col.isTrigger = true;
            }
            ResetCollectibleState();
        }

        private void Update()
        {
            if (IsCollected) return;
            transform.Rotate(0f, spinDegPerSec * Time.deltaTime, spinDegPerSec * 0.45f * Time.deltaTime, Space.Self);
        }

        /// <summary>Restores collectible availability for Fast Enter Play Mode safety.</summary>
        public void ResetCollectibleState()
        {
            IsCollected = false;
            gameObject.SetActive(true);
        }

        private void OnTriggerEnter(Collider other)
        {
            if (IsCollected || other == null) return;

            ShipFlightController ship = other.GetComponentInParent<ShipFlightController>();
            if (ship == null) return;

            ship.AddPropellantKg(propellantRewardKg);
            IsCollected = true;
            gameObject.SetActive(false);
        }
    }
}
