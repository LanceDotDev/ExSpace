// (a) Does: Computes exact local linear, tangential, and centripetal G-force vectors at the PilotSeat transform.
// (b) Reads: Net local thrust force, total ship mass m(t), angular velocity/acceleration, CoM, and seat transform.
// (c) Modifies: Exposed G-force readout properties (LinearGs, RotationalGs, TotalFeltGs, PeakFeltGs).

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

        [SerializeField] private Transform pilotSeatTransform;

        public Vector3 LinearAccelMps2 { get; private set; }
        public Vector3 TangentialAccelMps2 { get; private set; }
        public Vector3 CentripetalAccelMps2 { get; private set; }
        public Vector3 TotalAccelMps2 { get; private set; }

        public Vector3 LinearGVector { get; private set; }
        public Vector3 RotationalGVector { get; private set; }
        public Vector3 TotalGVector { get; private set; }

        public float LinearGs => LinearGVector.magnitude;
        public float RotationalGs => RotationalGVector.magnitude;
        public float TotalFeltGs => TotalGVector.magnitude;
        public float PeakFeltGs { get; private set; }

        private void Awake()
        {
            ResetReadout();
        }

        private void OnEnable()
        {
            ResetReadout();
        }

        public void ResetReadout()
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

        public void SolveAtSeat(
            Vector3 netThrustForceLocalN,
            float totalMassKg,
            Vector3 angularAccelLocalRadS2,
            Vector3 angularVelocityLocalRadS,
            Vector3 centerOfMassLocal,
            Vector3 fallbackSeatOffsetLocal)
        {
            float safeMass = Mathf.Max(1f, totalMassKg);

            Vector3 seatLocalPos = pilotSeatTransform != null
                ? transform.InverseTransformPoint(pilotSeatTransform.position)
                : fallbackSeatOffsetLocal;

            Vector3 r = seatLocalPos - centerOfMassLocal;

            LinearAccelMps2 = netThrustForceLocalN / safeMass;
            TangentialAccelMps2 = Vector3.Cross(angularAccelLocalRadS2, r);
            CentripetalAccelMps2 = Vector3.Cross(
                angularVelocityLocalRadS,
                Vector3.Cross(angularVelocityLocalRadS, r));

            Vector3 rotationalAccelMps2 = TangentialAccelMps2 + CentripetalAccelMps2;
            TotalAccelMps2 = LinearAccelMps2 + rotationalAccelMps2;

            LinearGVector = LinearAccelMps2 / StandardGravityMps2;
            RotationalGVector = rotationalAccelMps2 / StandardGravityMps2;
            TotalGVector = TotalAccelMps2 / StandardGravityMps2;

            if (TotalFeltGs > PeakFeltGs)
            {
                PeakFeltGs = TotalFeltGs;
            }
        }
    }
}
