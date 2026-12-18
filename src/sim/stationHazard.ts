import {
  DoubleVector3,
  Quat,
  Vec3,
  inverseRotateVec3ByQuat,
  normalizeQuat,
  rotateVec3ByQuat,
} from './mathTypes';

export type StationPartId =
  | 'core'
  | 'outer-ring'
  | 'mid-hab-ring'
  | 'mid-spoke'
  | 'inner-hab-ring'
  | 'inner-spoke';

export interface RotatingStationConfig {
  id: number;
  name: string;
  /** True 64-bit world center position in orbital meters */
  worldPosition: DoubleVector3;
  /** Fixed tilt orientation quaternion (Euler XYZ = [0.56, 0, -0.22]) */
  orientation: Quat;
  /** Central industrial core cylinder */
  coreRadiusM: number;
  coreMinY: number;
  coreMaxY: number;
  /** Massive outer industrial shipyard ring (hollow band shell) */
  outerRingY: number;
  outerRingMeanRadiusM: number;
  outerRingHalfWidthM: number;
  outerRingHalfHeightM: number;
  outerRingOmegaRadS: number;
  /** Mid rotating habitat torus ring + 6 radial spokes */
  midRingY: number;
  midRingMajorRadiusM: number;
  midRingTubeRadiusM: number;
  midRingOmegaRadS: number;
  midSpokeCount: number;
  midSpokeRadiusM: number;
  /** Inner upper rotating habitat torus ring + 6 radial spokes */
  innerRingY: number;
  innerRingMajorRadiusM: number;
  innerRingTubeRadiusM: number;
  innerRingOmegaRadS: number;
  innerSpokeCount: number;
  innerSpokeRadiusM: number;
  /** Effective structural mass for momentum transfer calculations (kg) */
  massKg: number;
}

export interface StationCollisionHit {
  partId: StationPartId;
  partLabel: string;
  /** Unit outward normal in world space pushing the collider clear of the station */
  normalWorld: Vec3;
  /** Tangential linear velocity of the rotating station surface at contact point (m/s) */
  surfaceVelocityWorld: Vec3;
  /** Penetration overlap depth in meters */
  penetrationM: number;
  /** Approximate contact point in true 64-bit world space */
  contactWorldPos: DoubleVector3;
}

/**
 * Builds a unit quaternion from Euler angles in intrinsic XYZ order
 * matching Three.js's default `Euler(x, y, z, 'XYZ')`.
 */
export function quatFromEulerXYZ(x: number, y: number, z: number): Quat {
  const c1 = Math.cos(x * 0.5);
  const c2 = Math.cos(y * 0.5);
  const c3 = Math.cos(z * 0.5);
  const s1 = Math.sin(x * 0.5);
  const s2 = Math.sin(y * 0.5);
  const s3 = Math.sin(z * 0.5);

  return normalizeQuat({
    x: s1 * c2 * c3 + c1 * s2 * s3,
    y: c1 * s2 * c3 - s1 * c2 * s3,
    z: c1 * c2 * s3 + s1 * s2 * c3,
    w: c1 * c2 * c3 - s1 * s2 * s3,
  });
}

/**
 * Level 1 monumental Tycho-class rotating space station placed to frame the
 * orbital flight corridor prominently from spawn without obstructing any gate center.
 */
export function createLevel1TychoStation(): RotatingStationConfig {
  return {
    id: 101,
    name: 'Tycho Hab Ring',
    worldPosition: { x: 445, y: 12, z: -1050 },
    orientation: quatFromEulerXYZ(0.58, -0.28, -0.18),
    coreRadiusM: 42,
    coreMinY: -112,
    coreMaxY: 132,
    outerRingY: -32,
    outerRingMeanRadiusM: 340,
    outerRingHalfWidthM: 24,
    outerRingHalfHeightM: 44,
    outerRingOmegaRadS: -0.012,
    midRingY: 42,
    midRingMajorRadiusM: 230,
    midRingTubeRadiusM: 22,
    midRingOmegaRadS: 0.095,
    midSpokeCount: 6,
    midSpokeRadiusM: 13,
    innerRingY: 82,
    innerRingMajorRadiusM: 132,
    innerRingTubeRadiusM: 16,
    innerRingOmegaRadS: -0.145,
    innerSpokeCount: 6,
    innerSpokeRadiusM: 10,
    massKg: 4.5e9,
  };
}

/**
 * Returns live spin angles (radians around station local +Y axis) for all 3 ring tiers.
 */
export function getStationSpinAngles(
  station: RotatingStationConfig,
  elapsedSec: number
): { outer: number; mid: number; inner: number } {
  return {
    outer: elapsedSec * station.outerRingOmegaRadS,
    mid: elapsedSec * station.midRingOmegaRadS,
    inner: elapsedSec * station.innerRingOmegaRadS,
  };
}

/**
 * Computes tangential linear velocity `v = omega × r` in station-local space
 * for a rotation around the local `+Y` axis (right-handed: `vx = omega*z, vz = -omega*x`).
 */
function localSpinVelocity(localPos: Vec3, omegaYRadS: number): Vec3 {
  return {
    x: omegaYRadS * localPos.z,
    y: 0,
    z: -omegaYRadS * localPos.x,
  };
}

function considerHit(
  best: StationCollisionHit | null,
  station: RotatingStationConfig,
  partId: StationPartId,
  partLabel: string,
  localNormal: Vec3,
  localContact: Vec3,
  omegaYRadS: number,
  penetrationM: number
): StationCollisionHit {
  if (best && best.penetrationM >= penetrationM) return best;

  const nLen = Math.hypot(localNormal.x, localNormal.y, localNormal.z);
  const unitLocalN: Vec3 =
    nLen > 1e-5
      ? { x: localNormal.x / nLen, y: localNormal.y / nLen, z: localNormal.z / nLen }
      : { x: 0, y: 1, z: 0 };

  const normalWorld = rotateVec3ByQuat(unitLocalN, station.orientation);
  const surfaceLocalVel = localSpinVelocity(localContact, omegaYRadS);
  const surfaceVelocityWorld = rotateVec3ByQuat(surfaceLocalVel, station.orientation);
  const contactOffsetWorld = rotateVec3ByQuat(localContact, station.orientation);

  return {
    partId,
    partLabel,
    normalWorld,
    surfaceVelocityWorld,
    penetrationM,
    contactWorldPos: {
      x: station.worldPosition.x + contactOffsetWorld.x,
      y: station.worldPosition.y + contactOffsetWorld.y,
      z: station.worldPosition.z + contactOffsetWorld.z,
    },
  };
}

/**
 * Checks a radial ring of spokes lying in the horizontal XZ plane at height `ringY`,
 * rotating at `spinAngleRad` around the station's local +Y axis.
 */
function checkRotatingSpokes(
  best: StationCollisionHit | null,
  station: RotatingStationConfig,
  localPos: Vec3,
  colliderRadiusM: number,
  ringY: number,
  spokeStartR: number,
  spokeEndR: number,
  spokeRadiusM: number,
  spokeCount: number,
  spinAngleRad: number,
  omegaRadS: number,
  partId: StationPartId,
  partLabel: string
): StationCollisionHit | null {
  const combinedR = spokeRadiusM + colliderRadiusM;
  const dy = localPos.y - ringY;
  if (Math.abs(dy) > combinedR) return best;

  const rXZ = Math.hypot(localPos.x, localPos.z);
  if (rXZ > spokeEndR + combinedR || rXZ < Math.max(0, spokeStartR - combinedR)) return best;

  // Test angle rotated backwards into the spoke-resting frame around +Y
  // Right-handed +Y rotation maps (x, z) -> (x*cos + z*sin, -x*sin + z*cos).
  // Inverse rotation by -theta maps world-local (x, z) into spoke-local (sx, sz):
  const cosA = Math.cos(-spinAngleRad);
  const sinA = Math.sin(-spinAngleRad);
  const sx = localPos.x * cosA + localPos.z * sinA;
  const sz = -localPos.x * sinA + localPos.z * cosA;

  const cosF = Math.cos(spinAngleRad);
  const sinF = Math.sin(spinAngleRad);

  const step = (Math.PI * 2) / spokeCount;
  for (let i = 0; i < spokeCount; i++) {
    const spokeAng = i * step;
    const dirX = Math.cos(spokeAng);
    const dirZ = Math.sin(spokeAng);
    const proj = sx * dirX + sz * dirZ;
    const t = Math.max(spokeStartR, Math.min(spokeEndR, proj));
    const cx = dirX * t;
    const cz = dirZ * t;

    const dxS = sx - cx;
    const dzS = sz - cz;
    const distSq = dxS * dxS + dy * dy + dzS * dzS;
    if (distSq >= combinedR * combinedR) continue;

    const dist = Math.sqrt(distSq);
    const pen = combinedR - dist;

    // Rotate spoke-local normal & contact point forward back into station-local frame
    const nxL = dxS * cosF + dzS * sinF;
    const nzL = -dxS * sinF + dzS * cosF;
    const cxL = cx * cosF + cz * sinF;
    const czL = -cx * sinF + cz * cosF;

    best = considerHit(
      best,
      station,
      partId,
      partLabel,
      { x: nxL, y: dy, z: nzL },
      { x: cxL, y: ringY, z: czL },
      omegaRadS,
      pen
    );
  }

  return best;
}

/**
 * Checks a torus lying in the XZ plane centered at (0, ringY, 0).
 */
function checkHorizontalTorus(
  best: StationCollisionHit | null,
  station: RotatingStationConfig,
  localPos: Vec3,
  colliderRadiusM: number,
  ringY: number,
  majorRadiusM: number,
  tubeRadiusM: number,
  omegaRadS: number,
  partId: StationPartId,
  partLabel: string
): StationCollisionHit | null {
  const combinedR = tubeRadiusM + colliderRadiusM;
  const dy = localPos.y - ringY;
  if (Math.abs(dy) > combinedR) return best;

  const rXZ = Math.hypot(localPos.x, localPos.z);
  const radialDelta = rXZ - majorRadiusM;
  if (Math.abs(radialDelta) > combinedR) return best;

  const distSq = radialDelta * radialDelta + dy * dy;
  if (distSq >= combinedR * combinedR) return best;

  const dist = Math.sqrt(distSq);
  const ux = rXZ > 1e-4 ? localPos.x / rXZ : 1;
  const uz = rXZ > 1e-4 ? localPos.z / rXZ : 0;

  const localContact: Vec3 = {
    x: ux * majorRadiusM,
    y: ringY,
    z: uz * majorRadiusM,
  };
  const localNormal: Vec3 =
    dist > 1e-4
      ? { x: ux * radialDelta, y: dy, z: uz * radialDelta }
      : { x: ux, y: 0, z: uz };

  return considerHit(
    best,
    station,
    partId,
    partLabel,
    localNormal,
    localContact,
    omegaRadS,
    combinedR - dist
  );
}

/**
 * Evaluates exact collision of a sphere against the rotating Tycho-class station's
 * central core, outer industrial shipyard band, mid/inner rotating Hab rings, and
 * all 12 rotating structural spokes. Fast early-out skips work when far away.
 */
export function checkStationCollision(
  station: RotatingStationConfig,
  worldPos: DoubleVector3,
  colliderRadiusM: number,
  elapsedSec: number
): StationCollisionHit | null {
  const dx = worldPos.x - station.worldPosition.x;
  const dy = worldPos.y - station.worldPosition.y;
  const dz = worldPos.z - station.worldPosition.z;

  // Fast bounding-sphere early-out
  const maxBound = station.outerRingMeanRadiusM + station.outerRingHalfWidthM + colliderRadiusM + 40;
  if (dx * dx + dy * dy + dz * dz > maxBound * maxBound) return null;

  const localPos = inverseRotateVec3ByQuat({ x: dx, y: dy, z: dz }, station.orientation);
  const angles = getStationSpinAngles(station, elapsedSec);

  let best: StationCollisionHit | null = null;

  // 1. Central hub core cylinder
  const coreCombinedR = station.coreRadiusM + colliderRadiusM;
  const rXZ = Math.hypot(localPos.x, localPos.z);
  if (
    rXZ < coreCombinedR &&
    localPos.y > station.coreMinY - colliderRadiusM &&
    localPos.y < station.coreMaxY + colliderRadiusM
  ) {
    const penSide = coreCombinedR - rXZ;
    const penTop = station.coreMaxY + colliderRadiusM - localPos.y;
    const penBot = localPos.y - (station.coreMinY - colliderRadiusM);
    if (penTop < penSide && penTop < penBot) {
      best = considerHit(
        best,
        station,
        'core',
        `${station.name} Core Cap`,
        { x: 0, y: 1, z: 0 },
        { x: localPos.x, y: station.coreMaxY, z: localPos.z },
        0,
        penTop
      );
    } else if (penBot < penSide) {
      best = considerHit(
        best,
        station,
        'core',
        `${station.name} Lower Spindle`,
        { x: 0, y: -1, z: 0 },
        { x: localPos.x, y: station.coreMinY, z: localPos.z },
        0,
        penBot
      );
    } else {
      const ux = rXZ > 1e-4 ? localPos.x / rXZ : 1;
      const uz = rXZ > 1e-4 ? localPos.z / rXZ : 0;
      best = considerHit(
        best,
        station,
        'core',
        `${station.name} Core Hub`,
        { x: ux, y: 0, z: uz },
        { x: ux * station.coreRadiusM, y: localPos.y, z: uz * station.coreRadiusM },
        0,
        penSide
      );
    }
  }

  // 2. Massive outer industrial shipyard band (hollow cylinder wall)
  const outerMinR = station.outerRingMeanRadiusM - station.outerRingHalfWidthM - colliderRadiusM;
  const outerMaxR = station.outerRingMeanRadiusM + station.outerRingHalfWidthM + colliderRadiusM;
  const outerMinY = station.outerRingY - station.outerRingHalfHeightM - colliderRadiusM;
  const outerMaxY = station.outerRingY + station.outerRingHalfHeightM + colliderRadiusM;
  if (rXZ > outerMinR && rXZ < outerMaxR && localPos.y > outerMinY && localPos.y < outerMaxY) {
    const penOuter = outerMaxR - rXZ;
    const penInner = rXZ - outerMinR;
    const penTop = outerMaxY - localPos.y;
    const penBot = localPos.y - outerMinY;
    const ux = rXZ > 1e-4 ? localPos.x / rXZ : 1;
    const uz = rXZ > 1e-4 ? localPos.z / rXZ : 0;

    let minPen = penOuter;
    let nL: Vec3 = { x: ux, y: 0, z: uz };
    let cL: Vec3 = {
      x: ux * (station.outerRingMeanRadiusM + station.outerRingHalfWidthM),
      y: localPos.y,
      z: uz * (station.outerRingMeanRadiusM + station.outerRingHalfWidthM),
    };
    if (penInner < minPen) {
      minPen = penInner;
      nL = { x: -ux, y: 0, z: -uz };
      cL = {
        x: ux * (station.outerRingMeanRadiusM - station.outerRingHalfWidthM),
        y: localPos.y,
        z: uz * (station.outerRingMeanRadiusM - station.outerRingHalfWidthM),
      };
    }
    if (penTop < minPen) {
      minPen = penTop;
      nL = { x: 0, y: 1, z: 0 };
      cL = { x: localPos.x, y: station.outerRingY + station.outerRingHalfHeightM, z: localPos.z };
    }
    if (penBot < minPen) {
      minPen = penBot;
      nL = { x: 0, y: -1, z: 0 };
      cL = { x: localPos.x, y: station.outerRingY - station.outerRingHalfHeightM, z: localPos.z };
    }
    best = considerHit(
      best,
      station,
      'outer-ring',
      `${station.name} Shipyard Ring`,
      nL,
      cL,
      station.outerRingOmegaRadS,
      minPen
    );
  }

  // 3. Mid rotating Hab torus + 6 radial spokes
  best = checkHorizontalTorus(
    best,
    station,
    localPos,
    colliderRadiusM,
    station.midRingY,
    station.midRingMajorRadiusM,
    station.midRingTubeRadiusM,
    station.midRingOmegaRadS,
    'mid-hab-ring',
    `${station.name} Mid Hab Ring`
  );
  best = checkRotatingSpokes(
    best,
    station,
    localPos,
    colliderRadiusM,
    station.midRingY,
    station.coreRadiusM - 6,
    station.midRingMajorRadiusM - station.midRingTubeRadiusM + 8,
    station.midSpokeRadiusM,
    station.midSpokeCount,
    angles.mid,
    station.midRingOmegaRadS,
    'mid-spoke',
    `${station.name} Mid Spoke`
  );

  // 4. Inner rotating Hab torus + 6 radial spokes
  best = checkHorizontalTorus(
    best,
    station,
    localPos,
    colliderRadiusM,
    station.innerRingY,
    station.innerRingMajorRadiusM,
    station.innerRingTubeRadiusM,
    station.innerRingOmegaRadS,
    'inner-hab-ring',
    `${station.name} Inner Hab Ring`
  );
  best = checkRotatingSpokes(
    best,
    station,
    localPos,
    colliderRadiusM,
    station.innerRingY,
    station.coreRadiusM - 8,
    station.innerRingMajorRadiusM - station.innerRingTubeRadiusM + 6,
    station.innerSpokeRadiusM,
    station.innerSpokeCount,
    angles.inner,
    station.innerRingOmegaRadS,
    'inner-spoke',
    `${station.name} Inner Spoke`
  );

  return best;
}
