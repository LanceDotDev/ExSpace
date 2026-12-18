// (a) Does: Defines tunable spacecraft mass, propulsion, inertia, Flight Assist, and future Level 2-6 metadata.
// (b) Reads: Serialized Unity Inspector values stored on ShipConfigSO ScriptableObject assets.
// (c) Modifies: Clamps inspector invariants in OnValidate; provides read-only config data to flight systems.

using UnityEngine;

namespace OrbitalSim.Data
{
    /// <summary>
    /// Data-driven configuration asset for a spacecraft chassis, propulsion suite, PilotSeat geometry,
    /// Flight Assist tuning gains, and placeholder attributes for Levels 2-6 systems.
    /// </summary>
    [CreateAssetMenu(
        fileName = "DefaultCorvetteConfig",
        menuName = "OrbitalSim/Ship Config",
        order = 0)]
    public sealed class ShipConfigSO : ScriptableObject
    {
        [Header("Mass & Propellant")]
        [Tooltip("Structural dry mass of the modular Corvette chassis and modules in kilograms.")]
        [Min(100f)]
        public float dryMassKg = 47600f;

        [Tooltip("Starting reaction mass (propellant) in kilograms.")]
        [Min(0f)]
        public float startingPropellantKg = 18000f;

        [Tooltip("Propellant burn rate of the Main Drive at 100% nominal throttle (kg/s).")]
        [Min(0f)]
        public float mainDriveBurnRateKgPerSec = 16f;

        [Tooltip("Propellant burn rate of the Main Drive during Shift overburn boost (kg/s).")]
        [Min(0f)]
        public float mainDriveBoostBurnRateKgPerSec = 44f;

        [Tooltip("Propellant burn rate of RCS thrusters at full single-axis output (kg/s).")]
        [Min(0f)]
        public float rcsBurnRateKgPerSec = 5.2f;

        [Header("Propulsion (Newtons & Newton-meters)")]
        [Tooltip("Main Drive forward (+Z) thrust at nominal throttle (N).")]
        [Min(0f)]
        public float mainDriveThrustN = 1850000f;

        [Tooltip("Main Drive forward (+Z) thrust during Shift overburn boost (N).")]
        [Min(0f)]
        public float mainDriveBoostThrustN = 5200000f;

        [Tooltip("6-axis RCS translation thrust along each local axis (N).")]
        [Min(0f)]
        public float rcsLinearThrustN = 1350000f;

        [Tooltip("RCS rotational torque around local Pitch (X), Yaw (Y), and Roll (Z) axes (N*m).")]
        public Vector3 rcsRotationalTorqueNm = new Vector3(1850000f, 1850000f, 680000f);

        [Header("Inertia & Crew Geometry")]
        [Tooltip("Diagonal inertia tensor at dry mass in ship-local frame (kg*m^2).")]
        public Vector3 baseInertiaTensor = new Vector3(1800000f, 1850000f, 320000f);

        [Tooltip("Local offset of the Bow CIC Pilot Seat from ship Center of Mass (meters, +Z is forward).")]
        public Vector3 pilotSeatLocalOffset = new Vector3(0f, 0.15f, 8.0f);

        [Header("Pilot Physiology & G-LOC (Expanse Crash Couch)")]
        [Min(1f)]
        public float pilotSustainedSafeG = 3.8f;

        [Min(2f)]
        public float pilotCriticalG = 6.5f;

        [Min(3f)]
        public float pilotGLocThresholdG = 9.8f;

        [Min(1f)]
        public float gLocRecoverySeconds = 5.0f;

        [Header("Flight Assist Gains")]
        [Tooltip("Proportional gain for Flight Assist linear velocity damping.")]
        [Min(0.1f)]
        public float flightAssistLinearGain = 2.6f;

        [Tooltip("Proportional gain for Flight Assist angular velocity damping.")]
        [Min(0.1f)]
        public float flightAssistAngularGain = 6.8f;

        [Tooltip("Proportional gain when holding Kill Velocity Brake (B).")]
        [Min(0.1f)]
        public float brakeGain = 3.8f;

        [Header("Future Systems Placeholders (Levels 2-6)")]
        [Tooltip("Baseline thermal output generated during nominal operation (kW).")]
        [Min(0f)]
        public float heatGeneration = 120f;

        [Tooltip("Internal heat sink capacity before thermal throttling (kJ).")]
        [Min(0f)]
        public float thermalCapacity = 4500f;

        [Tooltip("Baseline passive radar cross-section / signature factor.")]
        [Min(0f)]
        public float radarSignature = 1f;

        [Tooltip("Marks volatile ordnance or pressurized propellant modules for internal ammo-racking.")]
        public bool isExplosiveAmmo = false;

        [Tooltip("Requires unobstructed exterior hull mounting (turrets, radiators, main drive bell).")]
        public bool requiresExteriorMount = false;

        /// <summary>Total launch mass (dry chassis + starting propellant) in kilograms.</summary>
        public float StartingTotalMassKg => Mathf.Max(100f, dryMassKg) + Mathf.Max(0f, startingPropellantKg);

        /// <summary>Ensures designer-entered mass, inertia, and torque invariants stay physically valid.</summary>
        private void OnValidate()
        {
            dryMassKg = Mathf.Max(100f, dryMassKg);
            startingPropellantKg = Mathf.Max(0f, startingPropellantKg);
            baseInertiaTensor = Vector3.Max(Vector3.one * 100f, baseInertiaTensor);
            rcsRotationalTorqueNm = Vector3.Max(Vector3.one * 10f, rcsRotationalTorqueNm);
        }
    }
}
