// (a) Does: Locks the ship's Prograde momentum/inertia icon onto viewport edges (EVE-style) and projects lead pips.
// (b) Reads: Ship Rigidbody.linearVelocity, TurretController CurrentLeadPointWorld, and active Camera.
// (c) Modifies: Prograde HUD marker RectTransform, edge arrow rotation, and optional Lead Pip RectTransform.

using UnityEngine;
using OrbitalSim.GameAI.WeaponsTracking;

namespace OrbitalSim.UI.FlightHUD
{
    /// <summary>
    /// Projects the ship's Newtonian velocity vector (momentum heading) onto the HUD and clamps it
    /// to screen edges when off-screen or behind the camera, matching EVE Online tactical brackets.
    /// </summary>
    public sealed class EdgeClampedMomentumHUD : MonoBehaviour
    {
        [Header("Simulation References")]
        [SerializeField] private Rigidbody shipRigidbody;
        [SerializeField] private TurretController dorsalTurret;
        [SerializeField] private Camera activeCamera;

        [Header("HUD Marker Elements")]
        [SerializeField] private RectTransform progradeMarker;
        [SerializeField] private RectTransform progradeEdgeArrow;
        [SerializeField] private RectTransform ballisticLeadPip;

        [Header("Clamping Settings")]
        [SerializeField] private float minSpeedThresholdMps = 0.5f;
        [SerializeField] private float edgeMarginPx = 36f;

        private void Awake()
        {
            if (activeCamera == null)
            {
                activeCamera = Camera.main;
            }
        }

        private void LateUpdate()
        {
            if (activeCamera == null) return;

            UpdateEdgeClampedMomentumMarker();
            UpdateBallisticLeadPip();
        }

        /// <summary>
        /// Projects the velocity direction onto screen space and clamps to the viewport border rectangle
        /// whenever the momentum vector falls outside the frustum or behind the camera.
        /// </summary>
        private void UpdateEdgeClampedMomentumMarker()
        {
            if (progradeMarker == null || shipRigidbody == null) return;

            Vector3 velocity = shipRigidbody.linearVelocity;
            if (velocity.sqrMagnitude < minSpeedThresholdMps * minSpeedThresholdMps)
            {
                progradeMarker.gameObject.SetActive(false);
                return;
            }

            progradeMarker.gameObject.SetActive(true);
            Vector3 worldPoint = activeCamera.transform.position + velocity.normalized * 150f;
            Vector3 screenPt = activeCamera.WorldToScreenPoint(worldPoint);

            bool behind = screenPt.z < 0f;
            if (behind)
            {
                // Invert XY when behind camera so arrow points toward true turn direction
                screenPt.x = Screen.width - screenPt.x;
                screenPt.y = Screen.height - screenPt.y;
            }

            float halfW = Screen.width * 0.5f;
            float halfH = Screen.height * 0.5f;
            float safeHalfW = Mathf.Max(24f, halfW - edgeMarginPx);
            float safeHalfH = Mathf.Max(24f, halfH - edgeMarginPx);

            float dx = screenPt.x - halfW;
            float dy = screenPt.y - halfH;
            bool outOfBounds = behind || Mathf.Abs(dx) > safeHalfW || Mathf.Abs(dy) > safeHalfH;

            if (!outOfBounds)
            {
                progradeMarker.position = new Vector3(screenPt.x, screenPt.y, 0f);
                if (progradeEdgeArrow != null) progradeEdgeArrow.gameObject.SetActive(false);
                return;
            }

            float scaleX = Mathf.Abs(dx) > 1e-4f ? safeHalfW / Mathf.Abs(dx) : float.MaxValue;
            float scaleY = Mathf.Abs(dy) > 1e-4f ? safeHalfH / Mathf.Abs(dy) : float.MaxValue;
            float scale = Mathf.Min(scaleX, scaleY);

            float clampedX = Mathf.Clamp(halfW + dx * scale, edgeMarginPx, Screen.width - edgeMarginPx);
            float clampedY = Mathf.Clamp(halfH + dy * scale, edgeMarginPx, Screen.height - edgeMarginPx);
            progradeMarker.position = new Vector3(clampedX, clampedY, 0f);

            if (progradeEdgeArrow != null)
            {
                progradeEdgeArrow.gameObject.SetActive(true);
                float angleDeg = Mathf.Atan2(dy, dx) * Mathf.Rad2Deg - 90f;
                progradeEdgeArrow.localRotation = Quaternion.Euler(0f, 0f, angleDeg);
            }
        }

        /// <summary>Projects the locked moving target's quadratic intercept Lead Pip onto the HUD.</summary>
        private void UpdateBallisticLeadPip()
        {
            if (ballisticLeadPip == null || dorsalTurret == null) return;

            if (dorsalTurret.CurrentTarget == null || dorsalTurret.CurrentTarget.IsDestroyed)
            {
                ballisticLeadPip.gameObject.SetActive(false);
                return;
            }

            Vector3 screenPt = activeCamera.WorldToScreenPoint(dorsalTurret.CurrentLeadPointWorld);
            bool visible = screenPt.z > 0f
                && screenPt.x >= 0f && screenPt.x <= Screen.width
                && screenPt.y >= 0f && screenPt.y <= Screen.height;

            ballisticLeadPip.gameObject.SetActive(visible);
            if (visible)
            {
                ballisticLeadPip.position = new Vector3(screenPt.x, screenPt.y, 0f);
            }
        }
    }
}
