// (a) Does: Computes exact local linear, tangential, and centripetal G-force vectors at any ship offset.
// (b) Reads: Net local thrust force, total ship mass m(t), angular velocity/acceleration, CoM, and seat transform.
// (c) Modifies: Exposed PilotSeat G-force readout properties (LinearGs, RotationalGs, TotalFeltGs, PeakFeltGs).

using UnityEngine;

namespace OrbitalSim.Physics.GForces
{
    /// <summary>
    /// Computes exact local acceleration and felt G-force vector at the PilotSeat transform:
    ///   a_local(r) = F_thrust / m(t) + alpha x r + omega x (omega x r)
    /// </summary>
    public sealed class GForceSolver : MonoBehaviour
    {
        public const float StandardGravityMps2 = 9.80665f;
        private const float InvStandardGravity = 1f / StandardGravityMps2;

        [SerializeField] private Transform pilotSeatTransform;

        /// <summary>Linear thrust acceleration at the PilotSeat in m/s^2.</summary>
        public Vector3 LinearAccelMps2 { get; private set; }

        /// <summary>Tangential rotational whip acceleration (alpha x r) at the PilotSeat in m/s^2.</summary>
        public Vector3 TangentialAccelMps2 { get; private set; }

        /// <summary>Centripetal rotational acceleration (omega x (omega x r)) at the PilotSeat in m/s^2.</summary>
        public Vector3 CentripetalAccelMps2 { get; private set; }

        /// <summary>Total local acceleration vector at the PilotSeat in m/s^2.</summary>
        public Vector3 TotalAccelMps2 { get; private set; }

        /// <summary>Linear G-force vector in ship-local axes.</summary>
        public Vector3 LinearGVector { get; private set; }

        /// <summary>Combined tangential + centripetal G-force vector in ship-local axes.</summary>
        public Vector3 RotationalGVector { get; private set; }

        /// <summary>Total felt G-force vector at the PilotSeat in ship-local axes.</summary>
        public Vector3 TotalGVector { get; private set; }

        public float LinearGs => LinearGVector.magnitude;
        public float RotationalGs => RotationalGVector.magnitude;
        public float TotalFeltGs => TotalGVector.magnitude;
        public float PeakFeltGs { get; private set; }

        private void Awake()
        {
            ResetGForceReadout();
        }

        private void OnEnable()
        {
            ResetGForceReadout();
        }

        /// <summary>Zeros all cached G-force vectors and peak load telemetry.</summary>
        public void ResetGForceReadout()
        {
            LinearAccelMps2 = Vector3.zero;
            TangentialAccelMps2 = Vector3.zero;
            CentripetalAccelMps2 = Vector3.zero;
            TotalAccelMps2 = Vector3.zero;
            LinearGVector = Vector3.zero;
            RotationalGVector = Vector3.zero;
            TotalGVector = Vector3.zero;
            PeakFeltGs = 0f;
        }

        /// <summary>
        /// Evaluates linear, tangential, and centripetal G-forces at the PilotSeat transform
        /// every FixedUpdate without heap allocations.
        /// </summary>
        public void EvaluatePilotSeatGLoad(
            Vector3 netThrustForceLocalN,
            float totalMassKg,
            Vector3 angularAccelLocalRadS2,
            Vector3 angularVelocityLocalRadS,
            Vector3 centerOfMassLocal,
            Vector3 fallbackSeatOffsetLocal)
        {
            Vector3 seatLocalPos = ResolveSeatLocalOffset(fallbackSeatOffsetLocal);
            Vector3 r = seatLocalPos - centerOfMassLocal;

            ComputeLocalAccelerationTerms(
                netThrustForceLocalN,
                totalMassKg,
                angularAccelLocalRadS2,
                angularVelocityLocalRadS,
                r,
                out Vector3 linearAccel,
                out Vector3 tangentialAccel,
                out Vector3 centripetalAccel);

            LinearAccelMps2 = linearAccel;
            TangentialAccelMps2 = tangentialAccel;
            CentripetalAccelMps2 = centripetalAccel;

            Vector3 rotationalAccelMps2 = tangentialAccel + centripetalAccel;
            TotalAccelMps2 = linearAccel + rotationalAccelMps2;

            LinearGVector = linearAccel * InvStandardGravity;
            RotationalGVector = rotationalAccelMps2 * InvStandardGravity;
            TotalGVector = TotalAccelMps2 * InvStandardGravity;

            float feltGs = TotalGVector.magnitude;
            if (feltGs > PeakFeltGs)
            {
                PeakFeltGs = feltGs;
            }
        }

        /// <summary>
        /// Reusable pure physics helper for any module (crew seat, turret, radiator) at moment arm r from CoM.
        /// </summary>
        public static void ComputeLocalAccelerationTerms(
            Vector3 netThrustForceLocalN,
            float totalMassKg,
            Vector3 angularAccelLocalRadS2,
            Vector3 angularVelocityLocalRadS,
            Vector3 offsetFromCoM,
            out Vector3 linearAccelMps2,
            out Vector3 tangentialAccelMps2,
            out Vector3 centripetalAccelMps2)
        {
            float invMass = 1f / Mathf.Max(1f, totalMassKg);
            linearAccelMps2 = netThrustForceLocalN * invMass;
            tangentialAccelMps2 = Vector3.Cross(angularAccelLocalRadS2, offsetFromCoM);
            centripetalAccelMps2 = Vector3.Cross(
                angularVelocityLocalRadS,
                Vector3.Cross(angularVelocityLocalRadS, offsetFromCoM));
        }

        /// <summary>Resolves the seat offset in ship-local space, skipping matrix transforms for direct children.</summary>
        private Vector3 ResolveSeatLocalOffset(Vector3 fallbackSeatOffsetLocal)
        {
            if (pilotSeatTransform == null) return fallbackSeatOffsetLocal;
            if (pilotSeatTransform.parent == transform) return pilotSeatTransform.localPosition;
            return transform.InverseTransformPoint(pilotSeatTransform.position);
        }
    }
}
