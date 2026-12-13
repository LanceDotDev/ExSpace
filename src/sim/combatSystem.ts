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

// Tuned muzzle velocities across all 3 blueprint weapon systems
export const TURRET_MUZZLE_SPEED_MPS = 780;
export const TURRET_FIRE_INTERVAL_SEC = 0.14;
export const CANNON_MUZZLE_SPEED_MPS = 1520;
export const CANNON_FIRE_INTERVAL_SEC = 0.48;
export const ROCKET_BASE_SPEED_MPS = 320;
export const ROCKET_FIRE_INTERVAL_SEC = 1.1;
export const TURRET_MAX_PROJECTILES = 72;
export const TURRET_BASE_SLEW_RAD_S = 4.4;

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
 * Because rounds inherit full shooter velocity (v_round = v_shooter + u_aim * muzzleSpeed),
 * the relative velocity between target and shooter is (v_target - v_shooter), so aiming at
 * p_target + (v_target - v_shooter) * t guarantees a direct intercept on moving targets.
 */
export function solveBallisticLeadPoint(
  shooterPos: DoubleVector3,
  shooterVel: Vec3,
  targetPos: DoubleVector3,
  targetVel: Vec3,
  projectileSpeedMps: number
): DoubleVector3 {
  const relPos = subVec3(targetPos, shooterPos);
  const relVel = subVec3(targetVel, shooterVel);
  const a = dotVec3(relVel, relVel) - projectileSpeedMps * projectileSpeedMps;
  const b = 2 * dotVec3(relPos, relVel);
  const c = dotVec3(relPos, relPos);

  let t = lengthVec3(relPos) / Math.max(1, projectileSpeedMps);
  if (Math.abs(a) > 1e-4) {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sqrtD = Math.sqrt(disc);
      const t1 = (-b - sqrtD) / (2 * a);
      const t2 = (-b + sqrtD) / (2 * a);
      const candidates = [t1, t2].filter((v) => v > 0.005);
      if (candidates.length > 0) {
        t = Math.min(...candidates);
      }
    }
  } else if (Math.abs(b) > 1e-4) {
    const linearT = -c / b;
    if (linearT > 0.005) t = linearT;
  }
  t = clamp(t, 0, 5.0);

  return {
    x: targetPos.x + relVel.x * t,
    y: targetPos.y + relVel.y * t,
    z: targetPos.z + relVel.z * t,
  };
}

export function getNearestActiveTarget(
  shipTruePos: DoubleVector3,
  shipOrientation: Quat,
  targets: TargetDrone[]
): TargetDrone | null {
  const shipForwardWorld = rotateVec3ByQuat({ x: 0, y: 0, z: -1 }, shipOrientation);
  let bestTarget: TargetDrone | null = null;
  let bestScore = Infinity;

  for (const t of targets) {
    if (t.destroyed) continue;
    const toTarget = subVec3(t.worldPosition, shipTruePos);
    const dist = lengthVec3(toTarget);
    if (dist < 1) continue;
    const dir = scaleVec3(toTarget, 1 / dist);
    const forwardDot = dotVec3(shipForwardWorld, dir);
    const score = dist * (forwardDot > 0.2 ? 0.65 : 1.35);
    if (score < bestScore) {
      bestScore = score;
      bestTarget = t;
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
  dt: number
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
  for (const t of targets) {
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
      t.velocityWorld = {
        x: (nx - t.worldPosition.x) / dt,
        y: (ny - t.worldPosition.y) / dt,
        z: (nz - t.worldPosition.z) / dt,
      };
      t.worldPosition.x = nx;
      t.worldPosition.y = ny;
      t.worldPosition.z = nz;
    } else {
      t.velocityWorld = { x: 0, y: 0, z: 0 };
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

  const dorsalDesiredDir: Vec3 = {
    x: desiredDirLocal.x,
    y: clamp(desiredDirLocal.y, -0.06, 0.92),
    z: desiredDirLocal.z,
  };
  const ventralDesiredDir: Vec3 = {
    x: desiredDirLocal.x,
    y: clamp(desiredDirLocal.y, -0.92, 0.06),
    z: desiredDirLocal.z,
  };

  const dorsalTargetYaw = Math.atan2(-dorsalDesiredDir.x, -dorsalDesiredDir.z);
  const dorsalTargetPitch = clamp(
    Math.atan2(dorsalDesiredDir.y, Math.max(0.01, Math.hypot(dorsalDesiredDir.x, dorsalDesiredDir.z))),
    -0.08,
    1.15
  );
  const ventralTargetYaw = Math.atan2(-ventralDesiredDir.x, -ventralDesiredDir.z);
  const ventralTargetPitch = clamp(
    Math.atan2(ventralDesiredDir.y, Math.max(0.01, Math.hypot(ventralDesiredDir.x, ventralDesiredDir.z))),
    -1.15,
    0.08
  );

  // Turret slew slows down above 4.5G
  const gPenalty = pilotGMag > 4.5 ? clamp(1 - (pilotGMag - 4.5) * 0.14, 0.25, 1) : 1;
  const maxStep = TURRET_BASE_SLEW_RAD_S * gPenalty * dt;

  turret.yawRad = stepAngularToward(turret.yawRad, dorsalTargetYaw, maxStep);
  turret.pitchRad += clamp(dorsalTargetPitch - turret.pitchRad, -maxStep, maxStep);
  turret.ventralYawRad = stepAngularToward(turret.ventralYawRad, ventralTargetYaw, maxStep);
  turret.ventralPitchRad += clamp(ventralTargetPitch - turret.ventralPitchRad, -maxStep, maxStep);

  // Decrement timers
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
    const dorsalEngaged = desiredDirLocal.y >= -0.09;
    const ventralEngaged = desiredDirLocal.y <= 0.09;
    let firedAnyPdc = false;

    if (dorsalEngaged) {
      const slot = projectiles.find((p) => !p.active);
      if (slot) {
        const cosP = Math.cos(turret.pitchRad);
        const localAimDir = normalizeVec3({
          x: -Math.sin(turret.yawRad) * cosP,
          y: Math.sin(turret.pitchRad),
          z: -Math.cos(turret.yawRad) * cosP,
        });
        const worldAimDir = rotateVec3ByQuat(localAimDir, shipOrientation);
        slot.active = true;
        slot.kind = 'pdc';
        slot.damage = 35;
        slot.targetId = null;
        slot.worldPosition = addVec3(dorsalWorldPos, scaleVec3(worldAimDir, 1.5));
        slot.prevWorldPosition = { ...slot.worldPosition };
        slot.velocityWorld = addVec3(shipVelWorld, scaleVec3(worldAimDir, TURRET_MUZZLE_SPEED_MPS));
        slot.lifeRemainingSec = 3.2;
        turret.muzzleFlashTimerSec = 0.055;
        turret.shotsFired += 1;
        firedAnyPdc = true;
      }
    }

    if (ventralEngaged) {
      const slot = projectiles.find((p) => !p.active);
      if (slot) {
        const cosP = Math.cos(turret.ventralPitchRad);
        const localAimDir = normalizeVec3({
          x: -Math.sin(turret.ventralYawRad) * cosP,
          y: Math.sin(turret.ventralPitchRad),
          z: -Math.cos(turret.ventralYawRad) * cosP,
        });
        const worldAimDir = rotateVec3ByQuat(localAimDir, shipOrientation);
        slot.active = true;
        slot.kind = 'pdc';
        slot.damage = 35;
        slot.targetId = null;
        slot.worldPosition = addVec3(ventralWorldPos, scaleVec3(worldAimDir, 1.5));
        slot.prevWorldPosition = { ...slot.worldPosition };
        slot.velocityWorld = addVec3(shipVelWorld, scaleVec3(worldAimDir, TURRET_MUZZLE_SPEED_MPS));
        slot.lifeRemainingSec = 3.2;
        turret.ventralMuzzleFlashTimerSec = 0.055;
        turret.shotsFired += 1;
        firedAnyPdc = true;
      }
    }

    if (firedAnyPdc) {
      turret.cooldownSec = TURRET_FIRE_INTERVAL_SEC;
      evt.fired = true;
    }
  }

  // 3B. Fire Twin Fixed Bow Railgun Cannons (from Port & Starboard nose muzzles along -Z boresight)
  if (fireCannonsRequested && turret.cannonCooldownSec <= 0) {
    const forwardWorld = rotateVec3ByQuat({ x: 0, y: 0, z: -1 }, shipOrientation);
    let spawned = 0;
    for (const muzzleX of [-0.46, 0.46]) {
      const slot = projectiles.find((p) => !p.active);
      if (!slot) break;
      const muzzleLocal: Vec3 = { x: muzzleX, y: -0.22, z: -9.6 };
      const muzzleWorld = addVec3(shipTruePos, rotateVec3ByQuat(muzzleLocal, shipOrientation));
      slot.active = true;
      slot.kind = 'cannon';
      slot.damage = 75;
      slot.targetId = null;
      slot.worldPosition = muzzleWorld;
      slot.prevWorldPosition = { ...muzzleWorld };
      slot.velocityWorld = addVec3(shipVelWorld, scaleVec3(forwardWorld, CANNON_MUZZLE_SPEED_MPS));
      slot.lifeRemainingSec = 2.6;
      spawned++;
    }
    if (spawned > 0) {
      turret.cannonCooldownSec = CANNON_FIRE_INTERVAL_SEC;
      turret.cannonFlashTimerSec = 0.11;
      turret.cannonsFired += spawned;
      evt.firedCannon = true;
    }
  }

  // 3C. Fire Guided Micro-Rocket Salvo from Forward VLS Cheek Cells
  if (fireRocketsRequested && turret.rocketCooldownSec <= 0) {
    const vlsOffsets: Vec3[] = [
      { x: -1.24, y: 0.68, z: -2.4 },
      { x: 1.24, y: 0.68, z: -2.4 },
    ];
    let launched = 0;
    for (const podLocal of vlsOffsets) {
      const slot = projectiles.find((p) => !p.active);
      if (!slot) break;
      const ejectLocal = normalizeVec3({
        x: podLocal.x < 0 ? -0.26 : 0.26,
        y: 0.16,
        z: -1.0,
      });
      const ejectWorld = rotateVec3ByQuat(ejectLocal, shipOrientation);
      const podWorld = addVec3(shipTruePos, rotateVec3ByQuat(podLocal, shipOrientation));
      slot.active = true;
      slot.kind = 'rocket';
      slot.damage = 95;
      slot.targetId = activeLock ? activeLock.id : null;
      slot.worldPosition = podWorld;
      slot.prevWorldPosition = { ...podWorld };
      slot.velocityWorld = addVec3(shipVelWorld, scaleVec3(ejectWorld, ROCKET_BASE_SPEED_MPS));
      slot.lifeRemainingSec = 5.5;
      launched++;
    }
    if (launched > 0) {
      turret.rocketCooldownSec = ROCKET_FIRE_INTERVAL_SEC;
      turret.rocketFlashTimerSec = 0.18;
      turret.rocketsFired += launched;
      evt.firedRocket = true;
    }
  }

  // 4. Advance Active Projectiles (including ProNav-style guidance on Rockets) + Swept Segment Hit Detection
  for (const p of projectiles) {
    if (!p.active) continue;
    p.lifeRemainingSec -= dt;
    if (p.lifeRemainingSec <= 0) {
      p.active = false;
      continue;
    }

    // Guided micro-rocket steering toward locked/lead target
    if (p.kind === 'rocket') {
      const guidedTarget =
        (p.targetId !== null
          ? targets.find((t) => t.id === p.targetId && !t.destroyed)
          : undefined) ?? getNearestActiveTarget(p.worldPosition, shipOrientation, targets);
      if (guidedTarget) {
        const leadPt = solveBallisticLeadPoint(
          p.worldPosition,
          { x: 0, y: 0, z: 0 },
          guidedTarget.worldPosition,
          guidedTarget.velocityWorld,
          ROCKET_BASE_SPEED_MPS + 140
        );
        const desiredDir = normalizeVec3(subVec3(leadPt, p.worldPosition));
        const speedNow = Math.min(540, Math.max(ROCKET_BASE_SPEED_MPS, lengthVec3(p.velocityWorld) + 180 * dt));
        const currDir = normalizeVec3(p.velocityWorld);
        const steerBlend = clamp(dt * 4.5, 0, 1);
        const nextDir = normalizeVec3({
          x: currDir.x + (desiredDir.x - currDir.x) * steerBlend,
          y: currDir.y + (desiredDir.y - currDir.y) * steerBlend,
          z: currDir.z + (desiredDir.z - currDir.z) * steerBlend,
        });
        p.velocityWorld = scaleVec3(nextDir, speedNow);
      }
    }

    p.prevWorldPosition = { ...p.worldPosition };
    p.worldPosition = addVec3(p.worldPosition, scaleVec3(p.velocityWorld, dt));

    for (const target of targets) {
      if (target.destroyed) continue;
      const distSq = segmentToPointDistSq(
        p.prevWorldPosition,
        p.worldPosition,
        target.worldPosition
      );
      const hitRadius = target.radiusMeters + (p.kind === 'rocket' ? 2.2 : 0.7);
      if (distSq <= hitRadius * hitRadius) {
        p.active = false;
        target.hp = Math.max(0, target.hp - p.damage);
        target.hitFlashTimerSec = 0.08;
        turret.hitsScored += 1;
        evt.hitPositionWorld = { ...target.worldPosition };

        const weaponTag =
          p.kind === 'cannon' ? 'Rail Hit' : p.kind === 'rocket' ? 'Rocket Impact' : 'PDS Pen';
        if (target.hp <= 0) {
          target.destroyed = true;
          target.koTimerSec = 0.4;
          turret.lastHitLabel = `Destroyed ${target.name} (${weaponTag})`;
          evt.targetDestroyed = true;
        } else {
          turret.lastHitLabel = `${weaponTag} · ${target.name} (${target.hp} HP)`;
        }
        turret.lastHitTimerSec = 1.6;
        break;
      }
    }
  }

  return evt;
}
