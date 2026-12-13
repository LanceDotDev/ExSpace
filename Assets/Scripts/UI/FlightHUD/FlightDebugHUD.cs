// (a) Does: Renders flight speed, propellant, Flight Assist, PilotSeat G-loads, and FloatingOrigin HUD telemetry.
// (b) Reads: ShipFlightController, GForceSolver, and FloatingOrigin simulation state in LateUpdate.
// (c) Modifies: Assigned TextMeshPro TMP_Text component text without influencing physics simulation.

using System.Text;
using TMPro;
using UnityEngine;
using OrbitalSim.Core.FloatingOrigin;
using OrbitalSim.Physics.FlightAndMomentum;
using OrbitalSim.Physics.GForces;

namespace OrbitalSim.UI.FlightHUD
{
    /// <summary>
    /// Presentation-layer HUD reading simulation state in LateUpdate without driving physics.
    /// Displays speed, remaining propellant, Flight Assist status, linear/rotational/total PilotSeat Gs,
    /// and optional 64-bit FloatingOrigin telemetry.
    /// </summary>
    public sealed class FlightDebugHUD : MonoBehaviour
    {
        [Header("Scene References")]
        [SerializeField] private ShipFlightController shipController;
        [SerializeField] private GForceSolver gForceSolver;
        [SerializeField] private FloatingOrigin floatingOrigin;

        [Header("UI Output (TextMeshPro)")]
        [SerializeField] private TMP_Text telemetryText;

        private readonly StringBuilder _sb = new StringBuilder(384);

        private void Awake()
        {
            if (telemetryText == null)
            {
                telemetryText = GetComponentInChildren<TMP_Text>();
            }
        }

        private void LateUpdate()
        {
            if (telemetryText == null || shipController == null || gForceSolver == null) return;

            _sb.Clear();
            _sb.AppendLine("<b>AEGIS ORBITAL — LEVEL 1 SANDBOX</b>");
            _sb.Append("Speed:           ").Append(shipController.CurrentSpeedMps.ToString("F1")).AppendLine(" m/s");
            _sb.Append("Propellant:      ").Append(shipController.RemainingPropellantKg.ToString("F0")).AppendLine(" kg");
            _sb.Append("Total Mass:      ").Append(shipController.TotalMassKg.ToString("F0")).AppendLine(" kg");
            _sb.Append("Flight Assist:   ").AppendLine(shipController.FlightAssistEnabled ? "<color=#34D399>ON (Coupled)</color>" : "<color=#FBBF24>OFF (Newtonian)</color>");
            _sb.AppendLine("<b>Pilot Seat G-Load</b>");
            _sb.Append("  Linear Gs:     ").Append(gForceSolver.LinearGs.ToString("F2")).Append(" G  (")
               .Append(gForceSolver.LinearGVector.z.ToString("+0.00;-0.00")).AppendLine(" axial)");
            _sb.Append("  Rotational Gs: ").Append(gForceSolver.RotationalGs.ToString("F2")).Append(" G  (x:")
               .Append(gForceSolver.RotationalGVector.x.ToString("+0.00;-0.00")).Append(" y:")
               .Append(gForceSolver.RotationalGVector.y.ToString("+0.00;-0.00")).AppendLine(")");
            _sb.Append("  Total Felt Gs: <b>").Append(gForceSolver.TotalFeltGs.ToString("F2")).Append(" G</b>  (Peak: ")
               .Append(gForceSolver.PeakFeltGs.ToString("F2")).AppendLine(" G)");

            if (floatingOrigin != null)
            {
                DoubleVector3 pos = floatingOrigin.TrueOrbitalPosition;
                _sb.Append("Orbital Pos:     ").Append(pos.ToString()).AppendLine(" m");
                _sb.Append("Origin Shifts:   ").Append(floatingOrigin.ShiftCount);
            }

            telemetryText.text = _sb.ToString();
        }
    }
}
