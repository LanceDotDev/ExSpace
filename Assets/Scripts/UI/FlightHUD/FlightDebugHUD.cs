// (a) Does: Renders flight speed, propellant, Flight Assist, PilotSeat G-loads, and FloatingOrigin HUD telemetry.
// (b) Reads: ShipFlightController, GForceSolver, FloatingOrigin, and optional TurretController state.
// (c) Modifies: Assigned TextMeshPro TMP_Text component at a throttled 20 Hz UI cadence.

using System.Text;
using TMPro;
using UnityEngine;
using OrbitalSim.Core.FloatingOrigin;
using OrbitalSim.GameAI.WeaponsTracking;
using OrbitalSim.Physics.FlightAndMomentum;
using OrbitalSim.Physics.GForces;
using OrbitalSim.ShipSystems.SensorsAndEW;

namespace OrbitalSim.UI.FlightHUD
{
    /// <summary>
    /// Presentation-layer HUD reading simulation state in LateUpdate without driving physics.
    /// Throttles TextMeshPro text updates (~20 Hz) to avoid unnecessary canvas mesh rebuilds.
    /// </summary>
    public sealed class FlightDebugHUD : MonoBehaviour
    {
        [Header("Scene References")]
        [SerializeField] private ShipFlightController shipController;
        [SerializeField] private GForceSolver gForceSolver;
        [SerializeField] private FloatingOrigin floatingOrigin;
        [SerializeField] private TurretController dorsalTurret;
        [SerializeField] private RadarMinimapTracker radarTracker;

        [Header("UI Output (TextMeshPro)")]
        [SerializeField] private TMP_Text telemetryText;

        [Header("Refresh Rate")]
        [SerializeField] [Range(0.02f, 0.25f)] private float refreshIntervalSec = 0.05f;

        private readonly StringBuilder _sb = new StringBuilder(512);
        private float _refreshTimerSec;

        private void Awake()
        {
            if (telemetryText == null)
            {
                telemetryText = GetComponentInChildren<TMP_Text>();
            }
            _refreshTimerSec = 0f;
        }

        private void OnEnable()
        {
            _refreshTimerSec = 0f;
        }

        private void LateUpdate()
        {
            if (telemetryText == null || shipController == null || gForceSolver == null) return;

            _refreshTimerSec -= Time.unscaledDeltaTime;
            if (_refreshTimerSec > 0f) return;

            _refreshTimerSec = refreshIntervalSec;
            RefreshTelemetryDisplay();
        }

        /// <summary>Formats all telemetry sections into a reusable StringBuilder and pushes to TextMeshPro.</summary>
        private void RefreshTelemetryDisplay()
        {
            _sb.Clear();
            _sb.AppendLine("<b>AEGIS ORBITAL — LEVEL 1 SANDBOX</b>");

            AppendFlightMetrics();
            AppendGForceMetrics();
            AppendOrbitalAndTargetMetrics();

            telemetryText.text = _sb.ToString();
        }

        /// <summary>Appends speed, propellant mass, total mass m(t), and Flight Assist coupling status.</summary>
        private void AppendFlightMetrics()
        {
            _sb.Append("Speed:           ").Append(shipController.CurrentSpeedMps.ToString("F1")).AppendLine(" m/s");
            _sb.Append("Propellant:      ").Append(shipController.RemainingPropellantKg.ToString("F0")).AppendLine(" kg");
            _sb.Append("Total Mass:      ").Append(shipController.TotalMassKg.ToString("F0")).AppendLine(" kg");
            _sb.Append("Flight Assist:   ").AppendLine(
                shipController.FlightAssistEnabled
                    ? "<color=#34D399>ON (Coupled)</color>"
                    : "<color=#FBBF24>OFF (Newtonian)</color>");
        }

        /// <summary>Appends linear, rotational, total, and peak PilotSeat G-load telemetry.</summary>
        private void AppendGForceMetrics()
        {
            _sb.AppendLine("<b>Pilot Seat G-Load</b>");
            _sb.Append("  Linear Gs:     ").Append(gForceSolver.LinearGs.ToString("F2")).Append(" G  (")
               .Append(gForceSolver.LinearGVector.z.ToString("+0.00;-0.00")).AppendLine(" axial)");
            _sb.Append("  Rotational Gs: ").Append(gForceSolver.RotationalGs.ToString("F2")).Append(" G  (x:")
               .Append(gForceSolver.RotationalGVector.x.ToString("+0.00;-0.00")).Append(" y:")
               .Append(gForceSolver.RotationalGVector.y.ToString("+0.00;-0.00")).AppendLine(")");
            _sb.Append("  Total Felt Gs: <b>").Append(gForceSolver.TotalFeltGs.ToString("F2")).Append(" G</b>  (Peak: ")
               .Append(gForceSolver.PeakFeltGs.ToString("F2")).AppendLine(" G)");
        }

        /// <summary>Appends 64-bit FloatingOrigin coordinates, shift counter, and active dorsal turret targets.</summary>
        private void AppendOrbitalAndTargetMetrics()
        {
            if (floatingOrigin != null)
            {
                DoubleVector3 pos = floatingOrigin.TrueOrbitalPosition;
                _sb.Append("Orbital Pos:     ").Append(pos.ToString()).AppendLine(" m");
                _sb.Append("Origin Shifts:   ").Append(floatingOrigin.ShiftCount);
            }

            if (radarTracker != null)
            {
                _sb.AppendLine();
                _sb.Append("Radar Contacts:  ").Append(radarTracker.ActiveEnemyCount).Append(" Enemies · ")
                   .Append(radarTracker.ActiveCollectibleCount).Append(" Pods");
            }
            else if (dorsalTurret != null)
            {
                _sb.AppendLine();
                _sb.Append("Targets Active:  ").Append(dorsalTurret.ActiveTargetCount);
            }
        }
    }
}
