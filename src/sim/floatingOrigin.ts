import { DoubleVector3, Vec3, lengthVec3 } from './mathTypes';

export const DEFAULT_FLOATING_ORIGIN_THRESHOLD_M = 2000;

export interface FloatingOriginState {
  /** Accumulated 64-bit world origin offset in meters */
  originOffset: DoubleVector3;
  /** Ship position inside the active 3D scene frame (kept within threshold) */
  localPosition: Vec3;
  /** Number of origin shifts executed during this flight */
  shiftCount: number;
  /** Last shift delta applied in scene meters (zero if no shift this step) */
  lastShiftDelta: Vec3;
}

export function createFloatingOriginState(initialPos: Vec3 = { x: 0, y: 0, z: 0 }): FloatingOriginState {
  return {
    originOffset: { x: 0, y: 0, z: 0 },
    localPosition: { ...initialPos },
    shiftCount: 0,
    lastShiftDelta: { x: 0, y: 0, z: 0 },
  };
}

export function getTrueOrbitalPosition(state: FloatingOriginState): DoubleVector3 {
  return {
    x: state.originOffset.x + state.localPosition.x,
    y: state.originOffset.y + state.localPosition.y,
    z: state.originOffset.z + state.localPosition.z,
  };
}

/**
 * Checks whether the player has drifted beyond thresholdMeters (2,000m per AGENTS.md)
 * from the active scene origin (0,0,0), and shifts the floating origin seamlessly.
 */
export function checkAndApplyFloatingOrigin(
  state: FloatingOriginState,
  thresholdMeters = DEFAULT_FLOATING_ORIGIN_THRESHOLD_M
): boolean {
  const distFromOrigin = lengthVec3(state.localPosition);
  if (distFromOrigin <= thresholdMeters) {
    state.lastShiftDelta = { x: 0, y: 0, z: 0 };
    return false;
  }

  const shift = { ...state.localPosition };
  state.originOffset = {
    x: state.originOffset.x + shift.x,
    y: state.originOffset.y + shift.y,
    z: state.originOffset.z + shift.z,
  };
  state.localPosition = { x: 0, y: 0, z: 0 };
  state.shiftCount += 1;
  state.lastShiftDelta = shift;
  return true;
}
