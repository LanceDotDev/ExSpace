// (a) Does: Drives 6-DOF Newtonian flight, propellant burn m(t), dynamic inertia, and Flight Assist toggling.
// (b) Reads: Unity InputSystem flight actions, ShipConfigSO propulsion stats, and Rigidbody velocities.
// (c) Modifies: Rigidbody linearVelocity/mass/inertia via forces/torques, RemainingPropellantKg, and GForceSolver.

using UnityEngine;
using UnityEngine.InputSystem;
using OrbitalSim.Data;
using OrbitalSim.Physics.GForces;

namespace OrbitalSim.Physics.FlightAndMomentum
{
    /// <summary>
    /// Unity 6 6-DOF Newtonian spacecraft controller using Rigidbody.linearVelocity,
    /// zero hidden damping, dynamic propellant mass m(t), and the New Input System.
    /// </summary>
    [RequireComponent(typeof(Rigidbody))]
    [RequireComponent(typeof(GForceSolver))]
    public sealed class ShipFlightController : MonoBehaviour
    {
        [Header("Configuration")]
        [SerializeField] private ShipConfigSO shipConfig;
        [SerializeField] private float mousePitchYawSensitivity = 0.08f;

        private Rigidbody _rb;
        private GForceSolver _gForceSolver;

        private InputAction _throttleAction;     // W / S
        private InputAction _strafeXAction;      // A / D
        private InputAction _strafeYAction;      // Space / LeftCtrl or C
        private InputAction _rollAction;         // Q / E
        private InputAction _pitchKeyAction;     // UpArrow / DownArrow
        private InputAction _yawKeyAction;       // LeftArrow / RightArrow
        private InputAction _boostAction;        // LeftShift
        private InputAction _brakeAction;        // B
        private InputAction _toggleAssistAction; // Z

        public bool FlightAssistEnabled { get; private set; }
        public float RemainingPropellantKg { get; private set; }
        public float TotalMassKg => shipConfig != null ? shipConfig.dryMassKg + RemainingPropellantKg : 1f;
        public float CurrentSpeedMps => _rb != null ? _rb.linearVelocity.magnitude : 0f;
        public ShipConfigSO Config => shipConfig;

        private void Awake()
        {
            _rb = GetComponent<Rigidbody>();
            _gForceSolver = GetComponent<GForceSolver>();

            ConfigureRigidbody();
            BuildInputActions();
            ResetSimulationState();
        }

        private void OnEnable()
        {
            _throttleAction.Enable();
            _strafeXAction.Enable();
            _strafeYAction.Enable();
            _rollAction.Enable();
            _pitchKeyAction.Enable();
            _yawKeyAction.Enable();
            _boostAction.Enable();
            _brakeAction.Enable();
            _toggleAssistAction.Enable();

            _toggleAssistAction.performed += OnToggleFlightAssist;
        }

        private void OnDisable()
        {
            _toggleAssistAction.performed -= OnToggleFlightAssist;

            _throttleAction.Disable();
            _strafeXAction.Disable();
            _strafeYAction.Disable();
            _rollAction.Disable();
            _pitchKeyAction.Disable();
            _yawKeyAction.Disable();
            _boostAction.Disable();
            _brakeAction.Disable();
            _toggleAssistAction.Disable();
        }

        private void OnDestroy()
        {
            _throttleAction?.Dispose();
            _strafeXAction?.Dispose();
            _strafeYAction?.Dispose();
            _rollAction?.Dispose();
            _pitchKeyAction?.Dispose();
            _yawKeyAction?.Dispose();
            _boostAction?.Dispose();
            _brakeAction?.Dispose();
            _toggleAssistAction?.Dispose();
        }

        private void ConfigureRigidbody()
        {
            _rb.useGravity = false;
            _rb.linearDamping = 0f;
            _rb.angularDamping = 0f;
            _rb.automaticCenterOfMass = false;
            _rb.automaticInertiaTensor = false;
            _rb.centerOfMass = Vector3.zero;
            _rb.inertiaTensorRotation = Quaternion.identity;
        }

        public void ResetSimulationState()
        {
            // Pure Newtonian momentum by default: never slow down unless player brakes or toggles Assist ON
            FlightAssistEnabled = false;

            if (shipConfig != null)
            {
                RemainingPropellantKg = shipConfig.startingPropellantKg;
                ApplyDynamicMassProperties();
            }

            _rb.linearVelocity = Vector3.zero;
            _rb.angularVelocity = Vector3.zero;
            _gForceSolver.ResetReadout();
        }

        private void BuildInputActions()
        {
            _throttleAction = new InputAction("Throttle", InputActionType.Value);
            _throttleAction.AddCompositeBinding("1DAxis")
                .With("Positive", "<Keyboard>/w")
                .With("Negative", "<Keyboard>/s");

            _strafeXAction = new InputAction("StrafeX", InputActionType.Value);
            _strafeXAction.AddCompositeBinding("1DAxis")
                .With("Positive", "<Keyboard>/d")
                .With("Negative", "<Keyboard>/a");

            _strafeYAction = new InputAction("StrafeY", InputActionType.Value);
            _strafeYAction.AddCompositeBinding("1DAxis")
                .With("Positive", "<Keyboard>/space")
                .With("Negative", "<Keyboard>/leftCtrl");
            _strafeYAction.AddCompositeBinding("1DAxis")
                .With("Positive", "<Keyboard>/space")
                .With("Negative", "<Keyboard>/c");

            _rollAction = new InputAction("Roll", InputActionType.Value);
            _rollAction.AddCompositeBinding("1DAxis")
                .With("Positive", "<Keyboard>/q")
                .With("Negative", "<Keyboard>/e");

            // In Unity left-handed coordinates (+Z forward): -X rotation pitches nose UP, +Y rotation yaws RIGHT
            _pitchKeyAction = new InputAction("PitchKeys", InputActionType.Value);
            _pitchKeyAction.AddCompositeBinding("1DAxis")
                .With("Positive", "<Keyboard>/downArrow")
                .With("Negative", "<Keyboard>/upArrow");

            _yawKeyAction = new InputAction("YawKeys", InputActionType.Value);
            _yawKeyAction.AddCompositeBinding("1DAxis")
                .With("Positive", "<Keyboard>/rightArrow")
                .With("Negative", "<Keyboard>/leftArrow");

            _boostAction = new InputAction("MainDriveBoost", InputActionType.Button, "<Keyboard>/leftShift");
            _brakeAction = new InputAction("KillVelocity", InputActionType.Button, "<Keyboard>/b");
            _toggleAssistAction = new InputAction("ToggleFlightAssist", InputActionType.Button, "<Keyboard>/z");
        }

        private void OnToggleFlightAssist(InputAction.CallbackContext ctx)
        {
            FlightAssistEnabled = !FlightAssistEnabled;
        }

        private void FixedUpdate()
        {
            if (shipConfig == null) return;

            float dt = Time.fixedDeltaTime;
            bool hasPropellant = RemainingPropellantKg > 0.01f;

            // 1. Read 6-DOF player inputs via New Input System
            float throttle = _throttleAction.ReadValue<float>();
            float strafeX = _strafeXAction.ReadValue<float>();
            float strafeY = _strafeYAction.ReadValue<float>();
            float rollInput = _rollAction.ReadValue<float>();
            float pitchInput = _pitchKeyAction.ReadValue<float>();
            float yawInput = _yawKeyAction.ReadValue<float>();
            bool boostHeld = _boostAction.IsPressed();
            bool brakeHeld = _brakeAction.IsPressed();

            if (Mouse.current != null &&
                (Mouse.current.rightButton.isPressed || Cursor.lockState == CursorLockMode.Locked))
            {
                Vector2 delta = Mouse.current.delta.ReadValue();
                pitchInput = Mathf.Clamp(pitchInput - delta.y * mousePitchYawSensitivity, -1f, 1f);
                yawInput = Mathf.Clamp(yawInput + delta.x * mousePitchYawSensitivity, -1f, 1f);
            }

            Vector3 moveInput = new Vector3(strafeX, strafeY, throttle);
            Vector3 rotInput = new Vector3(pitchInput, yawInput, rollInput);

            // 2. Compute Thrust Forces in Ship-Local Frame (+Z forward)
            Vector3 netForceLocal = Vector3.zero;
            float propellantBurnKg = 0f;

            if (hasPropellant)
            {
                if (boostHeld || throttle > 0.05f)
                {
                    float cmd = boostHeld ? 1f : Mathf.Clamp01(throttle);
                    float driveForce = boostHeld ? shipConfig.mainDriveBoostThrustN : shipConfig.mainDriveThrustN * cmd;
                    float driveRate = boostHeld ? shipConfig.mainDriveBoostBurnRateKgPerSec : shipConfig.mainDriveBurnRateKgPerSec * cmd;
                    netForceLocal.z += driveForce;
                    propellantBurnKg += driveRate * dt;
                }
                else if (throttle < -0.05f)
                {
                    float retroCmd = Mathf.Clamp01(-throttle);
                    netForceLocal.z -= shipConfig.rcsLinearThrustN * retroCmd;
                    propellantBurnKg += shipConfig.rcsBurnRateKgPerSec * retroCmd * dt;
                }

                netForceLocal.x += Mathf.Clamp(strafeX, -1f, 1f) * shipConfig.rcsLinearThrustN;
                netForceLocal.y += Mathf.Clamp(strafeY, -1f, 1f) * shipConfig.rcsLinearThrustN;

                Vector3 localVel = transform.InverseTransformDirection(_rb.linearVelocity);
                if (FlightAssistEnabled || brakeHeld)
                {
                    Vector3 assistInput = boostHeld ? new Vector3(moveInput.x, moveInput.y, 1f) : moveInput;
                    Vector3 assistForce = FlightAssistSystem.ComputeLinearAssistForce(
                        shipConfig,
                        localVel,
                        TotalMassKg,
                        assistInput,
                        brakeHeld);
                    netForceLocal += assistForce;
                }

                float rcsMag = new Vector2(netForceLocal.x, netForceLocal.y).magnitude;
                if (rcsMag > 100f)
                {
                    propellantBurnKg += shipConfig.rcsBurnRateKgPerSec * Mathf.Clamp01(rcsMag / shipConfig.rcsLinearThrustN) * dt;
                }
            }

            // 3. Compute Rotational Torques in Ship-Local Frame
            Vector3 netTorqueLocal = Vector3.zero;
            Vector3 omegaLocal = transform.InverseTransformDirection(_rb.angularVelocity);

            if (hasPropellant)
            {
                Vector3 maxTorque = shipConfig.rcsRotationalTorqueNm;
                netTorqueLocal = new Vector3(
                    Mathf.Clamp(rotInput.x, -1f, 1f) * maxTorque.x,
                    Mathf.Clamp(rotInput.y, -1f, 1f) * maxTorque.y,
                    Mathf.Clamp(rotInput.z, -1f, 1f) * maxTorque.z);

                if (FlightAssistEnabled || brakeHeld)
                {
                    netTorqueLocal += FlightAssistSystem.ComputeAngularAssistTorque(
                        shipConfig,
                        omegaLocal,
                        _rb.inertiaTensor,
                        rotInput,
                        brakeHeld);
                }

                float torqueNorm =
                    Mathf.Abs(netTorqueLocal.x) / Mathf.Max(1f, maxTorque.x) +
                    Mathf.Abs(netTorqueLocal.y) / Mathf.Max(1f, maxTorque.y) +
                    Mathf.Abs(netTorqueLocal.z) / Mathf.Max(1f, maxTorque.z);

                if (torqueNorm > 0.02f)
                {
                    propellantBurnKg += shipConfig.rcsBurnRateKgPerSec * 0.35f * Mathf.Min(1.5f, torqueNorm) * dt;
                }
            }

            // 4. Burn propellant m(t) and update mass + inertia tensor
            RemainingPropellantKg = Mathf.Max(0f, RemainingPropellantKg - propellantBurnKg);
            ApplyDynamicMassProperties();

            // 5. Apply forces & torques to Unity 6 Rigidbody
            _rb.AddRelativeForce(netForceLocal, ForceMode.Force);
            _rb.AddRelativeTorque(netTorqueLocal, ForceMode.Force);

            // 6. Compute exact angular acceleration alpha = I^-1 * (tau - omega x (I * omega)) and solve PilotSeat G-load
            Vector3 inertia = _rb.inertiaTensor;
            Vector3 gyroTerm = Vector3.Cross(omegaLocal, Vector3.Scale(inertia, omegaLocal));
            Vector3 effectiveTorque = netTorqueLocal - gyroTerm;
            Vector3 alphaLocal = new Vector3(
                effectiveTorque.x / Mathf.Max(1f, inertia.x),
                effectiveTorque.y / Mathf.Max(1f, inertia.y),
                effectiveTorque.z / Mathf.Max(1f, inertia.z));

            _gForceSolver.SolveAtSeat(
                netForceLocal,
                TotalMassKg,
                alphaLocal,
                omegaLocal,
                _rb.centerOfMass,
                shipConfig.pilotSeatLocalOffset);
        }

        private void ApplyDynamicMassProperties()
        {
            float dry = Mathf.Max(1f, shipConfig.dryMassKg);
            float total = dry + RemainingPropellantKg;
            float massRatio = total / dry;

            _rb.mass = total;
            _rb.centerOfMass = Vector3.zero;
            _rb.inertiaTensorRotation = Quaternion.identity;
            _rb.inertiaTensor = Vector3.Max(Vector3.one * 100f, shipConfig.baseInertiaTensor * massRatio);
        }
    }
}
