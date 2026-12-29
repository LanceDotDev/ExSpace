import {
  DoubleVector3,
  IDENTITY_QUAT,
  Quat,
  Vec3,
  addVec3,
  clamp,
  integrateQuatLocalOmega,
  inverseRotateVec3ByQuat,
  lengthVec3,
  normalizeVec3,
  rotateVec3ByQuat,
  scaleVec3,
  segmentToPointDistSq,
  subVec3,
} from './mathTypes';
import {
  CorvetteConfig,
  DEFAULT_CORVETTE_CONFIG,
  MassInertiaSnapshot,
  calculateShipMassProperties,
} from './shipModules';
import {
  FloatingOriginState,
  checkAndApplyFloatingOrigin,
  createFloatingOriginState,
  getTrueOrbitalPosition,
} from './floatingOrigin';
import {
  LocalGForceReadout,
  STANDARD_GRAVITY_MPS2,
  solveLocalGForce,
  updatePilotBiometrics,
} from './gForceSolver';
import {
  CollectiblePod,
  CombatStepEvent,
  ProjectileBolt,
  TargetDrone,
  TurretState,
  createInitialCollectibles,
  createInitialProjectilePool,
  createInitialTargets,
  createInitialTurretState,
  stepCombatSimulation,
} from './combatSystem';
import {
  COLLISION_DAMAGE_PER_KNS,
  COLLISION_MIN_SPEED_MPS,
  COLLISION_RESTITUTION,
  EnemyMissileShip,
  Level2State,
  LevelId,
  PdcHardpointOverride,
  SHIP_COLLISION_RADIUS_M,
  createInitialLevel2State,
  createLevel1Obstacles,
  stepLevel2Simulation,
} from './level2System';

import {
  RotatingStationConfig,
  checkStationCollision,
  createLevel1TychoStation,
} from './stationHazard';
import {
  DamageModuleState,
  WARHEAD_SPECS,
  buildEnemyCorvetteDamageZones,
  computeSubsystemMultipliers,
  createShipBreakupChunks,
  resolveKineticImpact,
  worldRayToLocal,
} from './damageSystem';

export interface ShipWeaponMuzzleProfile {
  cannonMuzzlesLocal: Vec3[];
  torpedoMuzzlesLocal: Vec3[];
  pdcHardpointOverrides: PdcHardpointOverride[];
}

export interface FlightControlInput {
  /** -1 (aft retro) to +1 (main forward) */
  throttleForward: number;
  /** High-G main drive overburn (Shift) */
  overburn: boolean;
  /** -1 (port/left) to +1 (starboard/right) */
  strafeRight: number;
  /** -1 (ventral/down) to +1 (dorsal/up) */
  strafeUp: number;
  /** -1 (nose down) to +1 (nose up) */
  pitch: number;
  /** -1 (yaw right) to +1 (yaw left) */
  yaw: number;
  /** -1 (roll right) to +1 (roll left) */
  roll: number;
  /** Active velocity-nulling brake (B) */
  brake: boolean;
  /** Auto-align ship nose 180 deg to retrograde for Expanse Flip-and-Burn (N) */
  flipRetrograde?: boolean;
  /** Inject Crash-Couch "Juice" anti-G cocktail (J) */
  injectJuice?: boolean;
  /** Fire Dorsal & Ventral 40mm PDS turrets (LMB / F) */
  fireTurret?: boolean;
  /** Fire Twin Fixed Bow Railgun Cannons (RMB / G) */
  fireCannons?: boolean;
  /** Launch Guided Micro-Rocket Salvo from VLS cells (T) */
  fireRockets?: boolean;
  /** War Thunder-style Mouse Aim target forward direction in world space */
  desiredForwardWorld?: Vec3 | null;
  /** War Thunder-style Mouse Aim 3D convergence point for manual turret aiming */
  manualAimWorldPoint?: DoubleVector3 | null;
  /** Level 2: Launch Expanse smart torpedo from single bow submarine tube (T / MMB) */
  launchTorpedo?: boolean;
  /** Level 2: Cycle locked enemy target (Tab) */
  cycleTarget?: boolean;
  /** Level 2: Manual reload of 40mm PDC ammo drums (L) */
  reloadPdc?: boolean;
  /** Level 2: Toggle 40mm deployable PDC auto-defense system ON/OFF (1) */
  togglePdc?: boolean;
  /** Cycle torpedo warhead payload (2) */
  cycleWarhead?: boolean;
  /** Toggle PDC fire mode: rotary stream vs close-in shotgun burst (3) */
  togglePdcMode?: boolean;
}

export interface OrbitalGate {
  id: number;
  label: string;
  /** True 64-bit world position in orbital meters */
  worldPosition: DoubleVector3;
  radiusMeters: number;
  cleared: boolean;
}

export interface ActiveThrusterVisuals {
  mainDriveIntensity: number; // 0..1.5
  rcsForward: number;
  rcsAft: number;
  rcsLeft: number;
  rcsRight: number;
  rcsUp: number;
  rcsDown: number;
  rcsPitch: number; // -1 (nose down) .. +1 (nose up)
  rcsYaw: number; // -1 (yaw right) .. +1 (yaw left)
  rcsRoll: number; // -1 (roll right) .. +1 (roll left)
  rcsAngularIntensity: number;
}

export interface FlightSimulationState {
  config: CorvetteConfig;
  floatingOrigin: FloatingOriginState;
  velocityWorld: Vec3;
  angularVelocityLocal: Vec3;
  orientation: Quat;
  propellantKg: number;
  massProps: MassInertiaSnapshot;
  flightAssist: boolean;
  xrayMode: boolean;
  hullHeat01: number;
  thermalThrottled: boolean;
  /** 0..1 spool state for normal forward acceleration ramp (0.5 G -> 2.0 G over 4 s) */
  normalThrottleRamp01: number;
  justBlackedOut: boolean;
  justRecovered: boolean;
  pilotG: LocalGForceReadout;
  thrusterVisuals: ActiveThrusterVisuals;
  gates: OrbitalGate[];
  targets: TargetDrone[];
  collectibles: CollectiblePod[];
  collectiblesCollected: number;
  lastPickupLabel: string;
  lastPickupTimerSec: number;
  turret: TurretState;
  projectiles: ProjectileBolt[];
  lastCombatEvent: CombatStepEvent;
  elapsedSeconds: number;
  courseComplete: boolean;
  courseClearTimeSec: number | null;
  levelId: LevelId;
  /** Level 1 monumental rotating Tycho-class space station hazard (null in Level 2) */
  station: RotatingStationConfig | null;
  /** Unified ship weapons, hull integrity, 4 deployable PDCs, bow smart torpedo tube & alert state */
  level2: Level2State;
  /** Optional blueprint-derived ship-local weapon muzzle overrides */
  weaponMuzzles?: ShipWeaponMuzzleProfile;
}

export const INITIAL_ORBITAL_GATES: Array<{ label: string; worldPosition: DoubleVector3; radiusMeters: number }> = [
  { label: 'Gate 01 · Approach', worldPosition: { x: 0, y: 0, z: -280 }, radiusMeters: 28 },
  { label: 'Gate 02 · Lateral Offset', worldPosition: { x: 95, y: 24, z: -680 }, radiusMeters: 28 },
  { label: 'Gate 03 · High Climb', worldPosition: { x: -70, y: 85, z: -1240 }, radiusMeters: 30 },
  { label: 'Gate 04 · Origin Boundary', worldPosition: { x: 40, y: -30, z: -2080 }, radiusMeters: 32 },
  { label: 'Gate 05 · Deep Burn', worldPosition: { x: -110, y: 40, z: -2720 }, radiusMeters: 32 },
  { label: 'Gate 06 · Terminal Beacon', worldPosition: { x: 0, y: 0, z: -3400 }, radiusMeters: 36 },
];

function createDroneTargetEnemies(targets: TargetDrone[]): EnemyMissileShip[] {
  return targets.map((t) => ({
    id: t.id,
    name: t.name,
    worldPosition: { ...t.worldPosition },
    basePosition: { ...t.basePosition },
    velocityWorld: { ...t.velocityWorld },
    orientation: { ...IDENTITY_QUAT },
    orbitAxis: { x: 1, y: 0.35, z: 0.4 },
    orbitRadiusM: 0, // Driven by syncTargetDronesToUnifiedEnemies so Level 1 orbits remain exact
    orbitSpeedRadS: 0,
    orbitPhase: t.orbitPhase,
    radiusMeters: t.radiusMeters,
    hp: t.hp,
    maxHp: t.maxHp,
    destroyed: t.destroyed,
    koTimerSec: t.koTimerSec,
    hitFlashTimerSec: t.hitFlashTimerSec,
    aiState: 'empty',
    lockProgress01: 0,
    lockDurationSec: 99,
    solutionProgress01: 0,
    solutionDurationSec: 99,
    fireCooldownSec: 9999,
    fireIntervalSec: 9999,
    missilesRemaining: 0,
    maxMissiles: 0,
    coverObstacleId: null,
    damageZones: buildEnemyCorvetteDamageZones(t.maxHp / 150),
  }));
}

export function createInitialFlightState(
  config: CorvetteConfig = DEFAULT_CORVETTE_CONFIG,
  levelId: LevelId = 1,
  weaponMuzzles?: ShipWeaponMuzzleProfile,
  playerDamageZones?: DamageModuleState[]
): FlightSimulationState {
  const propellantKg = config.propellantTank.maxPropellantKg;
  const massProps = calculateShipMassProperties(config, propellantKg);
  const targets = createInitialTargets();
  const unifiedWeapons =
    levelId === 2
      ? createInitialLevel2State({ isCombatArena: true, playerDamageZones })
      : createInitialLevel2State({
          isCombatArena: false,
          obstacles: createLevel1Obstacles(),
          enemies: createDroneTargetEnemies(targets),
          playerDamageZones,
        });
  const station = levelId === 1 ? createLevel1TychoStation() : null;

  return {
    config,
    levelId,
    station,
    level2: unifiedWeapons,
    weaponMuzzles,
    floatingOrigin: createFloatingOriginState({ x: 0, y: 0, z: 0 }),
    velocityWorld: { x: 0, y: 0, z: 0 },
    angularVelocityLocal: { x: 0, y: 0, z: 0 },
    orientation: { ...IDENTITY_QUAT },
    propellantKg,
    massProps,
    // Pure Newtonian spaceflight by default: momentum never stops or slows down unless player brakes or toggles Assist ON
    flightAssist: false,
    xrayMode: false,
    hullHeat01: 0.08,
    thermalThrottled: false,
    normalThrottleRamp01: 0,
    justBlackedOut: false,
    justRecovered: false,
    pilotG: {
      linearAccelMps2: { x: 0, y: 0, z: 0 },
      tangentialAccelMps2: { x: 0, y: 0, z: 0 },
      centripetalAccelMps2: { x: 0, y: 0, z: 0 },
      totalAccelMps2: { x: 0, y: 0, z: 0 },
      gVector: { x: 0, y: 0, z: 0 },
      gMagnitude: 0,
      peakG: 0,
      gStrain: 0,
      consciousness: 1,
      unconscious: false,
      unconsciousTimerSec: 0,
      juiceRemainingSec: 0,
      juiceDosesLeft: 3,
      gLocCount: 0,
      status: 'nominal',
    },
    thrusterVisuals: {
      mainDriveIntensity: 0,
      rcsForward: 0,
      rcsAft: 0,
      rcsLeft: 0,
      rcsRight: 0,
      rcsUp: 0,
      rcsDown: 0,
      rcsPitch: 0,
      rcsYaw: 0,
      rcsRoll: 0,
      rcsAngularIntensity: 0,
    },
    gates: INITIAL_ORBITAL_GATES.map((g, idx) => ({
      id: idx + 1,
      label: g.label,
      worldPosition: { ...g.worldPosition },
      radiusMeters: g.radiusMeters,
      cleared: false,
    })),
    targets,
    collectibles: createInitialCollectibles(),
    collectiblesCollected: 0,
    lastPickupLabel: '',
    lastPickupTimerSec: 0,
    turret: createInitialTurretState(),
    projectiles: createInitialProjectilePool(),
    lastCombatEvent: {
      fired: false,
      firedCannon: false,
      firedRocket: false,
      hitPositionWorld: null,
      targetDestroyed: false,
      collectedPodName: null,
    },
    elapsedSeconds: 0,
    courseComplete: false,
    courseClearTimeSec: null,
  };
}

const UNCONSCIOUS_CUTOUT_INPUT: Readonly<FlightControlInput> = {
  throttleForward: 0,
  overburn: false,
  strafeRight: 0,
  strafeUp: 0,
  pitch: 0,
  yaw: 0,
  roll: 0,
  brake: false,
  flipRetrograde: false,
  injectJuice: false,
  fireTurret: false,
  fireCannons: false,
  fireRockets: false,
  desiredForwardWorld: null,
  manualAimWorldPoint: null,
  launchTorpedo: false,
  cycleTarget: false,
  reloadPdc: false,
  togglePdc: false,
  cycleWarhead: false,
  togglePdcMode: false,
};

const PILOT_SEAT_SAFE_FORCE_FACTOR = 0.72;
const UNCONSCIOUS_RCS_CAP_MULTIPLIER = 1.15;
const UNCONSCIOUS_TORQUE_DAMPING_SCALE = 0.55;
const RAILGUN_RECOIL_IMPULSE_NS = 92000;

/**
 * Advances one deterministic physics tick (`FixedUpdate` equivalent).
 * Enforces zero linear/angular damping; all Flight Assist damping is computed
 * explicitly via RCS counter-thrust and counter-torque.
 * When the pilot suffers G-LOC unconsciousness, the crash-couch dead-man cutout
 * zeroes manual input and engages capped Newtonian Assist until revival.
 */
export function stepFlightSimulation(
  state: FlightSimulationState,
  input: FlightControlInput,
  dt: number
): void {
  if (dt <= 0) return;

  const { config } = state;
  const hasPropellant = state.propellantKg > 0.01;
  const prevTruePos = getTrueOrbitalPosition(state.floatingOrigin);

  // Dead-man cutout when pilot is unconscious (G-LOC)
  const conscious = !state.pilotG.unconscious;
  const effectiveInput: FlightControlInput = conscious ? input : UNCONSCIOUS_CUTOUT_INPUT;

  // Thermal hysteresis guard: throttle overburn down to nominal if radiator heat saturates
  if (state.hullHeat01 >= 0.96) {
    state.thermalThrottled = true;
  } else if (state.hullHeat01 <= 0.78) {
    state.thermalThrottled = false;
  }
  const allowOverburn = Boolean(effectiveInput.overburn) && !state.thermalThrottled;

  // 1. Compute desired thrust in ship-local space (Forward = -Z, Right = +X, Up = +Y)
  // Main drive uses acceleration-governed thrust so G-targets remain consistent as propellant burns.
  const mass = state.massProps.totalMassKg;
  const { mainDrive } = config;
  let mainForceZ = 0;
  let mainVisual = 0;
  let propellantBurnKg = 0;

  const subsystems = computeSubsystemMultipliers(state.level2.playerDamageZones);
  const driveScale = subsystems.driveThrustScale;
  const rcsScale = subsystems.rcsThrustScale;

  if (hasPropellant && conscious) {
    if (allowOverburn) {
      const targetG = mainDrive.overburnG * driveScale;
      const thrustMag = targetG * STANDARD_GRAVITY_MPS2 * mass;
      mainForceZ = -thrustMag; // Forward is -Z
      mainVisual = 1.48 * driveScale;
      propellantBurnKg += mainDrive.overburnRateKgPerSec * dt;
      // Keep spool primed so releasing Shift into W stays at peak normal 2.0 G
      state.normalThrottleRamp01 = 1;
    } else if (effectiveInput.throttleForward > 0.05) {
      const cmd = clamp(effectiveInput.throttleForward, 0, 1);
      const rampSec = Math.max(0.1, mainDrive.nominalRampSeconds);
      const ramp = clamp(state.normalThrottleRamp01, 0, 1);
      const targetG =
        (mainDrive.nominalStartG + (mainDrive.nominalPeakG - mainDrive.nominalStartG) * ramp) * driveScale;
      const thrustMag = targetG * cmd * STANDARD_GRAVITY_MPS2 * mass;
      mainForceZ = -thrustMag; // Forward is -Z
      mainVisual = (0.38 + 0.62 * ramp) * cmd * driveScale;
      const gFraction = targetG / Math.max(0.1, mainDrive.nominalPeakG);
      propellantBurnKg += mainDrive.nominalBurnRateKgPerSec * gFraction * cmd * dt;
      state.normalThrottleRamp01 = clamp(ramp + dt / rampSec, 0, 1);
    } else if (effectiveInput.throttleForward < -0.05) {
      const cmd = clamp(-effectiveInput.throttleForward, 0, 1);
      mainForceZ = config.rcs.translationThrustN * cmd; // Retro RCS fires forward-facing nozzles -> +Z force
      propellantBurnKg += config.rcs.burnRateKgPerSec * cmd * dt;
      state.normalThrottleRamp01 = 0;
    } else {
      state.normalThrottleRamp01 = effectiveInput.brake
        ? 0
        : Math.max(0, state.normalThrottleRamp01 - dt / 0.6);
    }
  } else {
    state.normalThrottleRamp01 = 0;
  }

  // Lateral & vertical RCS translation (scaled by live RCS module health)
  const rcsMax = config.rcs.translationThrustN * rcsScale;
  let rcsForceX = hasPropellant ? clamp(effectiveInput.strafeRight, -1, 1) * rcsMax : 0;
  let rcsForceY = hasPropellant ? clamp(effectiveInput.strafeUp, -1, 1) * rcsMax : 0;
  let rcsForceZ = 0;

  // 2. Flight Assist counter-thrust / velocity brake (explicit RCS forces, zero hidden drag)
  const localVel = inverseRotateVec3ByQuat(state.velocityWorld, state.orientation);

  if (hasPropellant && (state.flightAssist || (conscious && effectiveInput.brake))) {
    const assistGain = conscious && effectiveInput.brake ? 3.8 : 2.6;

    // Damp lateral X velocity if player isn't strafing horizontally
    if ((conscious && effectiveInput.brake) || Math.abs(effectiveInput.strafeRight) < 0.05) {
      const desiredFx = clamp(-localVel.x * mass * assistGain, -rcsMax, rcsMax);
      rcsForceX += desiredFx;
    }
    // Damp vertical Y velocity if player isn't strafing vertically
    if ((conscious && effectiveInput.brake) || Math.abs(effectiveInput.strafeUp) < 0.05) {
      const desiredFy = clamp(-localVel.y * mass * assistGain, -rcsMax, rcsMax);
      rcsForceY += desiredFy;
    }
    // Damp longitudinal Z velocity only on explicit Brake OR Flight Assist with zero throttle
    if (
      (conscious && effectiveInput.brake) ||
      (state.flightAssist && !allowOverburn && Math.abs(effectiveInput.throttleForward) < 0.05)
    ) {
      const maxRetro =
        conscious && effectiveInput.brake
          ? Math.max(rcsMax, mainDrive.nominalThrustN * 0.72)
          : rcsMax;
      const desiredFz = clamp(
        -localVel.z * mass * (conscious && effectiveInput.brake ? 3.2 : 1.65),
        -maxRetro,
        maxRetro
      );
      rcsForceZ += desiredFz;
    }

    // While unconscious on dead-man Newtonian Assist, cap combined RCS deceleration below safe G-limits
    if (!conscious) {
      const safeMaxForceN = Math.min(
        rcsMax * UNCONSCIOUS_RCS_CAP_MULTIPLIER,
        config.pilotSeat.sustainedSafeG * PILOT_SEAT_SAFE_FORCE_FACTOR * mass * STANDARD_GRAVITY_MPS2
      );
      const assistMag = Math.sqrt(rcsForceX * rcsForceX + rcsForceY * rcsForceY + rcsForceZ * rcsForceZ);
      if (assistMag > safeMaxForceN && assistMag > 1e-4) {
        const scale = safeMaxForceN / assistMag;
        rcsForceX *= scale;
        rcsForceY *= scale;
        rcsForceZ *= scale;
      }
    }
  }

  const netForceLocal: Vec3 = {
    x: rcsForceX,
    y: rcsForceY,
    z: mainForceZ + rcsForceZ,
  };

  // RCS propellant burn for lateral/retro axes
  const rcsThrustMag = Math.hypot(rcsForceX, rcsForceY, rcsForceZ);
  if (hasPropellant && rcsThrustMag > 100) {
    propellantBurnKg += config.rcs.burnRateKgPerSec * clamp(rcsThrustMag / rcsMax, 0, 1.5) * dt;
  }

  // 3. Angular Torque: Manual Keys OR Flip-to-Retrograde OR War Thunder Mouse-Aim Attitude Controller
  const maxTorque = config.rcs.angularTorqueNm;
  let pitchInput = clamp(effectiveInput.pitch, -1, 1);
  let yawInput = clamp(effectiveInput.yaw, -1, 1);
  const manualRotOverride = Math.abs(pitchInput) >= 0.05 || Math.abs(yawInput) >= 0.05;

  let targetForwardWorld: Vec3 | null = effectiveInput.desiredForwardWorld ?? null;
  if (conscious && effectiveInput.flipRetrograde && !manualRotOverride) {
    const spd = lengthVec3(state.velocityWorld);
    if (spd > 1.5) {
      targetForwardWorld = scaleVec3(state.velocityWorld, -1 / spd);
    }
  }

  const usingAutoAttitude = !manualRotOverride && Boolean(targetForwardWorld);

  if (usingAutoAttitude && targetForwardWorld) {
    const dirLocal = normalizeVec3(
      inverseRotateVec3ByQuat(targetForwardWorld, state.orientation)
    );
    // Cross product of ship forward (0,0,-1) with dirLocal yields exact pitch (+X) and yaw (+Y) errors
    let errPitch = Math.atan2(dirLocal.y, Math.max(1e-4, -dirLocal.z));
    let errYaw = Math.atan2(-dirLocal.x, Math.max(1e-4, -dirLocal.z));
    const isBehind = dirLocal.z > 0.15;
    if (isBehind) {
      // Target direction is >90 deg off nose: command crisp full-authority Expanse flip-and-burn turn
      const planar = Math.hypot(dirLocal.y, -dirLocal.x);
      if (planar > 1e-4) {
        errPitch = (dirLocal.y / planar) * 1.9;
        errYaw = (-dirLocal.x / planar) * 1.9;
      } else {
        errPitch = 0;
        errYaw = 1.9;
      }
    }

    // Critically-damped inertia-matched angular rate controller: crisp slew, smooth settle, zero buzz/overshoot
    const inertiaNow = state.massProps.inertiaTensorDiag;
    const solveAxisCmd = (err: number, omega: number, axisInertia: number, axisMaxTorque: number) => {
      const absErr = Math.abs(err);
      if (absErr < 0.0012 && Math.abs(omega) < 0.008) return 0;
      const alphaMax = Math.max(0.2, axisMaxTorque / Math.max(1, axisInertia));
      // Parabolic braking envelope prevents overshoot when snapping onto cursor
      const maxSlewRadS = isBehind ? 4.2 : 3.2;
      const linearTaper = absErr < 0.04 ? absErr / 0.04 : 1;
      const desiredOmega = clamp(
        Math.sign(err) *
          Math.min(
            maxSlewRadS,
            Math.sqrt(2 * alphaMax * 0.42 * absErr),
            absErr * (3.2 + 2.4 * linearTaper)
          ),
        -maxSlewRadS,
        maxSlewRadS
      );
      const omegaErr = desiredOmega - omega;
      const desiredAlpha = omegaErr * 6.8;
      return clamp((desiredAlpha * axisInertia) / Math.max(1, axisMaxTorque), -1, 1);
    };

    pitchInput = solveAxisCmd(errPitch, state.angularVelocityLocal.x, inertiaNow.x, maxTorque.x);
    yawInput = solveAxisCmd(errYaw, state.angularVelocityLocal.y, inertiaNow.y, maxTorque.y);
  }

  let torqueLocal: Vec3 = {
    x: hasPropellant ? pitchInput * maxTorque.x * rcsScale : 0,
    y: hasPropellant ? (yawInput + subsystems.yawTorqueBias) * maxTorque.y * rcsScale : 0,
    z: hasPropellant ? (clamp(effectiveInput.roll, -1, 1) + subsystems.rollTorqueBias) * maxTorque.z * rcsScale : 0,
  };

  const inertia = state.massProps.inertiaTensorDiag;
  if (hasPropellant && (state.flightAssist || (conscious && effectiveInput.brake))) {
    const angGain = 6.8;
    const torqueScale = conscious ? 1.0 : UNCONSCIOUS_TORQUE_DAMPING_SCALE;
    if (!usingAutoAttitude && Math.abs(effectiveInput.pitch) < 0.05) {
      torqueLocal.x += clamp(
        -state.angularVelocityLocal.x * inertia.x * angGain,
        -maxTorque.x * torqueScale,
        maxTorque.x * torqueScale
      );
    }
    if (!usingAutoAttitude && Math.abs(effectiveInput.yaw) < 0.05) {
      torqueLocal.y += clamp(
        -state.angularVelocityLocal.y * inertia.y * angGain,
        -maxTorque.y * torqueScale,
        maxTorque.y * torqueScale
      );
    }
    if (Math.abs(effectiveInput.roll) < 0.05) {
      torqueLocal.z += clamp(
        -state.angularVelocityLocal.z * inertia.z * angGain,
        -maxTorque.z * torqueScale,
        maxTorque.z * torqueScale
      );
    }
  }

  const torqueNorm =
    Math.abs(torqueLocal.x) / maxTorque.x +
    Math.abs(torqueLocal.y) / maxTorque.y +
    Math.abs(torqueLocal.z) / maxTorque.z;
  if (hasPropellant && torqueNorm > 0.02) {
    propellantBurnKg += config.rcs.burnRateKgPerSec * 0.35 * Math.min(1.5, torqueNorm) * dt;
  }

  // 4. Propellant burn m(t) (plus venting cryo leak if fuel tanks damaged!) and live CoM / Inertia update
  if (subsystems.propellantLeakKgPerSec > 0 && hasPropellant) {
    propellantBurnKg += subsystems.propellantLeakKgPerSec * dt;
  }
  if (propellantBurnKg > 0 && state.propellantKg > 0) {
    state.propellantKg = Math.max(0, state.propellantKg - propellantBurnKg);
    state.massProps = calculateShipMassProperties(config, state.propellantKg);
  }

  // 5. Angular dynamics (alpha = I^-1 * torque)
  const angularAccelLocal: Vec3 = {
    x: torqueLocal.x / state.massProps.inertiaTensorDiag.x,
    y: torqueLocal.y / state.massProps.inertiaTensorDiag.y,
    z: torqueLocal.z / state.massProps.inertiaTensorDiag.z,
  };

  state.angularVelocityLocal = addVec3(state.angularVelocityLocal, scaleVec3(angularAccelLocal, dt));

  // Clamp deadband when Flight Assist stabilizes near zero so ship rests rock-steady
  if (
    state.flightAssist &&
    Math.abs(effectiveInput.pitch) < 0.05 &&
    Math.abs(state.angularVelocityLocal.x) < 0.0025
  ) {
    state.angularVelocityLocal.x = 0;
  }
  if (
    state.flightAssist &&
    Math.abs(effectiveInput.yaw) < 0.05 &&
    Math.abs(state.angularVelocityLocal.y) < 0.0025
  ) {
    state.angularVelocityLocal.y = 0;
  }
  if (
    state.flightAssist &&
    Math.abs(effectiveInput.roll) < 0.05 &&
    Math.abs(state.angularVelocityLocal.z) < 0.0025
  ) {
    state.angularVelocityLocal.z = 0;
  }

  state.orientation = integrateQuatLocalOmega(state.orientation, state.angularVelocityLocal, dt);

  // 6. Linear dynamics in world frame
  const linearAccelLocal = scaleVec3(netForceLocal, 1 / state.massProps.totalMassKg);
  const linearAccelWorld = rotateVec3ByQuat(linearAccelLocal, state.orientation);
  state.velocityWorld = addVec3(state.velocityWorld, scaleVec3(linearAccelWorld, dt));

  if (
    state.flightAssist &&
    !allowOverburn &&
    Math.abs(effectiveInput.throttleForward) < 0.05 &&
    Math.abs(effectiveInput.strafeRight) < 0.05 &&
    Math.abs(effectiveInput.strafeUp) < 0.05
  ) {
    if (lengthVec3(state.velocityWorld) < 0.05) {
      state.velocityWorld = { x: 0, y: 0, z: 0 };
    }
  }

  // Advance local position and check FloatingOrigin (> 2,000 m)
  state.floatingOrigin.localPosition = addVec3(
    state.floatingOrigin.localPosition,
    scaleVec3(state.velocityWorld, dt)
  );
  checkAndApplyFloatingOrigin(state.floatingOrigin);

  // 7. Solve Pilot Seat local G-force vector & G-LOC unconsciousness / Juice biometrics
  const gSolved = solveLocalGForce({
    netThrustForceLocalN: netForceLocal,
    totalMassKg: state.massProps.totalMassKg,
    angularAccelLocalRadS2: angularAccelLocal,
    angularVelLocalRadS: state.angularVelocityLocal,
    moduleLocalPos: config.pilotSeat.localOffset,
    centerOfMassLocal: state.massProps.centerOfMassLocal,
  });

  const bioUpdate = updatePilotBiometrics(
    {
      gStrain: state.pilotG.gStrain,
      unconscious: state.pilotG.unconscious,
      unconsciousTimerSec: state.pilotG.unconsciousTimerSec,
      juiceRemainingSec: state.pilotG.juiceRemainingSec,
      juiceDosesLeft: state.pilotG.juiceDosesLeft,
      gLocCount: state.pilotG.gLocCount,
    },
    gSolved.gMagnitude,
    config.pilotSeat.sustainedSafeG,
    config.pilotSeat.criticalG,
    config.pilotSeat.gLocThresholdG,
    Boolean(effectiveInput.injectJuice),
    dt
  );

  state.justBlackedOut = bioUpdate.justBlackedOut;
  state.justRecovered = bioUpdate.justRecovered;
  if (bioUpdate.justBlackedOut) {
    // Crash-couch dead-man switch engages Newtonian Flight Assist to stabilize spin and slow the ship safely
    state.flightAssist = true;
  }
  state.pilotG = {
    ...gSolved,
    peakG: Math.max(state.pilotG.peakG, gSolved.gMagnitude),
    gStrain: bioUpdate.gStrain,
    consciousness: bioUpdate.consciousness,
    unconscious: bioUpdate.unconscious,
    unconsciousTimerSec: bioUpdate.unconsciousTimerSec,
    juiceRemainingSec: bioUpdate.juiceRemainingSec,
    juiceDosesLeft: bioUpdate.juiceDosesLeft,
    gLocCount: bioUpdate.gLocCount,
    status: bioUpdate.status,
  };

  // 8. Thruster VFX intensity state (proportional threshold for crisp 5,000 N/nozzle RCS puffs)
  const totalZ = netForceLocal.z;
  const rcsVisThresh = Math.max(120, rcsMax * 0.02);
  state.thrusterVisuals = {
    mainDriveIntensity: mainVisual,
    rcsForward: totalZ > rcsVisThresh ? clamp(totalZ / rcsMax, 0, 1.25) : 0,
    rcsAft: totalZ < -rcsVisThresh && mainVisual < 0.05 ? clamp(-totalZ / rcsMax, 0, 1.25) : 0,
    rcsLeft: netForceLocal.x > rcsVisThresh ? clamp(netForceLocal.x / rcsMax, 0, 1.25) : 0,
    rcsRight: netForceLocal.x < -rcsVisThresh ? clamp(-netForceLocal.x / rcsMax, 0, 1.25) : 0,
    rcsUp: netForceLocal.y < -rcsVisThresh ? clamp(-netForceLocal.y / rcsMax, 0, 1.25) : 0,
    rcsDown: netForceLocal.y > rcsVisThresh ? clamp(netForceLocal.y / rcsMax, 0, 1.25) : 0,
    rcsPitch: clamp(torqueLocal.x / maxTorque.x, -1, 1),
    rcsYaw: clamp(torqueLocal.y / maxTorque.y, -1, 1),
    rcsRoll: clamp(torqueLocal.z / maxTorque.z, -1, 1),
    rcsAngularIntensity: clamp(torqueNorm * 0.85, 0, 1.25),
  };

  // 9. Unified Corvette Combat Simulation (4 deployable 40mm PDCs, bow smart torpedo tube,
  //    lock/firing solution, bow railgun recoil, obstacle collisions & hull integrity)
  state.elapsedSeconds += dt;
  const currTruePos = getTrueOrbitalPosition(state.floatingOrigin);

  // For non-arena levels (e.g. Level 1), orbit target drones and mirror them into the unified target list
  if (state.levelId === 1) {
    for (let i = 0; i < state.targets.length; i++) {
      const t = state.targets[i];
      const e = state.level2.enemies[i];
      if (!e) continue;
      if (!t.destroyed && t.orbitRadiusM > 0.1 && t.orbitSpeedRadS > 0) {
        const ang = t.orbitPhase + state.elapsedSeconds * t.orbitSpeedRadS;
        const w = t.orbitSpeedRadS;
        t.worldPosition.x = t.basePosition.x + Math.cos(ang) * t.orbitRadiusM;
        t.worldPosition.y = t.basePosition.y + Math.sin(ang * 0.7) * (t.orbitRadiusM * 0.35);
        t.worldPosition.z = t.basePosition.z + Math.sin(ang) * (t.orbitRadiusM * 0.4);
        t.velocityWorld.x = -Math.sin(ang) * t.orbitRadiusM * w;
        t.velocityWorld.y = Math.cos(ang * 0.7) * (t.orbitRadiusM * 0.35) * (0.7 * w);
        t.velocityWorld.z = Math.cos(ang) * (t.orbitRadiusM * 0.4) * w;
      }
      e.worldPosition.x = t.worldPosition.x;
      e.worldPosition.y = t.worldPosition.y;
      e.worldPosition.z = t.worldPosition.z;
      e.velocityWorld.x = t.velocityWorld.x;
      e.velocityWorld.y = t.velocityWorld.y;
      e.velocityWorld.z = t.velocityWorld.z;
      e.hp = t.hp;
      e.destroyed = t.destroyed;
      e.koTimerSec = t.koTimerSec;
      e.hitFlashTimerSec = t.hitFlashTimerSec;
    }
  }

  const l2Res = stepLevel2Simulation(state.level2, {
    shipPrevPos: prevTruePos,
    shipTruePos: currTruePos,
    shipVelWorld: state.velocityWorld,
    shipMassKg: state.massProps.totalMassKg,
    shipOrientation: state.orientation,
    gVectorLocal: state.pilotG.gVector,
    manualAimWorldPoint: effectiveInput.manualAimWorldPoint ?? null,
    fireManualPdc: Boolean(effectiveInput.fireTurret),
    launchTorpedo:
      !subsystems.torpedoDisabled && Boolean(effectiveInput.launchTorpedo || effectiveInput.fireRockets),
    cycleTarget: Boolean(effectiveInput.cycleTarget),
    reloadPdc: Boolean(effectiveInput.reloadPdc),
    togglePdc: Boolean(effectiveInput.togglePdc),
    cycleWarhead: Boolean(effectiveInput.cycleWarhead),
    togglePdcMode: Boolean(effectiveInput.togglePdcMode),
    elapsedSec: state.elapsedSeconds,
    dt,
    torpedoMuzzleOffsetsLocal: state.weaponMuzzles?.torpedoMuzzlesLocal,
    pdcHardpointOverrides: state.weaponMuzzles?.pdcHardpointOverrides,
  });

  if (
    l2Res.shipPosCorrection.x !== 0 ||
    l2Res.shipPosCorrection.y !== 0 ||
    l2Res.shipPosCorrection.z !== 0
  ) {
    state.floatingOrigin.localPosition.x += l2Res.shipPosCorrection.x;
    state.floatingOrigin.localPosition.y += l2Res.shipPosCorrection.y;
    state.floatingOrigin.localPosition.z += l2Res.shipPosCorrection.z;
    checkAndApplyFloatingOrigin(state.floatingOrigin);
  }
  state.velocityWorld.x = l2Res.shipVelWorld.x;
  state.velocityWorld.y = l2Res.shipVelWorld.y;
  state.velocityWorld.z = l2Res.shipVelWorld.z;

  // 9b. Rotating Tycho-class Space Station collision (exact rings, core & spinning radial spokes)
  if (state.station && !state.level2.playerDestroyed) {
    const shipTrueStation = getTrueOrbitalPosition(state.floatingOrigin);
    const stationHit = checkStationCollision(
      state.station,
      shipTrueStation,
      SHIP_COLLISION_RADIUS_M,
      state.elapsedSeconds
    );
    if (stationHit) {
      const push = stationHit.penetrationM + 0.65;
      state.floatingOrigin.localPosition.x += stationHit.normalWorld.x * push;
      state.floatingOrigin.localPosition.y += stationHit.normalWorld.y * push;
      state.floatingOrigin.localPosition.z += stationHit.normalWorld.z * push;
      checkAndApplyFloatingOrigin(state.floatingOrigin);

      const relVx = state.velocityWorld.x - stationHit.surfaceVelocityWorld.x;
      const relVy = state.velocityWorld.y - stationHit.surfaceVelocityWorld.y;
      const relVz = state.velocityWorld.z - stationHit.surfaceVelocityWorld.z;
      const relNormalSpeed =
        relVx * stationHit.normalWorld.x +
        relVy * stationHit.normalWorld.y +
        relVz * stationHit.normalWorld.z;

      if (relNormalSpeed < 0) {
        const closingSpeed = -relNormalSpeed;
        const reducedMassKg =
          (state.massProps.totalMassKg * state.station.massKg) /
          (state.massProps.totalMassKg + state.station.massKg);
        const impulseNs = reducedMassKg * (1 + COLLISION_RESTITUTION) * closingSpeed;
        const dvShip = impulseNs / Math.max(1, state.massProps.totalMassKg);

        state.velocityWorld.x += stationHit.normalWorld.x * dvShip;
        state.velocityWorld.y += stationHit.normalWorld.y * dvShip;
        state.velocityWorld.z += stationHit.normalWorld.z * dvShip;

        if (closingSpeed >= COLLISION_MIN_SPEED_MPS) {
          const momentumKns = impulseNs / 1000;
          const dmg = Math.max(8, Math.round(momentumKns * COLLISION_DAMAGE_PER_KNS * 100));
          state.level2.hullHp = Math.max(0, state.level2.hullHp - dmg);
          const localImpact = worldRayToLocal(
            stationHit.contactWorldPos,
            {
              x: -stationHit.normalWorld.x,
              y: -stationHit.normalWorld.y,
              z: -stationHit.normalWorld.z,
            },
            shipTrueStation,
            state.orientation
          );
          const sRes = resolveKineticImpact({
            zones: state.level2.playerDamageZones,
            entryOriginLocal: localImpact.originLocal,
            dirLocal: localImpact.dirLocal,
            warhead: {
              ...WARHEAD_SPECS.ap_penetrator,
              baseDamage: Math.max(40, dmg * 0.9),
              armorPenMm: 300,
              spallRayCount: 10,
              maxLayers: 2,
              fireChance: dmg > 90 ? 0.6 : 0.2,
            },
            targetKind: 'player',
            targetId: -1,
            targetName: 'Player Corvette',
            attackerName: stationHit.partLabel,
            weaponName: `Station Impact (${Math.round(closingSpeed)} m/s)`,
            targetWorldPos: shipTrueStation,
            targetOrientation: state.orientation,
            targetVelWorld: state.velocityWorld,
            timestampSec: state.elapsedSeconds,
            replayId: state.level2.nextReplayId++,
            rngSeed: state.level2.rngSeed++,
          });
          l2Res.event.newPlayerHitReplay = sRes.replay;
          l2Res.event.pendingDebrisChunks.push(...sRes.debrisChunks);
          state.level2.playerHitHistory = [sRes.replay, ...state.level2.playerHitHistory.slice(0, 5)];
          if (state.level2.hullHp <= 0) {
            state.level2.playerDestroyed = true;
            state.level2.playerDeathReplay = { ...sRes.replay, fatal: true };
            state.level2.playerDeathCause = `Destroyed by collision with ${stationHit.partLabel}`;
            l2Res.event.pendingDebrisChunks.push(
              ...createShipBreakupChunks(
                state.level2.playerDamageZones,
                shipTrueStation,
                state.orientation,
                state.velocityWorld,
                state.level2.rngSeed++
              )
            );
          }
          state.level2.collisionShakeTimerSec = 0.42;
          l2Res.event.playerCollision = true;
          l2Res.event.collisionMomentumNs += impulseNs;
          l2Res.event.collisionDamageHp += dmg;
          l2Res.event.explosionPositions.push({ ...stationHit.contactWorldPos });
          l2Res.event.pendingExplosions.push({
            worldPos: { ...stationHit.contactWorldPos },
            kind: 'hull_breach',
            radiusM: 18,
          });
          state.level2.lastEventLabel = `Impact ${stationHit.partLabel} · -${dmg} HP (${Math.round(closingSpeed)} m/s)`;
          state.level2.lastEventTimerSec = 2.2;
        }
      }
    }

    // Block active torpedoes & PDC tracers on solid station structure
    for (let i = 0; i < state.level2.torpedoes.length; i++) {
      const t = state.level2.torpedoes[i];
      if (!t.active) continue;
      if (checkStationCollision(state.station, t.worldPosition, t.radiusMeters, state.elapsedSeconds)) {
        t.active = false;
        l2Res.event.explosionPositions.push({ ...t.worldPosition });
      }
    }
    for (let i = 0; i < state.level2.tracers.length; i++) {
      const r = state.level2.tracers[i];
      if (!r.active) continue;
      if (checkStationCollision(state.station, r.worldPosition, 1.5, state.elapsedSeconds)) {
        r.active = false;
      }
    }
  }

  // Step Twin Bow Railgun Cannons (RMB/G) with authentic Newtonian recoil impulse
  const railEvt = stepCombatSimulation(
    getTrueOrbitalPosition(state.floatingOrigin),
    state.velocityWorld,
    state.orientation,
    state.pilotG.gMagnitude,
    state.turret,
    [],
    state.projectiles,
    false,
    Boolean(effectiveInput.fireCannons),
    false,
    effectiveInput.manualAimWorldPoint ?? null,
    state.elapsedSeconds,
    dt,
    state.weaponMuzzles?.cannonMuzzlesLocal
  );
  state.lastCombatEvent = {
    fired: l2Res.event.pdcShotsCount > 0,
    firedCannon: railEvt.firedCannon,
    firedRocket: l2Res.event.torpedoLaunched,
    hitPositionWorld: l2Res.event.explosionPositions[0] ?? railEvt.hitPositionWorld,
    targetDestroyed: l2Res.event.enemyDestroyed,
    collectedPodName: null,
  };

  if (railEvt.firedCannon) {
    const aftWorld = rotateVec3ByQuat({ x: 0, y: 0, z: 1 }, state.orientation);
    const recoilDeltaV = RAILGUN_RECOIL_IMPULSE_NS / Math.max(1000, state.massProps.totalMassKg);
    state.velocityWorld.x += aftWorld.x * recoilDeltaV;
    state.velocityWorld.y += aftWorld.y * recoilDeltaV;
    state.velocityWorld.z += aftWorld.z * recoilDeltaV;
  }

  // Check active railgun slugs against unified targets & destructible obstacles
  for (let i = 0; i < state.projectiles.length; i++) {
    const p = state.projectiles[i];
    if (!p.active || p.kind !== 'cannon') continue;
    let hit = false;
    for (let o = 0; o < state.level2.obstacles.length; o++) {
      const obs = state.level2.obstacles[o];
      if (obs.destroyed) continue;
      const r = obs.radiusMeters + 1.5;
      if (segmentToPointDistSq(p.prevWorldPosition, p.worldPosition, obs.worldPosition) <= r * r) {
        p.active = false;
        hit = true;
        if (obs.destructible) {
          obs.hp -= p.damage;
          if (obs.hp <= 0) {
            obs.destroyed = true;
            state.level2.hazardsDestroyed += 1;
            l2Res.event.hazardDestroyed = true;
            l2Res.event.explosionPositions.push({ ...obs.worldPosition });
          }
        }
        break;
      }
    }
    if (
      !hit &&
      state.station &&
      checkStationCollision(state.station, p.worldPosition, 1.8, state.elapsedSeconds)
    ) {
      p.active = false;
      hit = true;
      l2Res.event.explosionPositions.push({ ...p.worldPosition });
    }
    if (hit) continue;
    for (let eIdx = 0; eIdx < state.level2.enemies.length; eIdx++) {
      const enemy = state.level2.enemies[eIdx];
      if (enemy.destroyed) continue;
      const r = enemy.radiusMeters + 2.2;
      if (segmentToPointDistSq(p.prevWorldPosition, p.worldPosition, enemy.worldPosition) <= r * r) {
        p.active = false;
        const localRay = worldRayToLocal(
          p.prevWorldPosition,
          p.velocityWorld,
          enemy.worldPosition,
          enemy.orientation
        );
        const railRes = resolveKineticImpact({
          zones: enemy.damageZones,
          entryOriginLocal: localRay.originLocal,
          dirLocal: localRay.dirLocal,
          warhead: {
            ...WARHEAD_SPECS.tungsten_dart,
            baseDamage: p.damage,
            armorPenMm: 380,
            spallRayCount: 14,
            maxLayers: 4,
            fireChance: 0.42,
          },
          targetKind: 'enemy',
          targetId: enemy.id,
          targetName: enemy.name,
          attackerName: 'Player Corvette',
          weaponName: 'Bow Railgun Slug',
          targetWorldPos: enemy.worldPosition,
          targetOrientation: enemy.orientation,
          targetVelWorld: enemy.velocityWorld,
          timestampSec: state.elapsedSeconds,
          replayId: state.level2.nextReplayId++,
          rngSeed: state.level2.rngSeed++,
        });
        enemy.hp = Math.max(0, enemy.hp - p.damage);
        enemy.hitFlashTimerSec = 0.14;
        l2Res.event.enemyHit = true;
        l2Res.event.explosionPositions.push({ ...enemy.worldPosition });
        l2Res.event.pendingExplosions.push({
          worldPos: { ...p.worldPosition },
          kind: railRes.secondaryExplosionKind ?? 'ap_penetration',
          radiusM: 12,
        });
        l2Res.event.pendingDebrisChunks.push(...railRes.debrisChunks);
        state.level2.lastEnemyReplay = railRes.replay;
        l2Res.event.newEnemyReplay = railRes.replay;
        if (enemy.hp <= 0 || railRes.fatal) {
          enemy.hp = 0;
          enemy.destroyed = true;
          enemy.koTimerSec = 0.85;
          state.level2.enemiesDestroyed += 1;
          l2Res.event.enemyDestroyed = true;
          l2Res.event.slowMoTriggered = true;
          state.level2.slowMoTimerSec = Math.max(state.level2.slowMoTimerSec, 0.45);
          l2Res.event.pendingDebrisChunks.push(
            ...createShipBreakupChunks(
              enemy.damageZones,
              enemy.worldPosition,
              enemy.orientation,
              enemy.velocityWorld,
              state.level2.rngSeed++
            )
          );
          state.level2.lastEventLabel = `Destroyed ${enemy.name.split('·')[0].trim()} (${railRes.replay.causeLabel})`;
        } else {
          state.level2.lastEventLabel = `Rail · ${railRes.replay.causeLabel} (${enemy.hp} HP)`;
        }
        state.level2.lastEventTimerSec = 2.0;
        break;
      }
    }
  }

  // Mirror Level 1 target drone damage/destruction back from the unified solver
  if (state.levelId === 1) {
    for (let i = 0; i < state.targets.length; i++) {
      const t = state.targets[i];
      const e = state.level2.enemies[i];
      if (!e) continue;
      t.hp = e.hp;
      t.destroyed = e.destroyed;
      t.koTimerSec = e.koTimerSec;
      t.hitFlashTimerSec = e.hitFlashTimerSec;
    }
  }

  // 10. Hull Thermodynamics (Drive burn + Railgun/PDC discharge vs. Stern Thermal Louver cooling)
  let heatDelta = -0.058 * subsystems.coolingScale * dt;
  if (mainVisual > 1.05) heatDelta += 0.098 * dt;
  else if (mainVisual > 0.05) heatDelta += 0.032 * mainVisual * dt;
  if (railEvt.firedCannon) heatDelta += 0.065;
  if (l2Res.event.pdcShotsCount > 0) heatDelta += 0.0005 * l2Res.event.pdcShotsCount;
  state.hullHeat01 = clamp(state.hullHeat01 + heatDelta, 0.04, 1);

  if (state.levelId === 2) {
    if (state.level2.arenaComplete && !state.courseComplete) {
      state.courseComplete = true;
      state.courseClearTimeSec = state.level2.arenaClearTimeSec;
    }
    return;
  }

  // 11. Level 1 Orbital Course Gates & Salvage Pods (mission objectives only; ship & weapons are unified)
  let allCleared = true;
  for (const gate of state.gates) {
    if (!gate.cleared) {
      const distSq = segmentToPointDistSq(prevTruePos, currTruePos, gate.worldPosition);
      if (distSq <= gate.radiusMeters * gate.radiusMeters) {
        gate.cleared = true;
      } else {
        allCleared = false;
      }
    }
  }

  if (state.lastPickupTimerSec > 0) {
    state.lastPickupTimerSec = Math.max(0, state.lastPickupTimerSec - dt);
  }
  for (const pod of state.collectibles) {
    if (pod.pickupBurstTimerSec > 0) {
      pod.pickupBurstTimerSec = Math.max(0, pod.pickupBurstTimerSec - dt);
    }
    if (pod.collected) continue;
    const distSq = segmentToPointDistSq(prevTruePos, currTruePos, pod.worldPosition);
    const pickupRadius = pod.radiusMeters + 5;
    if (distSq <= pickupRadius * pickupRadius) {
      pod.collected = true;
      pod.pickupBurstTimerSec = 0.45;
      state.collectiblesCollected += 1;
      state.propellantKg = Math.min(
        config.propellantTank.maxPropellantKg,
        state.propellantKg + pod.propellantRewardKg
      );
      state.pilotG.juiceDosesLeft = Math.min(3, state.pilotG.juiceDosesLeft + 1);
      state.massProps = calculateShipMassProperties(config, state.propellantKg);
      state.lastPickupLabel = `Recovered ${pod.name} (+${pod.propellantRewardKg} kg)`;
      state.lastPickupTimerSec = 2.0;
      state.lastCombatEvent.collectedPodName = pod.name;
    }
  }

  if (allCleared && !state.courseComplete) {
    state.courseComplete = true;
    state.courseClearTimeSec = state.elapsedSeconds;
  }
}

/**
 * Returns the first uncleared orbital gate on the active flight course, or `null` once cleared.
 */
export function getActiveGate(state: FlightSimulationState): OrbitalGate | null {
  for (let i = 0; i < state.gates.length; i++) {
    if (!state.gates[i].cleared) return state.gates[i];
  }
  return null;
}

/**
 * Returns Euclidean distance in meters from the ship's true 64-bit orbital position to `gate`.
 */
export function getGateDistanceMeters(state: FlightSimulationState, gate: OrbitalGate): number {
  const truePos = getTrueOrbitalPosition(state.floatingOrigin);
  const dx = gate.worldPosition.x - truePos.x;
  const dy = gate.worldPosition.y - truePos.y;
  const dz = gate.worldPosition.z - truePos.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Returns the normalized world-space prograde direction vector, or `null` when nearly stationary.
 */
export function getProgradeDirectionWorld(state: FlightSimulationState): Vec3 | null {
  const speed = lengthVec3(state.velocityWorld);
  if (speed < 0.5) return null;
  const inv = 1 / speed;
  return {
    x: state.velocityWorld.x * inv,
    y: state.velocityWorld.y * inv,
    z: state.velocityWorld.z * inv,
  };
}
