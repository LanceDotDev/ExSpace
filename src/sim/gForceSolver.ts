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
  /** Pilot consciousness level (1 = alert, 0 = blacked out) */
  consciousness: number;
  /** True when pilot is unconscious from sustained high-G burn / G-LOC */
  unconscious: boolean;
  /** Remaining blackout recovery duration (seconds) */
  unconsciousTimerSec: number;
  /** Remaining crash-couch "Juice" cocktail duration (seconds) */
  juiceRemainingSec: number;
  /** Remaining Juice auto-injector doses */
  juiceDosesLeft: number;
  /** Total G-LOC blackouts suffered in this flight */
  gLocCount: number;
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
export function solveLocalGForce(
  input: GForceInput
): Omit<
  LocalGForceReadout,
  | 'peakG'
  | 'gStrain'
  | 'consciousness'
  | 'unconscious'
  | 'unconsciousTimerSec'
  | 'juiceRemainingSec'
  | 'juiceDosesLeft'
  | 'gLocCount'
  | 'status'
> {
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

export interface PilotBiometricsState {
  gStrain: number;
  unconscious: boolean;
  unconsciousTimerSec: number;
  juiceRemainingSec: number;
  juiceDosesLeft: number;
  gLocCount: number;
}

export interface PilotBiometricsResult extends PilotBiometricsState {
  consciousness: number;
  status: PilotGStatus;
  justBlackedOut: boolean;
  justRecovered: boolean;
}

export const GLOC_RECOVERY_SECONDS = 5.0;
export const JUICE_DURATION_SECONDS = 9.0;

// Anti-G "Juice" cocktail tolerance multipliers and strain dynamics (mirrored in Unity GForceSolver.cs)
const JUICE_SAFE_G_MULTIPLIER = 1.42;
const JUICE_CRITICAL_G_MULTIPLIER = 1.35;
const JUICE_GLOC_G_MULTIPLIER = 1.32;
const GLOC_SHOCK_SPIKE_MULTIPLIER = 1.18;
const STRAIN_BUILD_RATE_JUICE = 0.22;
const STRAIN_BUILD_RATE_BASE = 0.36;
const STRAIN_RECOVERY_RATE_JUICE = 0.44;
const STRAIN_RECOVERY_RATE_BASE = 0.32;
const STRAIN_BLEED_WHILE_UNCONSCIOUS = 0.16;
const UNCONSCIOUS_REVIVE_FLOOR_STRAIN = 0.28;
const POST_REVIVE_RESIDUAL_STRAIN = 0.30;

/**
 * Updates Expanse crash-couch physiology:
 * - Sustained G above `sustainedSafeG` builds arterial G-strain toward G-LOC blackout.
 * - Injecting "The Juice" raises G tolerance and slows strain buildup for 9 s.
 * - Crossing `gStrain >= 1.0` or an extreme instantaneous G spike triggers G-LOC
 *   unconsciousness, engaging the dead-man cutout + Newtonian Assist until revival.
 */
export function updatePilotBiometrics(
  prev: PilotBiometricsState,
  gMagnitude: number,
  sustainedSafeG: number,
  criticalG: number,
  gLocThresholdG: number,
  injectJuiceRequested: boolean,
  dt: number
): PilotBiometricsResult {
  let juiceRemainingSec = Math.max(0, prev.juiceRemainingSec - dt);
  let juiceDosesLeft = prev.juiceDosesLeft;
  if (injectJuiceRequested && !prev.unconscious && juiceDosesLeft > 0 && juiceRemainingSec < 1.5) {
    juiceDosesLeft -= 1;
    juiceRemainingSec = JUICE_DURATION_SECONDS;
  }

  const juiceActive = juiceRemainingSec > 0.05;
  const effectiveSafeG = juiceActive ? sustainedSafeG * JUICE_SAFE_G_MULTIPLIER : sustainedSafeG;
  const effectiveCriticalG = juiceActive ? criticalG * JUICE_CRITICAL_G_MULTIPLIER : criticalG;
  const effectiveGLocG = juiceActive ? gLocThresholdG * JUICE_GLOC_G_MULTIPLIER : gLocThresholdG;

  let nextStrain = prev.gStrain;
  let unconscious = prev.unconscious;
  let unconsciousTimerSec = prev.unconsciousTimerSec;
  let gLocCount = prev.gLocCount;
  let justBlackedOut = false;
  let justRecovered = false;

  if (unconscious) {
    // Dead-man cutout + Newtonian Assist keeps G safe so revival ticks 1:1 with real seconds
    const recoveryRate = gMagnitude <= criticalG ? 1.0 : 0.5;
    unconsciousTimerSec = Math.max(0, unconsciousTimerSec - dt * recoveryRate);
    nextStrain = Math.max(UNCONSCIOUS_REVIVE_FLOOR_STRAIN, nextStrain - STRAIN_BLEED_WHILE_UNCONSCIOUS * dt);

    if (unconsciousTimerSec <= 0) {
      unconscious = false;
      nextStrain = POST_REVIVE_RESIDUAL_STRAIN;
      justRecovered = true;
    }
  } else {
    if (gMagnitude > effectiveSafeG) {
      const excess =
        (gMagnitude - effectiveSafeG) / Math.max(0.5, effectiveGLocG - effectiveSafeG);
      const rateScale = juiceActive ? STRAIN_BUILD_RATE_JUICE : STRAIN_BUILD_RATE_BASE;
      nextStrain = Math.min(1, nextStrain + excess * rateScale * dt);
    } else {
      const recoveryRate = juiceActive ? STRAIN_RECOVERY_RATE_JUICE : STRAIN_RECOVERY_RATE_BASE;
      nextStrain = Math.max(0, nextStrain - recoveryRate * dt);
    }

    // Trigger G-LOC on sustained strain saturation or severe instantaneous shock spike
    if (nextStrain >= 1.0 || gMagnitude >= effectiveGLocG * GLOC_SHOCK_SPIKE_MULTIPLIER) {
      unconscious = true;
      unconsciousTimerSec = GLOC_RECOVERY_SECONDS;
      nextStrain = 1.0;
      gLocCount += 1;
      justBlackedOut = true;
    }
  }

  let status: PilotGStatus = 'nominal';
  if (unconscious || nextStrain >= 0.72 || gMagnitude >= effectiveGLocG) {
    status = 'gloc';
  } else if (nextStrain >= 0.44 || gMagnitude >= effectiveCriticalG) {
    status = 'critical';
  } else if (nextStrain >= 0.16 || gMagnitude > effectiveSafeG) {
    status = 'strain';
  }

  const consciousness = unconscious ? 0 : Math.max(0.08, 1 - nextStrain * 0.85);

  return {
    gStrain: nextStrain,
    consciousness,
    unconscious,
    unconsciousTimerSec,
    juiceRemainingSec,
    juiceDosesLeft,
    gLocCount,
    status,
    justBlackedOut,
    justRecovered,
  };
}

/**
 * Convenience wrapper returning only G-strain and status without blackout/Juice tracking.
 */
export function updatePilotGStrain(
  currentStrain: number,
  gMagnitude: number,
  sustainedSafeG: number,
  criticalG: number,
  gLocThresholdG: number,
  dt: number
): { gStrain: number; status: PilotGStatus } {
  const res = updatePilotBiometrics(
    {
      gStrain: currentStrain,
      unconscious: false,
      unconsciousTimerSec: 0,
      juiceRemainingSec: 0,
      juiceDosesLeft: 0,
      gLocCount: 0,
    },
    gMagnitude,
    sustainedSafeG,
    criticalG,
    gLocThresholdG,
    false,
    dt
  );
  return { gStrain: res.gStrain, status: res.status };
}
