import type { Vec3 } from './mathTypes';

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
  nominalStartG: number;
  nominalPeakG: number;
  nominalRampSeconds: number;
  overburnG: number;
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

export const RCS_THRUSTER_NEWTONS_PER_NOZZLE = 5_000;

export const EPSTEIN_DRIVE_SPEC = {
  ratedThrustN: 6_370_000,         // 6,370,000 N (6.37 MN)
  specificImpulseSec: 1_927_000,   // 1,927,000 seconds
  exhaustVelocityMps: 18_900_000,  // 18,900,000 m/s (~6.3% c exact; ~6.8% ref)
  exhaustVelocityPctC: 6.3,
  massFlowRateKgPerSec: 2.2,       // 2.2 kg/s rated injector flow
  thrustPowerTw: 60.2,             // 60.2 TW jet power
  totalPowerOutputTw: 96.8,        // 96.8 TW total reactor output
  fusionType: 'D-He3 (1:2)',       // Deuterium-Helium-3 1:2 mixture ratio
  minPulseRateHz: 10,              // >= 10 pulses/sec at idle/cruise
  maxPulseRateHz: 200,             // Hundreds of pulses/sec at high burn
  rociDryTwrRef: 2.6,
} as const;

/**
 * Default Level 1 Greybox Corvette configuration mirroring Unity ScriptableObject assets
 * under Assets/Data/Modules/.
 * Forward axis in Three.js ship-local frame is -Z, +Y is dorsal/up, +X is starboard/right.
 */
export const DEFAULT_CORVETTE_CONFIG: CorvetteConfig = {
  hull: {
    id: 'hull_corvette_mk1',
    displayName: 'Aegis Modular Light Corvette (BP-01)',
    hullDryMassKg: 24300,
    dimensionsMeters: { x: 6.4, y: 3.8, z: 18.4 },
    structuralGLimit: 14.0,
  },
  mainDrive: {
    id: 'drive_epstein_mk1',
    displayName: 'Stern Concentric Fusion Burner & 4 Strakes',
    dryMassKg: 5800,
    nominalThrustN: EPSTEIN_DRIVE_SPEC.ratedThrustN,
    overburnThrustN: EPSTEIN_DRIVE_SPEC.ratedThrustN,
    nominalStartG: 0.5,
    nominalPeakG: 2.0,
    nominalRampSeconds: 4.0,
    overburnG: 5.0,
    nominalBurnRateKgPerSec: 0.88, // Scales smoothly up to 2.2 kg/s rated peak at 5 G overburn
    overburnRateKgPerSec: EPSTEIN_DRIVE_SPEC.massFlowRateKgPerSec,
    localOffset: { x: 0, y: 0, z: 7.1 },
  },
  rcs: {
    id: 'rcs_cold_gas_quad',
    displayName: 'Bow Cheek, Outrigger & Stern Quad RCS Jets',
    dryMassKg: 2600,
    // 4 nozzles firing simultaneously per translation axis @ 5,000 N each
    translationThrustN: RCS_THRUSTER_NEWTONS_PER_NOZZLE * 4,
    angularTorqueNm: { x: 1850000, y: 1850000, z: 680000 },
    burnRateKgPerSec: 1.4,
  },
  propellantTank: {
    id: 'tank_deuterium_aft',
    displayName: 'Midship Aft Reaction Mass Tanks',
    dryMassKg: 1800,
    maxPropellantKg: 18000,
    localOffset: { x: 0, y: 0, z: 2.4 },
    halfExtents: { x: 1.45, y: 1.15, z: 1.65 },
  },
  pilotSeat: {
    id: 'seat_cic_nose',
    displayName: 'Armored Bow CIC Crash Couch',
    dryMassKg: 500,
    localOffset: { x: 0, y: 0.15, z: -6.4 },
    sustainedSafeG: 3.8,
    criticalG: 6.5,
    gLocThresholdG: 9.8,
  },
  modules: [
    {
      id: 'hull_spine',
      name: 'Octagonal Modular Spine & Hardpoint Grid',
      category: 'hull',
      dryMassKg: 24300,
      localOffset: { x: 0, y: 0, z: 0.2 },
      halfExtents: { x: 2.1, y: 1.8, z: 7.8 },
      combatValue: 1200,
      heatGeneration: 0,
      thermalCapacity: 3200,
      radarSignature: 1.0,
      isExplosiveAmmo: false,
      requiresExteriorMount: false,
    },
    {
      id: 'seat_cic_nose',
      name: 'Armored Bow Sensor Block & CIC Couch',
      category: 'crew',
      dryMassKg: 500,
      localOffset: { x: 0, y: 0.15, z: -6.4 },
      halfExtents: { x: 0.75, y: 0.75, z: 1.1 },
      combatValue: 350,
      heatGeneration: 10,
      thermalCapacity: 180,
      radarSignature: 0.08,
      isExplosiveAmmo: false,
      requiresExteriorMount: false,
    },
    {
      id: 'bow_railguns',
      name: 'Twin Fixed Bow Cannons (Railguns)',
      category: 'weapon',
      dryMassKg: 1100,
      localOffset: { x: 0, y: -0.22, z: -7.6 },
      halfExtents: { x: 0.85, y: 0.4, z: 1.4 },
      combatValue: 540,
      heatGeneration: 140,
      thermalCapacity: 380,
      radarSignature: 0.18,
      isExplosiveAmmo: false,
      requiresExteriorMount: true,
    },
    {
      id: 'rcs_cheek_pods',
      name: 'Bow Cheek Dual-Nozzle RCS Verniers',
      category: 'propulsion',
      dryMassKg: 700,
      localOffset: { x: 0, y: -0.02, z: -5.6 },
      halfExtents: { x: 1.65, y: 0.45, z: 0.8 },
      combatValue: 220,
      heatGeneration: 24,
      thermalCapacity: 240,
      radarSignature: 0.14,
      isExplosiveAmmo: false,
      requiresExteriorMount: true,
    },
    {
      id: 'pdc_dorsal_ventral',
      name: 'Dorsal & Ventral 40mm PDS Turrets',
      category: 'weapon',
      dryMassKg: 1450,
      localOffset: { x: 0, y: 0.0, z: -3.8 },
      halfExtents: { x: 0.8, y: 1.75, z: 0.95 },
      combatValue: 760,
      heatGeneration: 110,
      thermalCapacity: 460,
      radarSignature: 0.28,
      isExplosiveAmmo: true,
      requiresExteriorMount: true,
    },
    {
      id: 'bow_rockets_vls',
      name: 'Forward Cheek Micro-Rocket VLS Cells',
      category: 'weapon',
      dryMassKg: 850,
      localOffset: { x: 0, y: 0.55, z: -2.2 },
      halfExtents: { x: 1.55, y: 0.55, z: 1.05 },
      combatValue: 590,
      heatGeneration: 55,
      thermalCapacity: 340,
      radarSignature: 0.2,
      isExplosiveAmmo: true,
      requiresExteriorMount: true,
    },
    {
      id: 'ammo_magazine_fwd',
      name: 'Forward Bay PDS Magazine & Fire-Control',
      category: 'weapon',
      dryMassKg: 950,
      localOffset: { x: 0, y: 0.1, z: -0.8 },
      halfExtents: { x: 1.15, y: 0.95, z: 0.85 },
      combatValue: 260,
      heatGeneration: 18,
      thermalCapacity: 320,
      radarSignature: 0.1,
      isExplosiveAmmo: true,
      requiresExteriorMount: false,
    },
    {
      id: 'reactor_core',
      name: 'Midship Magnetic Fusion Reactor',
      category: 'reactor',
      dryMassKg: 6200,
      localOffset: { x: 0, y: -0.05, z: 0.8 },
      halfExtents: { x: 1.25, y: 1.15, z: 1.05 },
      combatValue: 950,
      heatGeneration: 320,
      thermalCapacity: 1450,
      radarSignature: 0.45,
      isExplosiveAmmo: false,
      requiresExteriorMount: false,
    },
    {
      id: 'tank_deuterium_aft',
      name: 'Midship Aft Reaction Mass Tanks',
      category: 'propellant',
      dryMassKg: 1800,
      localOffset: { x: 0, y: 0, z: 2.4 },
      halfExtents: { x: 1.45, y: 1.15, z: 1.65 },
      combatValue: 280,
      heatGeneration: 5,
      thermalCapacity: 800,
      radarSignature: 0.15,
      isExplosiveAmmo: true,
      requiresExteriorMount: false,
    },
    {
      id: 'rcs_outrigger_pods',
      name: 'Outrigger Dual Burners & Retro-Brake Thrusters',
      category: 'propulsion',
      dryMassKg: 2100,
      localOffset: { x: 0, y: 0, z: 3.9 },
      halfExtents: { x: 2.85, y: 0.95, z: 1.75 },
      combatValue: 480,
      heatGeneration: 95,
      thermalCapacity: 520,
      radarSignature: 0.34,
      isExplosiveAmmo: false,
      requiresExteriorMount: true,
    },
    {
      id: 'stern_vernier_rcs',
      name: 'Stern 4-Corner Diagonal Vernier & Thermal Louvers',
      category: 'propulsion',
      dryMassKg: 850,
      localOffset: { x: 0, y: 0, z: 5.4 },
      halfExtents: { x: 1.65, y: 1.45, z: 0.8 },
      combatValue: 290,
      heatGeneration: 75,
      thermalCapacity: 410,
      radarSignature: 0.26,
      isExplosiveAmmo: false,
      requiresExteriorMount: true,
    },
    {
      id: 'drive_epstein_mk1',
      name: 'Stern Concentric Fusion Bell & 4 Strake Radiators',
      category: 'propulsion',
      dryMassKg: 5800,
      localOffset: { x: 0, y: 0, z: 7.1 },
      halfExtents: { x: 1.45, y: 1.45, z: 1.55 },
      combatValue: 880,
      heatGeneration: 540,
      thermalCapacity: 1900,
      radarSignature: 1.4,
      isExplosiveAmmo: false,
      requiresExteriorMount: true,
    },
  ],
};

/**
 * Computes the minimum principal diagonal inertia `(Ixx, Iyy, Izz)` of a uniform
 * solid box of mass `massKg` and half-extents `halfExtents` around its own center.
 */
function calculateBoxInertiaDiagonal(massKg: number, halfExtents: Vec3): Vec3 {
  const wx = halfExtents.x * 2;
  const wy = halfExtents.y * 2;
  const wz = halfExtents.z * 2;
  const factor = massKg / 12;
  return {
    x: factor * (wy * wy + wz * wz),
    y: factor * (wx * wx + wz * wz),
    z: factor * (wx * wx + wy * wy),
  };
}

/**
 * Computes runtime total mass `m(t)`, Center of Mass (`CoM`), and diagonal inertia
 * tensor using the Parallel Axis Theorem relative to `CoM(t)`.
 * Uses two allocation-free scalar passes to avoid per-tick wrapper/vector garbage.
 * Mirrors Unity `ShipMassInertiaCalculator.cs`.
 */
export function calculateShipMassProperties(
  config: CorvetteConfig,
  propellantMassKg: number
): MassInertiaSnapshot {
  const clampedProp = Math.max(0, Math.min(config.propellantTank.maxPropellantKg, propellantMassKg));
  const tankId = config.propellantTank.id;
  const modules = config.modules;
  const count = modules.length;

  let dryMassKg = 0;
  let totalMassKg = 0;
  let weightedX = 0;
  let weightedY = 0;
  let weightedZ = 0;
  let totalCombatValue = 0;

  // Pass 1: Total mass, combat value, and mass-weighted position sum for CoM
  for (let i = 0; i < count; i++) {
    const mod = modules[i];
    const moduleMassKg = mod.id === tankId ? mod.dryMassKg + clampedProp : mod.dryMassKg;
    dryMassKg += mod.dryMassKg;
    totalMassKg += moduleMassKg;
    weightedX += mod.localOffset.x * moduleMassKg;
    weightedY += mod.localOffset.y * moduleMassKg;
    weightedZ += mod.localOffset.z * moduleMassKg;
    totalCombatValue += mod.combatValue;
  }

  const invMass = totalMassKg > 0 ? 1 / totalMassKg : 0;
  const comX = weightedX * invMass;
  const comY = weightedY * invMass;
  const comZ = weightedZ * invMass;

  // Pass 2: Sum each module's own box inertia + parallel-axis offset m * d_perp^2
  let ixx = 0;
  let iyy = 0;
  let izz = 0;

  for (let i = 0; i < count; i++) {
    const mod = modules[i];
    const moduleMassKg = mod.id === tankId ? mod.dryMassKg + clampedProp : mod.dryMassKg;
    const localI = calculateBoxInertiaDiagonal(moduleMassKg, mod.halfExtents);
    const dx = mod.localOffset.x - comX;
    const dy = mod.localOffset.y - comY;
    const dz = mod.localOffset.z - comZ;
    ixx += localI.x + moduleMassKg * (dy * dy + dz * dz);
    iyy += localI.y + moduleMassKg * (dx * dx + dz * dz);
    izz += localI.z + moduleMassKg * (dx * dx + dy * dy);
  }

  return {
    totalMassKg,
    dryMassKg,
    propellantMassKg: clampedProp,
    centerOfMassLocal: { x: comX, y: comY, z: comZ },
    inertiaTensorDiag: {
      x: Math.max(1000, ixx),
      y: Math.max(1000, iyy),
      z: Math.max(1000, izz),
    },
    totalCombatValue,
  };
}
