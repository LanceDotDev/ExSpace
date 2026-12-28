import type { Vec3 } from '../sim/mathTypes';

/**
 * Universal modular mechanical connector standards mapped directly from the
 * attached Aegis modular ship blueprints:
 *  - 'octagonal': Heavy axial bulkhead collar with amber lock latches (nose-to-tail hull chain)
 *  - 'square':    4-bolt surface hardpoint socket (PDCs, turrets, missile pods, RCS, sensors, radiators)
 *  - 'pylon':     Reinforced lateral flank collar (aux engine & fuel pods, heavy winglet pods)
 *  - 'bow':       Forward axial nose socket (chin cannons, recon prows, torpedo cones)
 */
export type SocketKind = 'octagonal' | 'square' | 'pylon' | 'bow';

export type PartCategory =
  | 'bow'
  | 'spine'
  | 'power'
  | 'drive'
  | 'weapon'
  | 'utility';

export type PartMeshArchetype =
  | 'prow_torpedo'
  | 'prow_recon'
  | 'prow_heavy'
  | 'prow_patrol'
  | 'cabin_cic'
  | 'cabin_gunship'
  | 'cabin_core'
  | 'spine_hardpoint'
  | 'spine_hab'
  | 'spine_truss'
  | 'spine_vls'
  | 'spine_railgun'
  | 'spine_cargo'
  | 'spine_awacs'
  | 'spine_hub'
  | 'spine_airlock'
  | 'power_reactor'
  | 'power_tanks_quad'
  | 'power_capacitor'
  | 'power_heavy_core'
  | 'drive_fusion'
  | 'drive_twin'
  | 'drive_compact'
  | 'drive_vernier'
  | 'aux_engine_pod'
  | 'weapon_pdc_twin'
  | 'weapon_pdc_rotary'
  | 'weapon_pdc_dome'
  | 'weapon_missile_pod'
  | 'weapon_vls_turret'
  | 'weapon_rail_turret'
  | 'weapon_flak_twin'
  | 'utility_rcs_quad'
  | 'utility_rcs_penta'
  | 'utility_docking'
  | 'utility_sensor'
  | 'utility_radiator'
  | 'utility_skid'
  | 'utility_aux_drum';

export interface PartSocketDef {
  /** Local unique socket ID on this part */
  id: string;
  label: string;
  kind: SocketKind;
  /** Offset in part-local meters (-Z forward, +Y dorsal, +X starboard) */
  localPos: Vec3;
  /** Outward unit normal vector of the socket flange in part-local space */
  normal: Vec3;
  /** Optional role hint for snap validation & UI display */
  role: 'parent' | 'child' | 'either';
}

export interface PartRcsVectorDef {
  /** Thruster nozzle position in part-local meters */
  localPos: Vec3;
  /** Exhaust jet plume direction (unit vector pointing away from ship) */
  exhaustDir: Vec3;
  thrustN: number;
}

export interface ShipPartDef {
  id: string;
  code: string;
  name: string;
  shortName: string;
  category: PartCategory;
  /** Primary connector type this part plugs INTO on its parent */
  mountKind: SocketKind | 'root';
  /** Socket ID on this part that attaches flush onto the parent's target socket */
  mountSocketId: string | null;
  blueprintImage: string;
  description: string;
  dryMassKg: number;
  halfExtents: Vec3;
  /** Main forward drive thrust produced (N) */
  mainThrustN: number;
  overburnThrustN: number;
  /** Propellant mass capacity added (kg) */
  propellantKg: number;
  /** Reactor electrical output (kW) */
  powerOutputKw: number;
  /** Continuous electrical draw (kW) */
  powerDrawKw: number;
  /** Steady thermal generation (kW) */
  heatGenKw: number;
  /** Active radiator heat rejection capacity (kW) */
  heatDissipateKw: number;
  /** RCS translation authority (N) */
  rcsThrustN: number;
  /** Weapon/defense contributions */
  weaponSlots: {
    pdcTurrets: number;
    railguns: number;
    missileCells: number;
    chaffDispensers: number;
  };
  /** Firing cone half-angle in degrees for arc overlay (0 = non-weapon) */
  fireArcDeg: number;
  fireArcDir?: Vec3;
  /** Crew cockpit rating */
  isCockpit?: boolean;
  /** Relative radar cross section contribution */
  radarSignature: number;
  combatValue: number;
  /** 3D procedural geometry archetype shared by Shipyard & Flight Rig */
  archetype: PartMeshArchetype;
  /** Trim accent color (hex) matching blueprint sheet markings */
  accentHex: number;
  /** Child/parent attachment sockets exposed on this module */
  sockets: PartSocketDef[];
  /** Physical RCS nozzle plume vectors for visualization & torque analysis */
  rcsVectors: PartRcsVectorDef[];
}

export const SOCKET_META: Record<
  SocketKind,
  { label: string; shortLabel: string; colorHex: string; description: string }
> = {
  octagonal: {
    label: 'Octagonal Bulkhead',
    shortLabel: 'OCT',
    colorHex: '#38bdf8',
    description: 'Heavy pressurized axial ring with amber lock latches for nose-to-tail hull spines.',
  },
  square: {
    label: '4-Bolt Hardpoint',
    shortLabel: 'SQ',
    colorHex: '#f59e0b',
    description: 'Universal square surface socket for PDCs, turrets, missile pods, RCS clusters & utilities.',
  },
  pylon: {
    label: 'Lateral Pylon Collar',
    shortLabel: 'PYL',
    colorHex: '#34d399',
    description: 'Reinforced flank structural flange built for auxiliary engine nacelles and heavy weapon pods.',
  },
  bow: {
    label: 'Axial Bow Mount',
    shortLabel: 'BOW',
    colorHex: '#a78bfa',
    description: 'Forward chisel mount for sensor prows, torpedo tubes, and fixed nose railguns.',
  },
};

export const PART_CATEGORY_LABELS: Record<'all' | PartCategory, string> = {
  all: 'All Parts',
  bow: 'Bow & CIC',
  spine: 'Spines & Hull',
  power: 'Power & Fuel',
  drive: 'Drives',
  weapon: 'Weapons',
  utility: 'RCS & Utility',
};

const RCS_NOZZLE_N = 5_000;

const QUAD_RCS_VECTORS: PartRcsVectorDef[] = [
  // Outward normal nozzle (handles lateral/vertical translation & yaw/pitch away from hull)
  { localPos: { x: 0, y: 0.48, z: 0 }, exhaustDir: { x: 0, y: 1, z: 0 }, thrustN: RCS_NOZZLE_N },
  // Port/Starboard tangent nozzles (canted slightly outward so vapor plumes clear hull plating)
  { localPos: { x: -0.46, y: 0.14, z: 0 }, exhaustDir: { x: -0.9903, y: 0.1386, z: 0 }, thrustN: RCS_NOZZLE_N },
  { localPos: { x: 0.46, y: 0.14, z: 0 }, exhaustDir: { x: 0.9903, y: 0.1386, z: 0 }, thrustN: RCS_NOZZLE_N },
  // Forward retro tangent nozzle (never points inward through mounting baseplate)
  { localPos: { x: 0, y: 0.14, z: -0.46 }, exhaustDir: { x: 0, y: 0.1386, z: -0.9903 }, thrustN: RCS_NOZZLE_N },
];

/**
 * Full catalog of 28 modular ship parts mapped directly to the user's attached
 * orthographic blueprint sheets under /assets/aistudio/.
 * Ship-local coordinate frame: -Z forward (bow), +Z aft (stern), +Y dorsal (up), +X starboard (right).
 */
export const SHIP_PART_CATALOG: ShipPartDef[] = [
  // =========================================================================
  // BOW, PROWS & COCKPIT/CIC MODULES
  // =========================================================================
  {
    id: 'm01_prow_torpedo',
    code: 'M-01',
    name: 'Sensor & Torpedo Prow',
    shortName: 'Torpedo Prow',
    category: 'bow',
    mountKind: 'bow',
    mountSocketId: 'aft_oct',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_f3d8befb8c719621_1__397e1bb9.jpeg',
    description: 'Chiseled armored prow with twin bow chin barrels, dual ventral torpedo tubes, phased-array sensors, and micro-RCS ports.',
    dryMassKg: 4200,
    halfExtents: { x: 1.5, y: 1.25, z: 2.3 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 600,
    powerOutputKw: 0,
    powerDrawKw: 85,
    heatGenKw: 60,
    heatDissipateKw: 40,
    rcsThrustN: RCS_NOZZLE_N * 4,
    weaponSlots: { pdcTurrets: 0, railguns: 2, missileCells: 2, chaffDispensers: 0 },
    fireArcDeg: 18,
    fireArcDir: { x: 0, y: 0, z: -1 },
    radarSignature: 0.22,
    combatValue: 640,
    archetype: 'prow_torpedo',
    accentHex: 0xd97706,
    sockets: [
      { id: 'aft_oct', label: 'Aft Bulkhead', kind: 'bow', localPos: { x: 0, y: 0, z: 2.3 }, normal: { x: 0, y: 0, z: 1 }, role: 'parent' },
      { id: 'dorsal_sq', label: 'Dorsal Sensor Pad', kind: 'square', localPos: { x: 0, y: 1.15, z: 0.6 }, normal: { x: 0, y: 1, z: 0 }, role: 'child' },
      { id: 'port_rcs', label: 'Port Cheek Socket', kind: 'square', localPos: { x: -1.35, y: 0, z: 0.5 }, normal: { x: -1, y: 0, z: 0 }, role: 'child' },
      { id: 'stbd_rcs', label: 'Stbd Cheek Socket', kind: 'square', localPos: { x: 1.35, y: 0, z: 0.5 }, normal: { x: 1, y: 0, z: 0 }, role: 'child' },
    ],
    rcsVectors: [
      { localPos: { x: -1.0, y: 0.15, z: -1.6 }, exhaustDir: { x: -1, y: 0, z: 0 }, thrustN: RCS_NOZZLE_N },
      { localPos: { x: 1.0, y: 0.15, z: -1.6 }, exhaustDir: { x: 1, y: 0, z: 0 }, thrustN: RCS_NOZZLE_N },
      { localPos: { x: 0, y: 0.72, z: -1.7 }, exhaustDir: { x: 0, y: 1, z: 0 }, thrustN: RCS_NOZZLE_N },
      { localPos: { x: 0, y: -0.72, z: -1.7 }, exhaustDir: { x: 0, y: -1, z: 0 }, thrustN: RCS_NOZZLE_N },
    ],
  },
  {
    id: 'm02_cabin_cic',
    code: 'M-02',
    name: 'Cabin & CIC Flight Deck',
    shortName: 'CIC Flight Deck',
    category: 'bow',
    mountKind: 'root',
    mountSocketId: 'aft_oct',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_f3d8befb8c719621_2__cc547b8d.jpeg',
    description: 'Armored command flight deck with slit viewports, crew airlock hatches, dorsal radar mast, and 4 surface hardpoints.',
    dryMassKg: 6400,
    halfExtents: { x: 1.9, y: 1.65, z: 2.15 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 400,
    powerOutputKw: 80,
    powerDrawKw: 95,
    heatGenKw: 45,
    heatDissipateKw: 85,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 0, railguns: 0, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 0,
    isCockpit: true,
    radarSignature: 0.28,
    combatValue: 520,
    archetype: 'cabin_cic',
    accentHex: 0xd97706,
    sockets: [
      { id: 'fwd_bow', label: 'Forward Nose Socket', kind: 'bow', localPos: { x: 0, y: 0, z: -2.15 }, normal: { x: 0, y: 0, z: -1 }, role: 'child' },
      { id: 'aft_oct', label: 'Aft Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: 2.15 }, normal: { x: 0, y: 0, z: 1 }, role: 'either' },
      { id: 'dorsal_sq', label: 'Dorsal Turret Pad', kind: 'square', localPos: { x: 0, y: 1.65, z: 0.2 }, normal: { x: 0, y: 1, z: 0 }, role: 'child' },
      { id: 'ventral_sq', label: 'Ventral Turret Pad', kind: 'square', localPos: { x: 0, y: -1.65, z: 0.2 }, normal: { x: 0, y: -1, z: 0 }, role: 'child' },
      { id: 'port_sq', label: 'Port RCS Socket', kind: 'square', localPos: { x: -1.88, y: 0, z: -0.25 }, normal: { x: -1, y: 0, z: 0 }, role: 'child' },
      { id: 'stbd_sq', label: 'Stbd RCS Socket', kind: 'square', localPos: { x: 1.88, y: 0, z: -0.25 }, normal: { x: 1, y: 0, z: 0 }, role: 'child' },
    ],
    rcsVectors: [],
  },
  {
    id: 'p01_prow_recon',
    code: 'B-01',
    name: 'Recon Tactical Cone',
    shortName: 'Recon Nose',
    category: 'bow',
    mountKind: 'bow',
    mountSocketId: 'aft_oct',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_27__28844213.jpeg',
    description: 'Lightweight tapered red-stripe command nose with armored sensor viewport and low radar profile.',
    dryMassKg: 2900,
    halfExtents: { x: 1.35, y: 1.15, z: 2.0 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 350,
    powerOutputKw: 20,
    powerDrawKw: 50,
    heatGenKw: 25,
    heatDissipateKw: 45,
    rcsThrustN: RCS_NOZZLE_N * 2,
    weaponSlots: { pdcTurrets: 0, railguns: 0, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 0,
    isCockpit: true,
    radarSignature: 0.14,
    combatValue: 340,
    archetype: 'prow_recon',
    accentHex: 0xc2410c,
    sockets: [
      { id: 'aft_oct', label: 'Aft Bulkhead', kind: 'bow', localPos: { x: 0, y: 0, z: 2.0 }, normal: { x: 0, y: 0, z: 1 }, role: 'parent' },
      { id: 'dorsal_sq', label: 'Dorsal Sensor Socket', kind: 'square', localPos: { x: 0, y: 1.12, z: 0.45 }, normal: { x: 0, y: 1, z: 0 }, role: 'child' },
    ],
    rcsVectors: [
      { localPos: { x: -0.95, y: 0, z: -1.1 }, exhaustDir: { x: -1, y: 0, z: 0 }, thrustN: RCS_NOZZLE_N },
      { localPos: { x: 0.95, y: 0, z: -1.1 }, exhaustDir: { x: 1, y: 0, z: 0 }, thrustN: RCS_NOZZLE_N },
    ],
  },
  {
    id: 'p02_prow_heavy',
    code: 'B-02',
    name: 'Armored Wedge Prow',
    shortName: 'Heavy Wedge',
    category: 'bow',
    mountKind: 'bow',
    mountSocketId: 'aft_oct',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_28__220942d0.jpeg',
    description: 'Sloped monolithic frontal armor wedge with heavy flank mount recesses built to shrug off flak and micrometeoroids.',
    dryMassKg: 5400,
    halfExtents: { x: 1.75, y: 1.35, z: 2.15 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 500,
    powerOutputKw: 0,
    powerDrawKw: 30,
    heatGenKw: 15,
    heatDissipateKw: 70,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 0, railguns: 0, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 0,
    radarSignature: 0.24,
    combatValue: 410,
    archetype: 'prow_heavy',
    accentHex: 0xd97706,
    sockets: [
      { id: 'aft_oct', label: 'Aft Bulkhead', kind: 'bow', localPos: { x: 0, y: 0, z: 2.15 }, normal: { x: 0, y: 0, z: 1 }, role: 'parent' },
      { id: 'dorsal_sq', label: 'Dorsal Hardpoint', kind: 'square', localPos: { x: 0, y: 1.32, z: 0.55 }, normal: { x: 0, y: 1, z: 0 }, role: 'child' },
      { id: 'port_sq', label: 'Port Flank Socket', kind: 'square', localPos: { x: -1.65, y: 0, z: 0.45 }, normal: { x: -1, y: 0, z: 0 }, role: 'child' },
      { id: 'stbd_sq', label: 'Stbd Flank Socket', kind: 'square', localPos: { x: 1.65, y: 0, z: 0.45 }, normal: { x: 1, y: 0, z: 0 }, role: 'child' },
    ],
    rcsVectors: [],
  },
  {
    id: 'p03_cabin_gunship',
    code: 'B-03',
    name: 'Gunship Bridge & Twin Turret',
    shortName: 'Gunship Bridge',
    category: 'bow',
    mountKind: 'root',
    mountSocketId: 'aft_oct',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_25__de4c42ac.jpeg',
    description: 'Armored combat cockpit integrating a dorsal twin autocannon dome and lateral VLS pods.',
    dryMassKg: 7200,
    halfExtents: { x: 2.0, y: 1.7, z: 2.35 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 500,
    powerOutputKw: 100,
    powerDrawKw: 145,
    heatGenKw: 90,
    heatDissipateKw: 90,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 1, railguns: 0, missileCells: 6, chaffDispensers: 0 },
    fireArcDeg: 115,
    fireArcDir: { x: 0, y: 0.25, z: -1 },
    isCockpit: true,
    radarSignature: 0.34,
    combatValue: 820,
    archetype: 'cabin_gunship',
    accentHex: 0xd97706,
    sockets: [
      { id: 'fwd_bow', label: 'Forward Nose Socket', kind: 'bow', localPos: { x: 0, y: 0, z: -2.35 }, normal: { x: 0, y: 0, z: -1 }, role: 'child' },
      { id: 'aft_oct', label: 'Aft Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: 2.35 }, normal: { x: 0, y: 0, z: 1 }, role: 'either' },
      { id: 'ventral_sq', label: 'Ventral Turret Pad', kind: 'square', localPos: { x: 0, y: -1.68, z: 0.3 }, normal: { x: 0, y: -1, z: 0 }, role: 'child' },
      { id: 'port_sq', label: 'Port Side Socket', kind: 'square', localPos: { x: -1.96, y: 0, z: 0.2 }, normal: { x: -1, y: 0, z: 0 }, role: 'child' },
      { id: 'stbd_sq', label: 'Stbd Side Socket', kind: 'square', localPos: { x: 1.96, y: 0, z: 0.2 }, normal: { x: 1, y: 0, z: 0 }, role: 'child' },
    ],
    rcsVectors: [],
  },
  {
    id: 'p04_prow_patrol',
    code: 'B-04',
    name: 'Patrol Corvette Bow',
    shortName: 'Patrol Bow',
    category: 'bow',
    mountKind: 'bow',
    mountSocketId: 'aft_oct',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_4__b9740070.jpeg',
    description: 'Long-range patrol nose carrying recessed twin bow railguns, dorsal bubble canopy, and cheek attitude nozzles.',
    dryMassKg: 4900,
    halfExtents: { x: 1.55, y: 1.3, z: 2.55 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 750,
    powerOutputKw: 0,
    powerDrawKw: 95,
    heatGenKw: 70,
    heatDissipateKw: 55,
    rcsThrustN: RCS_NOZZLE_N * 2,
    weaponSlots: { pdcTurrets: 0, railguns: 2, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 20,
    fireArcDir: { x: 0, y: 0, z: -1 },
    isCockpit: true,
    radarSignature: 0.25,
    combatValue: 610,
    archetype: 'prow_patrol',
    accentHex: 0xd97706,
    sockets: [
      { id: 'aft_oct', label: 'Aft Bulkhead', kind: 'bow', localPos: { x: 0, y: 0, z: 2.55 }, normal: { x: 0, y: 0, z: 1 }, role: 'parent' },
      { id: 'port_sq', label: 'Port Hardpoint', kind: 'square', localPos: { x: -1.5, y: 0, z: 0.8 }, normal: { x: -1, y: 0, z: 0 }, role: 'child' },
      { id: 'stbd_sq', label: 'Stbd Hardpoint', kind: 'square', localPos: { x: 1.5, y: 0, z: 0.8 }, normal: { x: 1, y: 0, z: 0 }, role: 'child' },
    ],
    rcsVectors: [
      { localPos: { x: -1.25, y: 0, z: -1.35 }, exhaustDir: { x: -1, y: 0, z: 0 }, thrustN: RCS_NOZZLE_N },
      { localPos: { x: 1.25, y: 0, z: -1.35 }, exhaustDir: { x: 1, y: 0, z: 0 }, thrustN: RCS_NOZZLE_N },
    ],
  },

  // =========================================================================
  // SPINES, HABS, MAGAZINES & STRUCTURAL HUBS
  // =========================================================================
  {
    id: 'm03_spine_hardpoint',
    code: 'M-03',
    name: 'Hardpoint & Ammo Spine',
    shortName: 'Hardpoint Spine',
    category: 'spine',
    mountKind: 'octagonal',
    mountSocketId: 'fwd_oct',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_f3d8befb8c719621_3__e7c92094.jpeg',
    description: 'Core 4-sided armored weapon mount ring housing pressurized 40mm caseless ammo magazines and dorsal/ventral/lateral sockets.',
    dryMassKg: 5200,
    halfExtents: { x: 1.85, y: 1.75, z: 2.0 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 800,
    powerOutputKw: 0,
    powerDrawKw: 40,
    heatGenKw: 20,
    heatDissipateKw: 75,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 0, railguns: 0, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 0,
    radarSignature: 0.3,
    combatValue: 420,
    archetype: 'spine_hardpoint',
    accentHex: 0xd97706,
    sockets: [
      { id: 'fwd_oct', label: 'Forward Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: -2.0 }, normal: { x: 0, y: 0, z: -1 }, role: 'parent' },
      { id: 'aft_oct', label: 'Aft Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: 2.0 }, normal: { x: 0, y: 0, z: 1 }, role: 'child' },
      { id: 'dorsal_sq', label: 'Dorsal Hardpoint', kind: 'square', localPos: { x: 0, y: 1.75, z: 0 }, normal: { x: 0, y: 1, z: 0 }, role: 'child' },
      { id: 'ventral_sq', label: 'Ventral Hardpoint', kind: 'square', localPos: { x: 0, y: -1.75, z: 0 }, normal: { x: 0, y: -1, z: 0 }, role: 'child' },
      { id: 'port_sq', label: 'Port Hardpoint', kind: 'square', localPos: { x: -1.85, y: 0, z: 0 }, normal: { x: -1, y: 0, z: 0 }, role: 'child' },
      { id: 'stbd_sq', label: 'Stbd Hardpoint', kind: 'square', localPos: { x: 1.85, y: 0, z: 0 }, normal: { x: 1, y: 0, z: 0 }, role: 'child' },
    ],
    rcsVectors: [],
  },
  {
    id: 's01_spine_vls',
    code: 'S-01',
    name: 'Long Tactical VLS Spine',
    shortName: 'VLS Spine',
    category: 'spine',
    mountKind: 'octagonal',
    mountSocketId: 'fwd_oct',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_16__72605925.jpeg',
    description: 'Elongated missile spine packing 4 recessed vertical launch banks (16 micro-torpedo cells) plus dorsal/ventral turret mounts.',
    dryMassKg: 7400,
    halfExtents: { x: 1.9, y: 1.8, z: 3.15 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 1000,
    powerOutputKw: 0,
    powerDrawKw: 75,
    heatGenKw: 40,
    heatDissipateKw: 90,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 0, railguns: 0, missileCells: 16, chaffDispensers: 2 },
    fireArcDeg: 180,
    fireArcDir: { x: 0, y: 1, z: 0 },
    radarSignature: 0.42,
    combatValue: 960,
    archetype: 'spine_vls',
    accentHex: 0xb91c1c,
    sockets: [
      { id: 'fwd_oct', label: 'Forward Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: -3.15 }, normal: { x: 0, y: 0, z: -1 }, role: 'parent' },
      { id: 'aft_oct', label: 'Aft Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: 3.15 }, normal: { x: 0, y: 0, z: 1 }, role: 'child' },
      { id: 'dorsal_sq', label: 'Dorsal Center Socket', kind: 'square', localPos: { x: 0, y: 1.8, z: 0 }, normal: { x: 0, y: 1, z: 0 }, role: 'child' },
      { id: 'ventral_sq', label: 'Ventral Center Socket', kind: 'square', localPos: { x: 0, y: -1.8, z: 0 }, normal: { x: 0, y: -1, z: 0 }, role: 'child' },
      { id: 'port_pylon', label: 'Port Pylon Collar', kind: 'pylon', localPos: { x: -1.9, y: 0, z: 0.8 }, normal: { x: -1, y: 0, z: 0 }, role: 'child' },
      { id: 'stbd_pylon', label: 'Stbd Pylon Collar', kind: 'pylon', localPos: { x: 1.9, y: 0, z: 0.8 }, normal: { x: 1, y: 0, z: 0 }, role: 'child' },
    ],
    rcsVectors: [],
  },
  {
    id: 's02_spine_railgun',
    code: 'S-02',
    name: 'Axial Heavy Railgun Spine',
    shortName: 'Railgun Spine',
    category: 'spine',
    mountKind: 'octagonal',
    mountSocketId: 'fwd_oct',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_10__0ad543d0.jpeg',
    description: 'Spine-length magnetic accelerator bay carrying capacitor rails and reinforced heat-rejection jackets.',
    dryMassKg: 8100,
    halfExtents: { x: 1.9, y: 1.85, z: 3.25 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 600,
    powerOutputKw: 0,
    powerDrawKw: 220,
    heatGenKw: 185,
    heatDissipateKw: 110,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 0, railguns: 1, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 10,
    fireArcDir: { x: 0, y: 0, z: -1 },
    radarSignature: 0.45,
    combatValue: 1180,
    archetype: 'spine_railgun',
    accentHex: 0xb91c1c,
    sockets: [
      { id: 'fwd_oct', label: 'Forward Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: -3.25 }, normal: { x: 0, y: 0, z: -1 }, role: 'parent' },
      { id: 'aft_oct', label: 'Aft Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: 3.25 }, normal: { x: 0, y: 0, z: 1 }, role: 'child' },
      { id: 'port_sq', label: 'Port Hardpoint', kind: 'square', localPos: { x: -1.9, y: 0, z: 0 }, normal: { x: -1, y: 0, z: 0 }, role: 'child' },
      { id: 'stbd_sq', label: 'Stbd Hardpoint', kind: 'square', localPos: { x: 1.9, y: 0, z: 0 }, normal: { x: 1, y: 0, z: 0 }, role: 'child' },
    ],
    rcsVectors: [],
  },
  {
    id: 's03_spine_truss',
    code: 'S-03',
    name: 'Open Truss Cryo Fuel Frame',
    shortName: 'Truss Fuel Bay',
    category: 'power',
    mountKind: 'octagonal',
    mountSocketId: 'fwd_oct',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_19__0a128940.jpeg',
    description: 'Low-mass exposed spaceframe cradling four high-pressure cryogenic reaction-mass cylinders.',
    dryMassKg: 2800,
    halfExtents: { x: 1.9, y: 1.75, z: 2.1 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 12000,
    powerOutputKw: 0,
    powerDrawKw: 15,
    heatGenKw: 10,
    heatDissipateKw: 95,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 0, railguns: 0, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 0,
    radarSignature: 0.28,
    combatValue: 260,
    archetype: 'spine_truss',
    accentHex: 0xd97706,
    sockets: [
      { id: 'fwd_oct', label: 'Forward Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: -2.1 }, normal: { x: 0, y: 0, z: -1 }, role: 'parent' },
      { id: 'aft_oct', label: 'Aft Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: 2.1 }, normal: { x: 0, y: 0, z: 1 }, role: 'child' },
      { id: 'dorsal_sq', label: 'Dorsal Socket', kind: 'square', localPos: { x: 0, y: 1.75, z: 0 }, normal: { x: 0, y: 1, z: 0 }, role: 'child' },
      { id: 'ventral_sq', label: 'Ventral Socket', kind: 'square', localPos: { x: 0, y: -1.75, z: 0 }, normal: { x: 0, y: -1, z: 0 }, role: 'child' },
      { id: 'port_pylon', label: 'Port Pylon Collar', kind: 'pylon', localPos: { x: -1.9, y: 0, z: 0 }, normal: { x: -1, y: 0, z: 0 }, role: 'child' },
      { id: 'stbd_pylon', label: 'Stbd Pylon Collar', kind: 'pylon', localPos: { x: 1.9, y: 0, z: 0 }, normal: { x: 1, y: 0, z: 0 }, role: 'child' },
    ],
    rcsVectors: [],
  },
  {
    id: 's04_spine_hab',
    code: 'S-04',
    name: 'Heavy Crew Hab Module',
    shortName: 'Crew Hab',
    category: 'spine',
    mountKind: 'octagonal',
    mountSocketId: 'fwd_oct',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_15__3d3c5983.jpeg',
    description: 'Pressurized armored crew quarters with twin EVA airlocks, grab rails, and dorsal/ventral utility hardpoints.',
    dryMassKg: 4900,
    halfExtents: { x: 1.95, y: 1.8, z: 2.1 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 1200,
    powerOutputKw: 20,
    powerDrawKw: 45,
    heatGenKw: 25,
    heatDissipateKw: 70,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 0, railguns: 0, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 0,
    radarSignature: 0.3,
    combatValue: 300,
    archetype: 'spine_hab',
    accentHex: 0xd97706,
    sockets: [
      { id: 'fwd_oct', label: 'Forward Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: -2.1 }, normal: { x: 0, y: 0, z: -1 }, role: 'parent' },
      { id: 'aft_oct', label: 'Aft Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: 2.1 }, normal: { x: 0, y: 0, z: 1 }, role: 'child' },
      { id: 'dorsal_sq', label: 'Dorsal Hardpoint', kind: 'square', localPos: { x: 0, y: 1.8, z: 0 }, normal: { x: 0, y: 1, z: 0 }, role: 'child' },
      { id: 'ventral_sq', label: 'Ventral Hardpoint', kind: 'square', localPos: { x: 0, y: -1.8, z: 0 }, normal: { x: 0, y: -1, z: 0 }, role: 'child' },
    ],
    rcsVectors: [],
  },
  {
    id: 's05_spine_awacs',
    code: 'S-05',
    name: 'AWACS & Sensor Spine',
    shortName: 'Sensor Spine',
    category: 'spine',
    mountKind: 'octagonal',
    mountSocketId: 'fwd_oct',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_11__76c493c4.jpeg',
    description: 'White/red fleet radar spine topped by a dorsal radome mast, phased-array side panels, and integrated tracking dome.',
    dryMassKg: 6100,
    halfExtents: { x: 1.9, y: 1.8, z: 3.1 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 800,
    powerOutputKw: 60,
    powerDrawKw: 180,
    heatGenKw: 120,
    heatDissipateKw: 160,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 1, railguns: 0, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 140,
    fireArcDir: { x: 0, y: 1, z: 0 },
    radarSignature: 0.55,
    combatValue: 740,
    archetype: 'spine_awacs',
    accentHex: 0xb91c1c,
    sockets: [
      { id: 'fwd_oct', label: 'Forward Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: -3.1 }, normal: { x: 0, y: 0, z: -1 }, role: 'parent' },
      { id: 'aft_oct', label: 'Aft Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: 3.1 }, normal: { x: 0, y: 0, z: 1 }, role: 'child' },
      { id: 'port_sq', label: 'Port Side Socket', kind: 'square', localPos: { x: -1.9, y: 0, z: 0.4 }, normal: { x: -1, y: 0, z: 0 }, role: 'child' },
      { id: 'stbd_sq', label: 'Stbd Side Socket', kind: 'square', localPos: { x: 1.9, y: 0, z: 0.4 }, normal: { x: 1, y: 0, z: 0 }, role: 'child' },
    ],
    rcsVectors: [],
  },
  {
    id: 's06_spine_cargo',
    code: 'S-06',
    name: 'Military Cargo & Bay Spine',
    shortName: 'Cargo Bay Spine',
    category: 'spine',
    mountKind: 'octagonal',
    mountSocketId: 'fwd_oct',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_12__52084c84.jpeg',
    description: 'Reinforced dorsal clamshell bay spine with amber hazard collar and heavy flank structural hardpoints.',
    dryMassKg: 5800,
    halfExtents: { x: 1.95, y: 1.85, z: 2.95 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 4500,
    powerOutputKw: 0,
    powerDrawKw: 35,
    heatGenKw: 15,
    heatDissipateKw: 95,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 0, railguns: 0, missileCells: 4, chaffDispensers: 0 },
    fireArcDeg: 0,
    radarSignature: 0.4,
    combatValue: 480,
    archetype: 'spine_cargo',
    accentHex: 0xc2410c,
    sockets: [
      { id: 'fwd_oct', label: 'Forward Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: -2.95 }, normal: { x: 0, y: 0, z: -1 }, role: 'parent' },
      { id: 'aft_oct', label: 'Aft Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: 2.95 }, normal: { x: 0, y: 0, z: 1 }, role: 'child' },
      { id: 'port_pylon', label: 'Port Pylon Collar', kind: 'pylon', localPos: { x: -1.95, y: 0, z: 0.6 }, normal: { x: -1, y: 0, z: 0 }, role: 'child' },
      { id: 'stbd_pylon', label: 'Stbd Pylon Collar', kind: 'pylon', localPos: { x: 1.95, y: 0, z: 0.6 }, normal: { x: 1, y: 0, z: 0 }, role: 'child' },
      { id: 'dorsal_sq', label: 'Dorsal Aft Socket', kind: 'square', localPos: { x: 0, y: 1.85, z: 1.25 }, normal: { x: 0, y: 1, z: 0 }, role: 'child' },
    ],
    rcsVectors: [],
  },
  {
    id: 's07_spine_hub',
    code: 'S-07',
    name: 'Reinforced 4-Way Core Hub',
    shortName: 'Core Hub',
    category: 'spine',
    mountKind: 'octagonal',
    mountSocketId: 'fwd_oct',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_3__0529be50.jpeg',
    description: 'Armored octagonal junction node distributing structural loads across dorsal, ventral, port, and starboard collars.',
    dryMassKg: 4300,
    halfExtents: { x: 1.9, y: 1.8, z: 1.8 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 1000,
    powerOutputKw: 40,
    powerDrawKw: 20,
    heatGenKw: 15,
    heatDissipateKw: 80,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 0, railguns: 0, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 0,
    radarSignature: 0.28,
    combatValue: 350,
    archetype: 'spine_hub',
    accentHex: 0xd97706,
    sockets: [
      { id: 'fwd_oct', label: 'Forward Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: -1.8 }, normal: { x: 0, y: 0, z: -1 }, role: 'parent' },
      { id: 'aft_oct', label: 'Aft Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: 1.8 }, normal: { x: 0, y: 0, z: 1 }, role: 'child' },
      { id: 'port_pylon', label: 'Port Pylon Collar', kind: 'pylon', localPos: { x: -1.9, y: 0, z: 0 }, normal: { x: -1, y: 0, z: 0 }, role: 'child' },
      { id: 'stbd_pylon', label: 'Stbd Pylon Collar', kind: 'pylon', localPos: { x: 1.9, y: 0, z: 0 }, normal: { x: 1, y: 0, z: 0 }, role: 'child' },
      { id: 'dorsal_sq', label: 'Dorsal Hardpoint', kind: 'square', localPos: { x: 0, y: 1.8, z: 0 }, normal: { x: 0, y: 1, z: 0 }, role: 'child' },
      { id: 'ventral_sq', label: 'Ventral Hardpoint', kind: 'square', localPos: { x: 0, y: -1.8, z: 0 }, normal: { x: 0, y: -1, z: 0 }, role: 'child' },
    ],
    rcsVectors: [],
  },

  // =========================================================================
  // REACTORS, POWER CORES & PROPELLANT BAYS
  // =========================================================================
  {
    id: 'm04_reactor_bay',
    code: 'M-04',
    name: 'Reactor & Heat-Sink Bay',
    shortName: 'Reactor Bay',
    category: 'power',
    mountKind: 'octagonal',
    mountSocketId: 'fwd_oct',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_f3d8befb8c719621_4__f44eb7dc.jpeg',
    description: 'Primary magnetic fusion reactor bay with dorsal heat-sink radiator grate, coolant manifolds, and lateral pylon collars.',
    dryMassKg: 7600,
    halfExtents: { x: 2.0, y: 1.82, z: 2.15 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 3000,
    powerOutputKw: 1450,
    powerDrawKw: 0,
    heatGenKw: 320,
    heatDissipateKw: 860,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 0, railguns: 0, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 0,
    radarSignature: 0.48,
    combatValue: 920,
    archetype: 'power_reactor',
    accentHex: 0xd97706,
    sockets: [
      { id: 'fwd_oct', label: 'Forward Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: -2.15 }, normal: { x: 0, y: 0, z: -1 }, role: 'parent' },
      { id: 'aft_oct', label: 'Aft Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: 2.15 }, normal: { x: 0, y: 0, z: 1 }, role: 'child' },
      { id: 'port_pylon', label: 'Port Pylon Collar', kind: 'pylon', localPos: { x: -2.0, y: 0, z: 0 }, normal: { x: -1, y: 0, z: 0 }, role: 'child' },
      { id: 'stbd_pylon', label: 'Stbd Pylon Collar', kind: 'pylon', localPos: { x: 2.0, y: 0, z: 0 }, normal: { x: 1, y: 0, z: 0 }, role: 'child' },
      { id: 'ventral_sq', label: 'Ventral Utility Socket', kind: 'square', localPos: { x: 0, y: -1.82, z: 0 }, normal: { x: 0, y: -1, z: 0 }, role: 'child' },
    ],
    rcsVectors: [],
  },
  {
    id: 'pw01_quad_tanks',
    code: 'P-01',
    name: 'Quad Spherical Tank Spine',
    shortName: 'Quad Cryo Tanks',
    category: 'power',
    mountKind: 'octagonal',
    mountSocketId: 'fwd_oct',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_7__c94ff02b.jpeg',
    description: 'High-capacity deuterium tank spine housing four armored spherical cryo vessels for extended high-G delta-V.',
    dryMassKg: 4200,
    halfExtents: { x: 2.05, y: 1.9, z: 2.85 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 18000,
    powerOutputKw: 0,
    powerDrawKw: 20,
    heatGenKw: 15,
    heatDissipateKw: 120,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 0, railguns: 0, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 0,
    radarSignature: 0.42,
    combatValue: 380,
    archetype: 'power_tanks_quad',
    accentHex: 0xd97706,
    sockets: [
      { id: 'fwd_oct', label: 'Forward Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: -2.85 }, normal: { x: 0, y: 0, z: -1 }, role: 'parent' },
      { id: 'aft_oct', label: 'Aft Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: 2.85 }, normal: { x: 0, y: 0, z: 1 }, role: 'child' },
      { id: 'dorsal_sq', label: 'Dorsal Socket', kind: 'square', localPos: { x: 0, y: 1.9, z: 0 }, normal: { x: 0, y: 1, z: 0 }, role: 'child' },
      { id: 'ventral_sq', label: 'Ventral Socket', kind: 'square', localPos: { x: 0, y: -1.9, z: 0 }, normal: { x: 0, y: -1, z: 0 }, role: 'child' },
    ],
    rcsVectors: [],
  },
  {
    id: 'pw02_heavy_core',
    code: 'P-02',
    name: 'Heavy Reactor & Capacitor Core',
    shortName: 'Heavy Reactor',
    category: 'power',
    mountKind: 'octagonal',
    mountSocketId: 'fwd_oct',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_18__577c88a7.jpeg',
    description: 'High-output combat reactor with twin armored capacitor banks for cruiser-class weapons and multi-drive arrays.',
    dryMassKg: 9800,
    halfExtents: { x: 2.05, y: 1.85, z: 2.2 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 2000,
    powerOutputKw: 2600,
    powerDrawKw: 0,
    heatGenKw: 540,
    heatDissipateKw: 980,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 0, railguns: 0, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 0,
    radarSignature: 0.65,
    combatValue: 1350,
    archetype: 'power_heavy_core',
    accentHex: 0xd97706,
    sockets: [
      { id: 'fwd_oct', label: 'Forward Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: -2.2 }, normal: { x: 0, y: 0, z: -1 }, role: 'parent' },
      { id: 'aft_oct', label: 'Aft Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: 2.2 }, normal: { x: 0, y: 0, z: 1 }, role: 'child' },
      { id: 'port_pylon', label: 'Port Pylon Collar', kind: 'pylon', localPos: { x: -2.05, y: 0, z: 0 }, normal: { x: -1, y: 0, z: 0 }, role: 'child' },
      { id: 'stbd_pylon', label: 'Stbd Pylon Collar', kind: 'pylon', localPos: { x: 2.05, y: 0, z: 0 }, normal: { x: 1, y: 0, z: 0 }, role: 'child' },
      { id: 'dorsal_sq', label: 'Dorsal Radiator Pad', kind: 'square', localPos: { x: 0, y: 1.85, z: 0 }, normal: { x: 0, y: 1, z: 0 }, role: 'child' },
    ],
    rcsVectors: [],
  },

  // =========================================================================
  // MAIN FUSION DRIVES & AUX ENGINE PODS
  // =========================================================================
  {
    id: 'm05_main_drive',
    code: 'M-05',
    name: 'Main Fusion Drive',
    shortName: 'Main Epstein',
    category: 'drive',
    mountKind: 'octagonal',
    mountSocketId: 'fwd_oct',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_f3d8befb8c719621_5__d4f44a9a.jpeg',
    description: 'Stepped magnetic-nozzle Epstein drive with 4 thrust-baffle cooling strakes and gimbal actuators.',
    dryMassKg: 6200,
    halfExtents: { x: 1.85, y: 1.85, z: 2.25 },
    mainThrustN: 6_370_000,
    overburnThrustN: 6_370_000,
    propellantKg: 1000,
    powerOutputKw: 0,
    powerDrawKw: 420,
    heatGenKw: 540,
    heatDissipateKw: 220,
    rcsThrustN: RCS_NOZZLE_N * 4,
    weaponSlots: { pdcTurrets: 0, railguns: 0, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 0,
    radarSignature: 1.35,
    combatValue: 880,
    archetype: 'drive_fusion',
    accentHex: 0xd97706,
    sockets: [
      { id: 'fwd_oct', label: 'Forward Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: -2.25 }, normal: { x: 0, y: 0, z: -1 }, role: 'parent' },
    ],
    rcsVectors: [
      { localPos: { x: -1.45, y: 1.45, z: 0.4 }, exhaustDir: { x: -0.707, y: 0.707, z: 0 }, thrustN: RCS_NOZZLE_N },
      { localPos: { x: 1.45, y: 1.45, z: 0.4 }, exhaustDir: { x: 0.707, y: 0.707, z: 0 }, thrustN: RCS_NOZZLE_N },
      { localPos: { x: -1.45, y: -1.45, z: 0.4 }, exhaustDir: { x: -0.707, y: -0.707, z: 0 }, thrustN: RCS_NOZZLE_N },
      { localPos: { x: 1.45, y: -1.45, z: 0.4 }, exhaustDir: { x: 0.707, y: -0.707, z: 0 }, thrustN: RCS_NOZZLE_N },
    ],
  },
  {
    id: 'm06_aux_engine_pod',
    code: 'M-06',
    name: 'Aux Engine & Fuel Pod',
    shortName: 'Aux Engine Pod',
    category: 'drive',
    mountKind: 'pylon',
    mountSocketId: 'inboard_pylon',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_f3d8befb8c719621_6__d5a4fa2a.jpeg',
    description: 'Lateral nacelle combining an integral reaction-mass tank with a vectored auxiliary fusion nozzle and hazard straps.',
    dryMassKg: 2600,
    halfExtents: { x: 0.72, y: 0.72, z: 1.85 },
    mainThrustN: 2_100_000,
    overburnThrustN: 2_100_000,
    propellantKg: 4200,
    powerOutputKw: 0,
    powerDrawKw: 130,
    heatGenKw: 180,
    heatDissipateKw: 90,
    rcsThrustN: RCS_NOZZLE_N,
    weaponSlots: { pdcTurrets: 0, railguns: 0, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 0,
    radarSignature: 0.35,
    combatValue: 480,
    archetype: 'aux_engine_pod',
    accentHex: 0xd97706,
    sockets: [
      { id: 'inboard_pylon', label: 'Inboard Pylon Flange', kind: 'pylon', localPos: { x: 0.72, y: 0, z: 0 }, normal: { x: 1, y: 0, z: 0 }, role: 'parent' },
    ],
    rcsVectors: [
      { localPos: { x: -0.5, y: 0, z: -1.35 }, exhaustDir: { x: 0, y: 0, z: -1 }, thrustN: RCS_NOZZLE_N },
    ],
  },
  {
    id: 'd01_drive_twin',
    code: 'D-01',
    name: 'Twin Vectoring Drive Block',
    shortName: 'Twin Drive',
    category: 'drive',
    mountKind: 'octagonal',
    mountSocketId: 'fwd_oct',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_26__cc7e4435.jpeg',
    description: 'Heavy dual-nozzle rectangular thrust block delivering high linear acceleration and pitch/yaw differential vectoring.',
    dryMassKg: 8400,
    halfExtents: { x: 1.95, y: 1.75, z: 2.35 },
    mainThrustN: 7_800_000,
    overburnThrustN: 7_800_000,
    propellantKg: 1400,
    powerOutputKw: 0,
    powerDrawKw: 620,
    heatGenKw: 760,
    heatDissipateKw: 260,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 0, railguns: 0, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 0,
    radarSignature: 1.55,
    combatValue: 1120,
    archetype: 'drive_twin',
    accentHex: 0xd97706,
    sockets: [
      { id: 'fwd_oct', label: 'Forward Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: -2.35 }, normal: { x: 0, y: 0, z: -1 }, role: 'parent' },
      { id: 'dorsal_sq', label: 'Dorsal Socket', kind: 'square', localPos: { x: 0, y: 1.75, z: -0.95 }, normal: { x: 0, y: 1, z: 0 }, role: 'child' },
      { id: 'port_pylon', label: 'Port Pylon Collar', kind: 'pylon', localPos: { x: -1.95, y: 0, z: -0.2 }, normal: { x: -1, y: 0, z: 0 }, role: 'child' },
      { id: 'stbd_pylon', label: 'Stbd Pylon Collar', kind: 'pylon', localPos: { x: 1.95, y: 0, z: -0.2 }, normal: { x: 1, y: 0, z: 0 }, role: 'child' },
      { id: 'dorsal_pylon', label: 'Dorsal Pylon Collar', kind: 'pylon', localPos: { x: 0, y: 1.75, z: 0.45 }, normal: { x: 0, y: 1, z: 0 }, role: 'child' },
      { id: 'ventral_pylon', label: 'Ventral Pylon Collar', kind: 'pylon', localPos: { x: 0, y: -1.75, z: -0.2 }, normal: { x: 0, y: -1, z: 0 }, role: 'child' },
    ],
    rcsVectors: [],
  },
  {
    id: 'd02_drive_vernier',
    code: 'D-02',
    name: 'Compact High-G Drive Bell',
    shortName: 'Compact Drive',
    category: 'drive',
    mountKind: 'octagonal',
    mountSocketId: 'fwd_oct',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_24__fb679bf5.jpeg',
    description: 'High-thrust lightweight drive bell flanked by four angled attitude vernier cones for agile patrol interceptors.',
    dryMassKg: 4400,
    halfExtents: { x: 1.65, y: 1.65, z: 2.0 },
    mainThrustN: 4_850_000,
    overburnThrustN: 4_850_000,
    propellantKg: 800,
    powerOutputKw: 0,
    powerDrawKw: 290,
    heatGenKw: 390,
    heatDissipateKw: 180,
    rcsThrustN: RCS_NOZZLE_N * 4,
    weaponSlots: { pdcTurrets: 0, railguns: 0, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 0,
    radarSignature: 1.1,
    combatValue: 740,
    archetype: 'drive_vernier',
    accentHex: 0xd97706,
    sockets: [
      { id: 'fwd_oct', label: 'Forward Bulkhead', kind: 'octagonal', localPos: { x: 0, y: 0, z: -2.0 }, normal: { x: 0, y: 0, z: -1 }, role: 'parent' },
    ],
    rcsVectors: [
      { localPos: { x: -1.35, y: 1.35, z: 0.7 }, exhaustDir: { x: -0.7, y: 0.7, z: 0.14 }, thrustN: RCS_NOZZLE_N },
      { localPos: { x: 1.35, y: 1.35, z: 0.7 }, exhaustDir: { x: 0.7, y: 0.7, z: 0.14 }, thrustN: RCS_NOZZLE_N },
      { localPos: { x: -1.35, y: -1.35, z: 0.7 }, exhaustDir: { x: -0.7, y: -0.7, z: 0.14 }, thrustN: RCS_NOZZLE_N },
      { localPos: { x: 1.35, y: -1.35, z: 0.7 }, exhaustDir: { x: 0.7, y: -0.7, z: 0.14 }, thrustN: RCS_NOZZLE_N },
    ],
  },

  // =========================================================================
  // WEAPONS (SQUARE 4-BOLT HARDPOINTS)
  // =========================================================================
  {
    id: 'm07_pdc_twin',
    code: 'M-07',
    name: 'Twin PDC Turret',
    shortName: 'Twin PDC',
    category: 'weapon',
    mountKind: 'square',
    mountSocketId: 'base_sq',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_f3d8befb8c719621_7__0f2ca49b.jpeg',
    description: '4-bolt azimuth slew ring mounting dual 40mm caseless autocannons and side EO/IR tracker pod for missile intercept.',
    dryMassKg: 950,
    halfExtents: { x: 0.65, y: 0.6, z: 0.85 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 0,
    powerOutputKw: 0,
    powerDrawKw: 55,
    heatGenKw: 85,
    heatDissipateKw: 20,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 1, railguns: 0, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 145,
    fireArcDir: { x: 0, y: 0.25, z: -1 },
    radarSignature: 0.14,
    combatValue: 380,
    archetype: 'weapon_pdc_twin',
    accentHex: 0xd97706,
    sockets: [
      { id: 'base_sq', label: 'Baseplate Socket', kind: 'square', localPos: { x: 0, y: -0.32, z: 0 }, normal: { x: 0, y: -1, z: 0 }, role: 'parent' },
    ],
    rcsVectors: [],
  },
  {
    id: 'w01_pdc_rotary',
    code: 'W-01',
    name: 'Heavy 40mm Rotary PDC',
    shortName: 'Rotary PDC',
    category: 'weapon',
    mountKind: 'square',
    mountSocketId: 'base_sq',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_46__51c6f75f.jpeg',
    description: 'Expanse-style 6-barrel 40mm Vulcan CIWS turret on an armored trunnion with optical fire-control housing.',
    dryMassKg: 1120,
    halfExtents: { x: 0.62, y: 0.62, z: 0.92 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 0,
    powerOutputKw: 0,
    powerDrawKw: 65,
    heatGenKw: 110,
    heatDissipateKw: 25,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 1, railguns: 0, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 155,
    fireArcDir: { x: 0, y: 0.2, z: -1 },
    radarSignature: 0.15,
    combatValue: 440,
    archetype: 'weapon_pdc_rotary',
    accentHex: 0xd97706,
    sockets: [
      { id: 'base_sq', label: 'Baseplate Socket', kind: 'square', localPos: { x: 0, y: -0.36, z: 0 }, normal: { x: 0, y: -1, z: 0 }, role: 'parent' },
    ],
    rcsVectors: [],
  },
  {
    id: 'w02_pdc_dome',
    code: 'W-02',
    name: 'Armored Twin-Gatling Dome',
    shortName: 'Gatling Dome',
    category: 'weapon',
    mountKind: 'square',
    mountSocketId: 'base_sq',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_33__b6db0281.jpeg',
    description: 'Low-profile armored octagonal cupola housing twin 6-barrel rotary cannons with central target dome.',
    dryMassKg: 1480,
    halfExtents: { x: 0.78, y: 0.52, z: 0.88 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 0,
    powerOutputKw: 0,
    powerDrawKw: 80,
    heatGenKw: 130,
    heatDissipateKw: 35,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 2, railguns: 0, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 160,
    fireArcDir: { x: 0, y: 0.3, z: -1 },
    radarSignature: 0.16,
    combatValue: 590,
    archetype: 'weapon_pdc_dome',
    accentHex: 0xd97706,
    sockets: [
      { id: 'base_sq', label: 'Baseplate Socket', kind: 'square', localPos: { x: 0, y: -0.30, z: 0 }, normal: { x: 0, y: -1, z: 0 }, role: 'parent' },
    ],
    rcsVectors: [],
  },
  {
    id: 'm08_missile_pod',
    code: 'M-08',
    name: 'Missile & Chaff Pod',
    shortName: '6-Cell Pod',
    category: 'weapon',
    mountKind: 'square',
    mountSocketId: 'base_sq',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_f3d8befb8c719621_8__0e02082b.jpeg',
    description: 'Armored 6-cell smart torpedo launcher flanked by side chaff and IR flare countermeasure dispensers.',
    dryMassKg: 1200,
    halfExtents: { x: 0.65, y: 0.62, z: 1.15 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 0,
    powerOutputKw: 0,
    powerDrawKw: 30,
    heatGenKw: 25,
    heatDissipateKw: 20,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 0, railguns: 0, missileCells: 6, chaffDispensers: 2 },
    fireArcDeg: 45,
    fireArcDir: { x: 0, y: 0, z: -1 },
    radarSignature: 0.18,
    combatValue: 520,
    archetype: 'weapon_missile_pod',
    accentHex: 0xd97706,
    sockets: [
      { id: 'base_sq', label: 'Mount Flange', kind: 'square', localPos: { x: 0, y: -0.38, z: 0 }, normal: { x: 0, y: -1, z: 0 }, role: 'parent' },
    ],
    rcsVectors: [],
  },
  {
    id: 'w03_vls_turret',
    code: 'W-03',
    name: 'Heavy 12-Cell VLS Turret',
    shortName: '12-Cell VLS',
    category: 'weapon',
    mountKind: 'square',
    mountSocketId: 'base_sq',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_31__44bf2159.jpeg',
    description: 'Traversing armored box launcher carrying 12 smart torpedoes and twin 3-tube decoy flare racks.',
    dryMassKg: 2150,
    halfExtents: { x: 0.92, y: 0.78, z: 0.95 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 0,
    powerOutputKw: 0,
    powerDrawKw: 55,
    heatGenKw: 45,
    heatDissipateKw: 25,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 0, railguns: 0, missileCells: 12, chaffDispensers: 6 },
    fireArcDeg: 75,
    fireArcDir: { x: 0, y: 0.25, z: -1 },
    radarSignature: 0.26,
    combatValue: 780,
    archetype: 'weapon_vls_turret',
    accentHex: 0xd97706,
    sockets: [
      { id: 'base_sq', label: 'Baseplate Socket', kind: 'square', localPos: { x: 0, y: -0.42, z: 0 }, normal: { x: 0, y: -1, z: 0 }, role: 'parent' },
    ],
    rcsVectors: [],
  },
  {
    id: 'w04_rail_turret',
    code: 'W-04',
    name: 'Twin Flak Cannon',
    shortName: 'Twin Flak',
    category: 'weapon',
    mountKind: 'square',
    mountSocketId: 'base_sq',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_13__778d2073.jpeg',
    description: 'Retractable pop-out heavy twin-barrel flak cannon firing proximity-fuzed high-explosive airburst shells against missiles and agile craft.',
    dryMassKg: 1420,
    halfExtents: { x: 0.68, y: 0.68, z: 0.95 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 0,
    powerOutputKw: 0,
    powerDrawKw: 120,
    heatGenKw: 140,
    heatDissipateKw: 30,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 0, railguns: 2, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 130,
    fireArcDir: { x: 0, y: 0.15, z: -1 },
    radarSignature: 0.18,
    combatValue: 660,
    archetype: 'weapon_flak_twin',
    accentHex: 0xb91c1c,
    sockets: [
      { id: 'base_sq', label: 'Baseplate Socket', kind: 'square', localPos: { x: 0, y: -0.36, z: 0 }, normal: { x: 0, y: -1, z: 0 }, role: 'parent' },
    ],
    rcsVectors: [],
  },

  // =========================================================================
  // RCS THRUSTERS & UTILITY HARDPOINTS
  // =========================================================================
  {
    id: 'm09_rcs_quad',
    code: 'M-09',
    name: '4-Nozzle RCS Pod',
    shortName: 'Quad RCS Pod',
    category: 'utility',
    mountKind: 'square',
    mountSocketId: 'base_sq',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_f3d8befb8c719621_9__68f5bcc7.jpeg',
    description: 'Surface-mounted 4-bolt attitude thruster pod with armored valve collars and omnidirectional teakettle steam nozzles.',
    dryMassKg: 420,
    halfExtents: { x: 0.52, y: 0.48, z: 0.52 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 250,
    powerOutputKw: 0,
    powerDrawKw: 10,
    heatGenKw: 18,
    heatDissipateKw: 15,
    rcsThrustN: RCS_NOZZLE_N * 4,
    weaponSlots: { pdcTurrets: 0, railguns: 0, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 0,
    radarSignature: 0.06,
    combatValue: 160,
    archetype: 'utility_rcs_quad',
    accentHex: 0xd97706,
    sockets: [
      { id: 'base_sq', label: 'Baseplate Socket', kind: 'square', localPos: { x: 0, y: -0.22, z: 0 }, normal: { x: 0, y: -1, z: 0 }, role: 'parent' },
    ],
    rcsVectors: QUAD_RCS_VECTORS,
  },
  {
    id: 'u01_rcs_penta',
    code: 'U-01',
    name: '5-Nozzle Heavy RCS Cluster',
    shortName: '5x RCS Block',
    category: 'utility',
    mountKind: 'square',
    mountSocketId: 'base_sq',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_21__48499dca.jpeg',
    description: 'High-authority 5-nozzle maneuvering block providing dorsal/lateral/axial attitude jets for heavy cruisers.',
    dryMassKg: 640,
    halfExtents: { x: 0.58, y: 0.54, z: 0.58 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 400,
    powerOutputKw: 0,
    powerDrawKw: 16,
    heatGenKw: 26,
    heatDissipateKw: 20,
    rcsThrustN: RCS_NOZZLE_N * 5,
    weaponSlots: { pdcTurrets: 0, railguns: 0, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 0,
    radarSignature: 0.08,
    combatValue: 220,
    archetype: 'utility_rcs_penta',
    accentHex: 0xd97706,
    sockets: [
      { id: 'base_sq', label: 'Baseplate Socket', kind: 'square', localPos: { x: 0, y: -0.24, z: 0 }, normal: { x: 0, y: -1, z: 0 }, role: 'parent' },
    ],
    rcsVectors: [
      ...QUAD_RCS_VECTORS,
      // Aft tangent nozzle completes 5-way coverage with zero inward hull firing
      { localPos: { x: 0, y: 0.14, z: 0.46 }, exhaustDir: { x: 0, y: 0.1386, z: 0.9903 }, thrustN: RCS_NOZZLE_N },
    ],
  },
  {
    id: 'u02_radiator_array',
    code: 'U-02',
    name: 'Folding Heat-Sink Radiator Array',
    shortName: 'Radiator Fin',
    category: 'utility',
    mountKind: 'square',
    mountSocketId: 'base_sq',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_2__b99758da.jpeg',
    description: 'Scissor-mounted accordion radiator fins increasing sustained high-G burn duration and railgun cooling margin.',
    dryMassKg: 580,
    halfExtents: { x: 0.65, y: 0.58, z: 0.65 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 0,
    powerOutputKw: 0,
    powerDrawKw: 12,
    heatGenKw: 0,
    heatDissipateKw: 480,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 0, railguns: 0, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 0,
    radarSignature: 0.14,
    combatValue: 150,
    archetype: 'utility_radiator',
    accentHex: 0xd97706,
    sockets: [
      { id: 'base_sq', label: 'Baseplate Socket', kind: 'square', localPos: { x: 0, y: -0.24, z: 0 }, normal: { x: 0, y: -1, z: 0 }, role: 'parent' },
    ],
    rcsVectors: [],
  },
  {
    id: 'u03_sensor_turret',
    code: 'U-03',
    name: 'EO/IR Tracking Sensor Turret',
    shortName: 'EO/IR Sensor',
    category: 'utility',
    mountKind: 'square',
    mountSocketId: 'base_sq',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_17__d24f8ddf.jpeg',
    description: 'Gimballed multi-spectral targeting turret boosting torpedo lock-on speed and incoming threat warning range.',
    dryMassKg: 380,
    halfExtents: { x: 0.45, y: 0.48, z: 0.45 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 0,
    powerOutputKw: 0,
    powerDrawKw: 38,
    heatGenKw: 18,
    heatDissipateKw: 15,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 0, railguns: 0, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 0,
    radarSignature: 0.1,
    combatValue: 180,
    archetype: 'utility_sensor',
    accentHex: 0x38bdf8,
    sockets: [
      { id: 'base_sq', label: 'Baseplate Socket', kind: 'square', localPos: { x: 0, y: -0.22, z: 0 }, normal: { x: 0, y: -1, z: 0 }, role: 'parent' },
    ],
    rcsVectors: [],
  },
  {
    id: 'u04_docking_ring',
    code: 'U-04',
    name: 'Flex Docking Collar Bellows',
    shortName: 'Docking Ring',
    category: 'utility',
    mountKind: 'square',
    mountSocketId: 'base_sq',
    blueprintImage: '/assets/aistudio/Gemini_Generated_Image_9__f7d7c046.jpeg',
    description: 'Pressurized universal bellows hatch for boarding tubes, orbital station transfer, and modular salvage resupply.',
    dryMassKg: 540,
    halfExtents: { x: 0.62, y: 0.48, z: 0.62 },
    mainThrustN: 0,
    overburnThrustN: 0,
    propellantKg: 0,
    powerOutputKw: 0,
    powerDrawKw: 8,
    heatGenKw: 0,
    heatDissipateKw: 20,
    rcsThrustN: 0,
    weaponSlots: { pdcTurrets: 0, railguns: 0, missileCells: 0, chaffDispensers: 0 },
    fireArcDeg: 0,
    radarSignature: 0.12,
    combatValue: 90,
    archetype: 'utility_docking',
    accentHex: 0xd97706,
    sockets: [
      { id: 'base_sq', label: 'Baseplate Socket', kind: 'square', localPos: { x: 0, y: -0.22, z: 0 }, normal: { x: 0, y: -1, z: 0 }, role: 'parent' },
    ],
    rcsVectors: [],
  },
];

export const SHIP_PART_MAP: Record<string, ShipPartDef> = Object.fromEntries(
  SHIP_PART_CATALOG.map((p) => [p.id, p])
);

export function getShipPart(partId: string): ShipPartDef | undefined {
  return SHIP_PART_MAP[partId];
}
