import {
  DoubleVector3,
  Vec3,
  addVec3,
  clamp,
  dotVec3,
  inverseRotateVec3ByQuat,
  lengthVec3,
  normalizeVec3,
  rotateVec3ByQuat,
  scaleVec3,
  segmentToPointDistSq,
  subVec3,
} from './mathTypes';
import type { Quat } from './mathTypes';

export interface TargetDrone {
  id: number;
  name: string;
  worldPosition: DoubleVector3;
  basePosition: DoubleVector3;
  orbitRadiusM: number;
  orbitSpeedRadS: number;
  orbitPhase: number;
  velocityWorld: Vec3;
  radiusMeters: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  koTimerSec: number; // 0..0.4s dissolve transition
  hitFlashTimerSec: number;
}

export interface CollectiblePod {
  id: number;
  name: string;
  worldPosition: DoubleVector3;
  radiusMeters: number;
  propellantRewardKg: number;
  collected: boolean;
  pickupBurstTimerSec: number;
}

export type ProjectileKind = 'pdc' | 'cannon' | 'rocket';

export interface ProjectileBolt {
  active: boolean;
  kind: ProjectileKind;
  worldPosition: DoubleVector3;
  prevWorldPosition: DoubleVector3;
  velocityWorld: Vec3;
  lifeRemainingSec: number;
  damage: number;
  targetId: number | null;
}

export interface TurretState {
  localOffset: Vec3;
  ventralLocalOffset: Vec3;
  yawRad: number;
  pitchRad: number;
  ventralYawRad: number;
  ventralPitchRad: number;
  cooldownSec: number;
  cannonCooldownSec: number;
  rocketCooldownSec: number;
  muzzleFlashTimerSec: number;
  ventralMuzzleFlashTimerSec: number;
  cannonFlashTimerSec: number;
  rocketFlashTimerSec: number;
  shotsFired: number;
  cannonsFired: number;
  rocketsFired: number;
  hitsScored: number;
  lastHitLabel: string;
  lastHitTimerSec: number;
  mode: 'ai-track' | 'manual-cursor';
  lockedTargetId: number | null;
}

// Tuned Expanse hypervelocity weapon parameters across all 3 blueprint systems
export const TURRET_MUZZLE_SPEED_MPS = 1150;
export const TURRET_FIRE_INTERVAL_SEC = 0.12;
export const CANNON_MUZZLE_SPEED_MPS = 2600;
export const CANNON_FIRE_INTERVAL_SEC = 0.48;
export const ROCKET_BASE_SPEED_MPS = 360;
export const ROCKET_FIRE_INTERVAL_SEC = 1.05;
export const TURRET_MAX_PROJECTILES = 72;
export const TURRET_BASE_SLEW_RAD_S = 5.4;

const PDC_DAMAGE = 35;
const PDC_LIFETIME_SEC = 3.2;
const PDC_MUZZLE_OFFSET_M = 1.5;
const PDC_FLASH_SEC = 0.055;
const CANNON_DAMAGE = 75;
const CANNON_LIFETIME_SEC = 2.6;
const CANNON_FLASH_SEC = 0.11;
const ROCKET_DAMAGE = 95;
const ROCKET_LIFETIME_SEC = 5.5;
const ROCKET_FLASH_SEC = 0.18;
const ROCKET_MAX_SPEED_MPS = 620;
const ROCKET_ACCEL_MPS2 = 230;
const ROCKET_LEAD_SPEED_BIAS_MPS = 140;
const ROCKET_STEER_GAIN = 5.6;
const ROCKET_PROXIMITY_RADIUS_M = 2.2;
const KINETIC_HIT_PADDING_M = 0.7;
const TURRET_G_PENALTY_THRESHOLD_G = 4.5;
const TURRET_G_PENALTY_SLOPE = 0.14;
const TARGET_KO_DISSOLVE_SEC = 0.4;
const TARGET_HIT_FLASH_SEC = 0.08;
const HIT_LABEL_HOLD_SEC = 1.6;
const VLS_POD_OFFSETS_LOCAL: readonly Vec3[] = [
  { x: -1.24, y: 0.68, z: -2.4 },
  { x: 1.24, y: 0.68, z: -2.4 },
];
const BOW_CANNON_MUZZLE_X_OFFSETS: readonly number[] = [-0.46, 0.46];

export function createInitialTargets(): TargetDrone[] {
  const specs: Array<{
    name: string;
    pos: DoubleVector3;
    orbitR: number;
    orbitSpeed: number;
    phase: number;
    radius: number;
    hp: number;
  }> = [
    { name: 'Drone-01 · Range Alpha', pos: { x: -32, y: 12, z: -240 }, orbitR: 46, orbitSpeed: 0.72, phase: 0, radius: 7.5, hp: 100 },
    { name: 'Drone-02 · Strafe Beta', pos: { x: 54, y: -14, z: -420 }, orbitR: 62, orbitSpeed: 0.78, phase: 1.4, radius: 7.5, hp: 100 },
    { name: 'Hulk-03 · Armored Frigate', pos: { x: -75, y: 36, z: -680 }, orbitR: 0, orbitSpeed: 0, phase: 0, radius: 11.5, hp: 220 },
    { name: 'Drone-04 · Orbital Flanker', pos: { x: 96, y: 24, z: -1020 }, orbitR: 72, orbitSpeed: 0.75, phase: 2.3, radius: 8.0, hp: 120 },
    { name: 'Drone-05 · Deep Boundary', pos: { x: -55, y: -26, z: -1620 }, orbitR: 64, orbitSpeed: 0.68, phase: 0.8, radius: 8.5, hp: 140 },
    { name: 'Hulk-06 · Long Range Target', pos: { x: 42, y: 18, z: -2240 }, orbitR: 0, orbitSpeed: 0, phase: 0, radius: 12.0, hp: 240 },
  ];

  return specs.map((s, idx) => ({
    id: idx + 1,
    name: s.name,
    worldPosition: { ...s.pos },
    basePosition: { ...s.pos },
    orbitRadiusM: s.orbitR,
    orbitSpeedRadS: s.orbitSpeed,
    orbitPhase: s.phase,
    velocityWorld: { x: 0, y: 0, z: 0 },
    radiusMeters: s.radius,
    hp: s.hp,
    maxHp: s.hp,
    destroyed: false,
    koTimerSec: 0,
    hitFlashTimerSec: 0,
  }));
}

export function createInitialCollectibles(): CollectiblePod[] {
  const specs: Array<{ name: string; pos: DoubleVector3; reward: number }> = [
    { name: 'Fuel Cell · Alpha', pos: { x: 26, y: -6, z: -165 }, reward: 1200 },
    { name: 'Fuel Cell · Bravo', pos: { x: -48, y: 18, z: -460 }, reward: 1200 },
    { name: 'Salvage Core · Charlie', pos: { x: 64, y: 32, z: -920 }, reward: 1500 },
    { name: 'Fuel Cell · Delta', pos: { x: -32, y: -18, z: -1460 }, reward: 1200 },
    { name: 'Salvage Core · Echo', pos: { x: 20, y: 12, z: -2140 }, reward: 1500 },
    { name: 'Fuel Cell · Foxtrot', pos: { x: -62, y: 24, z: -2920 }, reward: 1800 },
  ];

  return specs.map((s, idx) => ({
    id: idx + 1,
    name: s.name,
    worldPosition: { ...s.pos },
    radiusMeters: 22,
    propellantRewardKg: s.reward,
    collected: false,
    pickupBurstTimerSec: 0,
  }));
}

export function createInitialProjectilePool(): ProjectileBolt[] {
  const pool: ProjectileBolt[] = [];
  for (let i = 0; i < TURRET_MAX_PROJECTILES; i++) {
    pool.push({
      active: false,
      kind: 'pdc',
      worldPosition: { x: 0, y: 0, z: 0 },
      prevWorldPosition: { x: 0, y: 0, z: 0 },
      velocityWorld: { x: 0, y: 0, z: 0 },
      lifeRemainingSec: 0,
      damage: 35,
      targetId: null,
    });
  }
  return pool;
}

export function createInitialTurretState(): TurretState {
  return {
    localOffset: { x: 0, y: 1.52, z: -3.8 },
    ventralLocalOffset: { x: 0, y: -1.52, z: -3.8 },
    yawRad: 0,
    pitchRad: 0.04,
    ventralYawRad: 0,
    ventralPitchRad: -0.04,
    cooldownSec: 0,
    cannonCooldownSec: 0,
    rocketCooldownSec: 0,
    muzzleFlashTimerSec: 0,
    ventralMuzzleFlashTimerSec: 0,
    cannonFlashTimerSec: 0,
    rocketFlashTimerSec: 0,
    shotsFired: 0,
    cannonsFired: 0,
    rocketsFired: 0,
    hitsScored: 0,
    lastHitLabel: '',
    lastHitTimerSec: 0,
    mode: 'ai-track',
    lockedTargetId: null,
  };
}

/**
 * Computes exact quadratic ballistic intercept point in world space.
 * Because rounds inherit full shooter velocity (`v_round = v_shooter + u_aim * muzzleSpeed`),
 * the relative velocity is `(v_target - v_shooter)`, so aiming at
 * `p_target + (v_target - v_shooter) * t` guarantees a direct intercept on moving targets.
 * Uses pure scalar arithmetic to avoid per-call vector/array allocations.
 */
export function solveBallisticLeadPoint(
  shooterPos: DoubleVector3,
  shooterVel: Vec3,
  targetPos: DoubleVector3,
  targetVel: Vec3,
  projectileSpeedMps: number
): DoubleVector3 {
  const rx = targetPos.x - shooterPos.x;
  const ry = targetPos.y - shooterPos.y;
  const rz = targetPos.z - shooterPos.z;
  const vx = targetVel.x - shooterVel.x;
  const vy = targetVel.y - shooterVel.y;
  const vz = targetVel.z - shooterVel.z;

  const a = vx * vx + vy * vy + vz * vz - projectileSpeedMps * projectileSpeedMps;
  const b = 2 * (rx * vx + ry * vy + rz * vz);
  const c = rx * rx + ry * ry + rz * rz;

  let t = Math.sqrt(c) / Math.max(1, projectileSpeedMps);
  if (Math.abs(a) > 1e-4) {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sqrtD = Math.sqrt(disc);
      const inv2A = 1 / (2 * a);
      const t1 = (-b - sqrtD) * inv2A;
      const t2 = (-b + sqrtD) * inv2A;
      let best = Infinity;
      if (t1 > 0.005 && t1 < best) best = t1;
      if (t2 > 0.005 && t2 < best) best = t2;
      if (best < Infinity) t = best;
    }
  } else if (Math.abs(b) > 1e-4) {
    const linearT = -c / b;
    if (linearT > 0.005) t = linearT;
  }

  t = clamp(t, 0, 5.0);
  return {
    x: targetPos.x + vx * t,
    y: targetPos.y + vy * t,
    z: targetPos.z + vz * t,
  };
}

/**
 * Selects the highest-priority living target using range weighted by forward boresight cone.
 * Computes the ship's world forward vector (`-Z` local) directly from the quaternion without allocations.
 */
export function getNearestActiveTarget(
  shipTruePos: DoubleVector3,
  shipOrientation: Quat,
  targets: TargetDrone[]
): TargetDrone | null {
  const qx = shipOrientation.x;
  const qy = shipOrientation.y;
  const qz = shipOrientation.z;
  const qw = shipOrientation.w;
  // Rotating local forward (0, 0, -1) by q simplifies to these 3 terms
  const fwdX = -2 * (qx * qz + qw * qy);
  const fwdY = -2 * (qy * qz - qw * qx);
  const fwdZ = -(1 - 2 * (qx * qx + qy * qy));

  let bestTarget: TargetDrone | null = null;
  let bestScore = Infinity;

  for (let i = 0; i < targets.length; i++) {
    const target = targets[i];
    if (target.destroyed) continue;
    const dx = target.worldPosition.x - shipTruePos.x;
    const dy = target.worldPosition.y - shipTruePos.y;
    const dz = target.worldPosition.z - shipTruePos.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq < 1) continue;
    const dist = Math.sqrt(distSq);
    const forwardDot = (fwdX * dx + fwdY * dy + fwdZ * dz) / dist;
    const score = dist * (forwardDot > 0.2 ? 0.65 : 1.35);
    if (score < bestScore) {
      bestScore = score;
      bestTarget = target;
    }
  }
  return bestTarget;
}

export interface CombatStepEvent {
  fired: boolean;
  firedCannon: boolean;
  firedRocket: boolean;
  hitPositionWorld: DoubleVector3 | null;
  targetDestroyed: boolean;
  collectedPodName: string | null;
}

function stepAngularToward(current: number, target: number, maxStep: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + clamp(diff, -maxStep, maxStep);
}

function findInactiveProjectileSlot(projectiles: ProjectileBolt[]): ProjectileBolt | null {
  for (let i = 0; i < projectiles.length; i++) {
    if (!projectiles[i].active) return projectiles[i];
  }
  return null;
}

function findActiveTargetById(targets: TargetDrone[], id: number): TargetDrone | null {
  for (let i = 0; i < targets.length; i++) {
    const target = targets[i];
    if (target.id === id && !target.destroyed) return target;
  }
  return null;
}

function spawnPdcRound(
  slot: ProjectileBolt,
  turretWorldPos: DoubleVector3,
  yawRad: number,
  pitchRad: number,
  shipOrientation: Quat,
  shipVelWorld: Vec3
): void {
  const cosP = Math.cos(pitchRad);
  const localAimDir = normalizeVec3({
    x: -Math.sin(yawRad) * cosP,
    y: Math.sin(pitchRad),
    z: -Math.cos(yawRad) * cosP,
  });
  const worldAimDir = rotateVec3ByQuat(localAimDir, shipOrientation);
  const spawnX = turretWorldPos.x + worldAimDir.x * PDC_MUZZLE_OFFSET_M;
  const spawnY = turretWorldPos.y + worldAimDir.y * PDC_MUZZLE_OFFSET_M;
  const spawnZ = turretWorldPos.z + worldAimDir.z * PDC_MUZZLE_OFFSET_M;

  slot.active = true;
  slot.kind = 'pdc';
  slot.damage = PDC_DAMAGE;
  slot.targetId = null;
  slot.worldPosition.x = spawnX;
  slot.worldPosition.y = spawnY;
  slot.worldPosition.z = spawnZ;
  slot.prevWorldPosition.x = spawnX;
  slot.prevWorldPosition.y = spawnY;
  slot.prevWorldPosition.z = spawnZ;
  slot.velocityWorld.x = shipVelWorld.x + worldAimDir.x * TURRET_MUZZLE_SPEED_MPS;
  slot.velocityWorld.y = shipVelWorld.y + worldAimDir.y * TURRET_MUZZLE_SPEED_MPS;
  slot.velocityWorld.z = shipVelWorld.z + worldAimDir.z * TURRET_MUZZLE_SPEED_MPS;
  slot.lifeRemainingSec = PDC_LIFETIME_SEC;
}

/**
 * Updates moving target drones, slews BOTH dorsal and ventral PDS turrets via either:
 *   - Automated AI Tracking (default): leads nearest active TargetDrone using quadratic intercept
 *   - Manual Cursor Aim (when holding C): slews across dorsal/ventral hemispheres to follow cursor
 * Also fires Twin Fixed Bow Railgun Cannons (RMB / G) and Guided Micro-Rocket Pods (T).
 */
export function stepCombatSimulation(
  shipTruePos: DoubleVector3,
  shipVelWorld: Vec3,
  shipOrientation: Quat,
  pilotGMag: number,
  turret: TurretState,
  targets: TargetDrone[],
  projectiles: ProjectileBolt[],
  fireRequested: boolean,
  fireCannonsRequested: boolean,
  fireRocketsRequested: boolean,
  manualAimWorldPoint: DoubleVector3 | null,
  elapsedSec: number,
  dt: number,
  cannonMuzzlesLocal?: Vec3[]
): CombatStepEvent {
  const evt: CombatStepEvent = {
    fired: false,
    firedCannon: false,
    firedRocket: false,
    hitPositionWorld: null,
    targetDestroyed: false,
    collectedPodName: null,
  };

  // 1. Update Target Drones (orbital patrol + KO dissolve timers)
  const invDt = 1 / dt;
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    if (t.hitFlashTimerSec > 0) {
      t.hitFlashTimerSec = Math.max(0, t.hitFlashTimerSec - dt);
    }
    if (t.destroyed) {
      if (t.koTimerSec > 0) {
        t.koTimerSec = Math.max(0, t.koTimerSec - dt);
      }
      continue;
    }

    if (t.orbitRadiusM > 0.1 && t.orbitSpeedRadS > 0) {
      const ang = t.orbitPhase + elapsedSec * t.orbitSpeedRadS;
      const nx = t.basePosition.x + Math.cos(ang) * t.orbitRadiusM;
      const ny = t.basePosition.y + Math.sin(ang * 0.7) * (t.orbitRadiusM * 0.35);
      const nz = t.basePosition.z + Math.sin(ang) * (t.orbitRadiusM * 0.4);
      t.velocityWorld.x = (nx - t.worldPosition.x) * invDt;
      t.velocityWorld.y = (ny - t.worldPosition.y) * invDt;
      t.velocityWorld.z = (nz - t.worldPosition.z) * invDt;
      t.worldPosition.x = nx;
      t.worldPosition.y = ny;
      t.worldPosition.z = nz;
    } else {
      t.velocityWorld.x = 0;
      t.velocityWorld.y = 0;
      t.velocityWorld.z = 0;
    }
  }

  // 2. Dorsal & Ventral PDS Turret Aiming
  const dorsalWorldPos: DoubleVector3 = addVec3(
    shipTruePos,
    rotateVec3ByQuat(turret.localOffset, shipOrientation)
  );
  const ventralWorldPos: DoubleVector3 = addVec3(
    shipTruePos,
    rotateVec3ByQuat(turret.ventralLocalOffset, shipOrientation)
  );

  let desiredDirLocal: Vec3 = { x: 0, y: 0.04, z: -1 };
  const activeLock = getNearestActiveTarget(shipTruePos, shipOrientation, targets);
  turret.lockedTargetId = activeLock ? activeLock.id : null;

  if (manualAimWorldPoint) {
    turret.mode = 'manual-cursor';
    const toAimWorld = subVec3(manualAimWorldPoint, dorsalWorldPos);
    if (lengthVec3(toAimWorld) > 1) {
      desiredDirLocal = normalizeVec3(inverseRotateVec3ByQuat(toAimWorld, shipOrientation));
    }
  } else {
    turret.mode = 'ai-track';
    if (activeLock) {
      const leadWorld = solveBallisticLeadPoint(
        dorsalWorldPos,
        shipVelWorld,
        activeLock.worldPosition,
        activeLock.velocityWorld,
        TURRET_MUZZLE_SPEED_MPS
      );
      const toLeadWorld = subVec3(leadWorld, dorsalWorldPos);
      if (lengthVec3(toLeadWorld) > 1) {
        desiredDirLocal = normalizeVec3(inverseRotateVec3ByQuat(toLeadWorld, shipOrientation));
      }
    }
  }

  const dorsalDesiredY = clamp(desiredDirLocal.y, -0.06, 0.92);
  const ventralDesiredY = clamp(desiredDirLocal.y, -0.92, 0.06);
  const planarAimLen = Math.max(
    0.01,
    Math.sqrt(desiredDirLocal.x * desiredDirLocal.x + desiredDirLocal.z * desiredDirLocal.z)
  );

  const dorsalTargetYaw = Math.atan2(-desiredDirLocal.x, -desiredDirLocal.z);
  const dorsalTargetPitch = clamp(Math.atan2(dorsalDesiredY, planarAimLen), -0.08, 1.15);
  const ventralTargetYaw = dorsalTargetYaw;
  const ventralTargetPitch = clamp(Math.atan2(ventralDesiredY, planarAimLen), -1.15, 0.08);

  // Turret slew servos lose speed under sustained high-G loads (>4.5 G)
  const gPenalty =
    pilotGMag > TURRET_G_PENALTY_THRESHOLD_G
      ? clamp(1 - (pilotGMag - TURRET_G_PENALTY_THRESHOLD_G) * TURRET_G_PENALTY_SLOPE, 0.25, 1)
      : 1;
  const maxStep = TURRET_BASE_SLEW_RAD_S * gPenalty * dt;

  turret.yawRad = stepAngularToward(turret.yawRad, dorsalTargetYaw, maxStep);
  turret.pitchRad += clamp(dorsalTargetPitch - turret.pitchRad, -maxStep, maxStep);
  turret.ventralYawRad = stepAngularToward(turret.ventralYawRad, ventralTargetYaw, maxStep);
  turret.ventralPitchRad += clamp(ventralTargetPitch - turret.ventralPitchRad, -maxStep, maxStep);

  // Decrement weapon cooldowns and flash timers
  turret.cooldownSec = Math.max(0, turret.cooldownSec - dt);
  turret.cannonCooldownSec = Math.max(0, turret.cannonCooldownSec - dt);
  turret.rocketCooldownSec = Math.max(0, turret.rocketCooldownSec - dt);
  turret.muzzleFlashTimerSec = Math.max(0, turret.muzzleFlashTimerSec - dt);
  turret.ventralMuzzleFlashTimerSec = Math.max(0, turret.ventralMuzzleFlashTimerSec - dt);
  turret.cannonFlashTimerSec = Math.max(0, turret.cannonFlashTimerSec - dt);
  turret.rocketFlashTimerSec = Math.max(0, turret.rocketFlashTimerSec - dt);
  turret.lastHitTimerSec = Math.max(0, turret.lastHitTimerSec - dt);

  // 3A. Fire Dorsal & Ventral 40mm PDS Turrets (hemisphere-selected or dual near horizon)
  if (fireRequested && turret.cooldownSec <= 0) {
    let firedAnyPdc = false;
    if (desiredDirLocal.y >= -0.09) {
      const slot = findInactiveProjectileSlot(projectiles);
      if (slot) {
        spawnPdcRound(slot, dorsalWorldPos, turret.yawRad, turret.pitchRad, shipOrientation, shipVelWorld);
        turret.muzzleFlashTimerSec = PDC_FLASH_SEC;
        turret.shotsFired += 1;
        firedAnyPdc = true;
      }
    }
    if (desiredDirLocal.y <= 0.09) {
      const slot = findInactiveProjectileSlot(projectiles);
      if (slot) {
        spawnPdcRound(
          slot,
          ventralWorldPos,
          turret.ventralYawRad,
          turret.ventralPitchRad,
          shipOrientation,
          shipVelWorld
        );
        turret.ventralMuzzleFlashTimerSec = PDC_FLASH_SEC;
        turret.shotsFired += 1;
        firedAnyPdc = true;
      }
    }
    if (firedAnyPdc) {
      turret.cooldownSec = TURRET_FIRE_INTERVAL_SEC;
      evt.fired = true;
    }
  }

  // 3B. Fire Fixed Bow / Spine Railgun Cannons along -Z boresight from exact mounted muzzles
  if (fireCannonsRequested && turret.cannonCooldownSec <= 0) {
    const forwardWorld = rotateVec3ByQuat({ x: 0, y: 0, z: -1 }, shipOrientation);
    let spawned = 0;
    const muzzleCount =
      cannonMuzzlesLocal && cannonMuzzlesLocal.length > 0
        ? cannonMuzzlesLocal.length
        : BOW_CANNON_MUZZLE_X_OFFSETS.length;
    for (let i = 0; i < muzzleCount; i++) {
      const slot = findInactiveProjectileSlot(projectiles);
      if (!slot) break;
      const localMuzzle =
        cannonMuzzlesLocal && cannonMuzzlesLocal.length > 0
          ? cannonMuzzlesLocal[i]
          : { x: BOW_CANNON_MUZZLE_X_OFFSETS[i], y: -0.22, z: -9.6 };
      const offsetWorld = rotateVec3ByQuat(localMuzzle, shipOrientation);
      const mx = shipTruePos.x + offsetWorld.x;
      const my = shipTruePos.y + offsetWorld.y;
      const mz = shipTruePos.z + offsetWorld.z;
      slot.active = true;
      slot.kind = 'cannon';
      slot.damage = CANNON_DAMAGE;
      slot.targetId = null;
      slot.worldPosition.x = mx;
      slot.worldPosition.y = my;
      slot.worldPosition.z = mz;
      slot.prevWorldPosition.x = mx;
      slot.prevWorldPosition.y = my;
      slot.prevWorldPosition.z = mz;
      slot.velocityWorld.x = shipVelWorld.x + forwardWorld.x * CANNON_MUZZLE_SPEED_MPS;
      slot.velocityWorld.y = shipVelWorld.y + forwardWorld.y * CANNON_MUZZLE_SPEED_MPS;
      slot.velocityWorld.z = shipVelWorld.z + forwardWorld.z * CANNON_MUZZLE_SPEED_MPS;
      slot.lifeRemainingSec = CANNON_LIFETIME_SEC;
      spawned++;
    }
    if (spawned > 0) {
      turret.cannonCooldownSec = CANNON_FIRE_INTERVAL_SEC;
      turret.cannonFlashTimerSec = CANNON_FLASH_SEC;
      turret.cannonsFired += spawned;
      evt.firedCannon = true;
    }
  }

  // 3C. Fire Guided Micro-Rocket Salvo from Forward VLS Cheek Cells
  if (fireRocketsRequested && turret.rocketCooldownSec <= 0) {
    let launched = 0;
    for (let i = 0; i < VLS_POD_OFFSETS_LOCAL.length; i++) {
      const slot = findInactiveProjectileSlot(projectiles);
      if (!slot) break;
      const podLocal = VLS_POD_OFFSETS_LOCAL[i];
      const ejectLocal = normalizeVec3({
        x: podLocal.x < 0 ? -0.26 : 0.26,
        y: 0.16,
        z: -1.0,
      });
      const ejectWorld = rotateVec3ByQuat(ejectLocal, shipOrientation);
      const podOffsetWorld = rotateVec3ByQuat(podLocal, shipOrientation);
      const px = shipTruePos.x + podOffsetWorld.x;
      const py = shipTruePos.y + podOffsetWorld.y;
      const pz = shipTruePos.z + podOffsetWorld.z;
      slot.active = true;
      slot.kind = 'rocket';
      slot.damage = ROCKET_DAMAGE;
      slot.targetId = activeLock ? activeLock.id : null;
      slot.worldPosition.x = px;
      slot.worldPosition.y = py;
      slot.worldPosition.z = pz;
      slot.prevWorldPosition.x = px;
      slot.prevWorldPosition.y = py;
      slot.prevWorldPosition.z = pz;
      slot.velocityWorld.x = shipVelWorld.x + ejectWorld.x * ROCKET_BASE_SPEED_MPS;
      slot.velocityWorld.y = shipVelWorld.y + ejectWorld.y * ROCKET_BASE_SPEED_MPS;
      slot.velocityWorld.z = shipVelWorld.z + ejectWorld.z * ROCKET_BASE_SPEED_MPS;
      slot.lifeRemainingSec = ROCKET_LIFETIME_SEC;
      launched++;
    }
    if (launched > 0) {
      turret.rocketCooldownSec = ROCKET_FIRE_INTERVAL_SEC;
      turret.rocketFlashTimerSec = ROCKET_FLASH_SEC;
      turret.rocketsFired += launched;
      evt.firedRocket = true;
    }
  }

  // 4. Advance Active Projectiles (with ProNav-style guidance on Rockets) + Swept Segment Hit Detection
  for (let i = 0; i < projectiles.length; i++) {
    const p = projectiles[i];
    if (!p.active) continue;
    p.lifeRemainingSec -= dt;
    if (p.lifeRemainingSec <= 0) {
      p.active = false;
      continue;
    }

    if (p.kind === 'rocket') {
      const guidedTarget =
        (p.targetId !== null ? findActiveTargetById(targets, p.targetId) : null) ??
        getNearestActiveTarget(p.worldPosition, shipOrientation, targets);
      if (guidedTarget) {
        const leadPt = solveBallisticLeadPoint(
          p.worldPosition,
          { x: 0, y: 0, z: 0 },
          guidedTarget.worldPosition,
          guidedTarget.velocityWorld,
          ROCKET_BASE_SPEED_MPS + ROCKET_LEAD_SPEED_BIAS_MPS
        );
        const desiredDir = normalizeVec3({
          x: leadPt.x - p.worldPosition.x,
          y: leadPt.y - p.worldPosition.y,
          z: leadPt.z - p.worldPosition.z,
        });
        const currSpeed = lengthVec3(p.velocityWorld);
        const nextSpeed = Math.min(
          ROCKET_MAX_SPEED_MPS,
          Math.max(ROCKET_BASE_SPEED_MPS, currSpeed + ROCKET_ACCEL_MPS2 * dt)
        );
        const invCurr = currSpeed > 1e-6 ? 1 / currSpeed : 0;
        const steerBlend = clamp(dt * ROCKET_STEER_GAIN, 0, 1);
        const bx = p.velocityWorld.x * invCurr + (desiredDir.x - p.velocityWorld.x * invCurr) * steerBlend;
        const by = p.velocityWorld.y * invCurr + (desiredDir.y - p.velocityWorld.y * invCurr) * steerBlend;
        const bz = p.velocityWorld.z * invCurr + (desiredDir.z - p.velocityWorld.z * invCurr) * steerBlend;
        const bLen = Math.sqrt(bx * bx + by * by + bz * bz);
        if (bLen > 1e-6) {
          const scale = nextSpeed / bLen;
          p.velocityWorld.x = bx * scale;
          p.velocityWorld.y = by * scale;
          p.velocityWorld.z = bz * scale;
        }
      }
    }

    p.prevWorldPosition.x = p.worldPosition.x;
    p.prevWorldPosition.y = p.worldPosition.y;
    p.prevWorldPosition.z = p.worldPosition.z;
    p.worldPosition.x += p.velocityWorld.x * dt;
    p.worldPosition.y += p.velocityWorld.y * dt;
    p.worldPosition.z += p.velocityWorld.z * dt;

    const radiusPadding = p.kind === 'rocket' ? ROCKET_PROXIMITY_RADIUS_M : KINETIC_HIT_PADDING_M;
    for (let j = 0; j < targets.length; j++) {
      const target = targets[j];
      if (target.destroyed) continue;
      const distSq = segmentToPointDistSq(
        p.prevWorldPosition,
        p.worldPosition,
        target.worldPosition
      );
      const hitRadius = target.radiusMeters + radiusPadding;
      if (distSq <= hitRadius * hitRadius) {
        p.active = false;
        target.hp = Math.max(0, target.hp - p.damage);
        target.hitFlashTimerSec = TARGET_HIT_FLASH_SEC;
        turret.hitsScored += 1;
        evt.hitPositionWorld = {
          x: target.worldPosition.x,
          y: target.worldPosition.y,
          z: target.worldPosition.z,
        };

        const weaponTag =
          p.kind === 'cannon' ? 'Rail Hit' : p.kind === 'rocket' ? 'Rocket Impact' : 'PDS Pen';
        if (target.hp <= 0) {
          target.destroyed = true;
          target.koTimerSec = TARGET_KO_DISSOLVE_SEC;
          turret.lastHitLabel = `Destroyed ${target.name} (${weaponTag})`;
          evt.targetDestroyed = true;
        } else {
          turret.lastHitLabel = `${weaponTag} · ${target.name} (${target.hp} HP)`;
        }
        turret.lastHitTimerSec = HIT_LABEL_HOLD_SEC;
        break;
      }
    }
  }

  return evt;
}
