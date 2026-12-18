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
        [SerializeField] private bool enableWarThunderMouseAim = true;
        [SerializeField] private Camera flightCamera;
        [SerializeField] private float mouseAimGain = 5.2f;
        [SerializeField] private float mouseAimDamping = 2.1f;
        [SerializeField] private float fallbackMouseSensitivity = 0.08f;

        // Dead-man Newtonian Assist safety limits during G-LOC (mirrored in src/sim/flightController.ts)
        private const float UnconsciousRcsCapMultiplier = 1.15f;
        private const float PilotSeatSafeForceFactor = 0.72f;
        private const float UnconsciousTorqueDampingScale = 0.55f;

        private Rigidbody _rb;
        private GForceSolver _gForceSolver;

        private InputAction _throttleAction;     // W / S
        private InputAction _strafeXAction;      // A / D
        private InputAction _strafeYAction;      // Space / LeftCtrl
        private InputAction _rollAction;         // Q / E
        private InputAction _pitchKeyAction;     // UpArrow / DownArrow
        private InputAction _yawKeyAction;       // LeftArrow / RightArrow
        private InputAction _boostAction;        // LeftShift
        private InputAction _brakeAction;        // B
        private InputAction _toggleAssistAction; // Z
        private InputAction _freeLookGunAimAction; // C (hold: pause ship mouse-steer + free-look + manual guns)
        private InputAction _flipRetroAction;    // N (Expanse Flip-to-Retrograde)
        private InputAction _injectJuiceAction;  // J (Crash-couch Juice cocktail)

        private Vector3? _lockedMouseAimDirWorld;

        /// <summary>When false (default), spacecraft preserves pure Newtonian linear and angular momentum.</summary>
        public bool FlightAssistEnabled { get; private set; }

        /// <summary>Remaining reaction mass (propellant) in kilograms.</summary>
        public float RemainingPropellantKg { get; private set; }

        /// <summary>Current total spacecraft mass m(t) = dryMass + propellant in kilograms.</summary>
        public float TotalMassKg => shipConfig != null ? shipConfig.dryMassKg + RemainingPropellantKg : 1f;

        /// <summary>Current speed magnitude in meters per second.</summary>
        public float CurrentSpeedMps => _rb != null ? _rb.linearVelocity.magnitude : 0f;

        /// <summary>Most recent ship-local net thrust vector in Newtons.</summary>
        public Vector3 LastNetThrustLocalN { get; private set; }

        /// <summary>True while holding C to freeze ship mouse steering, free-track camera, and manually aim turrets.</summary>
        public bool IsFreeLookGunAimHeld => _freeLookGunAimAction != null && _freeLookGunAimAction.IsPressed();

        /// <summary>Assigned ShipConfigSO asset.</summary>
        public ShipConfigSO Config => shipConfig;

        private void Awake()
        {
            _rb = GetComponent<Rigidbody>();
            _gForceSolver = GetComponent<GForceSolver>();
            if (flightCamera == null)
            {
                flightCamera = Camera.main;
            }

            ConfigureNewtonianRigidbody();
            BindFlightInputActions();
            ResetSimulationState();
        }

        private void OnEnable()
        {
            SetFlightInputsEnabled(true);
            _toggleAssistAction.performed += HandleToggleFlightAssist;
            _injectJuiceAction.performed += HandleInjectJuice;
        }

        private void OnDisable()
        {
            _toggleAssistAction.performed -= HandleToggleFlightAssist;
            _injectJuiceAction.performed -= HandleInjectJuice;
            SetFlightInputsEnabled(false);
        }

        private void OnDestroy()
        {
            DisposeFlightInputActions();
        }

        /// <summary>
        /// Resets propellant, linear/angular velocity, G-force metrics, and Flight Assist (OFF by default)
        /// for Fast Enter Play Mode safety without Domain Reload.
        /// </summary>
        public void ResetSimulationState()
        {
            FlightAssistEnabled = false;
            LastNetThrustLocalN = Vector3.zero;
            _lockedMouseAimDirWorld = null;

            if (shipConfig != null)
            {
                RemainingPropellantKg = shipConfig.startingPropellantKg;
                UpdateMassAndInertiaTensor();
            }

            _rb.linearVelocity = Vector3.zero;
            _rb.angularVelocity = Vector3.zero;
            _gForceSolver.ResetGForceReadout();
        }

        /// <summary>Replenishes propellant mass (clamped to startingPropellantKg) when recovering fuel pods.</summary>
        public void AddPropellantKg(float amountKg)
        {
            if (shipConfig == null || amountKg <= 0f) return;
            RemainingPropellantKg = Mathf.Min(shipConfig.startingPropellantKg, RemainingPropellantKg + amountKg);
            UpdateMassAndInertiaTensor();
        }

        /// <summary>
        /// Applies an instantaneous world-space physics impulse (e.g., weapon recoil or kinetic hit)
        /// at a world position, ready for Level 3 ballistics recoil integration.
        /// </summary>
        public void ApplyWorldRecoilImpulse(Vector3 impulseNs, Vector3 worldApplicationPoint)
        {
            if (_rb == null) return;
            _rb.AddForceAtPosition(impulseNs, worldApplicationPoint, ForceMode.Impulse);
        }

        private void FixedUpdate()
        {
            if (shipConfig == null) return;

            float dt = Time.fixedDeltaTime;
            bool hasPropellant = RemainingPropellantKg > 0.01f;

            bool pilotUnconscious = _gForceSolver != null && _gForceSolver.IsPilotUnconscious;

            ReadFlightControlInputs(
                out Vector3 moveInput,
                out Vector3 rotInput,
                out bool boostHeld,
                out bool brakeHeld);

            if (pilotUnconscious)
            {
                moveInput = Vector3.zero;
                rotInput = Vector3.zero;
                boostHeld = false;
                brakeHeld = false;
            }

            Vector3 localVel = transform.InverseTransformDirection(_rb.linearVelocity);
            Vector3 localOmega = transform.InverseTransformDirection(_rb.angularVelocity);

            float propellantBurnKg = 0f;
            Vector3 netForceLocal = hasPropellant
                ? ComputeShipLocalThrustForces(moveInput, localVel, boostHeld, brakeHeld, pilotUnconscious, dt, ref propellantBurnKg)
                : Vector3.zero;

            Vector3 netTorqueLocal = hasPropellant
                ? ComputeShipLocalControlTorques(rotInput, localOmega, brakeHeld, pilotUnconscious, dt, ref propellantBurnKg)
                : Vector3.zero;

            ConsumePropellantAndUpdateInertia(propellantBurnKg);

            LastNetThrustLocalN = netForceLocal;
            _rb.AddRelativeForce(netForceLocal, ForceMode.Force);
            _rb.AddRelativeTorque(netTorqueLocal, ForceMode.Force);

            bool wasUnconscious = pilotUnconscious;
            SolveAngularAccelerationAndSeatGs(netForceLocal, netTorqueLocal, localOmega, dt);
            if (!wasUnconscious && _gForceSolver != null && _gForceSolver.IsPilotUnconscious)
            {
                FlightAssistEnabled = true;
            }
        }

        /// <summary>Configures the Unity 6 Rigidbody for zero hidden damping and explicit inertial control.</summary>
        private void ConfigureNewtonianRigidbody()
        {
            _rb.useGravity = false;
            _rb.linearDamping = 0f;
            _rb.angularDamping = 0f;
            _rb.automaticCenterOfMass = false;
            _rb.automaticInertiaTensor = false;
            _rb.centerOfMass = Vector3.zero;
            _rb.inertiaTensorRotation = Quaternion.identity;
        }

        /// <summary>Creates InputSystem composite bindings for 6-DOF translation, rotation, boost, brake, and assist.</summary>
        private void BindFlightInputActions()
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

            _rollAction = new InputAction("Roll", InputActionType.Value);
            _rollAction.AddCompositeBinding("1DAxis")
                .With("Positive", "<Keyboard>/q")
                .With("Negative", "<Keyboard>/e");

            // Unity left-handed (+Z forward): -X rotation pitches nose UP, +Y rotation yaws RIGHT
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
            _freeLookGunAimAction = new InputAction("FreeLookGunAim", InputActionType.Button, "<Keyboard>/c");
            _flipRetroAction = new InputAction("FlipRetrograde", InputActionType.Button, "<Keyboard>/n");
            _injectJuiceAction = new InputAction("InjectJuice", InputActionType.Button, "<Keyboard>/j");
        }

        /// <summary>Enables or disables all flight InputActions symmetrically on component lifecycle changes.</summary>
        private void SetFlightInputsEnabled(bool enable)
        {
            if (enable)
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
                _freeLookGunAimAction.Enable();
                _flipRetroAction.Enable();
                _injectJuiceAction.Enable();
            }
            else
            {
                _throttleAction.Disable();
                _strafeXAction.Disable();
                _strafeYAction.Disable();
                _rollAction.Disable();
                _pitchKeyAction.Disable();
                _yawKeyAction.Disable();
                _boostAction.Disable();
                _brakeAction.Disable();
                _toggleAssistAction.Disable();
                _freeLookGunAimAction.Disable();
                _flipRetroAction.Disable();
                _injectJuiceAction.Disable();
            }
        }

        /// <summary>Disposes native InputAction allocations when the ship GameObject is destroyed.</summary>
        private void DisposeFlightInputActions()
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
            _freeLookGunAimAction?.Dispose();
            _flipRetroAction?.Dispose();
            _injectJuiceAction?.Dispose();
        }

        /// <summary>Toggles Flight Assist velocity/rotation damping on Z key press (locked during G-LOC).</summary>
        private void HandleToggleFlightAssist(InputAction.CallbackContext ctx)
        {
            if (_gForceSolver != null && _gForceSolver.IsPilotUnconscious) return;
            FlightAssistEnabled = !FlightAssistEnabled;
        }

        /// <summary>Injects one dose of crash-couch Juice cocktail on J key press.</summary>
        private void HandleInjectJuice(InputAction.CallbackContext ctx)
        {
            _gForceSolver?.TryInjectJuice();
        }

        /// <summary>Samples 6-DOF keyboard and focused mouse-look rates from the New Input System.</summary>
        private void ReadFlightControlInputs(
            out Vector3 moveInput,
            out Vector3 rotInput,
            out bool boostHeld,
            out bool brakeHeld)
        {
            float throttle = _throttleAction.ReadValue<float>();
            float strafeX = _strafeXAction.ReadValue<float>();
            float strafeY = _strafeYAction.ReadValue<float>();
            float rollInput = _rollAction.ReadValue<float>();
            float pitchInput = _pitchKeyAction.ReadValue<float>();
            float yawInput = _yawKeyAction.ReadValue<float>();

            boostHeld = _boostAction.IsPressed();
            brakeHeld = _brakeAction.IsPressed();

            if (Application.isFocused && Mouse.current != null && !enableWarThunderMouseAim &&
                (Mouse.current.rightButton.isPressed || Cursor.lockState == CursorLockMode.Locked))
            {
                Vector2 mouseDelta = Mouse.current.delta.ReadValue();
                pitchInput = Mathf.Clamp(pitchInput - mouseDelta.y * fallbackMouseSensitivity, -1f, 1f);
                yawInput = Mathf.Clamp(yawInput + mouseDelta.x * fallbackMouseSensitivity, -1f, 1f);
            }

            moveInput = new Vector3(strafeX, strafeY, throttle);
            rotInput = new Vector3(pitchInput, yawInput, rollInput);
        }

        /// <summary>
        /// Computes ship-local pitch/yaw steering commands toward the active camera Mouse-Aim cursor ray,
        /// leaving linear momentum purely Newtonian (zero linear drag).
        /// </summary>
        private Vector2 ComputeWarThunderMouseAimCommand(Vector3 localOmega)
        {
            Vector3 desiredWorldDir;
            if (_flipRetroAction != null && _flipRetroAction.IsPressed() && _rb.linearVelocity.sqrMagnitude > 2.25f)
            {
                desiredWorldDir = -_rb.linearVelocity.normalized;
            }
            else if (IsFreeLookGunAimHeld)
            {
                // Hold the pre-C ship forward heading steady while camera free-tracks and guns follow cursor
                if (!_lockedMouseAimDirWorld.HasValue)
                {
                    _lockedMouseAimDirWorld = transform.forward;
                }
                desiredWorldDir = _lockedMouseAimDirWorld.Value;
            }
            else
            {
                _lockedMouseAimDirWorld = null;
                if (flightCamera == null || Mouse.current == null || !Application.isFocused)
                {
                    return Vector2.zero;
                }
                Vector2 cursorPos = Mouse.current.position.ReadValue();
                desiredWorldDir = flightCamera.ScreenPointToRay(cursorPos).direction;
            }

            Vector3 desiredLocalDir = transform.InverseTransformDirection(desiredWorldDir).normalized;

            // Unity left-handed (+Z forward): -Y aims pitch up (-X torque), +X aims yaw right (+Y torque)
            float errPitch = -desiredLocalDir.y;
            float errYaw = desiredLocalDir.x;

            if (desiredLocalDir.z < 0f)
            {
                Vector2 planar = new Vector2(errPitch, errYaw);
                if (planar.sqrMagnitude > 1e-4f)
                {
                    planar.Normalize();
                    errPitch = planar.x;
                    errYaw = planar.y;
                }
                else
                {
                    errYaw = 1f;
                }
            }

            return new Vector2(
                Mathf.Clamp(errPitch * mouseAimGain - localOmega.x * mouseAimDamping, -1f, 1f),
                Mathf.Clamp(errYaw * mouseAimGain - localOmega.y * mouseAimDamping, -1f, 1f));
        }

        /// <summary>Computes main drive thrust, 6-axis RCS translation, Flight Assist counter-thrust, and linear fuel burn.</summary>
        private Vector3 ComputeShipLocalThrustForces(
            Vector3 moveInput,
            Vector3 localVelocity,
            bool boostHeld,
            bool brakeHeld,
            bool pilotUnconscious,
            float dt,
            ref float propellantBurnKg)
        {
            Vector3 netForceLocal = Vector3.zero;
            if (!pilotUnconscious)
            {
                float throttle = moveInput.z;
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

                netForceLocal.x += Mathf.Clamp(moveInput.x, -1f, 1f) * shipConfig.rcsLinearThrustN;
                netForceLocal.y += Mathf.Clamp(moveInput.y, -1f, 1f) * shipConfig.rcsLinearThrustN;
            }

            if (FlightAssistEnabled || (!pilotUnconscious && brakeHeld))
            {
                Vector3 assistInput = !pilotUnconscious && boostHeld ? new Vector3(moveInput.x, moveInput.y, 1f) : moveInput;
                Vector3 assistForce = FlightAssistSystem.ComputeLinearCounterThrust(
                    shipConfig,
                    localVelocity,
                    TotalMassKg,
                    assistInput,
                    !pilotUnconscious && brakeHeld);

                if (pilotUnconscious)
                {
                    float safeMaxForceN = Mathf.Min(
                        shipConfig.rcsLinearThrustN * UnconsciousRcsCapMultiplier,
                        shipConfig.pilotSustainedSafeG * PilotSeatSafeForceFactor * TotalMassKg * GForceSolver.StandardGravityMps2);
                    if (assistForce.magnitude > safeMaxForceN && assistForce.sqrMagnitude > 1e-4f)
                    {
                        assistForce = assistForce.normalized * safeMaxForceN;
                    }
                }

                netForceLocal += assistForce;
            }

            float lateralRcsSqr = netForceLocal.x * netForceLocal.x + netForceLocal.y * netForceLocal.y;
            if (lateralRcsSqr > 10000f)
            {
                float lateralRcsMag = Mathf.Sqrt(lateralRcsSqr);
                propellantBurnKg += shipConfig.rcsBurnRateKgPerSec
                    * Mathf.Clamp01(lateralRcsMag / Mathf.Max(1f, shipConfig.rcsLinearThrustN))
                    * dt;
            }

            return netForceLocal;
        }

        /// <summary>Computes ship-local RCS pitch/yaw/roll torque, Mouse-Aim steering, Assist damping, and fuel burn.</summary>
        private Vector3 ComputeShipLocalControlTorques(
            Vector3 rotInput,
            Vector3 localOmega,
            bool brakeHeld,
            bool pilotUnconscious,
            float dt,
            ref float propellantBurnKg)
        {
            Vector3 maxTorque = shipConfig.rcsRotationalTorqueNm;
            Vector3 netTorqueLocal = Vector3.zero;
            bool usingMouseAim = false;

            if (!pilotUnconscious)
            {
                bool manualPitchYawOverride = Mathf.Abs(rotInput.x) >= 0.05f || Mathf.Abs(rotInput.y) >= 0.05f;
                usingMouseAim = enableWarThunderMouseAim && !manualPitchYawOverride;

                float pitchCmd = Mathf.Clamp(rotInput.x, -1f, 1f);
                float yawCmd = Mathf.Clamp(rotInput.y, -1f, 1f);
                if (usingMouseAim)
                {
                    Vector2 aimCmd = ComputeWarThunderMouseAimCommand(localOmega);
                    pitchCmd = aimCmd.x;
                    yawCmd = aimCmd.y;
                }

                netTorqueLocal = new Vector3(
                    pitchCmd * maxTorque.x,
                    yawCmd * maxTorque.y,
                    Mathf.Clamp(rotInput.z, -1f, 1f) * maxTorque.z);
            }

            if (FlightAssistEnabled || (!pilotUnconscious && brakeHeld))
            {
                Vector3 assistMaskInput = usingMouseAim ? new Vector3(1f, 1f, rotInput.z) : rotInput;
                Vector3 dampTorque = FlightAssistSystem.ComputeAngularCounterTorque(
                    shipConfig,
                    localOmega,
                    _rb.inertiaTensor,
                    assistMaskInput,
                    !pilotUnconscious && brakeHeld);
                if (pilotUnconscious)
                {
                    dampTorque *= UnconsciousTorqueDampingScale;
                }
                netTorqueLocal += dampTorque;
            }

            float torqueNorm =
                Mathf.Abs(netTorqueLocal.x) / Mathf.Max(1f, maxTorque.x) +
                Mathf.Abs(netTorqueLocal.y) / Mathf.Max(1f, maxTorque.y) +
                Mathf.Abs(netTorqueLocal.z) / Mathf.Max(1f, maxTorque.z);

            if (torqueNorm > 0.02f)
            {
                propellantBurnKg += shipConfig.rcsBurnRateKgPerSec * 0.35f * Mathf.Min(1.5f, torqueNorm) * dt;
            }

            return netTorqueLocal;
        }

        /// <summary>Deducts burned propellant mass and updates Rigidbody mass and diagonal inertia tensor.</summary>
        private void ConsumePropellantAndUpdateInertia(float propellantBurnKg)
        {
            if (propellantBurnKg <= 0f) return;
            RemainingPropellantKg = Mathf.Max(0f, RemainingPropellantKg - propellantBurnKg);
            UpdateMassAndInertiaTensor();
        }

        /// <summary>Recomputes Rigidbody mass m(t) and scaled diagonal inertia tensor relative to CoM.</summary>
        private void UpdateMassAndInertiaTensor()
        {
            float dry = Mathf.Max(1f, shipConfig.dryMassKg);
            float total = dry + RemainingPropellantKg;
            float massRatio = total / dry;

            _rb.mass = total;
            _rb.centerOfMass = Vector3.zero;
            _rb.inertiaTensorRotation = Quaternion.identity;
            _rb.inertiaTensor = Vector3.Max(Vector3.one * 100f, shipConfig.baseInertiaTensor * massRatio);
        }

        /// <summary>Computes Euler rigid-body angular acceleration alpha and evaluates PilotSeat G-loads & G-LOC.</summary>
        private void SolveAngularAccelerationAndSeatGs(
            Vector3 netForceLocal,
            Vector3 netTorqueLocal,
            Vector3 localOmega,
            float dt)
        {
            Vector3 inertia = _rb.inertiaTensor;
            Vector3 gyroscopicTorque = Vector3.Cross(localOmega, Vector3.Scale(inertia, localOmega));
            Vector3 effectiveTorque = netTorqueLocal - gyroscopicTorque;

            Vector3 alphaLocal = new Vector3(
                effectiveTorque.x / Mathf.Max(1f, inertia.x),
                effectiveTorque.y / Mathf.Max(1f, inertia.y),
                effectiveTorque.z / Mathf.Max(1f, inertia.z));

            _gForceSolver.EvaluatePilotSeatGLoad(
                netForceLocal,
                TotalMassKg,
                alphaLocal,
                localOmega,
                _rb.centerOfMass,
                shipConfig.pilotSeatLocalOffset,
                shipConfig.pilotSustainedSafeG,
                shipConfig.pilotCriticalG,
                shipConfig.pilotGLocThresholdG,
                shipConfig.gLocRecoverySeconds,
                dt);
        }
    }
}
