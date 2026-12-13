import { Vec3, addVec3, crossVec3, lengthVec3, scaleVec3, subVec3 } from './mathTypes';

export const STANDARD_GRAVITY_MPS2 = 9.80665;

export type PilotGStatus = 'nominal' | 'strain' | 'critical' | 'gloc';

export interface LocalGForceReadout {
  /** Linear acceleration at seat in ship-local frame (m/s^2) */
  linearAccelMps2: Vec3;
  /** Tangential acceleration (alpha x r) in ship-local frame (m/s^2) */
  tangentialAccelMps2: Vec3;
  /** Centripetal acceleration (omega x (omega x r)) in ship-local frame (m/s^2) */
  centripetalAccelMps2: Vec3;
  /** Total local acceleration felt at module/seat in m/s^2 */
  totalAccelMps2: Vec3;
  /** Total acceleration divided by g0 (9.80665 m/s^2) */
  gVector: Vec3;
  /** Magnitude |G| */
  gMagnitude: number;
  /** Peak G recorded during run */
  peakG: number;
  /** Accumulated pilot G-strain (0 = fresh, 1 = G-LOC blackout) */
  gStrain: number;
  status: PilotGStatus;
}

export interface GForceInput {
  netThrustForceLocalN: Vec3;
  totalMassKg: number;
  angularAccelLocalRadS2: Vec3;
  angularVelLocalRadS: Vec3;
  moduleLocalPos: Vec3;
  centerOfMassLocal: Vec3;
}

/**
 * Exact G-force solver from docs/GAME_SPEC.md:
 *   a_local(r) = F_thrust / m(t) + alpha x r + omega x (omega x r)
 * where r = moduleLocalPos - centerOfMassLocal.
 */
export function solveLocalGForce(input: GForceInput): Omit<LocalGForceReadout, 'peakG' | 'gStrain' | 'status'> {
  const mass = Math.max(1, input.totalMassKg);
  const r = subVec3(input.moduleLocalPos, input.centerOfMassLocal);

  const linearAccelMps2 = scaleVec3(input.netThrustForceLocalN, 1 / mass);
  const tangentialAccelMps2 = crossVec3(input.angularAccelLocalRadS2, r);
  const omegaCrossR = crossVec3(input.angularVelLocalRadS, r);
  const centripetalAccelMps2 = crossVec3(input.angularVelLocalRadS, omegaCrossR);

  const totalAccelMps2 = addVec3(
    linearAccelMps2,
    addVec3(tangentialAccelMps2, centripetalAccelMps2)
  );

  const gVector = scaleVec3(totalAccelMps2, 1 / STANDARD_GRAVITY_MPS2);
  const gMagnitude = lengthVec3(gVector);

  return {
    linearAccelMps2,
    tangentialAccelMps2,
    centripetalAccelMps2,
    totalAccelMps2,
    gVector,
    gMagnitude,
  };
}

export function updatePilotGStrain(
  currentStrain: number,
  gMagnitude: number,
  sustainedSafeG: number,
  criticalG: number,
  gLocThresholdG: number,
  dt: number
): { gStrain: number; status: PilotGStatus } {
  let nextStrain = currentStrain;
  if (gMagnitude > sustainedSafeG) {
    const excess = (gMagnitude - sustainedSafeG) / Math.max(0.5, gLocThresholdG - sustainedSafeG);
    nextStrain = Math.min(1, currentStrain + excess * 0.45 * dt);
  } else {
    nextStrain = Math.max(0, currentStrain - 0.38 * dt);
  }

  let status: PilotGStatus = 'nominal';
  if (nextStrain >= 0.92 || gMagnitude >= gLocThresholdG) {
    status = 'gloc';
  } else if (nextStrain >= 0.55 || gMagnitude >= criticalG) {
    status = 'critical';
  } else if (nextStrain >= 0.2 || gMagnitude > sustainedSafeG) {
    status = 'strain';
  }

  return { gStrain: nextStrain, status };
}
