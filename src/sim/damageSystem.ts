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
} from './mathTypes';

export type WarheadType = 'ap_penetrator' | 'flak_prox' | 'nuke_1mt' | 'tungsten_dart';

export type PdcFireMode = 'rotary' | 'shotgun';

export type DamageModuleKind =
  | 'bridge'
  | 'reactor'
  | 'fuel'
  | 'ammo'
  | 'drive'
  | 'weapon'
  | 'armor'
  | 'hull'
  | 'rcs'
  | 'utility';

export type PenetrationOutcome =
  | 'ricochet'
  | 'non_pen'
  | 'penetration'
  | 'over_pen'
  | 'standoff_blast';

export type ExplosionKind =
  | 'small_intercept'
  | 'flak_airburst'
  | 'ap_penetration'
  | 'cookoff'
  | 'nuke_1mt'
  | 'hull_breach';

export type DebrisChunkKind =
  | 'armor_plate'
  | 'module'
  | 'missile_nose'
  | 'missile_tank'
  | 'missile_bell'
  | 'enemy_hull';

export interface WarheadSpec {
  id: WarheadType;
  label: string;
  shortLabel: string;
  description: string;
  armorPenMm: number;
  baseDamage: number;
  blastRadiusM: number;
  standoffTriggerM: number;
  spallRayCount: number;
  spallConeAngleRad: number;
  maxLayers: number;
  spawnsDecoys: number;
  fireChance: number;
  colorHex: string;
  explosionKind: ExplosionKind;
}

export const WARHEAD_ORDER: WarheadType[] = [
  'ap_penetrator',
  'nuke_1mt',
  'tungsten_dart',
  'flak_prox',
];

export const WARHEAD_SPECS: Record<WarheadType, WarheadSpec> = {
  ap_penetrator: {
    id: 'ap_penetrator',
    label: 'AP Penetrator',
    shortLabel: 'AP',
    description: 'Hardened penetrator rod. Pierces belt armor and generates an internal spalling cone.',
    armorPenMm: 220,
    baseDamage: 165,
    blastRadiusM: 12,
    standoffTriggerM: 0,
    spallRayCount: 12,
    spallConeAngleRad: 0.42,
    maxLayers: 3,
    spawnsDecoys: 0,
    fireChance: 0.48,
    colorHex: '#38bdf8',
    explosionKind: 'ap_penetration',
  },
  nuke_1mt: {
    id: 'nuke_1mt',
    label: '1 Mt Standoff Nuke',
    shortLabel: '1MT NUKE',
    description: 'Detonates 130 m out in vacuum. Strips armor belts and sends a radiative shock shell.',
    armorPenMm: 0,
    baseDamage: 360,
    blastRadiusM: 185,
    standoffTriggerM: 130,
    spallRayCount: 0,
    spallConeAngleRad: 0,
    maxLayers: 0,
    spawnsDecoys: 0,
    fireChance: 0.72,
    colorHex: '#fef08a',
    explosionKind: 'nuke_1mt',
  },
  tungsten_dart: {
    id: 'tungsten_dart',
    label: 'Tungsten Dart',
    shortLabel: 'DART',
    description: 'Releases 4 decoy darts to saturate PDCs. Main rod over-penetrates multiple decks.',
    armorPenMm: 340,
    baseDamage: 145,
    blastRadiusM: 6,
    standoffTriggerM: 0,
    spallRayCount: 16,
    spallConeAngleRad: 0.34,
    maxLayers: 5,
    spawnsDecoys: 4,
    fireChance: 0.35,
    colorHex: '#a5f3fc',
    explosionKind: 'ap_penetration',
  },
  flak_prox: {
    id: 'flak_prox',
    label: 'Proximity Flak',
    shortLabel: 'FLAK',
    description: 'Airburst shrapnel shell detonating near target to shred exterior turrets and sensors.',
    armorPenMm: 85,
    baseDamage: 115,
    blastRadiusM: 46,
    standoffTriggerM: 28,
    spallRayCount: 10,
    spallConeAngleRad: 0.78,
    maxLayers: 1,
    spawnsDecoys: 0,
    fireChance: 0.25,
    colorHex: '#fb923c',
    explosionKind: 'flak_airburst',
  },
};

export interface DamageModuleState {
  id: string;
  label: string;
  kind: DamageModuleKind;
  centerLocal: Vec3;
  halfExtents: Vec3;
  armorMm: number;
  hp: number;
  maxHp: number;
  armorHp: number;
  maxArmorHp: number;
  heat01: number;
  onFire: boolean;
  destroyed: boolean;
  detached: boolean;
  cookOffTimerSec: number;
  isCritical: boolean;
  isArmorBelt: boolean;
  linkedPdcId?: 'top' | 'bot' | 'port' | 'stbd';
}

export interface ReplayModuleHit {
  moduleId: string;
  label: string;
  kind: DamageModuleKind;
  damage: number;
  prevHpRatio: number;
  nextHpRatio: number;
  destroyed: boolean;
  spallHit: boolean;
  ignitedFire: boolean;
}

export interface ReplaySpallRay {
  origin: Vec3;
  end: Vec3;
  hitModuleId: string | null;
}

export interface ReplayZoneSnapshot {
  id: string;
  label: string;
  kind: DamageModuleKind;
  centerLocal: Vec3;
  halfExtents: Vec3;
  hpRatio: number;
  destroyed: boolean;
  onFire: boolean;
  heat01: number;
}

export interface ImpactReplayRecord {
  id: number;
  timestampSec: number;
  targetKind: 'enemy' | 'player';
  targetId: number;
  targetName: string;
  attackerName: string;
  weaponName: string;
  warheadType: WarheadType;
  outcome: PenetrationOutcome;
  entryLocal: Vec3;
  exitLocal: Vec3;
  dirLocal: Vec3;
  impactAngleDeg: number;
  armorThicknessMm: number;
  effectiveArmorMm: number;
  blastRadiusM: number;
  hitModules: ReplayModuleHit[];
  spallRays: ReplaySpallRay[];
  zoneSnapshots: ReplayZoneSnapshot[];
  totalDamage: number;
  fatal: boolean;
  causeLabel: string;
}

export interface DebrisChunkEvent {
  kind: DebrisChunkKind;
  worldPos: DoubleVector3;
  velWorld: Vec3;
  angVel: Vec3;
  scale: Vec3;
  colorHex: number;
  lifetimeSec: number;
}

export interface PendingExplosionEvent {
  worldPos: DoubleVector3;
  kind: ExplosionKind;
  radiusM: number;
}

export interface SubsystemMultipliers {
  driveThrustScale: number;
  rcsThrustScale: number;
  coolingScale: number;
  propellantLeakKgPerSec: number;
  torpedoDisabled: boolean;
  disabledPdcIds: Set<'top' | 'bot' | 'port' | 'stbd'>;
  bridgeDestroyed: boolean;
  reactorDestroyed: boolean;
  fatalDestroyed: boolean;
  rollTorqueBias: number;
  yawTorqueBias: number;
}

export interface ObbHitResult {
  tEnter: number;
  tExit: number;
  entry: Vec3;
  exit: Vec3;
  normal: Vec3;
}

export interface KineticImpactParams {
  zones: DamageModuleState[];
  entryOriginLocal: Vec3;
  dirLocal: Vec3;
  warhead: WarheadSpec;
  targetKind: 'enemy' | 'player';
  targetId: number;
  targetName: string;
  attackerName: string;
  weaponName: string;
  targetWorldPos: DoubleVector3;
  targetOrientation: Quat;
  targetVelWorld: Vec3;
  damageScale?: number;
  penScale?: number;
  timestampSec: number;
  replayId: number;
  rngSeed: number;
}

export interface KineticImpactResult {
  replay: ImpactReplayRecord;
  totalDamage: number;
  fatal: boolean;
  debrisChunks: DebrisChunkEvent[];
  secondaryExplosionKind: ExplosionKind | null;
}

export interface StandoffBlastParams {
  zones: DamageModuleState[];
  detonationLocal: Vec3;
  warhead: WarheadSpec;
  targetKind: 'enemy' | 'player';
  targetId: number;
  targetName: string;
  attackerName: string;
  weaponName: string;
  targetWorldPos: DoubleVector3;
  targetOrientation: Quat;
  targetVelWorld: Vec3;
  damageScale?: number;
  timestampSec: number;
  replayId: number;
  rngSeed: number;
}

export interface StandoffBlastResult {
  replay: ImpactReplayRecord;
  totalDamage: number;
  fatal: boolean;
  knockbackLocal: Vec3;
  debrisChunks: DebrisChunkEvent[];
}

export interface BlueprintZoneInput {
  id: string;
  label: string;
  category: string;
  localPosition: Vec3;
  halfExtents: Vec3;
  massKg?: number;
  partId?: string;
}

// Deterministic fast PRNG (Mulberry32-style step) for repeatable spall cones & debris
function nextPseudoRandom(seed: number): { value: number; seed: number } {
  let s = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const val = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value: val, seed: s };
}

function makeZone(
  id: string,
  label: string,
  kind: DamageModuleKind,
  cx: number,
  cy: number,
  cz: number,
  hx: number,
  hy: number,
  hz: number,
  armorMm: number,
  maxHp: number,
  opts?: {
    isCritical?: boolean;
    isArmorBelt?: boolean;
    linkedPdcId?: 'top' | 'bot' | 'port' | 'stbd';
  }
): DamageModuleState {
  const maxArmorHp = Math.round(armorMm * 0.9);
  return {
    id,
    label,
    kind,
    centerLocal: { x: cx, y: cy, z: cz },
    halfExtents: { x: hx, y: hy, z: hz },
    armorMm,
    hp: maxHp,
    maxHp,
    armorHp: maxArmorHp,
    maxArmorHp,
    heat01: 0,
    onFire: false,
    destroyed: false,
    detached: false,
    cookOffTimerSec: 0,
    isCritical: Boolean(opts?.isCritical),
    isArmorBelt: Boolean(opts?.isArmorBelt),
    linkedPdcId: opts?.linkedPdcId,
  };
}

/**
 * Generates authentic multi-deck internal & armor belt OBB damage zones for enemy corvettes.
 * Ship nose points along -Z, stern drives sit at +Z.
 */
export function buildEnemyCorvetteDamageZones(hpScale = 1): DamageModuleState[] {
  const s = Math.max(0.5, hpScale);
  return [
    makeZone('enemy_bow_armor', 'Bow Chaff & Armor Nose', 'armor', 0, 0, -9.8, 3.2, 2.4, 2.2, 95, Math.round(55 * s), { isArmorBelt: true }),
    makeZone('enemy_ammo', 'Forward Torpedo Magazine', 'ammo', 0, -0.4, -6.2, 2.2, 1.8, 2.2, 65, Math.round(50 * s), { isCritical: true }),
    makeZone('enemy_bridge', 'CIC / Flight Deck', 'bridge', 0, 2.5, -2.5, 1.9, 1.3, 2.6, 55, Math.round(55 * s), { isCritical: true }),
    makeZone('enemy_fuel_port', 'Port Cryo Tank', 'fuel', -2.8, 0, -0.8, 1.6, 1.6, 3.4, 48, Math.round(45 * s)),
    makeZone('enemy_fuel_stbd', 'Stbd Cryo Tank', 'fuel', 2.8, 0, -0.8, 1.6, 1.6, 3.4, 48, Math.round(45 * s)),
    makeZone('enemy_belt_port', 'Port Wing Armor Belt', 'armor', -6.4, 0, 1.5, 2.2, 1.1, 4.1, 110, Math.round(65 * s), { isArmorBelt: true }),
    makeZone('enemy_belt_stbd', 'Stbd Wing Armor Belt', 'armor', 6.4, 0, 1.5, 2.2, 1.1, 4.1, 110, Math.round(65 * s), { isArmorBelt: true }),
    makeZone('enemy_reactor', 'Fusion Reactor Core', 'reactor', 0, 0.2, 3.4, 2.4, 2.0, 2.6, 90, Math.round(75 * s), { isCritical: true }),
    makeZone('enemy_fuel_spine', 'Main Reaction Tank', 'fuel', 0, -1.6, 1.8, 2.0, 1.2, 2.8, 52, Math.round(50 * s)),
    makeZone('enemy_drive', 'Stern Drive Assembly', 'drive', 0, 0, 10.6, 5.2, 2.2, 2.4, 72, Math.round(70 * s)),
    makeZone('enemy_rcs_fwd', 'Bow RCS Cluster', 'rcs', 0, 0.2, -5.0, 3.4, 1.5, 1.0, 35, Math.round(35 * s)),
    makeZone('enemy_hull_core', 'Central Keel Truss', 'hull', 0, 0, 0.6, 2.4, 1.9, 6.2, 75, Math.round(95 * s)),
  ];
}

/**
 * Generates authentic OBB damage zones for the default stock player corvette.
 */
export function buildDefaultCorvetteDamageZones(): DamageModuleState[] {
  return [
    makeZone('player_bow_tube', 'Bow Torpedo Tube Bay', 'ammo', 0, -0.3, -7.8, 1.8, 1.4, 1.8, 85, 160),
    makeZone('player_bridge', 'CIC / Crash-Couch Deck', 'bridge', 0, 0.8, -4.6, 1.8, 1.4, 2.2, 95, 210, { isCritical: true }),
    makeZone('player_pdc_top', 'Dorsal 40mm PDC', 'weapon', 0, 1.8, -4.1, 0.9, 0.7, 0.9, 45, 95, { linkedPdcId: 'top' }),
    makeZone('player_pdc_bot', 'Ventral 40mm PDC', 'weapon', 0, -1.8, -4.1, 0.9, 0.7, 0.9, 45, 95, { linkedPdcId: 'bot' }),
    makeZone('player_pdc_port', 'Port 40mm PDC', 'weapon', -2.4, 0, -0.8, 0.8, 0.8, 1.0, 45, 95, { linkedPdcId: 'port' }),
    makeZone('player_pdc_stbd', 'Stbd 40mm PDC', 'weapon', 2.4, 0, -0.8, 0.8, 0.8, 1.0, 45, 95, { linkedPdcId: 'stbd' }),
    makeZone('player_armor_port', 'Port Ceramic Belt', 'armor', -2.4, 0, 0.6, 0.7, 1.7, 4.4, 130, 175, { isArmorBelt: true }),
    makeZone('player_armor_stbd', 'Stbd Ceramic Belt', 'armor', 2.4, 0, 0.6, 0.7, 1.7, 4.4, 130, 175, { isArmorBelt: true }),
    makeZone('player_fuel_main', 'D-He3 Propellant Tank', 'fuel', 0, -0.1, 0.8, 1.8, 1.5, 3.2, 70, 190),
    makeZone('player_reactor', 'Fusion Reactor Core', 'reactor', 0, 0.1, 4.5, 1.8, 1.6, 2.0, 110, 240, { isCritical: true }),
    makeZone('player_drive', 'Epstein Drive Bell', 'drive', 0, 0, 7.6, 2.2, 2.1, 2.1, 88, 220),
    makeZone('player_rcs_aft', 'Stern RCS Pods', 'rcs', 0, 0, 5.4, 2.8, 1.6, 1.0, 40, 110),
  ];
}

function mapCategoryToDamageKind(category: string, label: string, partId = ''): DamageModuleKind {
  const lc = `${category} ${label} ${partId}`.toLowerCase();
  if (lc.includes('cockpit') || lc.includes('bridge') || lc.includes('cabin') || lc.includes('cic')) {
    return 'bridge';
  }
  if (lc.includes('reactor') || lc.includes('core') || lc.includes('power')) {
    return 'reactor';
  }
  if (lc.includes('fuel') || lc.includes('tank') || lc.includes('cryo') || lc.includes('propellant')) {
    return 'fuel';
  }
  if (lc.includes('torp') || lc.includes('missile') || lc.includes('ammo') || lc.includes('vls')) {
    return 'ammo';
  }
  if (lc.includes('drive') || lc.includes('engine') || lc.includes('thruster_main')) {
    return 'drive';
  }
  if (lc.includes('rcs')) {
    return 'rcs';
  }
  if (lc.includes('weapon') || lc.includes('pdc') || lc.includes('rail') || lc.includes('flak') || lc.includes('gatling') || lc.includes('cannon')) {
    return 'weapon';
  }
  if (lc.includes('armor') || lc.includes('plate') || lc.includes('shield') || lc.includes('belt')) {
    return 'armor';
  }
  if (lc.includes('utility') || lc.includes('sensor') || lc.includes('radiator')) {
    return 'utility';
  }
  return 'hull';
}

/**
 * Generates exact OBB damage zones directly from a player's custom modular ShipBlueprint modules.
 */
export function buildShipDamageZonesFromBlueprint(modules: BlueprintZoneInput[]): DamageModuleState[] {
  if (!modules || modules.length === 0) {
    return buildDefaultCorvetteDamageZones();
  }
  const pdcSlots: Array<'top' | 'bot' | 'port' | 'stbd'> = ['top', 'bot', 'port', 'stbd'];
  let pdcCursor = 0;

  return modules.map((m) => {
    const kind = mapCategoryToDamageKind(m.category, m.label, m.partId);
    const isCritical = kind === 'bridge' || kind === 'reactor';
    const isArmorBelt = kind === 'armor';
    const armorByKind: Record<DamageModuleKind, number> = {
      armor: 145,
      reactor: 110,
      bridge: 95,
      drive: 90,
      hull: 82,
      ammo: 75,
      fuel: 68,
      weapon: 50,
      utility: 45,
      rcs: 38,
    };
    const hpByKind: Record<DamageModuleKind, number> = {
      reactor: 250,
      drive: 230,
      bridge: 215,
      hull: 185,
      fuel: 175,
      armor: 170,
      ammo: 155,
      utility: 120,
      weapon: 105,
      rcs: 95,
    };
    let linkedPdcId: 'top' | 'bot' | 'port' | 'stbd' | undefined;
    if (kind === 'weapon' && pdcCursor < pdcSlots.length) {
      linkedPdcId = pdcSlots[pdcCursor++];
    }
    return makeZone(
      m.id,
      m.label,
      kind,
      m.localPosition.x,
      m.localPosition.y,
      m.localPosition.z,
      Math.max(0.45, m.halfExtents.x),
      Math.max(0.45, m.halfExtents.y),
      Math.max(0.45, m.halfExtents.z),
      armorByKind[kind],
      hpByKind[kind],
      { isCritical, isArmorBelt, linkedPdcId }
    );
  });
}

/**
 * Exact slab-method ray vs. axis-aligned bounding box (OBB in ship-local frame) intersection.
 */
export function rayIntersectObbLocal(
  origin: Vec3,
  dir: Vec3,
  center: Vec3,
  halfExtents: Vec3,
  maxDist = 60
): ObbHitResult | null {
  let tMin = 0;
  let tMax = maxDist;
  let enterNormal: Vec3 = { x: 0, y: 0, z: -1 };

  const axes: Array<'x' | 'y' | 'z'> = ['x', 'y', 'z'];
  for (let a = 0; a < 3; a++) {
    const key = axes[a];
    const minB = center[key] - halfExtents[key];
    const maxB = center[key] + halfExtents[key];
    const o = origin[key];
    const d = dir[key];

    if (Math.abs(d) < 1e-6) {
      if (o < minB || o > maxB) return null;
      continue;
    }

    const invD = 1 / d;
    let t1 = (minB - o) * invD;
    let t2 = (maxB - o) * invD;
    let nSign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      nSign = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      enterNormal = { x: 0, y: 0, z: 0 };
      enterNormal[key] = nSign;
    }
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  if (tMax < 0 || tMin > maxDist) return null;

  return {
    tEnter: tMin,
    tExit: tMax,
    entry: {
      x: origin.x + dir.x * tMin,
      y: origin.y + dir.y * tMin,
      z: origin.z + dir.z * tMin,
    },
    exit: {
      x: origin.x + dir.x * tMax,
      y: origin.y + dir.y * tMax,
      z: origin.z + dir.z * tMax,
    },
    normal: enterNormal,
  };
}

function snapshotZones(zones: DamageModuleState[]): ReplayZoneSnapshot[] {
  return zones.map((z) => ({
    id: z.id,
    label: z.label,
    kind: z.kind,
    centerLocal: { ...z.centerLocal },
    halfExtents: { ...z.halfExtents },
    hpRatio: clamp(z.hp / Math.max(1, z.maxHp), 0, 1),
    destroyed: z.destroyed,
    onFire: z.onFire,
    heat01: z.heat01,
  }));
}

function buildConeDirection(axis: Vec3, maxAngleRad: number, seed: number): { dir: Vec3; seed: number } {
  const r1 = nextPseudoRandom(seed);
  const r2 = nextPseudoRandom(r1.seed);
  const theta = Math.sqrt(r1.value) * maxAngleRad;
  const phi = r2.value * Math.PI * 2;

  const ref: Vec3 = Math.abs(axis.y) < 0.85 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
  // u = normalize(axis x ref)
  const ux = axis.y * ref.z - axis.z * ref.y;
  const uy = axis.z * ref.x - axis.x * ref.z;
  const uz = axis.x * ref.y - axis.y * ref.x;
  const u = normalizeVec3({ x: ux, y: uy, z: uz });
  // v = axis x u
  const v = normalizeVec3({
    x: axis.y * u.z - axis.z * u.y,
    y: axis.z * u.x - axis.x * u.z,
    z: axis.x * u.y - axis.y * u.x,
  });

  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);
  const dir = normalizeVec3({
    x: axis.x * cosT + (u.x * Math.cos(phi) + v.x * Math.sin(phi)) * sinT,
    y: axis.y * cosT + (u.y * Math.cos(phi) + v.y * Math.sin(phi)) * sinT,
    z: axis.z * cosT + (u.z * Math.cos(phi) + v.z * Math.sin(phi)) * sinT,
  });
  return { dir, seed: r2.seed };
}

function makeDebrisChunk(
  kind: DebrisChunkKind,
  localPos: Vec3,
  localDir: Vec3,
  speedMps: number,
  targetWorldPos: DoubleVector3,
  targetOrientation: Quat,
  targetVelWorld: Vec3,
  scale: Vec3,
  colorHex: number,
  seed: number,
  lifetimeSec = 7.5
): { chunk: DebrisChunkEvent; seed: number } {
  const worldOffset = rotateVec3ByQuat(localPos, targetOrientation);
  const worldDir = normalizeVec3(rotateVec3ByQuat(localDir, targetOrientation));
  const r1 = nextPseudoRandom(seed);
  const r2 = nextPseudoRandom(r1.seed);
  const r3 = nextPseudoRandom(r2.seed);
  return {
    chunk: {
      kind,
      worldPos: {
        x: targetWorldPos.x + worldOffset.x,
        y: targetWorldPos.y + worldOffset.y,
        z: targetWorldPos.z + worldOffset.z,
      },
      velWorld: {
        x: targetVelWorld.x + worldDir.x * speedMps,
        y: targetVelWorld.y + worldDir.y * speedMps,
        z: targetVelWorld.z + worldDir.z * speedMps,
      },
      angVel: {
        x: (r1.value - 0.5) * 6.5,
        y: (r2.value - 0.5) * 6.5,
        z: (r3.value - 0.5) * 6.5,
      },
      scale,
      colorHex,
      lifetimeSec,
    },
    seed: r3.seed,
  };
}

/**
 * Generates 3 tumbling fuselage chunks when a smart torpedo is intercepted/shredded mid-air
 * (nose seeker cone, cryo propellant cylinder, rear engine bell).
 */
export function createMissileFragmentChunks(
  worldPos: DoubleVector3,
  velWorld: Vec3,
  forwardWorld: Vec3,
  seedInput: number
): DebrisChunkEvent[] {
  const fwd = normalizeVec3(forwardWorld);
  const ref: Vec3 = Math.abs(fwd.y) < 0.8 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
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

  const r1 = nextPseudoRandom(seedInput);
  const r2 = nextPseudoRandom(r1.seed);
  const r3 = nextPseudoRandom(r2.seed);

  return [
    {
      kind: 'missile_nose',
      worldPos: {
        x: worldPos.x + fwd.x * 2.1,
        y: worldPos.y + fwd.y * 2.1,
        z: worldPos.z + fwd.z * 2.1,
      },
      velWorld: {
        x: velWorld.x * 0.42 + fwd.x * 46 + side.x * 24,
        y: velWorld.y * 0.42 + fwd.y * 46 + side.y * 24,
        z: velWorld.z * 0.42 + fwd.z * 46 + side.z * 24,
      },
      angVel: { x: 4.5 + r1.value * 5, y: -3.2, z: 2.1 },
      scale: { x: 0.75, y: 0.75, z: 1.9 },
      colorHex: 0xf59e0b,
      lifetimeSec: 6.5,
    },
    {
      kind: 'missile_tank',
      worldPos: { x: worldPos.x, y: worldPos.y, z: worldPos.z },
      velWorld: {
        x: velWorld.x * 0.35 - side.x * 28 + up.x * 16,
        y: velWorld.y * 0.35 - side.y * 28 + up.y * 16,
        z: velWorld.z * 0.35 - side.z * 28 + up.z * 16,
      },
      angVel: { x: -3.1, y: 5.4 + r2.value * 4, z: -2.8 },
      scale: { x: 0.9, y: 0.9, z: 2.8 },
      colorHex: 0x64748b,
      lifetimeSec: 7.0,
    },
    {
      kind: 'missile_bell',
      worldPos: {
        x: worldPos.x - fwd.x * 2.3,
        y: worldPos.y - fwd.y * 2.3,
        z: worldPos.z - fwd.z * 2.3,
      },
      velWorld: {
        x: velWorld.x * 0.28 - fwd.x * 38 - up.x * 22,
        y: velWorld.y * 0.28 - fwd.y * 38 - up.y * 22,
        z: velWorld.z * 0.28 - fwd.z * 38 - up.z * 22,
      },
      angVel: { x: 2.8, y: -4.6, z: 5.8 + r3.value * 4 },
      scale: { x: 1.0, y: 1.0, z: 1.5 },
      colorHex: 0x334155,
      lifetimeSec: 7.5,
    },
  ];
}

/**
 * Generates tumbling hull plates & severed module debris when a ship is destroyed.
 */
export function createShipBreakupChunks(
  zones: DamageModuleState[],
  targetWorldPos: DoubleVector3,
  targetOrientation: Quat,
  targetVelWorld: Vec3,
  seedInput: number
): DebrisChunkEvent[] {
  const chunks: DebrisChunkEvent[] = [];
  let seed = seedInput;
  const maxChunks = Math.min(zones.length, 10);
  for (let i = 0; i < maxChunks; i++) {
    const z = zones[i];
    const outward =
      lengthVec3(z.centerLocal) > 0.2
        ? normalizeVec3(z.centerLocal)
        : { x: i % 2 === 0 ? 1 : -1, y: 0.35, z: 0.2 };
    const r = nextPseudoRandom(seed);
    seed = r.seed;
    const built = makeDebrisChunk(
      z.isArmorBelt ? 'armor_plate' : 'enemy_hull',
      z.centerLocal,
      outward,
      26 + r.value * 42,
      targetWorldPos,
      targetOrientation,
      targetVelWorld,
      {
        x: Math.max(0.8, z.halfExtents.x * 1.15),
        y: Math.max(0.4, z.halfExtents.y * 0.9),
        z: Math.max(0.9, z.halfExtents.z * 1.1),
      },
      z.kind === 'fuel'
        ? 0x38bdf8
        : z.kind === 'reactor' || z.kind === 'ammo'
        ? 0xf97316
        : 0x475569,
      seed,
      9.5
    );
    seed = built.seed;
    chunks.push(built.chunk);
  }
  return chunks;
}

/**
 * Resolves a kinetic/AP/tungsten dart impact against a target's modular OBB zones:
 *  - Angle-of-incidence effective armor check & ricochet threshold
 *  - Multi-layer deck penetration (especially for Tungsten Dart over-penetration)
 *  - Secondary internal spalling cone rays damaging & heating interior modules
 *  - Delayed fuel/ammo cook-off timer arming
 *  - Emits complete ImpactReplayRecord for War Thunder-style Damage Replay & Kill-Cam
 */
export function resolveKineticImpact(params: KineticImpactParams): KineticImpactResult {
  const {
    zones,
    entryOriginLocal,
    warhead,
    targetKind,
    targetId,
    targetName,
    attackerName,
    weaponName,
    targetWorldPos,
    targetOrientation,
    targetVelWorld,
    timestampSec,
    replayId,
  } = params;
  const dir = normalizeVec3(params.dirLocal);
  const damageScale = params.damageScale ?? 1;
  const penScale = params.penScale ?? 1;
  let seed = params.rngSeed;

  // Gather all intersected zones sorted front-to-back along ray
  const hits: Array<{ zone: DamageModuleState; hit: ObbHitResult }> = [];
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    if (z.detached) continue;
    const h = rayIntersectObbLocal(entryOriginLocal, dir, z.centerLocal, z.halfExtents, 55);
    if (h) hits.push({ zone: z, hit: h });
  }
  hits.sort((a, b) => a.hit.tEnter - b.hit.tEnter);

  // Fallback if ray barely grazed outer bounding sphere without clipping an OBB
  if (hits.length === 0 && zones.length > 0) {
    let closestZone = zones[0];
    let closestDist = Infinity;
    for (const z of zones) {
      const dx = z.centerLocal.x - entryOriginLocal.x;
      const dy = z.centerLocal.y - entryOriginLocal.y;
      const dz = z.centerLocal.z - entryOriginLocal.z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < closestDist) {
        closestDist = d;
        closestZone = z;
      }
    }
    hits.push({
      zone: closestZone,
      hit: {
        tEnter: 1,
        tExit: 4,
        entry: { ...closestZone.centerLocal },
        exit: {
          x: closestZone.centerLocal.x + dir.x * 3,
          y: closestZone.centerLocal.y + dir.y * 3,
          z: closestZone.centerLocal.z + dir.z * 3,
        },
        normal: { x: -dir.x, y: -dir.y, z: -dir.z },
      },
    });
  }

  const first = hits[0];
  const cosIncidence = clamp(Math.abs(dotVec3(dir, first.hit.normal)), 0.18, 1);
  const impactAngleDeg = Math.round((Math.acos(cosIncidence) * 180) / Math.PI);
  const armorRemainingFactor =
    first.zone.maxArmorHp > 0
      ? 0.25 + 0.75 * clamp(first.zone.armorHp / first.zone.maxArmorHp, 0, 1)
      : 1;
  const armorThicknessMm = Math.round(first.zone.armorMm * armorRemainingFactor);
  const effectiveArmorMm = Math.round(armorThicknessMm / cosIncidence);
  const penPowerMm = Math.round(warhead.armorPenMm * penScale);

  const hitModulesMap = new Map<string, ReplayModuleHit>();
  const spallRays: ReplaySpallRay[] = [];
  const debrisChunks: DebrisChunkEvent[] = [];
  let totalDamage = 0;
  let remainingPenMm = penPowerMm;
  let outcome: PenetrationOutcome = 'non_pen';
  let secondaryExplosionKind: ExplosionKind | null = null;
  let exitLocal: Vec3 = { ...first.hit.entry };

  const applyZoneDamage = (
    z: DamageModuleState,
    dmg: number,
    spallHit: boolean,
    canIgniteFire: boolean
  ) => {
    if (dmg <= 0) return;
    const prevRatio = clamp(z.hp / Math.max(1, z.maxHp), 0, 1);
    const actualDmg = Math.max(1, Math.round(dmg));
    z.hp = Math.max(0, z.hp - actualDmg);
    if (z.maxArmorHp > 0) {
      z.armorHp = Math.max(0, z.armorHp - actualDmg * (z.isArmorBelt ? 0.95 : 0.45));
    }
    z.heat01 = clamp(z.heat01 + (actualDmg / Math.max(1, z.maxHp)) * 0.95, 0, 1);
    const nextRatio = clamp(z.hp / Math.max(1, z.maxHp), 0, 1);
    const justDestroyed = !z.destroyed && z.hp <= 0;
    if (justDestroyed) {
      z.destroyed = true;
      if (z.isArmorBelt) {
        z.detached = true;
        const outward = normalizeVec3(first.hit.normal);
        const built = makeDebrisChunk(
          'armor_plate',
          z.centerLocal,
          outward,
          28,
          targetWorldPos,
          targetOrientation,
          targetVelWorld,
          { x: z.halfExtents.x * 1.4, y: z.halfExtents.y * 0.65, z: z.halfExtents.z * 1.2 },
          0x64748b,
          seed,
          8.0
        );
        seed = built.seed;
        debrisChunks.push(built.chunk);
      }
    }

    let ignitedFire = false;
    if (canIgniteFire && (z.kind === 'fuel' || z.kind === 'ammo' || z.kind === 'reactor')) {
      const r = nextPseudoRandom(seed);
      seed = r.seed;
      if (r.value < warhead.fireChance && !z.onFire) {
        z.onFire = true;
        ignitedFire = true;
        if ((z.kind === 'ammo' || z.kind === 'fuel') && z.cookOffTimerSec <= 0) {
          z.cookOffTimerSec = 1.6 + r.value * 1.4;
        }
      }
    }

    totalDamage += actualDmg;
    const existing = hitModulesMap.get(z.id);
    if (existing) {
      existing.damage += actualDmg;
      existing.nextHpRatio = nextRatio;
      existing.destroyed = existing.destroyed || justDestroyed;
      existing.spallHit = existing.spallHit || spallHit;
      existing.ignitedFire = existing.ignitedFire || ignitedFire;
    } else {
      hitModulesMap.set(z.id, {
        moduleId: z.id,
        label: z.label,
        kind: z.kind,
        damage: actualDmg,
        prevHpRatio: prevRatio,
        nextHpRatio: nextRatio,
        destroyed: justDestroyed,
        spallHit,
        ignitedFire,
      });
    }
  };

  // Ricochet check at extreme grazing angle
  if (impactAngleDeg > 74 && penPowerMm < effectiveArmorMm * 1.35 && warhead.maxLayers <= 1) {
    outcome = 'ricochet';
    applyZoneDamage(first.zone, warhead.baseDamage * 0.14 * damageScale, false, false);
    // Reflect exit ray outward
    const dDotN = dotVec3(dir, first.hit.normal);
    exitLocal = {
      x: first.hit.entry.x + (dir.x - 2 * dDotN * first.hit.normal.x) * 8,
      y: first.hit.entry.y + (dir.y - 2 * dDotN * first.hit.normal.y) * 8,
      z: first.hit.entry.z + (dir.z - 2 * dDotN * first.hit.normal.z) * 8,
    };
  } else if (penPowerMm < effectiveArmorMm * 0.72) {
    outcome = 'non_pen';
    applyZoneDamage(first.zone, warhead.baseDamage * 0.28 * damageScale, false, false);
    exitLocal = { ...first.hit.entry };
  } else {
    // Penetrated exterior plate! Traverse up to warhead.maxLayers compartments
    let layersPierced = 0;
    const maxLayers = Math.max(1, warhead.maxLayers);
    for (let i = 0; i < hits.length && layersPierced < maxLayers; i++) {
      const h = hits[i];
      const layerArmor =
        i === 0 ? effectiveArmorMm : Math.round(h.zone.armorMm * 0.65);
      const layerDmg =
        warhead.baseDamage * damageScale * (i === 0 ? 0.56 : Math.pow(0.72, i));
      applyZoneDamage(h.zone, layerDmg, false, true);
      exitLocal = { ...h.hit.exit };
      layersPierced += 1;
      remainingPenMm -= layerArmor * 0.58;
      if (remainingPenMm <= 0) break;
    }

    outcome =
      layersPierced >= 3 || (remainingPenMm > 90 && warhead.id === 'tungsten_dart')
        ? 'over_pen'
        : 'penetration';

    // Secondary internal spalling cone rays fanning inside hull from penetration entry point
    const spallOrigin: Vec3 = {
      x: first.hit.entry.x + dir.x * 0.45,
      y: first.hit.entry.y + dir.y * 0.45,
      z: first.hit.entry.z + dir.z * 0.45,
    };
    const spallCount = warhead.spallRayCount;
    for (let sIdx = 0; sIdx < spallCount; sIdx++) {
      const cone = buildConeDirection(dir, warhead.spallConeAngleRad, seed);
      seed = cone.seed;
      let hitZone: DamageModuleState | null = null;
      let bestT = 10.5;
      for (let zIdx = 0; zIdx < zones.length; zIdx++) {
        const z = zones[zIdx];
        if (z.detached) continue;
        const sh = rayIntersectObbLocal(spallOrigin, cone.dir, z.centerLocal, z.halfExtents, bestT);
        if (sh && sh.tEnter < bestT) {
          bestT = sh.tEnter;
          hitZone = z;
        }
      }
      const rayEnd: Vec3 = {
        x: spallOrigin.x + cone.dir.x * bestT,
        y: spallOrigin.y + cone.dir.y * bestT,
        z: spallOrigin.z + cone.dir.z * bestT,
      };
      spallRays.push({
        origin: spallOrigin,
        end: rayEnd,
        hitModuleId: hitZone ? hitZone.id : null,
      });
      if (hitZone) {
        applyZoneDamage(
          hitZone,
          warhead.baseDamage * 0.085 * damageScale,
          true,
          hitZone.kind === 'fuel' || hitZone.kind === 'ammo'
        );
      }
    }
  }

  const hitModules = Array.from(hitModulesMap.values());
  const criticalDestroyed = zones.some((z) => z.isCritical && z.destroyed);
  const fatal = criticalDestroyed || zones.every((z) => z.destroyed || z.isArmorBelt);
  if (criticalDestroyed) {
    secondaryExplosionKind = 'cookoff';
  }

  const topHit = hitModules[0];
  const causeLabel =
    outcome === 'ricochet'
      ? `RICOCHET · ${topHit?.label ?? 'BELT ARMOR'}`
      : outcome === 'non_pen'
      ? `NON-PEN · ${armorThicknessMm}mm ARMOR`
      : fatal
      ? `CRITICAL KILL · ${hitModules.find((m) => m.destroyed)?.label ?? topHit?.label ?? 'CORE'}`
      : outcome === 'over_pen'
      ? `OVER-PENETRATION · ${hitModules.length} MODULES`
      : `PENETRATION · ${topHit?.label ?? 'INTERNAL'}`;

  return {
    replay: {
      id: replayId,
      timestampSec,
      targetKind,
      targetId,
      targetName,
      attackerName,
      weaponName,
      warheadType: warhead.id,
      outcome,
      entryLocal: { ...first.hit.entry },
      exitLocal,
      dirLocal: dir,
      impactAngleDeg,
      armorThicknessMm,
      effectiveArmorMm,
      blastRadiusM: warhead.blastRadiusM,
      hitModules,
      spallRays,
      zoneSnapshots: snapshotZones(zones),
      totalDamage,
      fatal,
      causeLabel,
    },
    totalDamage,
    fatal,
    debrisChunks,
    secondaryExplosionKind,
  };
}

/**
 * Resolves a standoff spherical nuclear / proximity flak blast against a target's modular zones.
 * Strips exterior armor plates into tumbling debris chunks and heats internal structures radially.
 */
export function resolveStandoffBlast(params: StandoffBlastParams): StandoffBlastResult {
  const {
    zones,
    detonationLocal,
    warhead,
    targetKind,
    targetId,
    targetName,
    attackerName,
    weaponName,
    targetWorldPos,
    targetOrientation,
    targetVelWorld,
    timestampSec,
    replayId,
  } = params;
  const damageScale = params.damageScale ?? 1;
  let seed = params.rngSeed;

  const hitModules: ReplayModuleHit[] = [];
  const debrisChunks: DebrisChunkEvent[] = [];
  let totalDamage = 0;
  let knockX = 0;
  let knockY = 0;
  let knockZ = 0;

  const effectiveRadius = Math.max(18, warhead.blastRadiusM);
  const blastOriginDist = Math.max(1, lengthVec3(detonationLocal));
  const blastDirInward = normalizeVec3({
    x: -detonationLocal.x,
    y: -detonationLocal.y,
    z: -detonationLocal.z,
  });

  // For nuclear standoff blasts, normalize attenuation so a 130m trigger delivers brutal armor-stripping force
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    if (z.detached) continue;
    const dx = z.centerLocal.x - detonationLocal.x;
    const dy = z.centerLocal.y - detonationLocal.y;
    const dz = z.centerLocal.z - detonationLocal.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist > effectiveRadius) continue;

    // Facing exposure factor: armor plates facing detonation absorb heavy shock and peel off first
    const relFromCenter = normalizeVec3({ x: dx, y: dy, z: dz });
    const distNorm = clamp(dist / effectiveRadius, 0, 1);
    const falloff = Math.pow(1 - distNorm * 0.78, 1.35);
    const exposure = z.isArmorBelt ? 1.28 : 0.78;
    const dmg = Math.max(4, Math.round(warhead.baseDamage * 0.24 * falloff * exposure * damageScale));

    const prevRatio = clamp(z.hp / Math.max(1, z.maxHp), 0, 1);
    z.hp = Math.max(0, z.hp - dmg);
    if (z.maxArmorHp > 0) {
      z.armorHp = Math.max(0, z.armorHp - dmg * (z.isArmorBelt ? 1.25 : 0.6));
    }
    z.heat01 = clamp(z.heat01 + falloff * 0.85, 0, 1);
    const nextRatio = clamp(z.hp / Math.max(1, z.maxHp), 0, 1);
    const justDestroyed = !z.destroyed && z.hp <= 0;
    if (justDestroyed) z.destroyed = true;

    // Peel armor belt plates radially away from detonation shock!
    if (z.isArmorBelt && (justDestroyed || nextRatio < 0.48)) {
      z.detached = true;
      const r = nextPseudoRandom(seed);
      seed = r.seed;
      const built = makeDebrisChunk(
        'armor_plate',
        z.centerLocal,
        relFromCenter,
        36 + r.value * 44,
        targetWorldPos,
        targetOrientation,
        targetVelWorld,
        {
          x: z.halfExtents.x * 1.45,
          y: Math.max(0.4, z.halfExtents.y * 0.85),
          z: z.halfExtents.z * 1.25,
        },
        0x94a3b8,
        seed,
        9.0
      );
      seed = built.seed;
      debrisChunks.push(built.chunk);
    }

    let ignitedFire = false;
    if (z.kind === 'fuel' || z.kind === 'ammo' || z.kind === 'reactor') {
      const r = nextPseudoRandom(seed);
      seed = r.seed;
      if (r.value < warhead.fireChance * falloff && !z.onFire) {
        z.onFire = true;
        ignitedFire = true;
        if (z.kind === 'ammo' || z.kind === 'fuel') {
          z.cookOffTimerSec = 1.4 + r.value * 1.8;
        }
      }
    }

    knockX += relFromCenter.x * falloff * 6.5;
    knockY += relFromCenter.y * falloff * 6.5;
    knockZ += relFromCenter.z * falloff * 6.5;

    totalDamage += dmg;
    hitModules.push({
      moduleId: z.id,
      label: z.label,
      kind: z.kind,
      damage: dmg,
      prevHpRatio: prevRatio,
      nextHpRatio: nextRatio,
      destroyed: justDestroyed,
      spallHit: false,
      ignitedFire,
    });
  }

  const criticalDestroyed = zones.some((z) => z.isCritical && z.destroyed);
  const fatal = criticalDestroyed || zones.filter((z) => !z.isArmorBelt).every((z) => z.destroyed);
  const displayEntry = {
    x: detonationLocal.x * Math.min(1, 14 / blastOriginDist),
    y: detonationLocal.y * Math.min(1, 14 / blastOriginDist),
    z: detonationLocal.z * Math.min(1, 14 / blastOriginDist),
  };

  return {
    replay: {
      id: replayId,
      timestampSec,
      targetKind,
      targetId,
      targetName,
      attackerName,
      weaponName,
      warheadType: warhead.id,
      outcome: 'standoff_blast',
      entryLocal: displayEntry,
      exitLocal: { x: 0, y: 0, z: 0 },
      dirLocal: blastDirInward,
      impactAngleDeg: 0,
      armorThicknessMm: 0,
      effectiveArmorMm: 0,
      blastRadiusM: effectiveRadius,
      hitModules,
      spallRays: [],
      zoneSnapshots: snapshotZones(zones),
      totalDamage,
      fatal,
      causeLabel:
        warhead.id === 'nuke_1mt'
          ? `1 MT STANDOFF BLAST · ${hitModules.length} ZONES`
          : `PROXIMITY AIRBURST · ${hitModules.length} ZONES`,
    },
    totalDamage,
    fatal,
    knockbackLocal: { x: knockX, y: knockY, z: knockZ },
    debrisChunks,
  };
}

/**
 * Ticks module thermal decay, active fires, and delayed propellant/ammo cook-off detonations.
 */
export function tickDamageZones(
  zones: DamageModuleState[],
  dt: number
): { cookOffModules: DamageModuleState[]; fireDamageTotal: number } {
  const cookOffModules: DamageModuleState[] = [];
  let fireDamageTotal = 0;

  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    if (z.onFire && !z.destroyed) {
      const burn = (z.kind === 'ammo' ? 14 : z.kind === 'fuel' ? 10 : 7) * dt;
      z.hp = Math.max(0, z.hp - burn);
      z.heat01 = clamp(z.heat01 + dt * 0.25, 0, 1);
      fireDamageTotal += burn;
      if (z.hp <= 0) {
        z.destroyed = true;
      }
      if (z.cookOffTimerSec > 0) {
        z.cookOffTimerSec -= dt;
        if (z.cookOffTimerSec <= 0) {
          z.cookOffTimerSec = 0;
          z.onFire = false;
          z.destroyed = true;
          z.hp = 0;
          cookOffModules.push(z);
          // Secondary splash to nearby internal modules
          for (let j = 0; j < zones.length; j++) {
            if (j === i) continue;
            const other = zones[j];
            if (other.detached || other.destroyed) continue;
            const d = Math.hypot(
              other.centerLocal.x - z.centerLocal.x,
              other.centerLocal.y - z.centerLocal.y,
              other.centerLocal.z - z.centerLocal.z
            );
            if (d <= 6.5) {
              const splash = 28 * (1 - d / 8.0);
              other.hp = Math.max(0, other.hp - splash);
              other.heat01 = clamp(other.heat01 + 0.45, 0, 1);
              fireDamageTotal += splash;
              if (other.hp <= 0) other.destroyed = true;
            }
          }
        }
      }
    } else {
      z.heat01 = Math.max(0, z.heat01 - dt * 0.08);
    }
  }

  return { cookOffModules, fireDamageTotal };
}

/**
 * Translates damaged/destroyed internal ship zones into live physics & weapon multipliers.
 */
export function computeSubsystemMultipliers(zones: DamageModuleState[]): SubsystemMultipliers {
  const disabledPdcIds = new Set<'top' | 'bot' | 'port' | 'stbd'>();
  let driveHp = 0;
  let driveMax = 0;
  let rcsHp = 0;
  let rcsMax = 0;
  let reactorHp = 0;
  let reactorMax = 0;
  let ammoCount = 0;
  let ammoAlive = 0;
  let fuelVenting = 0;
  let bridgeDestroyed = false;
  let reactorDestroyed = false;
  let rollTorqueBias = 0;
  let yawTorqueBias = 0;

  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    if (z.kind === 'drive') {
      driveHp += z.hp;
      driveMax += z.maxHp;
      if (z.destroyed) {
        yawTorqueBias += z.centerLocal.x * 0.04;
      }
    } else if (z.kind === 'rcs') {
      rcsHp += z.hp;
      rcsMax += z.maxHp;
      if (z.destroyed) {
        rollTorqueBias += z.centerLocal.x * 0.05;
      }
    } else if (z.kind === 'reactor') {
      reactorHp += z.hp;
      reactorMax += z.maxHp;
      if (z.destroyed) reactorDestroyed = true;
    } else if (z.kind === 'bridge') {
      if (z.destroyed) bridgeDestroyed = true;
    } else if (z.kind === 'ammo') {
      ammoCount += 1;
      if (!z.destroyed) ammoAlive += 1;
    } else if (z.kind === 'fuel') {
      if (z.hp / Math.max(1, z.maxHp) < 0.55 || z.onFire) {
        fuelVenting += 1;
      }
    } else if (z.kind === 'weapon' && z.linkedPdcId && z.destroyed) {
      disabledPdcIds.add(z.linkedPdcId);
    }
  }

  const driveRatio = driveMax > 0 ? driveHp / driveMax : 1;
  const rcsRatio = rcsMax > 0 ? rcsHp / rcsMax : 1;
  const reactorRatio = reactorMax > 0 ? reactorHp / reactorMax : 1;

  return {
    driveThrustScale: clamp(0.32 + 0.68 * driveRatio, 0.32, 1),
    rcsThrustScale: clamp(0.45 + 0.55 * rcsRatio, 0.45, 1),
    coolingScale: clamp(0.42 + 0.58 * reactorRatio, 0.42, 1),
    propellantLeakKgPerSec: fuelVenting * 1.4,
    torpedoDisabled: ammoCount > 0 && ammoAlive === 0,
    disabledPdcIds,
    bridgeDestroyed,
    reactorDestroyed,
    fatalDestroyed: bridgeDestroyed || reactorDestroyed,
    rollTorqueBias: clamp(rollTorqueBias, -0.25, 0.25),
    yawTorqueBias: clamp(yawTorqueBias, -0.25, 0.25),
  };
}

/**
 * Helper to transform a world-space incoming ray/point into a ship's local frame for exact damage solving.
 */
export function worldRayToLocal(
  rayOriginWorld: DoubleVector3,
  rayDirWorld: Vec3,
  targetWorldPos: DoubleVector3,
  targetOrientation: Quat
): { originLocal: Vec3; dirLocal: Vec3 } {
  const relOrigin: Vec3 = {
    x: rayOriginWorld.x - targetWorldPos.x,
    y: rayOriginWorld.y - targetWorldPos.y,
    z: rayOriginWorld.z - targetWorldPos.z,
  };
  return {
    originLocal: inverseRotateVec3ByQuat(relOrigin, targetOrientation),
    dirLocal: normalizeVec3(inverseRotateVec3ByQuat(rayDirWorld, targetOrientation)),
  };
}
