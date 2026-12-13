import {
  DoubleVector3,
  Quat,
  Vec3,
  clamp,
  inverseRotateVec3ByQuat,
  lengthVec3,
  subVec3,
} from './mathTypes';

export interface EdgeClampedScreenPoint {
  x: number;
  y: number;
  edgeClamped: boolean;
  behindCamera: boolean;
  edgeAngleRad: number;
}

/**
 * Projects a world-space unit direction vector onto screen pixel coordinates,
 * clamping to a safe viewport border rectangle (EVE Online style) whenever the direction
 * lies outside the camera frustum or behind the camera.
 */
export function projectDirectionEdgeClamped(
  worldDir: Vec3,
  cameraQuat: Quat,
  fovDeg: number,
  viewWidth: number,
  viewHeight: number,
  marginPx = 30
): EdgeClampedScreenPoint {
  const halfW = viewWidth * 0.5;
  const halfH = viewHeight * 0.5;
  const safeHalfW = Math.max(24, halfW - marginPx);
  const safeHalfH = Math.max(24, halfH - marginPx);

  // Rotate world direction into camera local space (-Z forward, +X right, +Y up)
  const camDir = inverseRotateVec3ByQuat(worldDir, cameraQuat);
  const tanHalfFovY = Math.tan((fovDeg * Math.PI) / 360);
  const aspect = Math.max(0.1, viewWidth / Math.max(1, viewHeight));

  const behindCamera = camDir.z >= -0.02;

  let offsetX: number;
  let offsetY: number;

  if (!behindCamera) {
    const forwardDist = -camDir.z;
    const ndcX = camDir.x / (forwardDist * tanHalfFovY * aspect);
    const ndcY = camDir.y / (forwardDist * tanHalfFovY);
    offsetX = ndcX * halfW;
    offsetY = -ndcY * halfH;
  } else {
    // Direction is at >= 90 deg from camera forward: project onto view plane and push to border
    const planeLen = Math.hypot(camDir.x, camDir.y);
    if (planeLen < 1e-4) {
      offsetX = 0;
      offsetY = safeHalfH * 2;
    } else {
      const push = Math.max(safeHalfW, safeHalfH) * 2.5;
      offsetX = (camDir.x / planeLen) * push;
      offsetY = (-camDir.y / planeLen) * push;
    }
  }

  const outOfBounds =
    behindCamera ||
    Math.abs(offsetX) > safeHalfW ||
    Math.abs(offsetY) > safeHalfH;

  if (!outOfBounds) {
    return {
      x: halfW + offsetX,
      y: halfH + offsetY,
      edgeClamped: false,
      behindCamera: false,
      edgeAngleRad: 0,
    };
  }

  // Intersect ray from screen center (0,0) toward (offsetX, offsetY) with safe border box
  const scaleX = Math.abs(offsetX) > 1e-5 ? safeHalfW / Math.abs(offsetX) : Infinity;
  const scaleY = Math.abs(offsetY) > 1e-5 ? safeHalfH / Math.abs(offsetY) : Infinity;
  const scale = Math.min(scaleX, scaleY);

  const clampedX = halfW + offsetX * scale;
  const clampedY = halfH + offsetY * scale;

  return {
    x: clamp(clampedX, marginPx, viewWidth - marginPx),
    y: clamp(clampedY, marginPx, viewHeight - marginPx),
    edgeClamped: true,
    behindCamera,
    edgeAngleRad: Math.atan2(offsetY, offsetX),
  };
}

export type RadarBlipKind = 'enemy' | 'collectible' | 'gate';

export interface RadarBlip {
  id: string;
  kind: RadarBlipKind;
  /** Normalized radar coordinates in [-1, 1]: +x is starboard, +y is forward (-Z ship-local) */
  nx: number;
  ny: number;
  /** Normalized elevation in [-1, 1] (+ is dorsal/above ship plane) */
  elevation: number;
  distanceM: number;
  outOfRange: boolean;
  locked: boolean;
}

export interface RadarInputEntity {
  id: string;
  kind: RadarBlipKind;
  worldPosition: DoubleVector3;
  locked?: boolean;
}

/**
 * Transforms world entities into ship-relative 2D+elevation radar blips clamped to the scope ring.
 */
export function computeRadarBlips(
  shipTruePos: DoubleVector3,
  shipOrientation: Quat,
  entities: RadarInputEntity[],
  radarRangeMeters = 2500
): RadarBlip[] {
  const safeRange = Math.max(100, radarRangeMeters);
  const blips: RadarBlip[] = [];

  for (const ent of entities) {
    const relWorld = subVec3(ent.worldPosition, shipTruePos);
    const dist = lengthVec3(relWorld);
    const relLocal = inverseRotateVec3ByQuat(relWorld, shipOrientation);

    // Ship-local frame: +X right, +Y dorsal up, -Z forward
    let rx = relLocal.x / safeRange;
    let ry = -relLocal.z / safeRange; // Forward (-Z) points UP (+ry) on minimap
    const planarLen = Math.hypot(rx, ry);
    const outOfRange = dist > safeRange || planarLen > 1;

    if (planarLen > 1) {
      rx /= planarLen;
      ry /= planarLen;
    }

    blips.push({
      id: ent.id,
      kind: ent.kind,
      nx: rx,
      ny: ry,
      elevation: clamp(relLocal.y / (safeRange * 0.45), -1, 1),
      distanceM: dist,
      outOfRange,
      locked: Boolean(ent.locked),
    });
  }

  return blips;
}
