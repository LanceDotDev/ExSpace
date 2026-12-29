import {
  DoubleVector3,
  Quat,
  Vec3,
  clamp,
  dotVec3,
  inverseRotateVec3ByQuat,
  lengthVec3,
  normalizeVec3,
  rotateVec3ByQuat,
  segmentToPointDistSq,
} from './mathTypes';
import { solveBallisticLeadPoint } from './combatSystem';
import {
  DamageModuleState,
  DebrisChunkEvent,
  ExplosionKind,
  ImpactReplayRecord,
  PdcFireMode,
  PendingExplosionEvent,
  WARHEAD_ORDER,
  WARHEAD_SPECS,
  WarheadType,
  buildDefaultCorvetteDamageZones,
  buildEnemyCorvetteDamageZones,
  computeSubsystemMultipliers,
  createMissileFragmentChunks,
  createShipBreakupChunks,
  resolveKineticImpact,
  resolveStandoffBlast,
  tickDamageZones,
  worldRayToLocal,
} from './damageSystem';

export type { PdcFireMode, WarheadType, ExplosionKind, DebrisChunkEvent, PendingExplosionEvent, ImpactReplayRecord };
export { WARHEAD_ORDER, WARHEAD_SPECS };

export type LevelId = 1 | 2;

export type ObstacleKind = 'asteroid' | 'debris' | 'hazard';

export interface SpaceObstacle {
  id: number;
  name: string;
  kind: ObstacleKind;
  worldPosition: DoubleVector3;
  basePosition: DoubleVector3;
  velocityWorld: Vec3;
  /** Optional oscillation/drift axis for moving obstacles */
  moveAxis: Vec3;
  moveAmplitudeM: number;
  moveSpeedRadS: number;
  movePhase: number;
  /** Visual tumble rotation speed (rad/s) */
  tumbleRate: Vec3;
  radiusMeters: number;
  massKg: number;
  hp: number;
  maxHp: number;
  destructible: boolean;
  destroyed: boolean;
  hitFlashTimerSec: number;
}

export type EnemyAiState =
  | 'scanning'
  | 'locking'
  | 'computing_solution'
  | 'ready'
  | 'cooldown'
  | 'empty';

export interface EnemyMissileShip {
  id: number;
  name: string;
  worldPosition: DoubleVector3;
  basePosition: DoubleVector3;
  velocityWorld: Vec3;
  orientation: Quat;
  orbitAxis: Vec3;
  orbitRadiusM: number;
  orbitSpeedRadS: number;
  orbitPhase: number;
  radiusMeters: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  koTimerSec: number;
  hitFlashTimerSec: number;
  aiState: EnemyAiState;
  lockProgress01: number;
  lockDurationSec: number;
  /** Firing solution calculation progress (0..1) mirroring player's bow torpedo computer */
  solutionProgress01: number;
  solutionDurationSec: number;
  fireCooldownSec: number;
  fireIntervalSec: number;
  missilesRemaining: number;
  maxMissiles: number;
  /** Optional obstacle ID that this enemy initially uses as cover */
  coverObstacleId: number | null;
  /** Modular internal/armor OBB zones for dynamic penetration & replay */
  damageZones: DamageModuleState[];
}

export type TorpedoOwner = 'player' | 'enemy';

export type TorpedoFlightMode =
  | 'eject'
  | 'dumb'
  | 'guided'
  | 'evading_obstacle'
  | 'retargeting';

export interface TorpedoRcsFlags {
  pitch: number; // -1..1
  yaw: number; // -1..1
  roll: number; // -1..1
  intensity: number; // 0..1
}

export interface TorpedoMissile {
  id: number;
  active: boolean;
  owner: TorpedoOwner;
  worldPosition: DoubleVector3;
  prevWorldPosition: DoubleVector3;
  velocityWorld: Vec3;
  /** Forward unit direction axis of the torpedo hull (slewable by micro-RCS) */
  forwardWorld: Vec3;
  lifeRemainingSec: number;
  ageSec: number;
  deltaVRemainingMps: number;
  maxDeltaVMps: number;
  driveBurn01: number;
  targetId: number | null; // enemy ship id (player missile) or -1 (player ship)
  hasSolution: boolean;
  solutionAssignedPostLaunch: boolean;
  flightMode: TorpedoFlightMode;
  avoidingObstacle: boolean;
  closestDistToTargetM: number;
  retargetCount: number;
  hp: number;
  maxHp: number;
  radiusMeters: number;
  rcs: TorpedoRcsFlags;
  /** Payload type ('ap_penetrator' | 'nuke_1mt' | 'tungsten_dart' | 'flak_prox') */
  warheadType: WarheadType;
  /** True for slim unguided tungsten decoy darts released to saturate PDCs */
  isDecoy?: boolean;
  /** True once a tungsten_dart torpedo has deployed its decoy dart cluster */
  decoyDeployed?: boolean;
}

export type PdcHardpointId = 'top' | 'bot' | 'port' | 'stbd';

export type PdcStatus =
  | 'stowed'
  | 'deploying'
  | 'ready'
  | 'auto-track'
  | 'manual'
  | 'firing'
  | 'reloading'
  | 'offline';

export interface PdcTurretUnit {
  id: PdcHardpointId;
  code: string; // e.g. '01 TOP'
  label: string;
  localOffset: Vec3;
  /** Outward mount normal in ship-local space; used for hull self-avoidance cone */
  outwardNormalLocal: Vec3;
  /** Visual deploy progress: 0 = stowed flush, 1 = fully popped out */
  deployProgress01: number;
  /** Turret yaw angle around local outward axis (world-relative local solver) */
  yawRad: number;
  /** Turret pitch elevation relative to mount deck plane */
  pitchRad: number;
  /** Current world-space aim direction vector */
  aimDirWorld: Vec3;
  /** Current world-space muzzle origin */
  muzzleWorldPos: DoubleVector3;
  /** Projected aim point in world space (for faint War Thunder naval reticles) */
  aimPointWorld: DoubleVector3;
  /** 6-barrel rotary spin angle (rad) */
  barrelSpinAngleRad: number;
  /** Spin angular speed (rad/s) */
  barrelSpinSpeedRadS: number;
  ammo: number;
  maxAmmo: number;
  reloadTimerSec: number;
  reloadDurationSec: number;
  fireCooldownSec: number;
  muzzleFlashTimerSec: number;
  status: PdcStatus;
  /** Identifier of current engaged target, if any */
  targetKind: 'none' | 'missile' | 'hazard' | 'enemy' | 'manual';
  targetId: number | null;
  firingThisTick: boolean;
  /** Effective CIWS slew speed (rad/s) after directional G-force penalty */
  effectiveSlewRadS: number;
  /** Multiplier 0..1 showing G-force slew degradation */
  gSlewFactor01: number;
  shotsFired: number;
}

export interface PdcTracerRound {
  active: boolean;
  worldPosition: DoubleVector3;
  prevWorldPosition: DoubleVector3;
  velocityWorld: Vec3;
  lifeRemainingSec: number;
  damage: number;
  turretId: PdcHardpointId;
  isFlak?: boolean;
  isPellet?: boolean;
}

export type AlertLevel = 'clear' | 'lock' | 'missile' | 'critical';

export interface AlertStatus {
  level: AlertLevel;
  lockingEnemyCount: number;
  solvingEnemyCount: number;
  incomingMissileCount: number;
  closestMissileDistM: number;
  closestMissileEtaSec: number;
  maxLockProgress01: number;
  maxSolutionProgress01: number;
}

export interface Level2StepEvent {
  pdcShotsCount: number;
  torpedoLaunched: boolean;
  enemyTorpedoLaunched: boolean;
  playerLockAcquired: boolean;
  playerDatalinkAssigned: boolean;
  enemyLockStarted: boolean;
  enemySolutionStarted: boolean;
  missileIntercepted: boolean;
  hazardDestroyed: boolean;
  enemyHit: boolean;
  enemyDestroyed: boolean;
  playerCollision: boolean;
  collisionMomentumNs: number;
  collisionDamageHp: number;
  playerHitByMissile: boolean;
  alertEscalatedTo: AlertLevel | null;
  explosionPositions: DoubleVector3[];
  pendingExplosions: PendingExplosionEvent[];
  pendingDebrisChunks: DebrisChunkEvent[];
  hitLabel: string | null;
  gatlingFiredCount?: number;
  flakFiredCount?: number;
  flakAirburstCount?: number;
  shotgunFiredCount?: number;
  decoyReleasedCount?: number;
  cookOffCount?: number;
  nukeDetonated?: boolean;
  slowMoTriggered?: boolean;
  newEnemyReplay: ImpactReplayRecord | null;
  newPlayerHitReplay: ImpactReplayRecord | null;
}

export interface Level2State {
  /** True for combat arenas that end when all enemies are destroyed (false for gate/sandbox courses) */
  isCombatArena: boolean;
  hullHp: number;
  maxHullHp: number;
  playerDestroyed: boolean;
  playerDeathCause: string;
  arenaComplete: boolean;
  arenaClearTimeSec: number | null;
  obstacles: SpaceObstacle[];
  enemies: EnemyMissileShip[];
  torpedoes: TorpedoMissile[];
  pdcs: PdcTurretUnit[];
  tracers: PdcTracerRound[];
  /** Player modular damage zones (derived from ShipBlueprint or default corvette) */
  playerDamageZones: DamageModuleState[];
  /** Player selected torpedo warhead payload */
  warheadType: WarheadType;
  /** Player selected PDC fire mode (40mm rotary stream vs close-in flak shotgun burst) */
  pdcFireMode: PdcFireMode;
  /** Latest enemy hit replay for War Thunder-style corner Damage Replay box */
  lastEnemyReplay: ImpactReplayRecord | null;
  /** Lethal player hit replay shown in Death Instant Replay Kill-Cam */
  playerDeathReplay: ImpactReplayRecord | null;
  /** Recent player hit replay history */
  playerHitHistory: ImpactReplayRecord[];
  /** Brief bullet-time / slow-motion state on huge hits & critical kills */
  slowMoTimerSec: number;
  timeScale01: number;
  nextReplayId: number;
  rngSeed: number;
  /** Player single forward bow submarine torpedo tube */
  torpedoMagRemaining: number;
  torpedoMaxMag: number;
  torpedoTubeReloadSec: number;
  torpedoTubeReloadDurationSec: number;
  /** Selected lock target & firing solution */
  selectedEnemyId: number | null;
  lockProgress01: number;
  lockDurationSec: number;
  firingSolutionReady: boolean;
  /** Number of airborne player torpedoes currently without a solution */
  unlinkedPlayerTorpedoes: number;
  /** Manual PDC defense master switch toggled by key "1" (starts stowed/OFF in Level 2) */
  pdcSystemActive: boolean;
  alert: AlertStatus;
  /** Feedback readout banner */
  lastEventLabel: string;
  lastEventTimerSec: number;
  collisionShakeTimerSec: number;
  missilesIntercepted: number;
  hazardsDestroyed: number;
  enemiesDestroyed: number;
  totalTorpedoesFired: number;
  lastEvent: Level2StepEvent;
  nextTorpedoId: number;
}

// --- Level 2 Tunable Physics & Combat Constants ---
export const LEVEL2_PLAYER_MAX_HULL_HP = 1000;
export const SHIP_COLLISION_RADIUS_M = 9.5;
export const COLLISION_RESTITUTION = 0.38;
export const COLLISION_DAMAGE_PER_KNS = 0.0042; // Scaled so moderate rock graze hurts, high-speed slam wrecks
export const COLLISION_MIN_SPEED_MPS = 4.5;

export const LEVEL2_TORPEDO_MAG_SIZE = 10;
export const LEVEL2_TORPEDO_TUBE_RELOAD_SEC = 1.45;
export const PLAYER_LOCK_DURATION_SEC = 1.25;

export const TORPEDO_EJECT_DURATION_SEC = 0.32;
export const TORPEDO_EJECT_SPEED_MPS = 95;
export const TORPEDO_MAX_SPEED_MPS = 410;
export const TORPEDO_MAIN_ACCEL_MPS2 = 165;
export const TORPEDO_RCS_ACCEL_MPS2 = 75;
export const TORPEDO_TURN_RATE_RAD_S = 3.2;
export const TORPEDO_MAX_DELTA_V_MPS = 2600;
export const TORPEDO_MAX_LIFETIME_SEC = 22;
export const TORPEDO_LOOKAHEAD_SEC = 2.0;
export const TORPEDO_CLEARANCE_PADDING_M = 16;
export const TORPEDO_DAMAGE_TO_ENEMY = 160;
export const TORPEDO_DAMAGE_TO_PLAYER = 210;
export const TORPEDO_HIT_RADIUS_PADDING_M = 6.0;
export const TORPEDO_MAX_RETARGETS = 3;

export const PDC_MAX_AMMO = 2000;
export const PDC_RELOAD_DURATION_SEC = 3.2;
export const PDC_FIRE_INTERVAL_SEC = 0.042; // ~1,400+ RPM visual rotary cadence
export const PDC_TRACER_SPEED_MPS = 1280;
export const PDC_TRACER_DAMAGE = 24;
export const PDC_TRACER_LIFETIME_SEC = 1.4;
export const PDC_TRACER_POOL_SIZE = 160;
export const PDC_MISSILE_ENGAGE_RANGE_M = 1350;
export const PDC_HAZARD_ENGAGE_RANGE_M = 700;
export const PDC_CQB_ENEMY_RANGE_M = 540;
export const PDC_BASE_CIWS_SLEW_RAD_S = 3.1;
export const PDC_DEPLOY_RATE_PER_SEC = 2.6;
export const PDC_RETRACT_RATE_PER_SEC = 1.5;
export const PDC_HULL_CLEARANCE_DOT = -0.04;
export const PDC_MAX_TORPEDO_POOL = 64;

const BOW_TORPEDO_TUBE_LOCAL: Vec3 = { x: 0, y: -0.28, z: -8.65 };

const PDC_HARDPOINT_SPECS: Array<{
  id: PdcHardpointId;
  code: string;
  label: string;
  localOffset: Vec3;
  outwardNormalLocal: Vec3;
}> = [
  {
    id: 'top',
    code: '01 TOP',
    label: 'Dorsal 40mm Rotary',
    localOffset: { x: 0, y: 1.52, z: -4.15 },
    outwardNormalLocal: { x: 0, y: 1, z: 0 },
  },
  {
    id: 'bot',
    code: '02 BOT',
    label: 'Ventral 40mm Rotary',
    localOffset: { x: 0, y: -1.52, z: -4.15 },
    outwardNormalLocal: { x: 0, y: -1, z: 0 },
  },
  {
    id: 'port',
    code: '03 PORT',
    label: 'Port Flank 40mm Rotary',
    localOffset: { x: -2.26, y: 0.0, z: -0.8 },
    outwardNormalLocal: { x: -1, y: 0, z: 0 },
  },
  {
    id: 'stbd',
    code: '04 STBD',
    label: 'Starboard Flank 40mm Rotary',
    localOffset: { x: 2.26, y: 0.0, z: -0.8 },
    outwardNormalLocal: { x: 1, y: 0, z: 0 },
  },
];

function createEmptyEvent(): Level2StepEvent {
  return {
    pdcShotsCount: 0,
    torpedoLaunched: false,
    enemyTorpedoLaunched: false,
    playerLockAcquired: false,
    playerDatalinkAssigned: false,
    enemyLockStarted: false,
    enemySolutionStarted: false,
    missileIntercepted: false,
    hazardDestroyed: false,
    enemyHit: false,
    enemyDestroyed: false,
    playerCollision: false,
    collisionMomentumNs: 0,
    collisionDamageHp: 0,
    playerHitByMissile: false,
    alertEscalatedTo: null,
    explosionPositions: [],
    pendingExplosions: [],
    pendingDebrisChunks: [],
    hitLabel: null,
    gatlingFiredCount: 0,
    flakFiredCount: 0,
    flakAirburstCount: 0,
    shotgunFiredCount: 0,
    decoyReleasedCount: 0,
    cookOffCount: 0,
    nukeDetonated: false,
    slowMoTriggered: false,
    newEnemyReplay: null,
    newPlayerHitReplay: null,
  };
}

function createInitialObstacles(): SpaceObstacle[] {
  const specs: Array<{
    name: string;
    kind: ObstacleKind;
    pos: DoubleVector3;
    radius: number;
    massKg: number;
    moveAxis?: Vec3;
    moveAmp?: number;
    moveSpeed?: number;
    phase?: number;
    hp?: number;
    destructible?: boolean;
  }> = [
    // Large static cover boulders placed directly in sightlines between player & enemies
    { name: 'Rock-01 · Shield Slab', kind: 'asteroid', pos: { x: -34, y: 10, z: -315 }, radius: 38, massKg: 8.5e6 },
    { name: 'Rock-02 · East Monolith', kind: 'asteroid', pos: { x: 165, y: -22, z: -540 }, radius: 52, massKg: 1.2e7 },
    { name: 'Rock-03 · High Bastion', kind: 'asteroid', pos: { x: -190, y: 58, z: -760 }, radius: 58, massKg: 1.6e7 },
    { name: 'Derelict-04 · Bulkhead Truss', kind: 'debris', pos: { x: 45, y: 28, z: -980 }, radius: 48, massKg: 9.0e6 },
    { name: 'Rock-05 · Outer Anchor', kind: 'asteroid', pos: { x: -125, y: -35, z: -1340 }, radius: 64, massKg: 2.1e7 },
    { name: 'Rock-06 · Deep Cover', kind: 'asteroid', pos: { x: 210, y: 40, z: -1560 }, radius: 54, massKg: 1.4e7 },

    // Moving asteroids / drifting debris sweeping across firing lanes
    {
      name: 'Drift-07 · Tumbling Shard',
      kind: 'asteroid',
      pos: { x: 0, y: -12, z: -460 },
      radius: 28,
      massKg: 2.4e6,
      moveAxis: { x: 1, y: 0.14, z: 0 },
      moveAmp: 120,
      moveSpeed: 0.34,
      phase: 0.3,
    },
    {
      name: 'Drift-08 · Spinning Hull Plate',
      kind: 'debris',
      pos: { x: -60, y: 20, z: -840 },
      radius: 30,
      massKg: 1.8e6,
      moveAxis: { x: 0.85, y: -0.5, z: 0.1 },
      moveAmp: 145,
      moveSpeed: 0.28,
      phase: 1.9,
    },
    {
      name: 'Drift-09 · Rogue Boulder',
      kind: 'asteroid',
      pos: { x: 95, y: -18, z: -1210 },
      radius: 34,
      massKg: 3.2e6,
      moveAxis: { x: 0.96, y: 0.24, z: 0 },
      moveAmp: 165,
      moveSpeed: 0.25,
      phase: 3.7,
    },

    // Small destructible hazards (debris fragments / proximity canisters) that PDCs can shred
    { name: 'Hazard-10 · Ore Cluster', kind: 'hazard', pos: { x: 42, y: 12, z: -210 }, radius: 5.5, massKg: 8500, hp: 45, destructible: true, moveAxis: { x: 1, y: 0.3, z: 0 }, moveAmp: 22, moveSpeed: 0.65, phase: 0.4 },
    { name: 'Hazard-11 · Stray Mine', kind: 'hazard', pos: { x: -68, y: -12, z: -225 }, radius: 5.0, massKg: 7200, hp: 40, destructible: true, moveAxis: { x: 0.4, y: 1, z: 0 }, moveAmp: 18, moveSpeed: 0.72, phase: 1.2 },
    { name: 'Hazard-12 · Shrapnel Pod', kind: 'hazard', pos: { x: 92, y: 16, z: -380 }, radius: 5.8, massKg: 9400, hp: 50, destructible: true, moveAxis: { x: 0.9, y: -0.3, z: 0.2 }, moveAmp: 34, moveSpeed: 0.52, phase: 2.6 },
    { name: 'Hazard-13 · Loose Fuel Drum', kind: 'hazard', pos: { x: -84, y: 24, z: -510 }, radius: 5.2, massKg: 6800, hp: 40, destructible: true },
    { name: 'Hazard-14 · Minefield Node', kind: 'hazard', pos: { x: 24, y: -22, z: -610 }, radius: 5.4, massKg: 7600, hp: 45, destructible: true, moveAxis: { x: 1, y: 0, z: 0.4 }, moveAmp: 40, moveSpeed: 0.48, phase: 4.1 },
    { name: 'Hazard-15 · Drift Charge', kind: 'hazard', pos: { x: -30, y: 34, z: -720 }, radius: 5.4, massKg: 7900, hp: 45, destructible: true },
  ];

  return specs.map((s, idx) => {
    const moveAxis = s.moveAxis ? normalizeVec3(s.moveAxis) : { x: 0, y: 0, z: 0 };
    return {
      id: idx + 1,
      name: s.name,
      kind: s.kind,
      worldPosition: { ...s.pos },
      basePosition: { ...s.pos },
      velocityWorld: { x: 0, y: 0, z: 0 },
      moveAxis,
      moveAmplitudeM: s.moveAmp ?? 0,
      moveSpeedRadS: s.moveSpeed ?? 0,
      movePhase: s.phase ?? 0,
      tumbleRate: {
        x: (idx % 3 === 0 ? 0.28 : -0.19) * (s.kind === 'hazard' ? 2.4 : 0.7),
        y: (idx % 2 === 0 ? 0.22 : -0.31) * (s.kind === 'hazard' ? 2.2 : 0.6),
        z: 0.14 * (idx % 2 === 0 ? 1 : -1),
      },
      radiusMeters: s.radius,
      massKg: s.massKg,
      hp: s.hp ?? 99999,
      maxHp: s.hp ?? 99999,
      destructible: Boolean(s.destructible),
      destroyed: false,
      hitFlashTimerSec: 0,
    };
  });
}

/**
 * Slow-moving Belt asteroids, derelict plates, and small destructible hazards for Level 1.
 * Placed carefully around the orbital gate corridor (and flanking the Tycho Hab Ring)
 * so every gate center, salvage pod, and spawn stays unobstructed while giving rich
 * drifting cover, momentum collision hazards, and PDC targets.
 */
export function createLevel1Obstacles(): SpaceObstacle[] {
  const specs: Array<{
    name: string;
    kind: ObstacleKind;
    pos: DoubleVector3;
    radius: number;
    massKg: number;
    moveAxis?: Vec3;
    moveAmp?: number;
    moveSpeed?: number;
    phase?: number;
    hp?: number;
    destructible?: boolean;
  }> = [
    // Large slow-drifting Belt asteroids framing the opening corridor (clearly visible from spawn)
    {
      name: 'Belt-01 · Slow Drifter',
      kind: 'asteroid',
      pos: { x: -115, y: 26, z: -260 },
      radius: 26,
      massKg: 4.8e6,
      moveAxis: { x: 0.92, y: -0.2, z: 0.15 },
      moveAmp: 34,
      moveSpeed: 0.16,
      phase: 0.4,
    },
    {
      name: 'Belt-02 · Iron Slab',
      kind: 'asteroid',
      pos: { x: 108, y: -34, z: -410 },
      radius: 32,
      massKg: 6.4e6,
      moveAxis: { x: -0.82, y: 0.35, z: 0.1 },
      moveAmp: 36,
      moveSpeed: 0.14,
      phase: 2.1,
    },
    {
      name: 'Belt-03 · Tumbling Basalt',
      kind: 'asteroid',
      pos: { x: -102, y: -46, z: -560 },
      radius: 30,
      massKg: 5.5e6,
      moveAxis: { x: 0.88, y: 0.25, z: -0.08 },
      moveAmp: 58,
      moveSpeed: 0.18,
      phase: 1.0,
    },
    {
      name: 'Derelict-04 · Hull Truss',
      kind: 'debris',
      pos: { x: -135, y: 55, z: -840 },
      radius: 34,
      massKg: 3.9e6,
      moveAxis: { x: 0.45, y: -0.65, z: 0.2 },
      moveAmp: 46,
      moveSpeed: 0.13,
      phase: 3.3,
    },
    {
      name: 'Belt-05 · Ring-Grazer Rock',
      kind: 'asteroid',
      pos: { x: -24, y: 120, z: -1020 },
      radius: 28,
      massKg: 5.2e6,
      moveAxis: { x: 0.94, y: -0.15, z: 0.18 },
      moveAmp: 48,
      moveSpeed: 0.15,
      phase: 0.8,
    },
    {
      name: 'Belt-06 · Deep Monolith',
      kind: 'asteroid',
      pos: { x: 160, y: 58, z: -1560 },
      radius: 44,
      massKg: 1.1e7,
      moveAxis: { x: -0.9, y: -0.18, z: 0.12 },
      moveAmp: 55,
      moveSpeed: 0.11,
      phase: 4.5,
    },
    {
      name: 'Belt-07 · Corridor Boulder',
      kind: 'asteroid',
      pos: { x: -145, y: -24, z: -1840 },
      radius: 36,
      massKg: 8.2e6,
      moveAxis: { x: 0.96, y: 0.18, z: 0 },
      moveAmp: 62,
      moveSpeed: 0.14,
      phase: 2.7,
    },
    {
      name: 'Derelict-08 · Dock Plate',
      kind: 'debris',
      pos: { x: 145, y: -48, z: -2360 },
      radius: 38,
      massKg: 4.6e6,
      moveAxis: { x: -0.84, y: 0.42, z: 0.15 },
      moveAmp: 58,
      moveSpeed: 0.12,
      phase: 1.5,
    },
    {
      name: 'Belt-09 · Late Drift Slab',
      kind: 'asteroid',
      pos: { x: 75, y: 84, z: -2940 },
      radius: 40,
      massKg: 9.8e6,
      moveAxis: { x: -0.92, y: -0.22, z: 0.1 },
      moveAmp: 68,
      moveSpeed: 0.13,
      phase: 5.0,
    },
    {
      name: 'Belt-10 · Terminal Rock',
      kind: 'asteroid',
      pos: { x: -165, y: 20, z: -3220 },
      radius: 46,
      massKg: 1.3e7,
    },

    // Slow-drifting destructible small hazards (can be shredded by 40mm PDCs or bow railguns)
    {
      name: 'Hazard-11 · Ore Cluster',
      kind: 'hazard',
      pos: { x: 54, y: 22, z: -215 },
      radius: 5.4,
      massKg: 8200,
      hp: 45,
      destructible: true,
      moveAxis: { x: 0.85, y: 0.35, z: 0.1 },
      moveAmp: 22,
      moveSpeed: 0.32,
      phase: 0.5,
    },
    {
      name: 'Hazard-12 · Stray Buoy',
      kind: 'hazard',
      pos: { x: -64, y: -14, z: -330 },
      radius: 5.0,
      massKg: 7400,
      hp: 40,
      destructible: true,
      moveAxis: { x: 0.4, y: 0.9, z: 0.1 },
      moveAmp: 20,
      moveSpeed: 0.36,
      phase: 1.8,
    },
    {
      name: 'Hazard-13 · Cargo Fragment',
      kind: 'hazard',
      pos: { x: 32, y: 38, z: -590 },
      radius: 5.8,
      massKg: 9100,
      hp: 50,
      destructible: true,
      moveAxis: { x: 0.92, y: -0.25, z: 0.12 },
      moveAmp: 26,
      moveSpeed: 0.28,
      phase: 2.9,
    },
    {
      name: 'Hazard-14 · Loose Ore Node',
      kind: 'hazard',
      pos: { x: -48, y: 12, z: -1120 },
      radius: 5.6,
      massKg: 8800,
      hp: 45,
      destructible: true,
      moveAxis: { x: 0.82, y: 0.4, z: 0 },
      moveAmp: 28,
      moveSpeed: 0.25,
      phase: 4.0,
    },
    {
      name: 'Hazard-15 · Drift Canister',
      kind: 'hazard',
      pos: { x: 18, y: -38, z: -1760 },
      radius: 5.2,
      massKg: 7100,
      hp: 40,
      destructible: true,
      moveAxis: { x: 0.95, y: 0.1, z: 0.1 },
      moveAmp: 30,
      moveSpeed: 0.24,
      phase: 0.9,
    },
    {
      name: 'Hazard-16 · Mine Scrap',
      kind: 'hazard',
      pos: { x: -38, y: 24, z: -2520 },
      radius: 5.5,
      massKg: 7900,
      hp: 45,
      destructible: true,
      moveAxis: { x: 0.78, y: -0.5, z: 0.1 },
      moveAmp: 32,
      moveSpeed: 0.26,
      phase: 3.4,
    },
  ];

  return specs.map((s, idx) => {
    const moveAxis = s.moveAxis ? normalizeVec3(s.moveAxis) : { x: 0, y: 0, z: 0 };
    return {
      id: 100 + idx + 1,
      name: s.name,
      kind: s.kind,
      worldPosition: { ...s.pos },
      basePosition: { ...s.pos },
      velocityWorld: { x: 0, y: 0, z: 0 },
      moveAxis,
      moveAmplitudeM: s.moveAmp ?? 0,
      moveSpeedRadS: s.moveSpeed ?? 0,
      movePhase: s.phase ?? 0,
      tumbleRate: {
        x: (idx % 3 === 0 ? 0.14 : -0.11) * (s.kind === 'hazard' ? 2.1 : 0.75),
        y: (idx % 2 === 0 ? 0.11 : -0.16) * (s.kind === 'hazard' ? 1.9 : 0.65),
        z: 0.08 * (idx % 2 === 0 ? 1 : -1),
      },
      radiusMeters: s.radius,
      massKg: s.massKg,
      hp: s.hp ?? 99999,
      maxHp: s.hp ?? 99999,
      destructible: Boolean(s.destructible),
      destroyed: false,
      hitFlashTimerSec: 0,
    };
  });
}

function createInitialEnemies(): EnemyMissileShip[] {
  // 15 staggered hostile missile corvettes spanning 475 m to 1,920 m across ambush arcs & cover rocks
  const specs: Array<{
    name: string;
    pos: DoubleVector3;
    orbitR: number;
    orbitSpeed: number;
    phase: number;
    hp: number;
    initialCooldown: number;
    fireInterval: number;
    lockDuration: number;
    solutionDuration: number;
    coverObstacleId: number | null;
  }> = [
    // Wave 1 — Vanguard behind near cover rocks
    {
      name: 'Kestrel-1 · Behind Slab',
      pos: { x: -16, y: 12, z: -475 },
      orbitR: 26,
      orbitSpeed: 0.22,
      phase: 0.2,
      hp: 150,
      initialCooldown: 0.3,
      fireInterval: 9.5,
      lockDuration: 1.8,
      solutionDuration: 1.25,
      coverObstacleId: 1,
    },
    {
      name: 'Viper-2 · East Flank',
      pos: { x: 185, y: -18, z: -690 },
      orbitR: 42,
      orbitSpeed: 0.2,
      phase: 1.4,
      hp: 160,
      initialCooldown: 1.8,
      fireInterval: 10.2,
      lockDuration: 2.0,
      solutionDuration: 1.35,
      coverObstacleId: 2,
    },
    {
      name: 'Jackal-3 · High Ambush',
      pos: { x: -210, y: 64, z: -960 },
      orbitR: 48,
      orbitSpeed: 0.16,
      phase: 2.5,
      hp: 180,
      initialCooldown: 3.4,
      fireInterval: 10.8,
      lockDuration: 2.1,
      solutionDuration: 1.4,
      coverObstacleId: 3,
    },
    {
      name: 'Mantis-4 · Debris Cover',
      pos: { x: 58, y: 34, z: -1280 },
      orbitR: 54,
      orbitSpeed: 0.18,
      phase: 0.9,
      hp: 200,
      initialCooldown: 5.0,
      fireInterval: 11.4,
      lockDuration: 2.2,
      solutionDuration: 1.5,
      coverObstacleId: 4,
    },
    {
      name: 'Scorpion-5 · Long Range',
      pos: { x: -135, y: -32, z: -1760 },
      orbitR: 60,
      orbitSpeed: 0.14,
      phase: 3.8,
      hp: 240,
      initialCooldown: 6.5,
      fireInterval: 12.0,
      lockDuration: 2.4,
      solutionDuration: 1.65,
      coverObstacleId: 5,
    },
    // Wave 2 — 10 additional flankers, high-altitude ambushers, and outer picket ships
    {
      name: 'Shrike-6 · Low Port',
      pos: { x: -165, y: -72, z: -560 },
      orbitR: 34,
      orbitSpeed: 0.24,
      phase: 0.6,
      hp: 145,
      initialCooldown: 4.0,
      fireInterval: 10.6,
      lockDuration: 1.9,
      solutionDuration: 1.3,
      coverObstacleId: 1,
    },
    {
      name: 'Osprey-7 · High Stbd',
      pos: { x: 245, y: 92, z: -610 },
      orbitR: 38,
      orbitSpeed: 0.19,
      phase: 2.1,
      hp: 155,
      initialCooldown: 5.6,
      fireInterval: 11.2,
      lockDuration: 2.0,
      solutionDuration: 1.4,
      coverObstacleId: 2,
    },
    {
      name: 'Talon-8 · Mid Spine',
      pos: { x: 40, y: -88, z: -820 },
      orbitR: 46,
      orbitSpeed: 0.21,
      phase: 4.3,
      hp: 165,
      initialCooldown: 7.2,
      fireInterval: 11.5,
      lockDuration: 2.0,
      solutionDuration: 1.35,
      coverObstacleId: null,
    },
    {
      name: 'Hornet-9 · Drift Shadow',
      pos: { x: -290, y: -14, z: -860 },
      orbitR: 52,
      orbitSpeed: 0.17,
      phase: 1.7,
      hp: 170,
      initialCooldown: 8.6,
      fireInterval: 12.0,
      lockDuration: 2.1,
      solutionDuration: 1.45,
      coverObstacleId: 3,
    },
    {
      name: 'Wasp-10 · East Ridge',
      pos: { x: 310, y: 18, z: -1020 },
      orbitR: 50,
      orbitSpeed: 0.16,
      phase: 5.1,
      hp: 175,
      initialCooldown: 9.8,
      fireInterval: 12.4,
      lockDuration: 2.2,
      solutionDuration: 1.5,
      coverObstacleId: 2,
    },
    {
      name: 'Cobra-11 · Overhead',
      pos: { x: -45, y: 145, z: -1140 },
      orbitR: 56,
      orbitSpeed: 0.15,
      phase: 3.1,
      hp: 185,
      initialCooldown: 11.2,
      fireInterval: 12.8,
      lockDuration: 2.2,
      solutionDuration: 1.55,
      coverObstacleId: 4,
    },
    {
      name: 'Harrier-12 · Underbelly',
      pos: { x: 155, y: -125, z: -1360 },
      orbitR: 58,
      orbitSpeed: 0.15,
      phase: 0.4,
      hp: 190,
      initialCooldown: 12.6,
      fireInterval: 13.0,
      lockDuration: 2.3,
      solutionDuration: 1.6,
      coverObstacleId: null,
    },
    {
      name: 'Raptor-13 · Deep Port',
      pos: { x: -340, y: 78, z: -1490 },
      orbitR: 62,
      orbitSpeed: 0.13,
      phase: 2.9,
      hp: 210,
      initialCooldown: 14.0,
      fireInterval: 13.4,
      lockDuration: 2.4,
      solutionDuration: 1.65,
      coverObstacleId: 5,
    },
    {
      name: 'Lynx-14 · Deep Stbd',
      pos: { x: 285, y: 54, z: -1640 },
      orbitR: 64,
      orbitSpeed: 0.13,
      phase: 4.8,
      hp: 220,
      initialCooldown: 15.4,
      fireInterval: 13.8,
      lockDuration: 2.5,
      solutionDuration: 1.7,
      coverObstacleId: 6,
    },
    {
      name: 'Bastion-15 · Rear Picket',
      pos: { x: 15, y: 12, z: -1920 },
      orbitR: 68,
      orbitSpeed: 0.12,
      phase: 1.1,
      hp: 260,
      initialCooldown: 16.8,
      fireInterval: 14.2,
      lockDuration: 2.6,
      solutionDuration: 1.8,
      coverObstacleId: 6,
    },
  ];

  return specs.map((s, idx) => ({
    id: idx + 1,
    name: s.name,
    worldPosition: { ...s.pos },
    basePosition: { ...s.pos },
    velocityWorld: { x: 0, y: 0, z: 0 },
    orientation: { x: 0, y: 1, z: 0, w: 0 }, // Facing +Z toward player at origin initially
    orbitAxis: { x: 1, y: 0.35, z: 0.2 },
    orbitRadiusM: s.orbitR,
    orbitSpeedRadS: s.orbitSpeed,
    orbitPhase: s.phase,
    radiusMeters: 14,
    hp: s.hp,
    maxHp: s.hp,
    destroyed: false,
    koTimerSec: 0,
    hitFlashTimerSec: 0,
    aiState: 'cooldown',
    lockProgress01: 0,
    lockDurationSec: s.lockDuration,
    solutionProgress01: 0,
    solutionDurationSec: s.solutionDuration,
    fireCooldownSec: s.initialCooldown,
    fireIntervalSec: s.fireInterval,
    missilesRemaining: 6,
    maxMissiles: 6,
    coverObstacleId: s.coverObstacleId,
    damageZones: buildEnemyCorvetteDamageZones(s.hp / 160),
  }));
}

/**
 * Resting deck-parallel forward pose for stowed/idle PDC turrets.
 * Pointing forward (-Z) with slight outward clearance (~9 deg) keeps turrets sleek
 * and prevents sitting on the 90-deg zenith gimbal-lock pole where atan2 spins wildly.
 */
function getPdcNeutralLocalDir(outwardNormalLocal: Vec3): Vec3 {
  return normalizeVec3({
    x: outwardNormalLocal.x * 0.16,
    y: outwardNormalLocal.y * 0.16,
    z: -0.987,
  });
}

function createInitialPdcs(): PdcTurretUnit[] {
  return PDC_HARDPOINT_SPECS.map((spec) => {
    const neutral = getPdcNeutralLocalDir(spec.outwardNormalLocal);
    return {
      id: spec.id,
      code: spec.code,
      label: spec.label,
      localOffset: { ...spec.localOffset },
      outwardNormalLocal: { ...spec.outwardNormalLocal },
      deployProgress01: 0,
      yawRad: 0,
      pitchRad: 0,
      aimDirWorld: { ...neutral },
      muzzleWorldPos: { ...spec.localOffset },
      aimPointWorld: {
        x: spec.localOffset.x + neutral.x * 240,
        y: spec.localOffset.y + neutral.y * 240,
        z: spec.localOffset.z + neutral.z * 240,
      },
      barrelSpinAngleRad: 0,
      barrelSpinSpeedRadS: 0,
      ammo: PDC_MAX_AMMO,
      maxAmmo: PDC_MAX_AMMO,
      reloadTimerSec: 0,
      reloadDurationSec: PDC_RELOAD_DURATION_SEC,
      fireCooldownSec: 0,
      muzzleFlashTimerSec: 0,
      status: 'stowed',
      targetKind: 'none',
      targetId: null,
      firingThisTick: false,
      effectiveSlewRadS: PDC_BASE_CIWS_SLEW_RAD_S,
      gSlewFactor01: 1,
      shotsFired: 0,
    };
  });
}

function createInitialTorpedoPool(): TorpedoMissile[] {
  const pool: TorpedoMissile[] = [];
  for (let i = 0; i < PDC_MAX_TORPEDO_POOL; i++) {
    pool.push({
      id: 0,
      active: false,
      owner: 'player',
      worldPosition: { x: 0, y: 0, z: 0 },
      prevWorldPosition: { x: 0, y: 0, z: 0 },
      velocityWorld: { x: 0, y: 0, z: 0 },
      forwardWorld: { x: 0, y: 0, z: -1 },
      lifeRemainingSec: 0,
      ageSec: 0,
      deltaVRemainingMps: TORPEDO_MAX_DELTA_V_MPS,
      maxDeltaVMps: TORPEDO_MAX_DELTA_V_MPS,
      driveBurn01: 0,
      targetId: null,
      hasSolution: false,
      solutionAssignedPostLaunch: false,
      flightMode: 'eject',
      avoidingObstacle: false,
      closestDistToTargetM: Infinity,
      retargetCount: 0,
      hp: 30,
      maxHp: 30,
      radiusMeters: 3.8,
      rcs: { pitch: 0, yaw: 0, roll: 0, intensity: 0 },
      warheadType: 'ap_penetrator',
      isDecoy: false,
      decoyDeployed: false,
    });
  }
  return pool;
}

function createInitialTracerPool(): PdcTracerRound[] {
  const pool: PdcTracerRound[] = [];
  for (let i = 0; i < PDC_TRACER_POOL_SIZE; i++) {
    pool.push({
      active: false,
      worldPosition: { x: 0, y: 0, z: 0 },
      prevWorldPosition: { x: 0, y: 0, z: 0 },
      velocityWorld: { x: 0, y: 0, z: 0 },
      lifeRemainingSec: 0,
      damage: PDC_TRACER_DAMAGE,
      turretId: 'top',
    });
  }
  return pool;
}

export interface UnifiedWeaponsInitOptions {
  isCombatArena?: boolean;
  obstacles?: SpaceObstacle[];
  enemies?: EnemyMissileShip[];
  playerDamageZones?: DamageModuleState[];
}

export function createInitialLevel2State(
  options: UnifiedWeaponsInitOptions = {}
): Level2State {
  const isCombatArena = options.isCombatArena ?? true;
  const enemies = options.enemies ?? createInitialEnemies();
  const obstacles = options.obstacles ?? createInitialObstacles();
  const playerDamageZones = options.playerDamageZones ?? buildDefaultCorvetteDamageZones();
  return {
    isCombatArena,
    hullHp: LEVEL2_PLAYER_MAX_HULL_HP,
    maxHullHp: LEVEL2_PLAYER_MAX_HULL_HP,
    playerDestroyed: false,
    playerDeathCause: '',
    arenaComplete: false,
    arenaClearTimeSec: null,
    obstacles,
    enemies,
    torpedoes: createInitialTorpedoPool(),
    pdcs: createInitialPdcs(),
    tracers: createInitialTracerPool(),
    playerDamageZones,
    warheadType: 'ap_penetrator',
    pdcFireMode: 'rotary',
    lastEnemyReplay: null,
    playerDeathReplay: null,
    playerHitHistory: [],
    slowMoTimerSec: 0,
    timeScale01: 1,
    nextReplayId: 1,
    rngSeed: 133742,
    torpedoMagRemaining: LEVEL2_TORPEDO_MAG_SIZE,
    torpedoMaxMag: LEVEL2_TORPEDO_MAG_SIZE,
    torpedoTubeReloadSec: 0,
    torpedoTubeReloadDurationSec: LEVEL2_TORPEDO_TUBE_RELOAD_SEC,
    selectedEnemyId: enemies[0]?.id ?? null,
    lockProgress01: 0,
    lockDurationSec: PLAYER_LOCK_DURATION_SEC,
    firingSolutionReady: false,
    unlinkedPlayerTorpedoes: 0,
    pdcSystemActive: false,
    alert: {
      level: 'clear',
      lockingEnemyCount: 0,
      solvingEnemyCount: 0,
      incomingMissileCount: 0,
      closestMissileDistM: Infinity,
      closestMissileEtaSec: Infinity,
      maxLockProgress01: 0,
      maxSolutionProgress01: 0,
    },
    lastEventLabel: '',
    lastEventTimerSec: 0,
    collisionShakeTimerSec: 0,
    missilesIntercepted: 0,
    hazardsDestroyed: 0,
    enemiesDestroyed: 0,
    totalTorpedoesFired: 0,
    lastEvent: createEmptyEvent(),
    nextTorpedoId: 1,
  };
}

function findInactiveTorpedoSlot(torpedoes: TorpedoMissile[]): TorpedoMissile | null {
  for (let i = 0; i < torpedoes.length; i++) {
    if (!torpedoes[i].active) return torpedoes[i];
  }
  return null;
}

function findInactiveTracerSlot(tracers: PdcTracerRound[]): PdcTracerRound | null {
  for (let i = 0; i < tracers.length; i++) {
    if (!tracers[i].active) return tracers[i];
  }
  return null;
}

function findLivingEnemyById(enemies: EnemyMissileShip[], id: number | null): EnemyMissileShip | null {
  if (id === null) return null;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (e.id === id && !e.destroyed) return e;
  }
  return null;
}

function findNearestLivingEnemy(pos: DoubleVector3, enemies: EnemyMissileShip[], excludeId?: number): EnemyMissileShip | null {
  let best: EnemyMissileShip | null = null;
  let bestDistSq = Infinity;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (e.destroyed || e.id === excludeId) continue;
    const dx = e.worldPosition.x - pos.x;
    const dy = e.worldPosition.y - pos.y;
    const dz = e.worldPosition.z - pos.z;
    const dSq = dx * dx + dy * dy + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = e;
    }
  }
  return best;
}

function distBetween(a: DoubleVector3, b: DoubleVector3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Rotates unit vector `from` toward unit vector `to` by at most `maxAngleRad`.
 */
function rotateVectorToward(from: Vec3, to: Vec3, maxAngleRad: number): { dir: Vec3; angleRad: number } {
  const d = clamp(dotVec3(from, to), -1, 1);
  const angle = Math.acos(d);
  if (angle < 1e-4 || maxAngleRad <= 0) {
    return { dir: angle < 1e-4 ? to : from, angleRad: angle };
  }
  const t = Math.min(1, maxAngleRad / angle);
  const blended = normalizeVec3({
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t,
    z: from.z + (to.z - from.z) * t,
  });
  return { dir: blended, angleRad: angle };
}

/**
 * Computes an obstacle-avoiding steering direction inspired by The Expanse's smart torpedoes.
 * Looks ahead along the desired intercept ray; if an obstacle blocks the path, projects a
 * tangential bypass vector around the obstacle edge leaning toward the final target.
 */
export function computeTorpedoSteerDirection(
  pos: DoubleVector3,
  vel: Vec3,
  targetPos: DoubleVector3,
  obstacles: SpaceObstacle[],
  paddingM = TORPEDO_CLEARANCE_PADDING_M
): { steerDir: Vec3; avoiding: boolean } {
  const toTarget = {
    x: targetPos.x - pos.x,
    y: targetPos.y - pos.y,
    z: targetPos.z - pos.z,
  };
  const targetDist = lengthVec3(toTarget);
  if (targetDist < 1e-3) {
    return { steerDir: { x: 0, y: 0, z: -1 }, avoiding: false };
  }
  const baseDir = {
    x: toTarget.x / targetDist,
    y: toTarget.y / targetDist,
    z: toTarget.z / targetDist,
  };

  const speed = Math.max(120, lengthVec3(vel));
  const lookAheadDist = Math.min(targetDist, Math.max(220, speed * TORPEDO_LOOKAHEAD_SEC));
  const lookEnd: DoubleVector3 = {
    x: pos.x + baseDir.x * lookAheadDist,
    y: pos.y + baseDir.y * lookAheadDist,
    z: pos.z + baseDir.z * lookAheadDist,
  };

  let blockingObs: SpaceObstacle | null = null;
  let closestObsDist = Infinity;

  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    if (obs.destroyed) continue;
    const clearance = obs.radiusMeters + paddingM;
    const distToObs = distBetween(pos, obs.worldPosition);
    if (distToObs > lookAheadDist + clearance) continue;

    // Only avoid obstacles generally ahead of the missile
    const ox = obs.worldPosition.x - pos.x;
    const oy = obs.worldPosition.y - pos.y;
    const oz = obs.worldPosition.z - pos.z;
    const along = ox * baseDir.x + oy * baseDir.y + oz * baseDir.z;
    if (along < -obs.radiusMeters * 0.5) continue;

    const segDistSq = segmentToPointDistSq(pos, lookEnd, obs.worldPosition);
    if (segDistSq <= clearance * clearance && distToObs < closestObsDist) {
      closestObsDist = distToObs;
      blockingObs = obs;
    }
  }

  if (!blockingObs) {
    return { steerDir: baseDir, avoiding: false };
  }

  // Vector from obstacle center to missile (radial outward) and closest point on ray
  const mx = pos.x - blockingObs.worldPosition.x;
  const my = pos.y - blockingObs.worldPosition.y;
  const mz = pos.z - blockingObs.worldPosition.z;
  const proj = mx * baseDir.x + my * baseDir.y + mz * baseDir.z;
  // Lateral perpendicular vector pointing away from obstacle center relative to target line
  let latX = mx - baseDir.x * proj;
  let latY = my - baseDir.y * proj;
  let latZ = mz - baseDir.z * proj;
  let latLen = Math.sqrt(latX * latX + latY * latY + latZ * latZ);

  if (latLen < 1.0) {
    // Perfectly centered on obstacle: pick deterministic orthogonal escape vector
    const refUp = Math.abs(baseDir.y) < 0.85 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
    latX = baseDir.y * refUp.z - baseDir.z * refUp.y;
    latY = baseDir.z * refUp.x - baseDir.x * refUp.z;
    latZ = baseDir.x * refUp.y - baseDir.y * refUp.x;
    latLen = Math.sqrt(latX * latX + latY * latY + latZ * latZ);
  }
  const invLat = 1 / Math.max(1e-4, latLen);
  const escX = latX * invLat;
  const escY = latY * invLat;
  const escZ = latZ * invLat;

  const urgency = clamp(
    1.15 - (closestObsDist - blockingObs.radiusMeters) / Math.max(100, lookAheadDist),
    0.45,
    1.0
  );
  // Stronger lateral deflection when close to obstacle edge
  const steerDir = normalizeVec3({
    x: baseDir.x * (1 - urgency * 0.55) + escX * (0.9 + urgency * 1.1),
    y: baseDir.y * (1 - urgency * 0.55) + escY * (0.9 + urgency * 1.1),
    z: baseDir.z * (1 - urgency * 0.55) + escZ * (0.9 + urgency * 1.1),
  });

  return { steerDir, avoiding: true };
}

/**
 * Checks if a PDC hardpoint can engage `worldTargetPos` without clipping the ship's own hull.
 */
export function canPdcEngageDirection(
  outwardNormalLocal: Vec3,
  localAimDir: Vec3
): boolean {
  return dotVec3(outwardNormalLocal, localAimDir) >= PDC_HULL_CLEARANCE_DOT;
}

/**
 * Computes CIWS rotary turret tracking rate after applying a directional G-force penalty:
 * G-forces perpendicular to the turret mount / barrel axis strain elevation/azimuth bearings
 * substantially more than axial compression along the mount.
 */
export function computeDirectionalGSlewFactor(
  gVectorLocal: Vec3,
  aimDirLocal: Vec3
): number {
  const gMag = lengthVec3(gVectorLocal);
  if (gMag <= 1.2) return 1.0;

  const axialDot = dotVec3(gVectorLocal, aimDirLocal);
  const perpX = gVectorLocal.x - aimDirLocal.x * axialDot;
  const perpY = gVectorLocal.y - aimDirLocal.y * axialDot;
  const perpZ = gVectorLocal.z - aimDirLocal.z * axialDot;
  const perpG = Math.sqrt(perpX * perpX + perpY * perpY + perpZ * perpZ);

  // Perpendicular G-load strains bearing races hardest (0.075/G vs 0.025/G axial)
  const effectiveLoad = Math.max(0, gMag - 1.2) * 0.028 + perpG * 0.068;
  return clamp(1.0 - effectiveLoad, 0.22, 1.0);
}

/**
 * Launches a torpedo from the player's forward submarine-style bow tube.
 * If launched before a firing solution completes, launches unguided (`dumb`) and accepts
 * a post-launch targeting solution once the fire-control computer acquires lock.
 */
export function launchPlayerTorpedo(
  state: Level2State,
  shipTruePos: DoubleVector3,
  shipVelWorld: Vec3,
  shipOrientation: Quat,
  muzzleOffsetLocal?: Vec3
): boolean {
  if (state.torpedoMagRemaining <= 0 || state.torpedoTubeReloadSec > 0 || state.playerDestroyed) {
    return false;
  }
  const slot = findInactiveTorpedoSlot(state.torpedoes);
  if (!slot) return false;

  const muzzleLocal = muzzleOffsetLocal ?? BOW_TORPEDO_TUBE_LOCAL;
  const muzzleOffsetWorld = rotateVec3ByQuat(muzzleLocal, shipOrientation);
  const fwdWorld = normalizeVec3(rotateVec3ByQuat({ x: 0, y: 0, z: -1 }, shipOrientation));
  const spawnPos: DoubleVector3 = {
    x: shipTruePos.x + muzzleOffsetWorld.x,
    y: shipTruePos.y + muzzleOffsetWorld.y,
    z: shipTruePos.z + muzzleOffsetWorld.z,
  };

  const hasSolution = state.firingSolutionReady && findLivingEnemyById(state.enemies, state.selectedEnemyId) !== null;

  slot.id = state.nextTorpedoId++;
  slot.active = true;
  slot.owner = 'player';
  slot.worldPosition.x = spawnPos.x;
  slot.worldPosition.y = spawnPos.y;
  slot.worldPosition.z = spawnPos.z;
  slot.prevWorldPosition.x = spawnPos.x;
  slot.prevWorldPosition.y = spawnPos.y;
  slot.prevWorldPosition.z = spawnPos.z;
  slot.forwardWorld.x = fwdWorld.x;
  slot.forwardWorld.y = fwdWorld.y;
  slot.forwardWorld.z = fwdWorld.z;
  slot.velocityWorld.x = shipVelWorld.x + fwdWorld.x * TORPEDO_EJECT_SPEED_MPS;
  slot.velocityWorld.y = shipVelWorld.y + fwdWorld.y * TORPEDO_EJECT_SPEED_MPS;
  slot.velocityWorld.z = shipVelWorld.z + fwdWorld.z * TORPEDO_EJECT_SPEED_MPS;
  slot.lifeRemainingSec = TORPEDO_MAX_LIFETIME_SEC;
  slot.ageSec = 0;
  slot.deltaVRemainingMps = TORPEDO_MAX_DELTA_V_MPS;
  slot.maxDeltaVMps = TORPEDO_MAX_DELTA_V_MPS;
  slot.driveBurn01 = 0.25;
  slot.targetId = hasSolution ? state.selectedEnemyId : null;
  slot.hasSolution = hasSolution;
  slot.solutionAssignedPostLaunch = false;
  slot.flightMode = 'eject';
  slot.avoidingObstacle = false;
  slot.closestDistToTargetM = Infinity;
  slot.retargetCount = 0;
  slot.hp = 35;
  slot.maxHp = 35;
  slot.radiusMeters = 3.8;
  slot.rcs = { pitch: 0, yaw: 0, roll: 0, intensity: 0.4 };
  slot.warheadType = state.warheadType;
  slot.isDecoy = false;
  slot.decoyDeployed = false;

  const warheadLabel = WARHEAD_SPECS[state.warheadType].shortLabel;
  state.torpedoMagRemaining -= 1;
  state.torpedoTubeReloadSec = state.torpedoTubeReloadDurationSec;
  state.totalTorpedoesFired += 1;
  state.lastEventLabel = hasSolution
    ? `${warheadLabel} Torpedo Away · Locked (${state.torpedoMagRemaining}/${state.torpedoMaxMag})`
    : `${warheadLabel} Cold-Launch · Awaiting Lock (${state.torpedoMagRemaining}/${state.torpedoMaxMag})`;
  state.lastEventTimerSec = 1.9;
  return true;
}

function launchEnemyTorpedo(
  state: Level2State,
  enemy: EnemyMissileShip,
  shipTruePos: DoubleVector3
): boolean {
  if (enemy.missilesRemaining <= 0) return false;
  const slot = findInactiveTorpedoSlot(state.torpedoes);
  if (!slot) return false;

  const toPlayer = normalizeVec3({
    x: shipTruePos.x - enemy.worldPosition.x,
    y: shipTruePos.y - enemy.worldPosition.y,
    z: shipTruePos.z - enemy.worldPosition.z,
  });
  const spawnX = enemy.worldPosition.x + toPlayer.x * (enemy.radiusMeters + 6);
  const spawnY = enemy.worldPosition.y + toPlayer.y * (enemy.radiusMeters + 6);
  const spawnZ = enemy.worldPosition.z + toPlayer.z * (enemy.radiusMeters + 6);

  slot.id = state.nextTorpedoId++;
  slot.active = true;
  slot.owner = 'enemy';
  slot.worldPosition.x = spawnX;
  slot.worldPosition.y = spawnY;
  slot.worldPosition.z = spawnZ;
  slot.prevWorldPosition.x = spawnX;
  slot.prevWorldPosition.y = spawnY;
  slot.prevWorldPosition.z = spawnZ;
  slot.forwardWorld.x = toPlayer.x;
  slot.forwardWorld.y = toPlayer.y;
  slot.forwardWorld.z = toPlayer.z;
  slot.velocityWorld.x = enemy.velocityWorld.x + toPlayer.x * TORPEDO_EJECT_SPEED_MPS;
  slot.velocityWorld.y = enemy.velocityWorld.y + toPlayer.y * TORPEDO_EJECT_SPEED_MPS;
  slot.velocityWorld.z = enemy.velocityWorld.z + toPlayer.z * TORPEDO_EJECT_SPEED_MPS;
  slot.lifeRemainingSec = TORPEDO_MAX_LIFETIME_SEC;
  slot.ageSec = 0;
  slot.deltaVRemainingMps = TORPEDO_MAX_DELTA_V_MPS;
  slot.maxDeltaVMps = TORPEDO_MAX_DELTA_V_MPS;
  slot.driveBurn01 = 0.25;
  slot.targetId = -1; // -1 represents the player Corvette
  slot.hasSolution = true;
  slot.solutionAssignedPostLaunch = false;
  slot.flightMode = 'eject';
  slot.avoidingObstacle = false;
  slot.closestDistToTargetM = Infinity;
  slot.retargetCount = 0;
  slot.hp = 26;
  slot.maxHp = 26;
  slot.radiusMeters = 3.8;
  slot.rcs = { pitch: 0, yaw: 0, roll: 0, intensity: 0.4 };
  slot.warheadType = 'ap_penetrator';
  slot.isDecoy = false;
  slot.decoyDeployed = false;

  enemy.missilesRemaining -= 1;
  return true;
}

export function cycleSelectedEnemy(state: Level2State): void {
  const living = state.enemies.filter((e) => !e.destroyed);
  if (living.length === 0) {
    state.selectedEnemyId = null;
    state.lockProgress01 = 0;
    state.firingSolutionReady = false;
    return;
  }
  const curIdx = living.findIndex((e) => e.id === state.selectedEnemyId);
  const next = living[(curIdx + 1) % living.length];
  state.selectedEnemyId = next.id;
  state.lockProgress01 = 0;
  state.firingSolutionReady = false;
}

export function triggerManualPdcReload(state: Level2State): void {
  for (let i = 0; i < state.pdcs.length; i++) {
    const pdc = state.pdcs[i];
    if (pdc.status !== 'offline' && pdc.reloadTimerSec <= 0 && pdc.ammo < pdc.maxAmmo) {
      pdc.reloadTimerSec = pdc.reloadDurationSec;
      pdc.status = 'reloading';
    }
  }
}

export function togglePdcSystem(state: Level2State): boolean {
  state.pdcSystemActive = !state.pdcSystemActive;
  state.lastEventLabel = state.pdcSystemActive
    ? 'PDC Defense ONLINE · 4 Rotary Turrets Deployed'
    : 'PDC Defense STANDBY · Turrets Stowing';
  state.lastEventTimerSec = 2.0;
  return state.pdcSystemActive;
}

export function cycleWarheadType(state: Level2State): WarheadType {
  const idx = WARHEAD_ORDER.indexOf(state.warheadType);
  const next = WARHEAD_ORDER[(idx + 1) % WARHEAD_ORDER.length];
  state.warheadType = next;
  state.lastEventLabel = `Warhead Loaded · ${WARHEAD_SPECS[next].label}`;
  state.lastEventTimerSec = 1.9;
  return next;
}

export function setWarheadType(state: Level2State, next: WarheadType): void {
  state.warheadType = next;
  state.lastEventLabel = `Warhead Loaded · ${WARHEAD_SPECS[next].label}`;
  state.lastEventTimerSec = 1.9;
}

export function togglePdcFireMode(state: Level2State): PdcFireMode {
  state.pdcFireMode = state.pdcFireMode === 'rotary' ? 'shotgun' : 'rotary';
  state.lastEventLabel =
    state.pdcFireMode === 'shotgun'
      ? 'PDC Ammo · Close-In Tungsten Shotgun Burst'
      : 'PDC Ammo · 40mm Caseless AP Rotary Stream';
  state.lastEventTimerSec = 1.9;
  return state.pdcFireMode;
}

export function setPdcFireMode(state: Level2State, mode: PdcFireMode): void {
  state.pdcFireMode = mode;
  state.lastEventLabel =
    mode === 'shotgun'
      ? 'PDC Ammo · Close-In Tungsten Shotgun Burst'
      : 'PDC Ammo · 40mm Caseless AP Rotary Stream';
  state.lastEventTimerSec = 1.9;
}

function spawnDecoyDartsForTorpedo(state: Level2State, parent: TorpedoMissile, count: number): number {
  const fwd = normalizeVec3(parent.forwardWorld);
  const ref = Math.abs(fwd.y) < 0.8 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
  const side = normalizeVec3({
    x: fwd.y * ref.z - fwd.z * ref.y,
    y: fwd.z * ref.x - fwd.x * ref.z,
    z: fwd.x * ref.y - fwd.y * ref.x,
  });
  const up = normalizeVec3({
    x: side.y * fwd.z - side.z * fwd.y,
    y: side.z * fwd.x - side.x * fwd.z,
    z: side.x * fwd.y - side.y * fwd.x,
  });
  let spawned = 0;
  for (let i = 0; i < count; i++) {
    const slot = findInactiveTorpedoSlot(state.torpedoes);
    if (!slot) break;
    const ang = (i / Math.max(1, count)) * Math.PI * 2 + 0.4;
    const spreadX = side.x * Math.cos(ang) + up.x * Math.sin(ang);
    const spreadY = side.y * Math.cos(ang) + up.y * Math.sin(ang);
    const spreadZ = side.z * Math.cos(ang) + up.z * Math.sin(ang);
    slot.id = state.nextTorpedoId++;
    slot.active = true;
    slot.owner = parent.owner;
    slot.isDecoy = true;
    slot.decoyDeployed = true;
    slot.warheadType = 'tungsten_dart';
    slot.worldPosition.x = parent.worldPosition.x + spreadX * 3.5;
    slot.worldPosition.y = parent.worldPosition.y + spreadY * 3.5;
    slot.worldPosition.z = parent.worldPosition.z + spreadZ * 3.5;
    slot.prevWorldPosition.x = slot.worldPosition.x;
    slot.prevWorldPosition.y = slot.worldPosition.y;
    slot.prevWorldPosition.z = slot.worldPosition.z;
    slot.forwardWorld.x = fwd.x;
    slot.forwardWorld.y = fwd.y;
    slot.forwardWorld.z = fwd.z;
    slot.velocityWorld.x = parent.velocityWorld.x + spreadX * 38 + fwd.x * 26;
    slot.velocityWorld.y = parent.velocityWorld.y + spreadY * 38 + fwd.y * 26;
    slot.velocityWorld.z = parent.velocityWorld.z + spreadZ * 38 + fwd.z * 26;
    slot.lifeRemainingSec = 7.5;
    slot.ageSec = 0;
    slot.deltaVRemainingMps = 400;
    slot.maxDeltaVMps = 400;
    slot.driveBurn01 = 0.25;
    slot.targetId = parent.targetId;
    slot.hasSolution = parent.hasSolution;
    slot.solutionAssignedPostLaunch = false;
    slot.flightMode = 'dumb';
    slot.avoidingObstacle = false;
    slot.closestDistToTargetM = Infinity;
    slot.retargetCount = 0;
    slot.hp = 12;
    slot.maxHp = 12;
    slot.radiusMeters = 1.6;
    slot.rcs = { pitch: 0, yaw: 0, roll: 0, intensity: 0.2 };
    spawned += 1;
  }
  return spawned;
}

export interface PdcHardpointOverride {
  id: PdcHardpointId;
  localOffset: Vec3;
  outwardNormalLocal: Vec3;
  isFlak?: boolean;
  isGatling?: boolean;
}

export interface Level2StepParams {
  shipPrevPos: DoubleVector3;
  shipTruePos: DoubleVector3;
  shipVelWorld: Vec3;
  shipMassKg: number;
  shipOrientation: Quat;
  gVectorLocal: Vec3;
  manualAimWorldPoint: DoubleVector3 | null;
  fireManualPdc: boolean;
  launchTorpedo: boolean;
  cycleTarget: boolean;
  reloadPdc: boolean;
  togglePdc?: boolean;
  cycleWarhead?: boolean;
  togglePdcMode?: boolean;
  elapsedSec: number;
  dt: number;
  torpedoMuzzleOffsetsLocal?: Vec3[];
  pdcHardpointOverrides?: PdcHardpointOverride[];
}

export interface Level2StepResult {
  event: Level2StepEvent;
  /** World-space position adjustment if an obstacle pushed the ship out of penetration */
  shipPosCorrection: Vec3;
  /** Updated ship velocity after momentum collision bounce (if collided) */
  shipVelWorld: Vec3;
}

/**
 * Deterministic fixed-timestep simulation for ExSpace Level 2:
 *  - Static/moving obstacles & small destructible hazards
 *  - Momentum-based ship/obstacle collisions
 *  - Enemy missile AI (target lock -> launch smart torpedo)
 *  - Forward submarine bow torpedo tube (10-round mag, pre/post-launch lock assignment)
 *  - Expanse smart torpedoes with micro-RCS obstacle avoidance & overshoot retargeting
 *  - 4 deployable 40mm caseless AP rotary PDC turrets (hull-avoidance, CQB, G-force slew penalty)
 *  - Staged Red Alert state machine
 */
export function stepLevel2Simulation(
  state: Level2State,
  params: Level2StepParams
): Level2StepResult {
  const { dt, elapsedSec } = params;
  const evt = createEmptyEvent();
  state.lastEvent = evt;
  let shipVelX = params.shipVelWorld.x;
  let shipVelY = params.shipVelWorld.y;
  let shipVelZ = params.shipVelWorld.z;
  const shipPosCorr: Vec3 = { x: 0, y: 0, z: 0 };

  if (state.lastEventTimerSec > 0) {
    state.lastEventTimerSec = Math.max(0, state.lastEventTimerSec - dt);
  }
  if (state.collisionShakeTimerSec > 0) {
    state.collisionShakeTimerSec = Math.max(0, state.collisionShakeTimerSec - dt);
  }
  if (state.torpedoTubeReloadSec > 0) {
    state.torpedoTubeReloadSec = Math.max(0, state.torpedoTubeReloadSec - dt);
  }

  if (params.cycleTarget) {
    cycleSelectedEnemy(state);
  }
  if (params.reloadPdc) {
    triggerManualPdcReload(state);
  }
  if (params.togglePdc) {
    togglePdcSystem(state);
  }
  if (params.cycleWarhead) {
    cycleWarheadType(state);
  }
  if (params.togglePdcMode) {
    togglePdcFireMode(state);
  }

  // Smooth slow-mo recovery (brief bullet-time on huge standoff nuclear blasts / critical kills)
  if (state.slowMoTimerSec > 0) {
    state.slowMoTimerSec = Math.max(0, state.slowMoTimerSec - dt);
    state.timeScale01 = Math.max(0.22, state.timeScale01 + (0.24 - state.timeScale01) * Math.min(1, dt * 10));
  } else {
    state.timeScale01 = Math.min(1, state.timeScale01 + (1 - state.timeScale01) * Math.min(1, dt * 5));
  }

  const prevAlertLevel = state.alert.level;

  // 1. Advance Moving Obstacles & Destructible Hazards
  for (let i = 0; i < state.obstacles.length; i++) {
    const obs = state.obstacles[i];
    if (obs.hitFlashTimerSec > 0) obs.hitFlashTimerSec = Math.max(0, obs.hitFlashTimerSec - dt);
    if (obs.destroyed) continue;

    if (obs.moveAmplitudeM > 0.1 && obs.moveSpeedRadS > 0) {
      const phase = obs.movePhase + elapsedSec * obs.moveSpeedRadS;
      const disp = Math.sin(phase) * obs.moveAmplitudeM;
      const speed = Math.cos(phase) * obs.moveAmplitudeM * obs.moveSpeedRadS;
      obs.worldPosition.x = obs.basePosition.x + obs.moveAxis.x * disp;
      obs.worldPosition.y = obs.basePosition.y + obs.moveAxis.y * disp;
      obs.worldPosition.z = obs.basePosition.z + obs.moveAxis.z * disp;
      obs.velocityWorld.x = obs.moveAxis.x * speed;
      obs.velocityWorld.y = obs.moveAxis.y * speed;
      obs.velocityWorld.z = obs.moveAxis.z * speed;
    } else {
      obs.velocityWorld.x = 0;
      obs.velocityWorld.y = 0;
      obs.velocityWorld.z = 0;
    }
  }

  // 2. Ship-vs-Obstacle Swept Momentum Collision & Hull Damage
  if (!state.playerDestroyed) {
    for (let i = 0; i < state.obstacles.length; i++) {
      const obs = state.obstacles[i];
      if (obs.destroyed) continue;
      const combinedR = obs.radiusMeters + SHIP_COLLISION_RADIUS_M;
      const shipCurr: DoubleVector3 = {
        x: params.shipTruePos.x + shipPosCorr.x,
        y: params.shipTruePos.y + shipPosCorr.y,
        z: params.shipTruePos.z + shipPosCorr.z,
      };
      const distSq = segmentToPointDistSq(params.shipPrevPos, shipCurr, obs.worldPosition);
      if (distSq > combinedR * combinedR) continue;

      const dx = shipCurr.x - obs.worldPosition.x;
      const dy = shipCurr.y - obs.worldPosition.y;
      const dz = shipCurr.z - obs.worldPosition.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const nx = dist > 1e-4 ? dx / dist : 0;
      const ny = dist > 1e-4 ? dy / dist : 1;
      const nz = dist > 1e-4 ? dz / dist : 0;

      // Push ship clear of penetration overlap
      const pushDist = combinedR - dist + 0.6;
      if (pushDist > 0) {
        shipPosCorr.x += nx * pushDist;
        shipPosCorr.y += ny * pushDist;
        shipPosCorr.z += nz * pushDist;
      }

      const relVx = shipVelX - obs.velocityWorld.x;
      const relVy = shipVelY - obs.velocityWorld.y;
      const relVz = shipVelZ - obs.velocityWorld.z;
      const relNormalSpeed = relVx * nx + relVy * ny + relVz * nz;

      if (relNormalSpeed < 0) {
        const closingSpeed = -relNormalSpeed;
        const reducedMassKg = (params.shipMassKg * obs.massKg) / (params.shipMassKg + obs.massKg);
        const impulseNs = reducedMassKg * (1 + COLLISION_RESTITUTION) * closingSpeed;
        const dvShip = impulseNs / Math.max(1, params.shipMassKg);

        shipVelX += nx * dvShip;
        shipVelY += ny * dvShip;
        shipVelZ += nz * dvShip;

        // Apply damage proportional to relative momentum transfer above gentle bump threshold
        if (closingSpeed >= COLLISION_MIN_SPEED_MPS) {
          const momentumKns = impulseNs / 1000;
          const dmg = Math.max(6, Math.round(momentumKns * COLLISION_DAMAGE_PER_KNS * 100));
          state.hullHp = Math.max(0, state.hullHp - dmg);
          state.collisionShakeTimerSec = 0.35;
          evt.playerCollision = true;
          evt.collisionMomentumNs = impulseNs;
          evt.collisionDamageHp = dmg;
          const contactWorld: DoubleVector3 = {
            x: obs.worldPosition.x + nx * obs.radiusMeters,
            y: obs.worldPosition.y + ny * obs.radiusMeters,
            z: obs.worldPosition.z + nz * obs.radiusMeters,
          };
          evt.explosionPositions.push(contactWorld);
          evt.pendingExplosions.push({ worldPos: contactWorld, kind: 'hull_breach', radiusM: 14 });
          state.lastEventLabel = `Impact ${obs.name} · -${dmg} HP (${Math.round(closingSpeed)} m/s)`;
          state.lastEventTimerSec = 2.0;

          // Record structural collision through dynamic damage zones for Kill-Cam replay
          const localImpact = worldRayToLocal(
            contactWorld,
            { x: -nx, y: -ny, z: -nz },
            shipCurr,
            params.shipOrientation
          );
          const colRes = resolveKineticImpact({
            zones: state.playerDamageZones,
            entryOriginLocal: localImpact.originLocal,
            dirLocal: localImpact.dirLocal,
            warhead: {
              ...WARHEAD_SPECS.ap_penetrator,
              baseDamage: Math.max(35, dmg * 0.9),
              armorPenMm: 260,
              spallRayCount: 8,
              maxLayers: 2,
              fireChance: dmg > 90 ? 0.55 : 0.15,
            },
            targetKind: 'player',
            targetId: -1,
            targetName: 'Player Corvette',
            attackerName: obs.name,
            weaponName: `Kinetic Impact (${Math.round(closingSpeed)} m/s)`,
            targetWorldPos: shipCurr,
            targetOrientation: params.shipOrientation,
            targetVelWorld: { x: shipVelX, y: shipVelY, z: shipVelZ },
            timestampSec: elapsedSec,
            replayId: state.nextReplayId++,
            rngSeed: state.rngSeed++,
          });
          evt.newPlayerHitReplay = colRes.replay;
          evt.pendingDebrisChunks.push(...colRes.debrisChunks);
          state.playerHitHistory = [colRes.replay, ...state.playerHitHistory.slice(0, 5)];
          if (state.hullHp <= 0 && !state.playerDestroyed) {
            state.playerDestroyed = true;
            state.playerDeathReplay = { ...colRes.replay, fatal: true };
            state.playerDeathCause = `Destroyed by collision with ${obs.name}`;
            evt.pendingDebrisChunks.push(
              ...createShipBreakupChunks(
                state.playerDamageZones,
                shipCurr,
                params.shipOrientation,
                { x: shipVelX, y: shipVelY, z: shipVelZ },
                state.rngSeed++
              )
            );
          }

          if (obs.destructible) {
            obs.hp -= dmg * 1.5;
            obs.hitFlashTimerSec = 0.1;
            if (obs.hp <= 0) {
              obs.destroyed = true;
              state.hazardsDestroyed += 1;
              evt.hazardDestroyed = true;
            }
          }
        }
      }
    }
  }

  const shipTrueNow: DoubleVector3 = {
    x: params.shipTruePos.x + shipPosCorr.x,
    y: params.shipTruePos.y + shipPosCorr.y,
    z: params.shipTruePos.z + shipPosCorr.z,
  };
  const shipVelNow: Vec3 = { x: shipVelX, y: shipVelY, z: shipVelZ };

  // 3. Advance Enemy Ships & Simple Lock -> Launch Missile AI
  let lockingEnemyCount = 0;
  let solvingEnemyCount = 0;
  let maxLockProgress01 = 0;
  let maxSolutionProgress01 = 0;

  // Helper to check if an asteroid/debris slab sits between enemy and player (slows solution computer)
  const isLineOccluded = (from: DoubleVector3, to: DoubleVector3): boolean => {
    for (let o = 0; o < state.obstacles.length; o++) {
      const obs = state.obstacles[o];
      if (obs.destroyed || obs.destructible) continue;
      const r = obs.radiusMeters + 4;
      if (segmentToPointDistSq(from, to, obs.worldPosition) <= r * r) return true;
    }
    return false;
  };

  for (let i = 0; i < state.enemies.length; i++) {
    const enemy = state.enemies[i];
    if (enemy.hitFlashTimerSec > 0) enemy.hitFlashTimerSec = Math.max(0, enemy.hitFlashTimerSec - dt);
    if (enemy.destroyed) {
      if (enemy.koTimerSec > 0) enemy.koTimerSec = Math.max(0, enemy.koTimerSec - dt);
      continue;
    }

    if (enemy.orbitRadiusM > 0.1 && enemy.orbitSpeedRadS > 0) {
      const ang = enemy.orbitPhase + elapsedSec * enemy.orbitSpeedRadS;
      const w = enemy.orbitSpeedRadS;
      enemy.worldPosition.x = enemy.basePosition.x + Math.cos(ang) * enemy.orbitRadiusM;
      enemy.worldPosition.y = enemy.basePosition.y + Math.sin(ang * 0.7) * (enemy.orbitRadiusM * 0.35);
      enemy.worldPosition.z = enemy.basePosition.z + Math.sin(ang) * (enemy.orbitRadiusM * 0.3);
      enemy.velocityWorld.x = -Math.sin(ang) * enemy.orbitRadiusM * w;
      enemy.velocityWorld.y = Math.cos(ang * 0.7) * (enemy.orbitRadiusM * 0.35) * (0.7 * w);
      enemy.velocityWorld.z = Math.cos(ang) * (enemy.orbitRadiusM * 0.3) * w;
    }

    if (enemy.damageZones && enemy.damageZones.length > 0) {
      const tickRes = tickDamageZones(enemy.damageZones, dt);
      if (tickRes.fireDamageTotal > 0) {
        enemy.hp = Math.max(0, enemy.hp - tickRes.fireDamageTotal * 0.45);
      }
      for (const co of tickRes.cookOffModules) {
        evt.cookOffCount = (evt.cookOffCount ?? 0) + 1;
        evt.explosionPositions.push({ ...enemy.worldPosition });
        evt.pendingExplosions.push({ worldPos: { ...enemy.worldPosition }, kind: 'cookoff', radiusM: 28 });
        state.lastEventLabel = `COOK-OFF · ${enemy.name.split('·')[0].trim()} ${co.label}!`;
        state.lastEventTimerSec = 2.0;
        enemy.hp = Math.max(0, enemy.hp - 55);
      }
      if (enemy.hp <= 0 && !enemy.destroyed) {
        enemy.destroyed = true;
        enemy.koTimerSec = 0.85;
        state.enemiesDestroyed += 1;
        evt.enemyDestroyed = true;
        evt.pendingDebrisChunks.push(
          ...createShipBreakupChunks(
            enemy.damageZones,
            enemy.worldPosition,
            enemy.orientation,
            enemy.velocityWorld,
            state.rngSeed++
          )
        );
      }
    }

    if (state.playerDestroyed) continue;

    if (enemy.missilesRemaining <= 0) {
      enemy.aiState = 'empty';
      enemy.lockProgress01 = 0;
      enemy.solutionProgress01 = 0;
      continue;
    }

    // Symmetric enemy missile launch pipeline matching player's ship:
    //   1. cooldown (tube reload)
    //   2. locking (radar target acquisition)
    //   3. computing_solution (ballistic firing solution computer; slowed when behind rock cover)
    //   4. ready (torpedo launch w/ cold-eject phase & micro-RCS obstacle bypass)
    if (enemy.aiState === 'cooldown') {
      enemy.fireCooldownSec -= dt;
      if (enemy.fireCooldownSec <= 0) {
        enemy.aiState = 'locking';
        enemy.lockProgress01 = 0;
        enemy.solutionProgress01 = 0;
        evt.enemyLockStarted = true;
      }
    } else if (enemy.aiState === 'scanning') {
      enemy.aiState = 'locking';
      enemy.lockProgress01 = 0;
      enemy.solutionProgress01 = 0;
      evt.enemyLockStarted = true;
    } else if (enemy.aiState === 'locking') {
      lockingEnemyCount += 1;
      const occluded = isLineOccluded(enemy.worldPosition, shipTrueNow);
      const rateScale = occluded ? 0.68 : 1.0;
      enemy.lockProgress01 = Math.min(
        1,
        enemy.lockProgress01 + (dt * rateScale) / Math.max(0.4, enemy.lockDurationSec)
      );
      if (enemy.lockProgress01 > maxLockProgress01) {
        maxLockProgress01 = enemy.lockProgress01;
      }
      if (enemy.lockProgress01 >= 1) {
        enemy.aiState = 'computing_solution';
        enemy.solutionProgress01 = 0;
        evt.enemySolutionStarted = true;
      }
    } else if (enemy.aiState === 'computing_solution') {
      lockingEnemyCount += 1;
      solvingEnemyCount += 1;
      const occluded = isLineOccluded(enemy.worldPosition, shipTrueNow);
      const solRate = occluded ? 0.62 : 1.0;
      enemy.solutionProgress01 = Math.min(
        1,
        enemy.solutionProgress01 + (dt * solRate) / Math.max(0.4, enemy.solutionDurationSec)
      );
      if (enemy.solutionProgress01 > maxSolutionProgress01) {
        maxSolutionProgress01 = enemy.solutionProgress01;
      }
      maxLockProgress01 = 1;
      if (enemy.solutionProgress01 >= 1) {
        enemy.aiState = 'ready';
      }
    } else if (enemy.aiState === 'ready') {
      const launched = launchEnemyTorpedo(state, enemy, shipTrueNow);
      if (launched) {
        evt.enemyTorpedoLaunched = true;
      }
      enemy.lockProgress01 = 0;
      enemy.solutionProgress01 = 0;
      enemy.fireCooldownSec = enemy.fireIntervalSec;
      enemy.aiState = enemy.missilesRemaining > 0 ? 'cooldown' : 'empty';
    }
  }

  // 4. Player Target Lock & Firing Solution Computer
  const wasPlayerSolutionReady = state.firingSolutionReady;
  let selectedEnemy = findLivingEnemyById(state.enemies, state.selectedEnemyId);
  if (!selectedEnemy) {
    selectedEnemy = findNearestLivingEnemy(shipTrueNow, state.enemies);
    state.selectedEnemyId = selectedEnemy ? selectedEnemy.id : null;
    state.lockProgress01 = 0;
    state.firingSolutionReady = false;
  }

  if (selectedEnemy && !state.playerDestroyed) {
    state.lockProgress01 = Math.min(1, state.lockProgress01 + dt / Math.max(0.4, state.lockDurationSec));
    state.firingSolutionReady = state.lockProgress01 >= 1;
    if (!wasPlayerSolutionReady && state.firingSolutionReady) {
      evt.playerLockAcquired = true;
    }
  } else {
    state.lockProgress01 = 0;
    state.firingSolutionReady = false;
  }

  if (params.launchTorpedo) {
    const torpOverrides = params.torpedoMuzzleOffsetsLocal;
    const muzzleLocal =
      torpOverrides && torpOverrides.length > 0
        ? torpOverrides[state.totalTorpedoesFired % torpOverrides.length]
        : undefined;
    if (launchPlayerTorpedo(state, shipTrueNow, shipVelNow, params.shipOrientation, muzzleLocal)) {
      evt.torpedoLaunched = true;
    }
  }

  // Assign post-launch targeting solutions to any unguided player torpedoes once lock completes
  let unlinkedCount = 0;
  for (let i = 0; i < state.torpedoes.length; i++) {
    const torp = state.torpedoes[i];
    if (!torp.active || torp.owner !== 'player') continue;
    if (!torp.hasSolution) {
      if (state.firingSolutionReady && selectedEnemy) {
        torp.targetId = selectedEnemy.id;
        torp.hasSolution = true;
        torp.solutionAssignedPostLaunch = true;
        torp.flightMode = 'guided';
        torp.closestDistToTargetM = Infinity;
        evt.playerDatalinkAssigned = true;
        state.lastEventLabel = `Datalink Sent · Torpedo #${torp.id} Locked on ${selectedEnemy.name.split('·')[0].trim()}`;
        state.lastEventTimerSec = 1.8;
      } else {
        unlinkedCount += 1;
      }
    }
  }
  state.unlinkedPlayerTorpedoes = unlinkedCount;

  // 5. Advance All Expanse Smart Torpedoes (micro-RCS avoidance + overshoot retargeting + obstacle blocking)
  let incomingMissileCount = 0;
  let closestMissileDistM = Infinity;
  let closestMissileEtaSec = Infinity;

  for (let i = 0; i < state.torpedoes.length; i++) {
    const t = state.torpedoes[i];
    if (!t.active) continue;

    t.ageSec += dt;
    t.lifeRemainingSec -= dt;
    if (t.lifeRemainingSec <= 0) {
      t.active = false;
      continue;
    }

    t.prevWorldPosition.x = t.worldPosition.x;
    t.prevWorldPosition.y = t.worldPosition.y;
    t.prevWorldPosition.z = t.worldPosition.z;

    // Resolve current target position & velocity
    let targetPos: DoubleVector3 | null = null;
    let targetVel: Vec3 = { x: 0, y: 0, z: 0 };
    let enemyTarget: EnemyMissileShip | null = null;

    if (t.owner === 'enemy') {
      if (!state.playerDestroyed) {
        targetPos = shipTrueNow;
        targetVel = shipVelNow;
      }
    } else if (t.hasSolution) {
      enemyTarget = findLivingEnemyById(state.enemies, t.targetId);
      if (!enemyTarget) {
        // Original target dead: retarget next closest living enemy
        enemyTarget = findNearestLivingEnemy(t.worldPosition, state.enemies);
        if (enemyTarget) {
          t.targetId = enemyTarget.id;
          t.retargetCount += 1;
          t.closestDistToTargetM = Infinity;
          t.flightMode = 'retargeting';
        }
      }
      if (enemyTarget) {
        targetPos = enemyTarget.worldPosition;
        targetVel = enemyTarget.velocityWorld;
      }
    }

    // Ejection clearing phase before igniting main drive
    if (t.ageSec < TORPEDO_EJECT_DURATION_SEC) {
      t.flightMode = 'eject';
      t.driveBurn01 = 0.15;
      t.avoidingObstacle = false;
      t.rcs.pitch = 0;
      t.rcs.yaw = 0;
      t.rcs.roll = 0;
      t.rcs.intensity = 0.35;
    } else if (!targetPos) {
      // Unguided cold-launched torpedo coasts straight awaiting post-launch datalink
      t.flightMode = 'dumb';
      t.avoidingObstacle = false;
      t.driveBurn01 = t.deltaVRemainingMps > 0 ? 0.55 : 0;
      t.rcs.pitch = 0;
      t.rcs.yaw = 0;
      t.rcs.roll = 0;
      t.rcs.intensity = 0;
      if (t.deltaVRemainingMps > 0) {
        const dv = Math.min(t.deltaVRemainingMps, TORPEDO_MAIN_ACCEL_MPS2 * 0.65 * dt);
        t.velocityWorld.x += t.forwardWorld.x * dv;
        t.velocityWorld.y += t.forwardWorld.y * dv;
        t.velocityWorld.z += t.forwardWorld.z * dv;
        t.deltaVRemainingMps -= dv;
      }
    } else {
      const distNow = distBetween(t.worldPosition, targetPos);

      // Overshoot miss detection -> retargeting swing-around
      if (
        t.ageSec > 0.7 &&
        t.closestDistToTargetM < 72 &&
        distNow > t.closestDistToTargetM + 2.5
      ) {
        t.retargetCount += 1;
        t.closestDistToTargetM = distNow;
        if (t.owner === 'player' && t.retargetCount >= 2) {
          const alt = findNearestLivingEnemy(t.worldPosition, state.enemies, t.targetId ?? undefined);
          if (alt) {
            t.targetId = alt.id;
            enemyTarget = alt;
            targetPos = alt.worldPosition;
            targetVel = alt.velocityWorld;
          }
        }
        t.flightMode = 'retargeting';
      } else if (distNow < t.closestDistToTargetM) {
        t.closestDistToTargetM = distNow;
      }

      // Compute lead intercept then route around any blocking obstacles
      const interceptPt = solveBallisticLeadPoint(
        t.worldPosition,
        { x: 0, y: 0, z: 0 },
        targetPos,
        targetVel,
        TORPEDO_MAX_SPEED_MPS
      );
      const nav = computeTorpedoSteerDirection(
        t.worldPosition,
        t.velocityWorld,
        interceptPt,
        state.obstacles
      );
      t.avoidingObstacle = nav.avoiding;
      if (nav.avoiding) {
        t.flightMode = 'evading_obstacle';
      } else if (t.flightMode !== 'retargeting') {
        t.flightMode = 'guided';
      }

      // Slew torpedo body using micro-RCS thrusters
      const rot = rotateVectorToward(t.forwardWorld, nav.steerDir, TORPEDO_TURN_RATE_RAD_S * dt);
      t.forwardWorld.x = rot.dir.x;
      t.forwardWorld.y = rot.dir.y;
      t.forwardWorld.z = rot.dir.z;

      // Drive visible micro-RCS thruster flags proportional to steering demand
      const turnNorm = clamp(rot.angleRad / 0.55, 0, 1);
      t.rcs.yaw = clamp((nav.steerDir.x - t.forwardWorld.x) * 2.5, -1, 1);
      t.rcs.pitch = clamp((nav.steerDir.y - t.forwardWorld.y) * 2.5, -1, 1);
      t.rcs.roll = nav.avoiding ? 0.6 : 0;
      t.rcs.intensity = turnNorm > 0.04 || nav.avoiding ? Math.max(0.4, turnNorm) : 0;

      // Apply micro-RCS lateral thrust to curve velocity vector crisply around rocks / into target
      const spdNow = lengthVec3(t.velocityWorld);
      const desiredVelX = nav.steerDir.x * Math.min(TORPEDO_MAX_SPEED_MPS, Math.max(spdNow, 210));
      const desiredVelY = nav.steerDir.y * Math.min(TORPEDO_MAX_SPEED_MPS, Math.max(spdNow, 210));
      const desiredVelZ = nav.steerDir.z * Math.min(TORPEDO_MAX_SPEED_MPS, Math.max(spdNow, 210));
      const errVx = desiredVelX - t.velocityWorld.x;
      const errVy = desiredVelY - t.velocityWorld.y;
      const errVz = desiredVelZ - t.velocityWorld.z;
      const errMag = Math.sqrt(errVx * errVx + errVy * errVy + errVz * errVz);

      if (t.deltaVRemainingMps > 0 && errMag > 1e-3) {
        const rcsStep = Math.min(TORPEDO_RCS_ACCEL_MPS2 * dt, errMag, t.deltaVRemainingMps);
        t.velocityWorld.x += (errVx / errMag) * rcsStep;
        t.velocityWorld.y += (errVy / errMag) * rcsStep;
        t.velocityWorld.z += (errVz / errMag) * rcsStep;
        t.deltaVRemainingMps -= rcsStep * 0.45;
      }

      // Main drive burns strongly when nose is aligned with steering direction
      const alignment = clamp(dotVec3(t.forwardWorld, nav.steerDir), 0, 1);
      if (t.deltaVRemainingMps > 0 && spdNow < TORPEDO_MAX_SPEED_MPS) {
        const burnFrac = alignment > 0.65 ? 1.0 : 0.35;
        const accel = TORPEDO_MAIN_ACCEL_MPS2 * burnFrac;
        const dv = Math.min(accel * dt, t.deltaVRemainingMps);
        t.velocityWorld.x += t.forwardWorld.x * dv;
        t.velocityWorld.y += t.forwardWorld.y * dv;
        t.velocityWorld.z += t.forwardWorld.z * dv;
        t.deltaVRemainingMps -= dv;
        t.driveBurn01 = burnFrac;
      } else {
        t.driveBurn01 = 0.08;
      }

      // Clamp total speed to max torpedo envelope
      const finalSpd = lengthVec3(t.velocityWorld);
      if (finalSpd > TORPEDO_MAX_SPEED_MPS) {
        const s = TORPEDO_MAX_SPEED_MPS / finalSpd;
        t.velocityWorld.x *= s;
        t.velocityWorld.y *= s;
        t.velocityWorld.z *= s;
      }
    }

    // Integrate position
    t.worldPosition.x += t.velocityWorld.x * dt;
    t.worldPosition.y += t.velocityWorld.y * dt;
    t.worldPosition.z += t.velocityWorld.z * dt;

    // Obstacle blocking check (missiles detonate on rocks/debris if they miss or get blocked)
    let hitSomething = false;
    for (let j = 0; j < state.obstacles.length; j++) {
      const obs = state.obstacles[j];
      if (obs.destroyed) continue;
      const hitR = obs.radiusMeters + t.radiusMeters;
      if (segmentToPointDistSq(t.prevWorldPosition, t.worldPosition, obs.worldPosition) <= hitR * hitR) {
        t.active = false;
        hitSomething = true;
        obs.hitFlashTimerSec = 0.1;
        evt.explosionPositions.push({ ...t.worldPosition });
        if (obs.destructible) {
          obs.hp -= 120;
          if (obs.hp <= 0) {
            obs.destroyed = true;
            state.hazardsDestroyed += 1;
            evt.hazardDestroyed = true;
          }
        }
        break;
      }
    }
    if (hitSomething) continue;

    // Deploy slim tungsten decoy darts when tungsten_dart torpedo enters terminal approach
    if (
      t.owner === 'player' &&
      !t.isDecoy &&
      !t.decoyDeployed &&
      t.warheadType === 'tungsten_dart' &&
      targetPos
    ) {
      const distToTgt = distBetween(t.worldPosition, targetPos);
      if (distToTgt < 620 && distToTgt > 90) {
        t.decoyDeployed = true;
        const nSpawned = spawnDecoyDartsForTorpedo(state, t, WARHEAD_SPECS.tungsten_dart.spawnsDecoys);
        if (nSpawned > 0) {
          evt.decoyReleasedCount = (evt.decoyReleasedCount ?? 0) + nSpawned;
          state.lastEventLabel = `Tungsten Decoy Darts Deployed (${nSpawned})`;
          state.lastEventTimerSec = 1.4;
        }
      }
    }

    // Impact / Standoff detonation checks against intended targets
    if (t.owner === 'player') {
      const wh = WARHEAD_SPECS[t.warheadType] ?? WARHEAD_SPECS.ap_penetrator;
      const isStandoff = wh.standoffTriggerM > 0 && !t.isDecoy;

      for (let j = 0; j < state.enemies.length; j++) {
        const e = state.enemies[j];
        if (e.destroyed) continue;
        const hitR = isStandoff
          ? wh.standoffTriggerM
          : e.radiusMeters + t.radiusMeters + TORPEDO_HIT_RADIUS_PADDING_M;
        const distSq = segmentToPointDistSq(t.prevWorldPosition, t.worldPosition, e.worldPosition);
        if (distSq > hitR * hitR) continue;

        t.active = false;
        hitSomething = true;

        if (isStandoff) {
          // 1 Mt Standoff Nuke or Proximity Flak detonation!
          const detWorld = { ...t.worldPosition };
          evt.explosionPositions.push(detWorld);
          evt.pendingExplosions.push({
            worldPos: detWorld,
            kind: wh.explosionKind,
            radiusM: wh.blastRadiusM,
          });
          if (wh.id === 'nuke_1mt') {
            evt.nukeDetonated = true;
            evt.slowMoTriggered = true;
            state.slowMoTimerSec = Math.max(state.slowMoTimerSec, 0.9);
            state.timeScale01 = Math.min(state.timeScale01, 0.28);
          }

          // Damage ALL enemies caught inside the spherical vacuum shock/radiation shell!
          for (let k = 0; k < state.enemies.length; k++) {
            const other = state.enemies[k];
            if (other.destroyed) continue;
            const dBlast = distBetween(detWorld, other.worldPosition);
            if (dBlast > wh.blastRadiusM) continue;
            const localDet = worldRayToLocal(
              detWorld,
              { x: 0, y: 0, z: -1 },
              other.worldPosition,
              other.orientation
            ).originLocal;
            const blastRes = resolveStandoffBlast({
              zones: other.damageZones,
              detonationLocal: localDet,
              warhead: wh,
              targetKind: 'enemy',
              targetId: other.id,
              targetName: other.name,
              attackerName: 'Player Corvette',
              weaponName: wh.label,
              targetWorldPos: other.worldPosition,
              targetOrientation: other.orientation,
              targetVelWorld: other.velocityWorld,
              timestampSec: elapsedSec,
              replayId: state.nextReplayId++,
              rngSeed: state.rngSeed++,
            });
            other.hp = Math.max(0, other.hp - blastRes.totalDamage);
            other.hitFlashTimerSec = 0.22;
            evt.enemyHit = true;
            evt.pendingDebrisChunks.push(...blastRes.debrisChunks);
            if (other.id === e.id) {
              state.lastEnemyReplay = blastRes.replay;
              evt.newEnemyReplay = blastRes.replay;
            }
            if (other.hp <= 0 || blastRes.fatal) {
              other.hp = 0;
              other.destroyed = true;
              other.koTimerSec = 0.95;
              state.enemiesDestroyed += 1;
              evt.enemyDestroyed = true;
              evt.pendingDebrisChunks.push(
                ...createShipBreakupChunks(
                  other.damageZones,
                  other.worldPosition,
                  other.orientation,
                  other.velocityWorld,
                  state.rngSeed++
                )
              );
              state.lastEventLabel =
                wh.id === 'nuke_1mt'
                  ? `1 MT NUKE KILL · ${other.name.split('·')[0].trim()}!`
                  : `Flak Kill · ${other.name.split('·')[0].trim()}`;
            } else {
              state.lastEventLabel =
                wh.id === 'nuke_1mt'
                  ? `1 MT Standoff Blast · Armor Stripped (${other.hp} HP)`
                  : `Flak Airburst · ${other.name.split('·')[0].trim()} (${other.hp} HP)`;
            }
            state.lastEventTimerSec = 2.4;
          }
        } else {
          // Direct kinetic / AP / tungsten dart penetration & spalling cone!
          const localRay = worldRayToLocal(
            t.prevWorldPosition,
            t.velocityWorld,
            e.worldPosition,
            e.orientation
          );
          const dmgRes = resolveKineticImpact({
            zones: e.damageZones,
            entryOriginLocal: localRay.originLocal,
            dirLocal: localRay.dirLocal,
            warhead: t.isDecoy
              ? { ...wh, baseDamage: 32, spallRayCount: 4, armorPenMm: 120, maxLayers: 1 }
              : wh,
            targetKind: 'enemy',
            targetId: e.id,
            targetName: e.name,
            attackerName: 'Player Corvette',
            weaponName: t.isDecoy ? 'Decoy Tungsten Dart' : wh.label,
            targetWorldPos: e.worldPosition,
            targetOrientation: e.orientation,
            targetVelWorld: e.velocityWorld,
            timestampSec: elapsedSec,
            replayId: state.nextReplayId++,
            rngSeed: state.rngSeed++,
          });
          e.hp = Math.max(0, e.hp - dmgRes.totalDamage);
          e.hitFlashTimerSec = 0.14;
          evt.enemyHit = true;
          evt.explosionPositions.push({ ...t.worldPosition });
          evt.pendingExplosions.push({
            worldPos: { ...t.worldPosition },
            kind: dmgRes.secondaryExplosionKind ?? wh.explosionKind,
            radiusM: wh.blastRadiusM,
          });
          evt.pendingDebrisChunks.push(...dmgRes.debrisChunks);
          state.lastEnemyReplay = dmgRes.replay;
          evt.newEnemyReplay = dmgRes.replay;

          if (e.hp <= 0 || dmgRes.fatal) {
            e.hp = 0;
            e.destroyed = true;
            e.koTimerSec = 0.85;
            state.enemiesDestroyed += 1;
            evt.enemyDestroyed = true;
            evt.slowMoTriggered = true;
            state.slowMoTimerSec = Math.max(state.slowMoTimerSec, 0.45);
            evt.pendingDebrisChunks.push(
              ...createShipBreakupChunks(
                e.damageZones,
                e.worldPosition,
                e.orientation,
                e.velocityWorld,
                state.rngSeed++
              )
            );
            state.lastEventLabel = `Destroyed ${e.name.split('·')[0].trim()} (${dmgRes.replay.causeLabel})`;
          } else {
            state.lastEventLabel = `${dmgRes.replay.causeLabel} (${e.hp} HP)`;
          }
          state.lastEventTimerSec = 2.2;
        }
        break;
      }
    } else if (!state.playerDestroyed) {
      const hitR = SHIP_COLLISION_RADIUS_M + t.radiusMeters + 2.5;
      if (segmentToPointDistSq(t.prevWorldPosition, t.worldPosition, shipTrueNow) <= hitR * hitR) {
        t.active = false;
        const localRay = worldRayToLocal(
          t.prevWorldPosition,
          t.velocityWorld,
          shipTrueNow,
          params.shipOrientation
        );
        const pRes = resolveKineticImpact({
          zones: state.playerDamageZones,
          entryOriginLocal: localRay.originLocal,
          dirLocal: localRay.dirLocal,
          warhead: WARHEAD_SPECS.ap_penetrator,
          targetKind: 'player',
          targetId: -1,
          targetName: 'Player Corvette',
          attackerName: 'Hostile Missile Corvette',
          weaponName: 'Enemy AP Torpedo',
          targetWorldPos: shipTrueNow,
          targetOrientation: params.shipOrientation,
          targetVelWorld: shipVelNow,
          damageScale: TORPEDO_DAMAGE_TO_PLAYER / 165,
          timestampSec: elapsedSec,
          replayId: state.nextReplayId++,
          rngSeed: state.rngSeed++,
        });
        state.hullHp = Math.max(0, state.hullHp - TORPEDO_DAMAGE_TO_PLAYER);
        state.collisionShakeTimerSec = 0.48;
        evt.playerHitByMissile = true;
        evt.explosionPositions.push({ ...t.worldPosition });
        evt.pendingExplosions.push({
          worldPos: { ...t.worldPosition },
          kind: pRes.secondaryExplosionKind ?? 'ap_penetration',
          radiusM: 24,
        });
        evt.pendingDebrisChunks.push(...pRes.debrisChunks);
        evt.newPlayerHitReplay = pRes.replay;
        state.playerHitHistory = [pRes.replay, ...state.playerHitHistory.slice(0, 5)];
        state.lastEventLabel = `TORPEDO IMPACT · ${pRes.replay.causeLabel} (-${TORPEDO_DAMAGE_TO_PLAYER} HP)`;
        state.lastEventTimerSec = 2.4;

        if (state.hullHp <= 0 || pRes.fatal) {
          state.hullHp = 0;
          state.playerDestroyed = true;
          state.playerDeathReplay = { ...pRes.replay, fatal: true };
          state.playerDeathCause = `Destroyed by Enemy AP Torpedo (${pRes.replay.causeLabel})`;
          evt.slowMoTriggered = true;
          state.slowMoTimerSec = 2.5;
          evt.pendingDebrisChunks.push(
            ...createShipBreakupChunks(
              state.playerDamageZones,
              shipTrueNow,
              params.shipOrientation,
              shipVelNow,
              state.rngSeed++
            )
          );
        }
        continue;
      }

      // Track live incoming threat metrics for Red Alert
      incomingMissileCount += 1;
      const distToPlayer = distBetween(t.worldPosition, shipTrueNow);
      const closingVx = t.velocityWorld.x - shipVelNow.x;
      const closingVy = t.velocityWorld.y - shipVelNow.y;
      const closingVz = t.velocityWorld.z - shipVelNow.z;
      const toPx = (shipTrueNow.x - t.worldPosition.x) / Math.max(1, distToPlayer);
      const toPy = (shipTrueNow.y - t.worldPosition.y) / Math.max(1, distToPlayer);
      const toPz = (shipTrueNow.z - t.worldPosition.z) / Math.max(1, distToPlayer);
      const closingRate = Math.max(40, closingVx * toPx + closingVy * toPy + closingVz * toPz);
      const eta = distToPlayer / closingRate;
      if (distToPlayer < closestMissileDistM) closestMissileDistM = distToPlayer;
      if (eta < closestMissileEtaSec) closestMissileEtaSec = eta;
    }
  }

  // 5b. Tick player internal fires & cook-offs
  if (!state.playerDestroyed && state.playerDamageZones.length > 0) {
    const pTick = tickDamageZones(state.playerDamageZones, dt);
    if (pTick.fireDamageTotal > 0) {
      state.hullHp = Math.max(0, state.hullHp - pTick.fireDamageTotal * 0.45);
    }
    for (const co of pTick.cookOffModules) {
      evt.cookOffCount = (evt.cookOffCount ?? 0) + 1;
      evt.pendingExplosions.push({ worldPos: { ...shipTrueNow }, kind: 'cookoff', radiusM: 22 });
      state.hullHp = Math.max(0, state.hullHp - 120);
      state.lastEventLabel = `INTERNAL COOK-OFF · ${co.label}!`;
      state.lastEventTimerSec = 2.2;
      if (state.hullHp <= 0 && !state.playerDestroyed) {
        state.playerDestroyed = true;
        state.playerDeathCause = `Internal Cook-Off · ${co.label}`;
        if (!state.playerDeathReplay && state.playerHitHistory[0]) {
          state.playerDeathReplay = {
            ...state.playerHitHistory[0],
            fatal: true,
            causeLabel: `COOK-OFF · ${co.label}`,
          };
        }
      }
    }
  }

  // 6. Step Deployable 40mm PDCs / Gatling Domes / Twin Flak Cannons / Bridge Turrets
  const pdcEnabled = state.pdcSystemActive;
  const pdcOverrides = params.pdcHardpointOverrides;
  const isShotgunMode = state.pdcFireMode === 'shotgun';
  const disabledPdcIds = computeSubsystemMultipliers(state.playerDamageZones).disabledPdcIds;
  for (let i = 0; i < state.pdcs.length; i++) {
    const pdc = state.pdcs[i];
    if (disabledPdcIds.has(pdc.id)) {
      pdc.status = 'offline';
      pdc.firingThisTick = false;
      continue;
    }
    const override = pdcOverrides?.find((o) => o.id === pdc.id);
    if (override) {
      pdc.localOffset = override.localOffset;
      pdc.outwardNormalLocal = override.outwardNormalLocal;
    }
    const isFlak = Boolean(override?.isFlak);
    const isGatling = Boolean(override?.isGatling);
    pdc.firingThisTick = false;
    pdc.fireCooldownSec = Math.max(0, pdc.fireCooldownSec - dt);
    pdc.muzzleFlashTimerSec = Math.max(0, pdc.muzzleFlashTimerSec - dt);

    const mountWorldOffset = rotateVec3ByQuat(pdc.localOffset, params.shipOrientation);
    const mountWorldPos: DoubleVector3 = {
      x: shipTrueNow.x + mountWorldOffset.x,
      y: shipTrueNow.y + mountWorldOffset.y,
      z: shipTrueNow.z + mountWorldOffset.z,
    };

    // If PDC master switch is OFF (standby), retract cleanly into turret wells and stop spinning/firing
    if (!pdcEnabled) {
      pdc.deployProgress01 = Math.max(0, pdc.deployProgress01 - PDC_RETRACT_RATE_PER_SEC * dt);
      pdc.barrelSpinSpeedRadS = Math.max(0, pdc.barrelSpinSpeedRadS - 38 * dt);
      pdc.barrelSpinAngleRad += pdc.barrelSpinSpeedRadS * dt;
      pdc.targetKind = 'none';
      pdc.targetId = null;
      pdc.status = 'stowed';
      // Gently return turret yaw/pitch toward stowed neutral forward pose (away from zenith pole)
      pdc.yawRad *= Math.max(0, 1 - 6 * dt);
      pdc.pitchRad *= Math.max(0, 1 - 6 * dt);
      const neutralDir = rotateVec3ByQuat(
        getPdcNeutralLocalDir(pdc.outwardNormalLocal),
        params.shipOrientation
      );
      pdc.aimDirWorld = neutralDir;
      pdc.muzzleWorldPos.x = mountWorldPos.x + neutralDir.x * 1.8;
      pdc.muzzleWorldPos.y = mountWorldPos.y + neutralDir.y * 1.8;
      pdc.muzzleWorldPos.z = mountWorldPos.z + neutralDir.z * 1.8;
      pdc.aimPointWorld.x = mountWorldPos.x + neutralDir.x * 240;
      pdc.aimPointWorld.y = mountWorldPos.y + neutralDir.y * 240;
      pdc.aimPointWorld.z = mountWorldPos.z + neutralDir.z * 240;
      continue;
    }

    // Handle active drum reload
    if (pdc.reloadTimerSec > 0) {
      pdc.reloadTimerSec = Math.max(0, pdc.reloadTimerSec - dt);
      pdc.status = 'reloading';
      pdc.barrelSpinSpeedRadS = Math.max(0, pdc.barrelSpinSpeedRadS - 22 * dt);
      pdc.barrelSpinAngleRad += pdc.barrelSpinSpeedRadS * dt;
      if (pdc.reloadTimerSec <= 0) {
        pdc.ammo = pdc.maxAmmo;
        pdc.status = 'ready';
      }
      continue;
    }

    // Select target for this turret (manual C cursor OR autonomous threat prioritization with self-hull avoidance)
    let targetWorldPos: DoubleVector3 | null = null;
    let targetVelWorld: Vec3 = { x: 0, y: 0, z: 0 };
    let targetKind: PdcTurretUnit['targetKind'] = 'none';
    let targetId: number | null = null;
    let shouldFire = false;
    let maxAimErrorForFireRad = 0.22;

    if (params.manualAimWorldPoint) {
      const toManual = {
        x: params.manualAimWorldPoint.x - mountWorldPos.x,
        y: params.manualAimWorldPoint.y - mountWorldPos.y,
        z: params.manualAimWorldPoint.z - mountWorldPos.z,
      };
      const dist = lengthVec3(toManual);
      if (dist > 1) {
        const dirW = { x: toManual.x / dist, y: toManual.y / dist, z: toManual.z / dist };
        const dirL = inverseRotateVec3ByQuat(dirW, params.shipOrientation);
        if (canPdcEngageDirection(pdc.outwardNormalLocal, dirL)) {
          targetWorldPos = params.manualAimWorldPoint;
          targetKind = 'manual';
          shouldFire = params.fireManualPdc;
          maxAimErrorForFireRad = 0.3;
        }
      }
    } else {
      // Priority 1: Incoming enemy missiles in firing arc
      let bestMissileScore = Infinity;
      let bestMissile: TorpedoMissile | null = null;
      for (let m = 0; m < state.torpedoes.length; m++) {
        const torp = state.torpedoes[m];
        if (!torp.active || torp.owner !== 'enemy') continue;
        const d = distBetween(mountWorldPos, torp.worldPosition);
        if (d > PDC_MISSILE_ENGAGE_RANGE_M) continue;
        const toM = {
          x: (torp.worldPosition.x - mountWorldPos.x) / Math.max(1, d),
          y: (torp.worldPosition.y - mountWorldPos.y) / Math.max(1, d),
          z: (torp.worldPosition.z - mountWorldPos.z) / Math.max(1, d),
        };
        const dirL = inverseRotateVec3ByQuat(toM, params.shipOrientation);
        if (!canPdcEngageDirection(pdc.outwardNormalLocal, dirL)) continue;
        if (d < bestMissileScore) {
          bestMissileScore = d;
          bestMissile = torp;
        }
      }

      if (bestMissile) {
        targetWorldPos = bestMissile.worldPosition;
        targetVelWorld = bestMissile.velocityWorld;
        targetKind = 'missile';
        targetId = bestMissile.id;
        shouldFire = true;
        maxAimErrorForFireRad = 0.24;
      } else {
        // Priority 2: Small destructible hazards in firing arc
        let bestHazardDist = PDC_HAZARD_ENGAGE_RANGE_M;
        let bestHazard: SpaceObstacle | null = null;
        for (let h = 0; h < state.obstacles.length; h++) {
          const obs = state.obstacles[h];
          if (obs.destroyed || !obs.destructible) continue;
          const d = distBetween(mountWorldPos, obs.worldPosition);
          if (d >= bestHazardDist) continue;
          const toH = {
            x: (obs.worldPosition.x - mountWorldPos.x) / Math.max(1, d),
            y: (obs.worldPosition.y - mountWorldPos.y) / Math.max(1, d),
            z: (obs.worldPosition.z - mountWorldPos.z) / Math.max(1, d),
          };
          const dirL = inverseRotateVec3ByQuat(toH, params.shipOrientation);
          if (!canPdcEngageDirection(pdc.outwardNormalLocal, dirL)) continue;
          bestHazardDist = d;
          bestHazard = obs;
        }

        if (bestHazard) {
          targetWorldPos = bestHazard.worldPosition;
          targetVelWorld = bestHazard.velocityWorld;
          targetKind = 'hazard';
          targetId = bestHazard.id;
          shouldFire = true;
        } else {
          // Priority 3: Close-range enemy ships (CQB rotary engagement)
          let bestEnemyDist = PDC_CQB_ENEMY_RANGE_M;
          let bestEnemy: EnemyMissileShip | null = null;
          for (let eIdx = 0; eIdx < state.enemies.length; eIdx++) {
            const e = state.enemies[eIdx];
            if (e.destroyed) continue;
            const d = distBetween(mountWorldPos, e.worldPosition);
            if (d >= bestEnemyDist && !(params.fireManualPdc && selectedEnemy?.id === e.id)) continue;
            const toE = {
              x: (e.worldPosition.x - mountWorldPos.x) / Math.max(1, d),
              y: (e.worldPosition.y - mountWorldPos.y) / Math.max(1, d),
              z: (e.worldPosition.z - mountWorldPos.z) / Math.max(1, d),
            };
            const dirL = inverseRotateVec3ByQuat(toE, params.shipOrientation);
            if (!canPdcEngageDirection(pdc.outwardNormalLocal, dirL)) continue;
            if (d < bestEnemyDist || (params.fireManualPdc && selectedEnemy?.id === e.id)) {
              bestEnemyDist = d;
              bestEnemy = e;
            }
          }

          if (bestEnemy) {
            targetWorldPos = bestEnemy.worldPosition;
            targetVelWorld = bestEnemy.velocityWorld;
            targetKind = 'enemy';
            targetId = bestEnemy.id;
            shouldFire = true;
          }
        }
      }
    }

    // While PDC master switch is ON, keep all 4 turrets deployed & ready to swing onto threats
    pdc.deployProgress01 = Math.min(1, pdc.deployProgress01 + PDC_DEPLOY_RATE_PER_SEC * dt);

    // Compute desired aim direction with ballistic lead (idle rests nose-forward, never on zenith pole)
    let desiredDirWorld = rotateVec3ByQuat(
      getPdcNeutralLocalDir(pdc.outwardNormalLocal),
      params.shipOrientation
    );
    let targetDist = 260;
    if (targetWorldPos) {
      const leadPt =
        targetKind === 'manual'
          ? targetWorldPos
          : solveBallisticLeadPoint(
              mountWorldPos,
              shipVelNow,
              targetWorldPos,
              targetVelWorld,
              PDC_TRACER_SPEED_MPS
            );
      const lx = leadPt.x - mountWorldPos.x;
      const ly = leadPt.y - mountWorldPos.y;
      const lz = leadPt.z - mountWorldPos.z;
      const lDist = Math.sqrt(lx * lx + ly * ly + lz * lz);
      if (lDist > 1) {
        desiredDirWorld = { x: lx / lDist, y: ly / lDist, z: lz / lDist };
        targetDist = lDist;
      }
    }

    // Compute directional G-force CIWS slew rate penalty
    const desiredLocal = inverseRotateVec3ByQuat(desiredDirWorld, params.shipOrientation);
    const gSlewFactor = computeDirectionalGSlewFactor(params.gVectorLocal, desiredLocal);
    const slewRadS = PDC_BASE_CIWS_SLEW_RAD_S * gSlewFactor;
    pdc.gSlewFactor01 = gSlewFactor;
    pdc.effectiveSlewRadS = slewRadS;

    // Slew current world aim direction toward desired direction
    const rot = rotateVectorToward(pdc.aimDirWorld, desiredDirWorld, slewRadS * dt);
    pdc.aimDirWorld = rot.dir;

    // Clamp aim inside turret's hull-avoidance hemisphere in ship-local space
    const curLocal = inverseRotateVec3ByQuat(pdc.aimDirWorld, params.shipOrientation);
    const normalDot = dotVec3(curLocal, pdc.outwardNormalLocal);
    if (normalDot < PDC_HULL_CLEARANCE_DOT) {
      const push = PDC_HULL_CLEARANCE_DOT - normalDot;
      const clampedLocal = normalizeVec3({
        x: curLocal.x + pdc.outwardNormalLocal.x * push,
        y: curLocal.y + pdc.outwardNormalLocal.y * push,
        z: curLocal.z + pdc.outwardNormalLocal.z * push,
      });
      pdc.aimDirWorld = rotateVec3ByQuat(clampedLocal, params.shipOrientation);
    }

    // Derive yaw/pitch in mount frame for the 3D turret visual assembly.
    // Guard against the zenith gimbal-lock pole (planar < 0.09) so atan2 never flips/spins the housing.
    const finalLocal = inverseRotateVec3ByQuat(pdc.aimDirWorld, params.shipOrientation);
    const YAW_POLE_EPS = 0.09;
    if (pdc.id === 'top') {
      if (Math.hypot(finalLocal.x, finalLocal.z) >= YAW_POLE_EPS) {
        pdc.yawRad = Math.atan2(-finalLocal.x, -finalLocal.z);
      }
      pdc.pitchRad = clamp(Math.asin(clamp(finalLocal.y, -1, 1)), -0.08, 1.35);
    } else if (pdc.id === 'bot') {
      if (Math.hypot(finalLocal.x, finalLocal.z) >= YAW_POLE_EPS) {
        pdc.yawRad = Math.atan2(finalLocal.x, -finalLocal.z);
      }
      pdc.pitchRad = clamp(Math.asin(clamp(-finalLocal.y, -1, 1)), -0.08, 1.35);
    } else if (pdc.id === 'port') {
      if (Math.hypot(finalLocal.y, finalLocal.z) >= YAW_POLE_EPS) {
        pdc.yawRad = Math.atan2(-finalLocal.y, -finalLocal.z);
      }
      pdc.pitchRad = clamp(Math.asin(clamp(-finalLocal.x, -1, 1)), -0.08, 1.35);
    } else {
      if (Math.hypot(finalLocal.y, finalLocal.z) >= YAW_POLE_EPS) {
        pdc.yawRad = Math.atan2(finalLocal.y, -finalLocal.z);
      }
      pdc.pitchRad = clamp(Math.asin(clamp(finalLocal.x, -1, 1)), -0.08, 1.35);
    }

    pdc.muzzleWorldPos.x = mountWorldPos.x + pdc.aimDirWorld.x * 2.1;
    pdc.muzzleWorldPos.y = mountWorldPos.y + pdc.aimDirWorld.y * 2.1;
    pdc.muzzleWorldPos.z = mountWorldPos.z + pdc.aimDirWorld.z * 2.1;
    pdc.aimPointWorld.x = mountWorldPos.x + pdc.aimDirWorld.x * Math.min(950, targetDist);
    pdc.aimPointWorld.y = mountWorldPos.y + pdc.aimDirWorld.y * Math.min(950, targetDist);
    pdc.aimPointWorld.z = mountWorldPos.z + pdc.aimDirWorld.z * Math.min(950, targetDist);

    pdc.targetKind = targetKind;
    pdc.targetId = targetId;

    // Fire 40mm caseless AP rotary burst once deployed and aligned
    const readyToFire =
      shouldFire &&
      pdc.deployProgress01 >= 0.72 &&
      pdc.ammo > 0 &&
      rot.angleRad <= maxAimErrorForFireRad &&
      !state.playerDestroyed;

    if (readyToFire) {
      pdc.barrelSpinSpeedRadS = Math.min(48, pdc.barrelSpinSpeedRadS + 140 * dt);
      pdc.status = 'firing';
      if (pdc.fireCooldownSec <= 0) {
        if (isShotgunMode) {
          // Close-in tungsten flak/shotgun burst ("100 pellets" scatter fan from video 1)
          const pelletsToFire = Math.min(12, pdc.ammo);
          let fired = 0;
          for (let pIdx = 0; pIdx < pelletsToFire; pIdx++) {
            const pSlot = findInactiveTracerSlot(state.tracers);
            if (!pSlot) break;
            const ringAng = (pIdx / Math.max(1, pelletsToFire)) * Math.PI * 2 + elapsedSec * 11;
            const coneRad = 0.045 + ((pIdx % 3) / 3) * 0.055;
            const spreadX = Math.cos(ringAng) * coneRad;
            const spreadY = Math.sin(ringAng) * coneRad;
            const shotDir = normalizeVec3({
              x: pdc.aimDirWorld.x + spreadX,
              y: pdc.aimDirWorld.y + spreadY,
              z: pdc.aimDirWorld.z + (Math.sin(pIdx * 2.7) * coneRad * 0.5),
            });
            pSlot.active = true;
            pSlot.turretId = pdc.id;
            pSlot.isFlak = false;
            pSlot.isPellet = true;
            pSlot.damage = 16;
            pSlot.lifeRemainingSec = 0.48;
            pSlot.worldPosition.x = pdc.muzzleWorldPos.x;
            pSlot.worldPosition.y = pdc.muzzleWorldPos.y;
            pSlot.worldPosition.z = pdc.muzzleWorldPos.z;
            pSlot.prevWorldPosition.x = pdc.muzzleWorldPos.x;
            pSlot.prevWorldPosition.y = pdc.muzzleWorldPos.y;
            pSlot.prevWorldPosition.z = pdc.muzzleWorldPos.z;
            const speed = PDC_TRACER_SPEED_MPS * 0.92;
            pSlot.velocityWorld.x = shipVelNow.x + shotDir.x * speed;
            pSlot.velocityWorld.y = shipVelNow.y + shotDir.y * speed;
            pSlot.velocityWorld.z = shipVelNow.z + shotDir.z * speed;
            fired += 1;
          }
          if (fired > 0) {
            pdc.ammo = Math.max(0, pdc.ammo - fired);
            pdc.shotsFired += fired;
            pdc.fireCooldownSec = 0.28;
            pdc.muzzleFlashTimerSec = 0.11;
            pdc.firingThisTick = true;
            evt.pdcShotsCount += fired;
            evt.shotgunFiredCount = (evt.shotgunFiredCount ?? 0) + 1;
            if (pdc.ammo <= 0) {
              pdc.reloadTimerSec = pdc.reloadDurationSec;
              pdc.status = 'reloading';
            }
          }
        } else {
          const slot = findInactiveTracerSlot(state.tracers);
          if (slot) {
            // Subtle realistic rotary dispersion (~0.011 rad)
            const spreadX = (Math.sin(elapsedSec * 197 + i * 7.3) * 0.011);
            const spreadY = (Math.cos(elapsedSec * 223 + i * 4.1) * 0.011);
            const shotDir = normalizeVec3({
              x: pdc.aimDirWorld.x + spreadX,
              y: pdc.aimDirWorld.y + spreadY,
              z: pdc.aimDirWorld.z,
            });
            slot.active = true;
            slot.turretId = pdc.id;
            slot.isFlak = isFlak;
            slot.isPellet = false;
            slot.damage = isFlak ? 48 : isGatling ? PDC_TRACER_DAMAGE * 1.15 : PDC_TRACER_DAMAGE;
            slot.lifeRemainingSec = isFlak ? 1.65 : PDC_TRACER_LIFETIME_SEC;
            slot.worldPosition.x = pdc.muzzleWorldPos.x;
            slot.worldPosition.y = pdc.muzzleWorldPos.y;
            slot.worldPosition.z = pdc.muzzleWorldPos.z;
            slot.prevWorldPosition.x = pdc.muzzleWorldPos.x;
            slot.prevWorldPosition.y = pdc.muzzleWorldPos.y;
            slot.prevWorldPosition.z = pdc.muzzleWorldPos.z;
            const speed = isFlak ? PDC_TRACER_SPEED_MPS * 0.86 : PDC_TRACER_SPEED_MPS;
            slot.velocityWorld.x = shipVelNow.x + shotDir.x * speed;
            slot.velocityWorld.y = shipVelNow.y + shotDir.y * speed;
            slot.velocityWorld.z = shipVelNow.z + shotDir.z * speed;

            pdc.ammo -= 1;
            pdc.shotsFired += 1;
            pdc.fireCooldownSec = isFlak ? 0.22 : isGatling ? 0.036 : PDC_FIRE_INTERVAL_SEC;
            pdc.muzzleFlashTimerSec = isFlak ? 0.1 : 0.055;
            pdc.firingThisTick = true;
            evt.pdcShotsCount += 1;
            if (isFlak) evt.flakFiredCount = (evt.flakFiredCount ?? 0) + 1;
            if (isGatling) evt.gatlingFiredCount = (evt.gatlingFiredCount ?? 0) + 1;

            if (pdc.ammo <= 0) {
              pdc.reloadTimerSec = pdc.reloadDurationSec;
              pdc.status = 'reloading';
            }
          }
        }
      }
    } else {
      pdc.barrelSpinSpeedRadS = Math.max(0, pdc.barrelSpinSpeedRadS - 32 * dt);
      if (pdc.barrelSpinSpeedRadS < 0.05) pdc.barrelSpinSpeedRadS = 0;
      if (pdc.deployProgress01 < 0.08) {
        pdc.status = 'stowed';
      } else if (pdc.deployProgress01 < 0.92 && targetKind === 'none') {
        pdc.status = 'deploying';
      } else if (targetKind === 'manual') {
        pdc.status = 'manual';
      } else if (targetKind !== 'none') {
        pdc.status = 'auto-track';
      } else {
        pdc.status = 'ready';
      }
    }

    pdc.barrelSpinAngleRad += pdc.barrelSpinSpeedRadS * dt;
  }

  // 7. Advance 40mm AP Caseless Tracer Rounds (swept collision vs enemy missiles, hazards, obstacles, enemies)
  for (let i = 0; i < state.tracers.length; i++) {
    const r = state.tracers[i];
    if (!r.active) continue;
    r.lifeRemainingSec -= dt;
    if (r.lifeRemainingSec <= 0) {
      r.active = false;
      continue;
    }

    r.prevWorldPosition.x = r.worldPosition.x;
    r.prevWorldPosition.y = r.worldPosition.y;
    r.prevWorldPosition.z = r.worldPosition.z;
    r.worldPosition.x += r.velocityWorld.x * dt;
    r.worldPosition.y += r.velocityWorld.y * dt;
    r.worldPosition.z += r.velocityWorld.z * dt;

    // A: Intercept incoming enemy missiles (Flak shells airburst within proximity fuze!)
    let hit = false;
    for (let m = 0; m < state.torpedoes.length; m++) {
      const torp = state.torpedoes[m];
      if (!torp.active || torp.owner !== 'enemy') continue;
      const interceptR = r.isFlak ? torp.radiusMeters + 18 : torp.radiusMeters + 3.2;
      if (segmentToPointDistSq(r.prevWorldPosition, r.worldPosition, torp.worldPosition) <= interceptR * interceptR) {
        r.active = false;
        hit = true;
        if (r.isFlak) {
          evt.flakAirburstCount = (evt.flakAirburstCount ?? 0) + 1;
          evt.explosionPositions.push({ ...r.worldPosition });
          // Radial flak splash across nearby missiles
          for (let k = 0; k < state.torpedoes.length; k++) {
            const other = state.torpedoes[k];
            if (!other.active || other.owner !== 'enemy') continue;
            const dSq = segmentToPointDistSq(r.worldPosition, r.worldPosition, other.worldPosition);
            if (dSq <= 24 * 24) {
              other.hp -= 38;
              if (other.hp <= 0) {
                other.active = false;
                state.missilesIntercepted += 1;
                evt.missileIntercepted = true;
                evt.explosionPositions.push({ ...other.worldPosition });
                evt.pendingExplosions.push({ worldPos: { ...other.worldPosition }, kind: 'small_intercept', radiusM: 12 });
                evt.pendingDebrisChunks.push(
                  ...createMissileFragmentChunks(other.worldPosition, other.velocityWorld, other.forwardWorld, state.rngSeed++)
                );
                state.lastEventLabel = `FLAK AIRBURST · Torpedo Shredded (${state.missilesIntercepted})`;
                state.lastEventTimerSec = 1.5;
              }
            }
          }
        } else {
          torp.hp -= r.damage;
          if (torp.hp <= 0) {
            torp.active = false;
            state.missilesIntercepted += 1;
            evt.missileIntercepted = true;
            evt.explosionPositions.push({ ...torp.worldPosition });
            evt.pendingExplosions.push({ worldPos: { ...torp.worldPosition }, kind: 'small_intercept', radiusM: 12 });
            evt.pendingDebrisChunks.push(
              ...createMissileFragmentChunks(torp.worldPosition, torp.velocityWorld, torp.forwardWorld, state.rngSeed++)
            );
            state.lastEventLabel = r.isPellet
              ? `SHOTGUN PDC · Torpedo Shredded (${state.missilesIntercepted})`
              : `PDC INTERCEPT · Torpedo Destroyed (${state.missilesIntercepted})`;
            state.lastEventTimerSec = 1.4;
          }
        }
        break;
      }
    }
    if (hit) continue;

    // B: Hit obstacles & shred small destructible hazards
    for (let o = 0; o < state.obstacles.length; o++) {
      const obs = state.obstacles[o];
      if (obs.destroyed) continue;
      const hitR = obs.radiusMeters + (r.isFlak ? 6.0 : 1.2);
      if (segmentToPointDistSq(r.prevWorldPosition, r.worldPosition, obs.worldPosition) <= hitR * hitR) {
        r.active = false;
        hit = true;
        obs.hitFlashTimerSec = 0.06;
        if (r.isFlak) {
          evt.flakAirburstCount = (evt.flakAirburstCount ?? 0) + 1;
          evt.explosionPositions.push({ ...r.worldPosition });
          evt.pendingExplosions.push({ worldPos: { ...r.worldPosition }, kind: 'flak_airburst', radiusM: 18 });
        }
        if (obs.destructible) {
          obs.hp -= r.damage;
          if (obs.hp <= 0) {
            obs.destroyed = true;
            state.hazardsDestroyed += 1;
            evt.hazardDestroyed = true;
            evt.explosionPositions.push({ ...obs.worldPosition });
            evt.pendingExplosions.push({ worldPos: { ...obs.worldPosition }, kind: 'small_intercept', radiusM: 14 });
          }
        }
        break;
      }
    }
    if (hit) continue;

    // C: CQB direct fire / flak airburst / shotgun pellet against enemy ships
    for (let eIdx = 0; eIdx < state.enemies.length; eIdx++) {
      const e = state.enemies[eIdx];
      if (e.destroyed) continue;
      const hitR = r.isFlak ? e.radiusMeters + 12.0 : e.radiusMeters + 1.5;
      if (segmentToPointDistSq(r.prevWorldPosition, r.worldPosition, e.worldPosition) <= hitR * hitR) {
        r.active = false;
        if (r.isFlak) {
          evt.flakAirburstCount = (evt.flakAirburstCount ?? 0) + 1;
          evt.explosionPositions.push({ ...r.worldPosition });
          evt.pendingExplosions.push({ worldPos: { ...r.worldPosition }, kind: 'flak_airburst', radiusM: 18 });
          e.hp = Math.max(0, e.hp - r.damage * 0.72);
        } else {
          e.hp = Math.max(0, e.hp - r.damage * 0.65);
        }
        e.hitFlashTimerSec = 0.07;
        evt.enemyHit = true;

        // Route periodic pellet / flak / heavy PDC hits into Damage Replay so close-in shotgun bursts show X-ray spall!
        if (r.isPellet || r.isFlak || !state.lastEnemyReplay || elapsedSec - state.lastEnemyReplay.timestampSec > 0.35) {
          const localRay = worldRayToLocal(r.prevWorldPosition, r.velocityWorld, e.worldPosition, e.orientation);
          const pdcRes = resolveKineticImpact({
            zones: e.damageZones,
            entryOriginLocal: localRay.originLocal,
            dirLocal: localRay.dirLocal,
            warhead: {
              ...WARHEAD_SPECS.ap_penetrator,
              baseDamage: r.isFlak ? 38 : r.isPellet ? 22 : 24,
              armorPenMm: r.isFlak ? 90 : r.isPellet ? 105 : 110,
              spallRayCount: r.isPellet ? 8 : 5,
              maxLayers: 1,
              fireChance: r.isPellet ? 0.35 : 0.16,
            },
            targetKind: 'enemy',
            targetId: e.id,
            targetName: e.name,
            attackerName: 'Player Corvette',
            weaponName: r.isFlak ? 'Twin Flak Cannon' : r.isPellet ? 'Shotgun PDC Burst' : '40mm AP PDC',
            targetWorldPos: e.worldPosition,
            targetOrientation: e.orientation,
            targetVelWorld: e.velocityWorld,
            timestampSec: elapsedSec,
            replayId: state.nextReplayId++,
            rngSeed: state.rngSeed++,
          });
          evt.pendingDebrisChunks.push(...pdcRes.debrisChunks);
          state.lastEnemyReplay = pdcRes.replay;
          evt.newEnemyReplay = pdcRes.replay;
        }

        if (e.hp <= 0) {
          e.destroyed = true;
          e.koTimerSec = 0.85;
          state.enemiesDestroyed += 1;
          evt.enemyDestroyed = true;
          evt.explosionPositions.push({ ...e.worldPosition });
          evt.pendingExplosions.push({ worldPos: { ...e.worldPosition }, kind: 'cookoff', radiusM: 28 });
          evt.pendingDebrisChunks.push(
            ...createShipBreakupChunks(e.damageZones, e.worldPosition, e.orientation, e.velocityWorld, state.rngSeed++)
          );
          state.lastEventLabel = r.isFlak
            ? `CQB Kill · ${e.name.split('·')[0].trim()} (Twin Flak)`
            : r.isPellet
            ? `CQB Kill · ${e.name.split('·')[0].trim()} (Shotgun PDC)`
            : `CQB Kill · ${e.name.split('·')[0].trim()} (40mm PDC)`;
          state.lastEventTimerSec = 2.0;
        }
        break;
      }
    }
  }

  // 8. Update Staged Red Alert Status
  let nextLevel: AlertLevel = 'clear';
  if (incomingMissileCount > 0) {
    nextLevel =
      closestMissileDistM <= 540 || closestMissileEtaSec <= 3.2 ? 'critical' : 'missile';
  } else if (lockingEnemyCount > 0) {
    nextLevel = 'lock';
  }

  const levelRank: Record<AlertLevel, number> = {
    clear: 0,
    lock: 1,
    missile: 2,
    critical: 3,
  };
  if (levelRank[nextLevel] > levelRank[prevAlertLevel]) {
    evt.alertEscalatedTo = nextLevel;
  }

  state.alert = {
    level: nextLevel,
    lockingEnemyCount,
    solvingEnemyCount,
    incomingMissileCount,
    closestMissileDistM,
    closestMissileEtaSec,
    maxLockProgress01,
    maxSolutionProgress01,
  };

  // 9. Check Victory / Defeat Conditions
  if (state.hullHp <= 0 && !state.playerDestroyed) {
    state.playerDestroyed = true;
  }
  if (state.isCombatArena) {
    const anyEnemyAlive = state.enemies.some((e) => !e.destroyed);
    if (!anyEnemyAlive && !state.arenaComplete) {
      state.arenaComplete = true;
      state.arenaClearTimeSec = elapsedSec;
    }
  }

  return {
    event: evt,
    shipPosCorrection: shipPosCorr,
    shipVelWorld: { x: shipVelX, y: shipVelY, z: shipVelZ },
  };
}
