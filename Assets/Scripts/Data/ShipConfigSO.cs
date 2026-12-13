using UnityEngine;

namespace OrbitalSim.Data
{
    [CreateAssetMenu(
        fileName = "DefaultCorvetteConfig",
        menuName = "OrbitalSim/Ship Config",
        order = 0)]
    public sealed class ShipConfigSO : ScriptableObject
    {
        [Header("Mass & Propellant")]
        [Tooltip("Structural dry mass of the spacecraft in kilograms.")]
        [Min(100f)]
        public float dryMassKg = 45000f;

        [Tooltip("Starting reaction mass (propellant) in kilograms.")]
        [Min(0f)]
        public float startingPropellantKg = 18000f;

        [Tooltip("Propellant burn rate of the Main Drive at 100% nominal throttle (kg/s).")]
        [Min(0f)]
        public float mainDriveBurnRateKgPerSec = 18f;

        [Tooltip("Propellant burn rate of the Main Drive during Shift overburn boost (kg/s).")]
        [Min(0f)]
        public float mainDriveBoostBurnRateKgPerSec = 46f;

        [Tooltip("Propellant burn rate of RCS thrusters at full single-axis output (kg/s).")]
        [Min(0f)]
        public float rcsBurnRateKgPerSec = 4.5f;

        [Header("Propulsion (Newtons & Newton-meters)")]
        [Tooltip("Main Drive forward (+Z) thrust at nominal throttle (N).")]
        [Min(0f)]
        public float mainDriveThrustN = 1650000f;

        [Tooltip("Main Drive forward (+Z) thrust during Shift overburn boost (N).")]
        [Min(0f)]
        public float mainDriveBoostThrustN = 4200000f;

        [Tooltip("6-axis RCS translation thrust along each local axis (N).")]
        [Min(0f)]
        public float rcsLinearThrustN = 420000f;

        [Tooltip("RCS rotational torque around local Pitch (X), Yaw (Y), and Roll (Z) axes (N·m).")]
        public Vector3 rcsRotationalTorqueNm = new Vector3(240000f, 240000f, 195000f);

        [Header("Inertia & Crew Geometry")]
        [Tooltip("Diagonal inertia tensor at dry mass in ship-local frame (kg·m²).")]
        public Vector3 baseInertiaTensor = new Vector3(1800000f, 1850000f, 320000f);

        [Tooltip("Local offset of the Pilot Seat from the ship Center of Mass (meters, +Z is forward).")]
        public Vector3 pilotSeatLocalOffset = new Vector3(0f, 0f, 15f);

        [Header("Flight Assist Gains")]
        [Tooltip("Proportional gain for Flight Assist linear velocity damping.")]
        [Min(0.1f)]
        public float flightAssistLinearGain = 1.8f;

        [Tooltip("Proportional gain for Flight Assist angular velocity damping.")]
        [Min(0.1f)]
        public float flightAssistAngularGain = 4.6f;

        [Tooltip("Proportional gain when holding Kill Velocity Brake (B).")]
        [Min(0.1f)]
        public float brakeGain = 3.0f;
    }
}
