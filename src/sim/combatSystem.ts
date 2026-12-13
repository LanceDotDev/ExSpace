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

export interface ProjectileBolt {
  active: boolean;
  worldPosition: DoubleVector3;
  prevWorldPosition: DoubleVector3;
  velocityWorld: Vec3;
  lifeRemainingSec: number;
}

export interface TurretState {
  localOffset: Vec3;
  yawRad: number;
  pitchRad: number;
  cooldownSec: number;
  muzzleFlashTimerSec: number;
  shotsFired: number;
  hitsScored: number;
  lastHitLabel: string;
  lastHitTimerSec: number;
}

export const TURRET_MUZZLE_SPEED_MPS = 1150;
export const TURRET_FIRE_INTERVAL_SEC = 0.14;
export const TURRET_MAX_PROJECTILES = 48;
export const TURRET_BASE_SLEW_RAD_S = 3.2;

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
    { name: 'Drone-01 · Range Alpha', pos: { x: -32, y: 12, z: -220 }, orbitR: 18, orbitSpeed: 0.35, phase: 0, radius: 7.5, hp: 100 },
    { name: 'Drone-02 · Strafe Beta', pos: { x: 48, y: -14, z: -380 }, orbitR: 28, orbitSpeed: 0.45, phase: 1.4, radius: 7.5, hp: 100 },
    { name: 'Hulk-03 · Armored Frigate', pos: { x: -65, y: 36, z: -640 }, orbitR: 0, orbitSpeed: 0, phase: 0, radius: 11.5, hp: 220 },
    { name: 'Drone-04 · Orbital Flanker', pos: { x: 90, y: 22, z: -980 }, orbitR: 42, orbitSpeed: 0.5, phase: 2.3, radius: 8.0, hp: 120 },
    { name: 'Drone-05 · Deep Boundary', pos: { x: -45, y: -26, z: -1580 }, orbitR: 35, orbitSpeed: 0.4, phase: 0.8, radius: 8.5, hp: 140 },
    { name: 'Hulk-06 · Long Range Target', pos: { x: 35, y: 18, z: -2240 }, orbitR: 0, orbitSpeed: 0, phase: 0, radius: 12.0, hp: 240 },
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

export function createInitialProjectilePool(): ProjectileBolt[] {
  const pool: ProjectileBolt[] = [];
  for (let i = 0; i < TURRET_MAX_PROJECTILES; i++) {
    pool.push({
      active: false,
      worldPosition: { x: 0, y: 0, z: 0 },
      prevWorldPosition: { x: 0, y: 0, z: 0 },
      velocityWorld: { x: 0, y: 0, z: 0 },
      lifeRemainingSec: 0,
    });
  }
  return pool;
}

export function createInitialTurretState(): TurretState {
  return {
    localOffset: { x: 0, y: 1.75, z: -2.4 },
    yawRad: 0,
    pitchRad: 0.04,
    cooldownSec: 0,
    muzzleFlashTimerSec: 0,
    shotsFired: 0,
    hitsScored: 0,
    lastHitLabel: '',
    lastHitTimerSec: 0,
  };
}

/**
 * Computes first-order / quadratic intercept point for ballistic lead reticle.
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
      const candidates = [t1, t2].filter((v) => v > 0.01);
      if (candidates.length > 0) {
        t = Math.min(...candidates);
      }
    }
  }
  t = clamp(t, 0, 4.5);

  return {
    x: targetPos.x + targetVel.x * t - shooterVel.x * t * 0.25,
    y: targetPos.y + targetVel.y * t - shooterVel.y * t * 0.25,
    z: targetPos.z + targetVel.z * t - shooterVel.z * t * 0.25,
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
    // Prefer targets roughly in front or close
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
  hitPositionWorld: DoubleVector3 | null;
  targetDestroyed: boolean;
}

/**
 * Updates moving target drones, slews dorsal turret (with G-load slew penalty),
 * fires swept-raycast PDC rounds, and resolves hits against targets.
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
  elapsedSec: number,
  dt: number
): CombatStepEvent {
  const evt: CombatStepEvent = {
    fired: false,
    hitPositionWorld: null,
    targetDestroyed: false,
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

  // 2. Slew Dorsal Turret toward nearest active target (or ship forward boresight)
  const turretWorldPos: DoubleVector3 = addVec3(
    shipTruePos,
    rotateVec3ByQuat(turret.localOffset, shipOrientation)
  );
  const lockTarget = getNearestActiveTarget(shipTruePos, shipOrientation, targets);

  let desiredDirLocal: Vec3 = { x: 0, y: 0.04, z: -1 };
  if (lockTarget) {
    const leadWorld = solveBallisticLeadPoint(
      turretWorldPos,
      shipVelWorld,
      lockTarget.worldPosition,
      lockTarget.velocityWorld,
      TURRET_MUZZLE_SPEED_MPS
    );
    const toLeadWorld = subVec3(leadWorld, turretWorldPos);
    const toLeadLocal = normalizeVec3(inverseRotateVec3ByQuat(toLeadWorld, shipOrientation));
    // Clamp turret to upper hemisphere (avoid shooting through own hull)
    if (toLeadLocal.z < 0.35) {
      desiredDirLocal = {
        x: toLeadLocal.x,
        y: clamp(toLeadLocal.y, -0.08, 0.85),
        z: toLeadLocal.z,
      };
    }
  }

  const targetYaw = Math.atan2(-desiredDirLocal.x, -desiredDirLocal.z);
  const horizLen = Math.hypot(desiredDirLocal.x, desiredDirLocal.z);
  const targetPitch = clamp(Math.atan2(desiredDirLocal.y, Math.max(0.01, horizLen)), -0.1, 1.15);

  // Turret slew slows down above 4.5G (GAME_SPEC.md requirement)
  const gPenalty = pilotGMag > 4.5 ? clamp(1 - (pilotGMag - 4.5) * 0.14, 0.25, 1) : 1;
  const maxStep = TURRET_BASE_SLEW_RAD_S * gPenalty * dt;

  let dyaw = targetYaw - turret.yawRad;
  while (dyaw > Math.PI) dyaw -= Math.PI * 2;
  while (dyaw < -Math.PI) dyaw += Math.PI * 2;
  turret.yawRad += clamp(dyaw, -maxStep, maxStep);
  turret.pitchRad += clamp(targetPitch - turret.pitchRad, -maxStep, maxStep);

  // 3. Fire PDC / Railgun Round
  turret.cooldownSec = Math.max(0, turret.cooldownSec - dt);
  turret.muzzleFlashTimerSec = Math.max(0, turret.muzzleFlashTimerSec - dt);
  turret.lastHitTimerSec = Math.max(0, turret.lastHitTimerSec - dt);

  if (fireRequested && turret.cooldownSec <= 0) {
    const slot = projectiles.find((p) => !p.active);
    if (slot) {
      const cosP = Math.cos(turret.pitchRad);
      const localAimDir: Vec3 = normalizeVec3({
        x: -Math.sin(turret.yawRad) * cosP,
        y: Math.sin(turret.pitchRad),
        z: -Math.cos(turret.yawRad) * cosP,
      });
      const worldAimDir = rotateVec3ByQuat(localAimDir, shipOrientation);

      slot.active = true;
      slot.worldPosition = addVec3(turretWorldPos, scaleVec3(worldAimDir, 1.5));
      slot.prevWorldPosition = { ...slot.worldPosition };
      slot.velocityWorld = addVec3(
        shipVelWorld,
        scaleVec3(worldAimDir, TURRET_MUZZLE_SPEED_MPS)
      );
      slot.lifeRemainingSec = 2.8;

      turret.cooldownSec = TURRET_FIRE_INTERVAL_SEC;
      turret.muzzleFlashTimerSec = 0.055;
      turret.shotsFired += 1;
      evt.fired = true;
    }
  }

  // 4. Advance Active Projectiles + Swept Segment Ray-Sphere Hit Detection (zero tunneling)
  for (const p of projectiles) {
    if (!p.active) continue;
    p.lifeRemainingSec -= dt;
    if (p.lifeRemainingSec <= 0) {
      p.active = false;
      continue;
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
      const hitRadius = target.radiusMeters + 0.6;
      if (distSq <= hitRadius * hitRadius) {
        p.active = false;
        target.hp = Math.max(0, target.hp - 35);
        target.hitFlashTimerSec = 0.08;
        turret.hitsScored += 1;
        evt.hitPositionWorld = { ...target.worldPosition };

        if (target.hp <= 0) {
          target.destroyed = true;
          target.koTimerSec = 0.4;
          turret.lastHitLabel = `Destroyed ${target.name}`;
          evt.targetDestroyed = true;
        } else {
          turret.lastHitLabel = `Armor Pen · ${target.name} (${target.hp} HP)`;
        }
        turret.lastHitTimerSec = 1.6;
        break;
      }
    }
  }

  return evt;
}
