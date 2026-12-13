export interface UnityScriptSpec {
  path: string;
  summary: string;
  code: string;
}

export const UNITY_BLUEPRINT_SCRIPTS: UnityScriptSpec[] = [
  {
    path: 'Assets/Scripts/Physics/ShipFlightController.cs',
    summary: 'Unity 6 6-DOF Newtonian flight controller using linearVelocity, zero damping, and explicit Flight Assist counter-thrust.',
    code: `using UnityEngine;
using UnityEngine.InputSystem;

namespace OrbitalSim.Physics
{
    [RequireComponent(typeof(Rigidbody))]
    public sealed class ShipFlightController : MonoBehaviour
    {
        [Header("Data Assets")]
        [SerializeField] private ShipHullData hullData;
        [SerializeField] private ThrusterModuleData mainDriveData;
        [SerializeField] private ThrusterModuleData rcsData;

        public bool FlightAssistEnabled { get; set; } = true;
        public float PropellantKg { get; private set; }

        private Rigidbody _rb;
        private Vector3 _prevAngularVelLocal;

        private void Awake()
        {
            _rb = GetComponent<Rigidbody>();
            _rb.useGravity = false;
            _rb.linearDamping = 0f;
            _rb.angularDamping = 0f;
            _rb.automaticCenterOfMass = false;
            _rb.automaticInertiaTensor = false;
            PropellantKg = hullData.maxPropellantKg;
        }

        private void FixedUpdate()
        {
            float dt = Time.fixedDeltaTime;
            bool hasFuel = PropellantKg > 0.01f;

            Vector3 localVel = transform.InverseTransformDirection(_rb.linearVelocity);
            Vector3 netForceLocal = ReadThrustForceLocal(hasFuel, localVel);
            _rb.AddRelativeForce(netForceLocal, ForceMode.Force);

            Vector3 omegaLocal = transform.InverseTransformDirection(_rb.angularVelocity);
            Vector3 alphaLocal = (omegaLocal - _prevAngularVelLocal) / dt;
            _prevAngularVelLocal = omegaLocal;

            // Update m(t), CoM(t), inertiaTensor, and Pilot Seat G-Force
            ApplyDynamicMassProperties();
        }
    }
}`,
  },
  {
    path: 'Assets/Scripts/Physics/GForceSolver.cs',
    summary: 'Evaluates exact local G-force vector at any module or crew seat offset r from Center of Mass.',
    code: `using UnityEngine;

namespace OrbitalSim.Physics
{
    public static class GForceSolver
    {
        public const float StandardGravity = 9.80665f;

        /// <summary>
        /// a_local(r) = F_thrust / m(t) + alpha x r + omega x (omega x r)
        /// </summary>
        public static Vector3 SolveLocalGVector(
            Vector3 netThrustLocalN,
            float totalMassKg,
            Vector3 angularAccelLocalRadS2,
            Vector3 angularVelLocalRadS,
            Vector3 moduleLocalPos,
            Vector3 centerOfMassLocal)
        {
            Vector3 r = moduleLocalPos - centerOfMassLocal;
            Vector3 linearAccel = netThrustLocalN / Mathf.Max(1f, totalMassKg);
            Vector3 tangentialAccel = Vector3.Cross(angularAccelLocalRadS2, r);
            Vector3 centripetalAccel = Vector3.Cross(
                angularVelLocalRadS,
                Vector3.Cross(angularVelLocalRadS, r)
            );

            Vector3 totalAccelMps2 = linearAccel + tangentialAccel + centripetalAccel;
            return totalAccelMps2 / StandardGravity;
        }
    }
}`,
  },
  {
    path: 'Assets/Scripts/Physics/FloatingOrigin.cs',
    summary: '64-bit DoubleVector3 precision tracking that shifts the Unity scene whenever distance from origin exceeds 2,000 meters.',
    code: `using UnityEngine;

namespace OrbitalSim.Physics
{
    public struct DoubleVector3
    {
        public double x, y, z;
        public DoubleVector3(double x, double y, double z) { this.x = x; this.y = y; this.z = z; }
    }

    public sealed class FloatingOrigin : MonoBehaviour
    {
        [SerializeField] private Transform playerShip;
        [SerializeField] private float thresholdMeters = 2000f;

        public DoubleVector3 OriginOffset { get; private set; }
        public int ShiftCount { get; private set; }

        private void LateUpdate()
        {
            Vector3 pos = playerShip.position;
            if (pos.magnitude <= thresholdMeters) return;

            OriginOffset = new DoubleVector3(
                OriginOffset.x + pos.x,
                OriginOffset.y + pos.y,
                OriginOffset.z + pos.z
            );

            // Shift all root scene objects by -pos so player returns to (0,0,0)
            foreach (GameObject root in gameObject.scene.GetRootGameObjects())
            {
                root.transform.position -= pos;
            }
            ShiftCount++;
        }
    }
}`,
  },
];
