import { Vec3, scaleVec3, addVec3, subVec3 } from './mathTypes';

export interface ModuleMassElement {
  id: string;
  name: string;
  category: 'hull' | 'propulsion' | 'reactor' | 'propellant' | 'crew' | 'weapon';
  dryMassKg: number;
  localOffset: Vec3;
  halfExtents: Vec3; // meters (used for box inertia approximation)
  combatValue: number;
  // Future-proofing placeholders for Levels 2–6 (thermodynamics, sensors, ammo racking, drydock)
  heatGeneration?: number;
  thermalCapacity?: number;
  radarSignature?: number;
  isExplosiveAmmo?: boolean;
  requiresExteriorMount?: boolean;
}

export interface ShipHullData {
  id: string;
  displayName: string;
  hullDryMassKg: number;
  dimensionsMeters: Vec3;
  structuralGLimit: number;
}

export interface MainDriveData {
  id: string;
  displayName: string;
  dryMassKg: number;
  nominalThrustN: number;
  overburnThrustN: number;
  nominalBurnRateKgPerSec: number;
  overburnRateKgPerSec: number;
  localOffset: Vec3;
}

export interface RcsSystemData {
  id: string;
  displayName: string;
  dryMassKg: number;
  translationThrustN: number;
  angularTorqueNm: Vec3; // pitch (X), yaw (Y), roll (Z)
  burnRateKgPerSec: number;
}

export interface PropellantTankData {
  id: string;
  displayName: string;
  dryMassKg: number;
  maxPropellantKg: number;
  localOffset: Vec3;
  halfExtents: Vec3;
}

export interface PilotSeatData {
  id: string;
  displayName: string;
  dryMassKg: number;
  localOffset: Vec3;
  sustainedSafeG: number;
  criticalG: number;
  gLocThresholdG: number;
}

export interface CorvetteConfig {
  hull: ShipHullData;
  mainDrive: MainDriveData;
  rcs: RcsSystemData;
  propellantTank: PropellantTankData;
  pilotSeat: PilotSeatData;
  modules: ModuleMassElement[];
}

export interface MassInertiaSnapshot {
  totalMassKg: number;
  dryMassKg: number;
  propellantMassKg: number;
  centerOfMassLocal: Vec3;
  inertiaTensorDiag: Vec3; // (Ixx, Iyy, Izz) in kg*m^2 about CoM
  totalCombatValue: number;
}

/**
 * Default Level 1 Greybox Corvette configuration mirroring Unity ScriptableObject assets
 * under Assets/Data/Modules/.
 * Forward axis in Three.js ship-local frame is -Z, +Y is dorsal/up, +X is starboard/right.
 */
export const DEFAULT_CORVETTE_CONFIG: CorvetteConfig = {
  hull: {
    id: 'hull_corvette_mk1',
    displayName: 'MCRN-Class Light Corvette Frame',
    hullDryMassKg: 28000,
    dimensionsMeters: { x: 4.2, y: 3.4, z: 16.5 },
    structuralGLimit: 14.0,
  },
  mainDrive: {
    id: 'drive_epstein_mk1',
    displayName: 'Fusion Torch Main Drive',
    dryMassKg: 6200,
    nominalThrustN: 1650000,
    overburnThrustN: 4200000,
    nominalBurnRateKgPerSec: 18,
    overburnRateKgPerSec: 46,
    localOffset: { x: 0, y: 0, z: 7.4 },
  },
  rcs: {
    id: 'rcs_cold_gas_quad',
    displayName: '6-Axis High-Impulse RCS Array',
    dryMassKg: 1400,
    translationThrustN: 420000,
    angularTorqueNm: { x: 240000, y: 240000, z: 195000 },
    burnRateKgPerSec: 4.5,
  },
  propellantTank: {
    id: 'tank_deuterium_aft',
    displayName: 'Aft Reaction Mass Tanks',
    dryMassKg: 1800,
    maxPropellantKg: 18000,
    localOffset: { x: 0, y: 0, z: 2.8 },
    halfExtents: { x: 1.4, y: 1.1, z: 2.2 },
  },
  pilotSeat: {
    id: 'seat_cic_nose',
    displayName: 'Nose CIC Crash Couch',
    dryMassKg: 450,
    localOffset: { x: 0, y: 0.35, z: -6.8 },
    sustainedSafeG: 4.5,
    criticalG: 7.5,
    gLocThresholdG: 10.5,
  },
  modules: [
    {
      id: 'hull_spine',
      name: 'Armored Structural Spine',
      category: 'hull',
      dryMassKg: 28000,
      localOffset: { x: 0, y: 0, z: 0 },
      halfExtents: { x: 2.1, y: 1.7, z: 8.25 },
      combatValue: 1200,
      heatGeneration: 0,
      thermalCapacity: 3200,
      radarSignature: 1.0,
      isExplosiveAmmo: false,
      requiresExteriorMount: false,
    },
    {
      id: 'seat_cic_nose',
      name: 'Pilot Crash Couch (CIC)',
      category: 'crew',
      dryMassKg: 450,
      localOffset: { x: 0, y: 0.35, z: -6.8 },
      halfExtents: { x: 0.7, y: 0.8, z: 0.9 },
      combatValue: 350,
      heatGeneration: 8,
      thermalCapacity: 150,
      radarSignature: 0.05,
      isExplosiveAmmo: false,
      requiresExteriorMount: false,
    },
    {
      id: 'pdc_dorsal',
      name: 'Dorsal 40mm PDC Turret',
      category: 'weapon',
      dryMassKg: 1150,
      localOffset: { x: 0, y: 1.75, z: -2.4 },
      halfExtents: { x: 0.75, y: 0.55, z: 0.95 },
      combatValue: 620,
      heatGeneration: 95,
      thermalCapacity: 420,
      radarSignature: 0.25,
      isExplosiveAmmo: true,
      requiresExteriorMount: true,
    },
    {
      id: 'reactor_core',
      name: 'Magnetic Fusion Reactor',
      category: 'reactor',
      dryMassKg: 6500,
      localOffset: { x: 0, y: -0.1, z: 0.4 },
      halfExtents: { x: 1.25, y: 1.1, z: 1.45 },
      combatValue: 950,
      heatGeneration: 320,
      thermalCapacity: 1400,
      radarSignature: 0.45,
      isExplosiveAmmo: false,
      requiresExteriorMount: false,
    },
    {
      id: 'tank_deuterium_aft',
      name: 'Reaction Mass Tank Array',
      category: 'propellant',
      dryMassKg: 1800,
      localOffset: { x: 0, y: 0, z: 2.8 },
      halfExtents: { x: 1.4, y: 1.1, z: 2.2 },
      combatValue: 280,
      heatGeneration: 5,
      thermalCapacity: 800,
      radarSignature: 0.15,
      isExplosiveAmmo: true,
      requiresExteriorMount: false,
    },
    {
      id: 'rcs_manifolds',
      name: '6-Axis RCS Thruster Pods',
      category: 'propulsion',
      dryMassKg: 1400,
      localOffset: { x: 0, y: 0, z: -1.1 },
      halfExtents: { x: 2.0, y: 1.2, z: 4.5 },
      combatValue: 410,
      heatGeneration: 45,
      thermalCapacity: 300,
      radarSignature: 0.2,
      isExplosiveAmmo: false,
      requiresExteriorMount: true,
    },
    {
      id: 'drive_epstein_mk1',
      name: 'Main Fusion Drive Bell',
      category: 'propulsion',
      dryMassKg: 6200,
      localOffset: { x: 0, y: 0, z: 7.4 },
      halfExtents: { x: 1.2, y: 1.2, z: 1.5 },
      combatValue: 880,
      heatGeneration: 540,
      thermalCapacity: 1800,
      radarSignature: 1.4,
      isExplosiveAmmo: false,
      requiresExteriorMount: true,
    },
  ],
};

function boxInertiaDiag(massKg: number, halfExtents: Vec3): Vec3 {
  const wx = halfExtents.x * 2;
  const wy = halfExtents.y * 2;
  const wz = halfExtents.z * 2;
  const k = massKg / 12;
  return {
    x: k * (wy * wy + wz * wz),
    y: k * (wx * wx + wz * wz),
    z: k * (wx * wx + wy * wy),
  };
}

/**
 * Computes runtime total mass m(t), Center of Mass (CoM), and diagonal inertia tensor
 * using the Parallel Axis Theorem relative to CoM(t).
 * Mirrors Unity ShipMassInertiaCalculator.cs.
 */
export function calculateShipMassProperties(
  config: CorvetteConfig,
  propellantMassKg: number
): MassInertiaSnapshot {
  const clampedProp = Math.max(0, Math.min(config.propellantTank.maxPropellantKg, propellantMassKg));
  let dryMassKg = 0;
  let totalMassKg = 0;
  let weightedPos: Vec3 = { x: 0, y: 0, z: 0 };
  let totalCombatValue = 0;

  const elements = config.modules.map((mod) => {
    const extraProp = mod.id === config.propellantTank.id ? clampedProp : 0;
    const m = mod.dryMassKg + extraProp;
    dryMassKg += mod.dryMassKg;
    totalMassKg += m;
    weightedPos = addVec3(weightedPos, scaleVec3(mod.localOffset, m));
    totalCombatValue += mod.combatValue;
    return { mod, m };
  });

  const com = totalMassKg > 0 ? scaleVec3(weightedPos, 1 / totalMassKg) : { x: 0, y: 0, z: 0 };

  let ixx = 0;
  let iyy = 0;
  let izz = 0;

  for (const { mod, m } of elements) {
    const localI = boxInertiaDiag(m, mod.halfExtents);
    const d = subVec3(mod.localOffset, com);
    // Parallel axis theorem: I_about_com = I_local + m * (d_perp^2)
    ixx += localI.x + m * (d.y * d.y + d.z * d.z);
    iyy += localI.y + m * (d.x * d.x + d.z * d.z);
    izz += localI.z + m * (d.x * d.x + d.y * d.y);
  }

  return {
    totalMassKg,
    dryMassKg,
    propellantMassKg: clampedProp,
    centerOfMassLocal: com,
    inertiaTensorDiag: {
      x: Math.max(1000, ixx),
      y: Math.max(1000, iyy),
      z: Math.max(1000, izz),
    },
    totalCombatValue,
  };
}
