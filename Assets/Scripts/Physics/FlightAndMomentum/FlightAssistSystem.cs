// (a) Does: Computes explicit Flight Assist RCS counter-thrust and counter-torque in ship-local space.
// (b) Reads: ShipConfigSO thrust/gain limits, ship-local velocity, angular velocity, inertia, and player inputs.
// (c) Modifies: None (stateless pure math helper returning local force and torque vectors to ShipFlightController).

using UnityEngine;
using OrbitalSim.Data;

namespace OrbitalSim.Physics.FlightAndMomentum
{
    /// <summary>
    /// Stateless helper computing explicit RCS counter-thrust and counter-torque in ship-local space.
    /// Zero static mutable state; Fast Enter Play Mode safe.
    /// </summary>
    public static class FlightAssistSystem
    {
        private const float InputDeadzone = 0.05f;

        /// <summary>
        /// Computes ship-local linear counter-thrust (N) to cancel drift along any axis
        /// without active player input, or along all axes when Kill Velocity (B) is held.
        /// </summary>
        public static Vector3 ComputeLinearCounterThrust(
            ShipConfigSO config,
            Vector3 localVelocityMps,
            float totalMassKg,
            Vector3 playerMoveInput,
            bool brakeHeld)
        {
            float maxRcsThrust = config.rcsLinearThrustN;
            float dampingGain = brakeHeld ? config.brakeGain : config.flightAssistLinearGain;
            float massTimesGain = totalMassKg * dampingGain;
            Vector3 counterForce = Vector3.zero;

            if (brakeHeld || Mathf.Abs(playerMoveInput.x) < InputDeadzone)
            {
                counterForce.x = Mathf.Clamp(-localVelocityMps.x * massTimesGain, -maxRcsThrust, maxRcsThrust);
            }

            if (brakeHeld || Mathf.Abs(playerMoveInput.y) < InputDeadzone)
            {
                counterForce.y = Mathf.Clamp(-localVelocityMps.y * massTimesGain, -maxRcsThrust, maxRcsThrust);
            }

            if (brakeHeld || Mathf.Abs(playerMoveInput.z) < InputDeadzone)
            {
                // Kill Velocity brake supplements retro RCS slightly for sandbox usability; standard Assist uses pure RCS.
                float maxLongitudinal = brakeHeld ? Mathf.Max(maxRcsThrust, config.mainDriveThrustN * 0.65f) : maxRcsThrust;
                counterForce.z = Mathf.Clamp(-localVelocityMps.z * massTimesGain, -maxLongitudinal, maxLongitudinal);
            }

            return counterForce;
        }

        /// <summary>
        /// Computes ship-local angular counter-torque (N*m) to arrest rotation along any axis
        /// without active pitch/yaw/roll input, or all axes when Kill Velocity (B) is held.
        /// </summary>
        public static Vector3 ComputeAngularCounterTorque(
            ShipConfigSO config,
            Vector3 localAngularVelocityRadS,
            Vector3 inertiaTensorDiag,
            Vector3 playerRotationInput,
            bool brakeHeld)
        {
            Vector3 maxTorque = config.rcsRotationalTorqueNm;
            float dampingGain = brakeHeld ? config.flightAssistAngularGain * 1.4f : config.flightAssistAngularGain;
            Vector3 counterTorque = Vector3.zero;

            if (brakeHeld || Mathf.Abs(playerRotationInput.x) < InputDeadzone)
            {
                counterTorque.x = Mathf.Clamp(
                    -localAngularVelocityRadS.x * inertiaTensorDiag.x * dampingGain,
                    -maxTorque.x,
                    maxTorque.x);
            }

            if (brakeHeld || Mathf.Abs(playerRotationInput.y) < InputDeadzone)
            {
                counterTorque.y = Mathf.Clamp(
                    -localAngularVelocityRadS.y * inertiaTensorDiag.y * dampingGain,
                    -maxTorque.y,
                    maxTorque.y);
            }

            if (brakeHeld || Mathf.Abs(playerRotationInput.z) < InputDeadzone)
            {
                counterTorque.z = Mathf.Clamp(
                    -localAngularVelocityRadS.z * inertiaTensorDiag.z * dampingGain,
                    -maxTorque.z,
                    maxTorque.z);
            }

            return counterTorque;
        }
    }
}
