import type { DoubleVector3, Vec3 } from './mathTypes';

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

/**
 * Initializes floating-origin tracking state centered at `initialPos`.
 */
export function createFloatingOriginState(initialPos: Vec3 = { x: 0, y: 0, z: 0 }): FloatingOriginState {
  return {
    originOffset: { x: 0, y: 0, z: 0 },
    localPosition: { x: initialPos.x, y: initialPos.y, z: initialPos.z },
    shiftCount: 0,
    lastShiftDelta: { x: 0, y: 0, z: 0 },
  };
}

/**
 * Combines the accumulated 64-bit origin offset with the scene-local position
 * to recover true orbital coordinates in meters.
 */
export function getTrueOrbitalPosition(state: FloatingOriginState): DoubleVector3 {
  return {
    x: state.originOffset.x + state.localPosition.x,
    y: state.originOffset.y + state.localPosition.y,
    z: state.originOffset.z + state.localPosition.z,
  };
}

/**
 * Shifts the floating origin seamlessly whenever the ship drifts farther than
 * `thresholdMeters` (2,000 m per AGENTS.md) from the scene origin `(0, 0, 0)`.
 * Uses a squared-distance threshold check and mutates vectors in-place for zero GC pressure.
 */
export function checkAndApplyFloatingOrigin(
  state: FloatingOriginState,
  thresholdMeters = DEFAULT_FLOATING_ORIGIN_THRESHOLD_M
): boolean {
  const lx = state.localPosition.x;
  const ly = state.localPosition.y;
  const lz = state.localPosition.z;
  const distSq = lx * lx + ly * ly + lz * lz;

  if (distSq <= thresholdMeters * thresholdMeters) {
    state.lastShiftDelta.x = 0;
    state.lastShiftDelta.y = 0;
    state.lastShiftDelta.z = 0;
    return false;
  }

  state.originOffset.x += lx;
  state.originOffset.y += ly;
  state.originOffset.z += lz;
  state.lastShiftDelta.x = lx;
  state.lastShiftDelta.y = ly;
  state.lastShiftDelta.z = lz;
  state.localPosition.x = 0;
  state.localPosition.y = 0;
  state.localPosition.z = 0;
  state.shiftCount += 1;
  return true;
}
