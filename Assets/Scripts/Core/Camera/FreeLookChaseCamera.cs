// (a) Does: Drives smooth chase camera follow and C-held Free-Look camera tracking around the player ship.
// (b) Reads: ShipFlightController transform/IsFreeLookGunAimHeld and InputSystem Mouse.current screen position.
// (c) Modifies: Camera world position and orientation cleanly inside LateUpdate.

using UnityEngine;
using UnityEngine.InputSystem;
using OrbitalSim.Physics.FlightAndMomentum;

namespace OrbitalSim.Core.Camera
{
    /// <summary>
    /// Unity 6 chase camera that follows ship attitude by default and smoothly orbits into
    /// War Thunder-style Free Tracking while holding C so the player can aim turrets anywhere.
    /// </summary>
    public sealed class FreeLookChaseCamera : MonoBehaviour
    {
        [Header("Target")]
        [SerializeField] private ShipFlightController shipFlight;
        [SerializeField] private Vector3 chaseOffsetLocal = new Vector3(0f, 5.4f, -20.5f);
        [SerializeField] private Vector3 chaseLookAheadLocal = new Vector3(0f, 0.9f, 28f);

        [Header("Free-Look Tracking (Hold C)")]
        [SerializeField] private float freeLookDistance = 21.5f;
        [SerializeField] private float freeLookHeight = 4.4f;
        [SerializeField] private float maxYawDeg = 135f;
        [SerializeField] private float maxPitchDeg = 55f;
        [SerializeField] private float positionDamping = 9.5f;
        [SerializeField] private float lookDamping = 12f;

        private Vector3 _smoothedLookPoint;
        private float _freeAzimuthRad;
        private float _freePitchRad;

        private void Awake()
        {
            if (shipFlight != null)
            {
                _smoothedLookPoint = shipFlight.transform.TransformPoint(chaseLookAheadLocal);
            }
        }

        private void LateUpdate()
        {
            if (shipFlight == null) return;

            Transform ship = shipFlight.transform;
            float dt = Time.deltaTime;
            bool freeLookHeld = shipFlight.IsFreeLookGunAimHeld;

            float targetAz = 0f;
            float targetPitch = 0.14f;
            if (freeLookHeld && Mouse.current != null && Application.isFocused && Screen.width > 0 && Screen.height > 0)
            {
                Vector2 mousePos = Mouse.current.position.ReadValue();
                float nx = Mathf.Clamp((mousePos.x / Screen.width) * 2f - 1f, -1f, 1f);
                float ny = Mathf.Clamp((mousePos.y / Screen.height) * 2f - 1f, -1f, 1f);
                targetAz = nx * maxYawDeg * Mathf.Deg2Rad;
                targetPitch = Mathf.Clamp(0.14f + ny * maxPitchDeg * Mathf.Deg2Rad, -0.72f, 1.02f);
            }

            float freeLookBlend = 1f - Mathf.Exp(-9f * dt);
            _freeAzimuthRad = Mathf.Lerp(_freeAzimuthRad, targetAz, freeLookBlend);
            _freePitchRad = Mathf.Lerp(_freePitchRad, targetPitch, freeLookBlend);

            bool blendFreeLook = freeLookHeld || Mathf.Abs(_freeAzimuthRad) > 0.015f || Mathf.Abs(_freePitchRad - 0.14f) > 0.015f;
            Vector3 desiredPos;
            Vector3 desiredLook;

            if (blendFreeLook)
            {
                float cosP = Mathf.Cos(_freePitchRad);
                Vector3 localLookDir = new Vector3(
                    Mathf.Sin(_freeAzimuthRad) * cosP,
                    Mathf.Sin(_freePitchRad),
                    Mathf.Cos(_freeAzimuthRad) * cosP);
                Vector3 worldLookDir = ship.TransformDirection(localLookDir).normalized;
                desiredPos = ship.position - worldLookDir * freeLookDistance + ship.up * freeLookHeight;
                desiredLook = ship.position + worldLookDir * 45f;
            }
            else
            {
                desiredPos = ship.TransformPoint(chaseOffsetLocal);
                desiredLook = ship.TransformPoint(chaseLookAheadLocal);
            }

            transform.position = Vector3.Lerp(transform.position, desiredPos, 1f - Mathf.Exp(-positionDamping * dt));
            _smoothedLookPoint = Vector3.Lerp(_smoothedLookPoint, desiredLook, 1f - Mathf.Exp(-lookDamping * dt));
            transform.LookAt(_smoothedLookPoint, ship.up);
        }
    }
}
