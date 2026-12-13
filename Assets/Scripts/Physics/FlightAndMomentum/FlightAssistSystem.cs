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
        public static Vector3 ComputeLinearAssistForce(
            ShipConfigSO config,
            Vector3 localVelocity,
            float totalMassKg,
            Vector3 playerStrafeThrottleInput,
            bool brakeHeld)
        {
            float maxRcs = config.rcsLinearThrustN;
            float gain = brakeHeld ? config.brakeGain : config.flightAssistLinearGain;
            Vector3 assistForce = Vector3.zero;

            if (brakeHeld || Mathf.Abs(playerStrafeThrottleInput.x) < 0.05f)
            {
                assistForce.x = Mathf.Clamp(-localVelocity.x * totalMassKg * gain, -maxRcs, maxRcs);
            }

            if (brakeHeld || Mathf.Abs(playerStrafeThrottleInput.y) < 0.05f)
            {
                assistForce.y = Mathf.Clamp(-localVelocity.y * totalMassKg * gain, -maxRcs, maxRcs);
            }

            if (brakeHeld || Mathf.Abs(playerStrafeThrottleInput.z) < 0.05f)
            {
                float maxRetro = brakeHeld ? Mathf.Max(maxRcs, config.mainDriveThrustN * 0.65f) : maxRcs;
                assistForce.z = Mathf.Clamp(-localVelocity.z * totalMassKg * gain, -maxRetro, maxRetro);
            }

            return assistForce;
        }

        public static Vector3 ComputeAngularAssistTorque(
            ShipConfigSO config,
            Vector3 localAngularVelocityRadS,
            Vector3 inertiaTensorDiag,
            Vector3 playerRotationInput,
            bool brakeHeld)
        {
            Vector3 maxTorque = config.rcsRotationalTorqueNm;
            float gain = brakeHeld ? config.flightAssistAngularGain * 1.4f : config.flightAssistAngularGain;
            Vector3 assistTorque = Vector3.zero;

            if (brakeHeld || Mathf.Abs(playerRotationInput.x) < 0.05f)
            {
                assistTorque.x = Mathf.Clamp(
                    -localAngularVelocityRadS.x * inertiaTensorDiag.x * gain,
                    -maxTorque.x,
                    maxTorque.x);
            }

            if (brakeHeld || Mathf.Abs(playerRotationInput.y) < 0.05f)
            {
                assistTorque.y = Mathf.Clamp(
                    -localAngularVelocityRadS.y * inertiaTensorDiag.y * gain,
                    -maxTorque.y,
                    maxTorque.y);
            }

            if (brakeHeld || Mathf.Abs(playerRotationInput.z) < 0.05f)
            {
                assistTorque.z = Mathf.Clamp(
                    -localAngularVelocityRadS.z * inertiaTensorDiag.z * gain,
                    -maxTorque.z,
                    maxTorque.z);
            }

            return assistTorque;
        }
    }
}
