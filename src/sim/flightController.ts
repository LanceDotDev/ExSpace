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
  solveLocalGForce,
  updatePilotGStrain,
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
}

export const INITIAL_ORBITAL_GATES: Array<{ label: string; worldPosition: DoubleVector3; radiusMeters: number }> = [
  { label: 'Gate 01 · Approach', worldPosition: { x: 0, y: 0, z: -280 }, radiusMeters: 28 },
  { label: 'Gate 02 · Lateral Offset', worldPosition: { x: 95, y: 24, z: -680 }, radiusMeters: 28 },
  { label: 'Gate 03 · High Climb', worldPosition: { x: -70, y: 85, z: -1240 }, radiusMeters: 30 },
  { label: 'Gate 04 · Origin Boundary', worldPosition: { x: 40, y: -30, z: -2080 }, radiusMeters: 32 },
  { label: 'Gate 05 · Deep Burn', worldPosition: { x: -110, y: 40, z: -2720 }, radiusMeters: 32 },
  { label: 'Gate 06 · Terminal Beacon', worldPosition: { x: 0, y: 0, z: -3400 }, radiusMeters: 36 },
];

export function createInitialFlightState(
  config: CorvetteConfig = DEFAULT_CORVETTE_CONFIG
): FlightSimulationState {
  const propellantKg = config.propellantTank.maxPropellantKg;
  const massProps = calculateShipMassProperties(config, propellantKg);

  return {
    config,
    floatingOrigin: createFloatingOriginState({ x: 0, y: 0, z: 0 }),
    velocityWorld: { x: 0, y: 0, z: 0 },
    angularVelocityLocal: { x: 0, y: 0, z: 0 },
    orientation: { ...IDENTITY_QUAT },
    propellantKg,
    massProps,
    // Pure Newtonian spaceflight by default: momentum never stops or slows down unless player brakes or toggles Assist ON
    flightAssist: false,
    xrayMode: false,
    pilotG: {
      linearAccelMps2: { x: 0, y: 0, z: 0 },
      tangentialAccelMps2: { x: 0, y: 0, z: 0 },
      centripetalAccelMps2: { x: 0, y: 0, z: 0 },
      totalAccelMps2: { x: 0, y: 0, z: 0 },
      gVector: { x: 0, y: 0, z: 0 },
      gMagnitude: 0,
      peakG: 0,
      gStrain: 0,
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
    targets: createInitialTargets(),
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

/**
 * Advances one deterministic physics tick (FixedUpdate equivalent).
 * Enforces zero linearDamping / zero angularDamping; all Flight Assist damping
 * is computed explicitly via RCS counter-thrust & counter-torque.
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

  // 1. Compute desired thrust in ship-local space (Forward = -Z, Right = +X, Up = +Y)
  let mainForceZ = 0;
  let mainVisual = 0;
  let propellantBurnKg = 0;

  if (hasPropellant) {
    if (input.overburn || input.throttleForward > 0.05) {
      const cmd = input.overburn ? 1 : clamp(input.throttleForward, 0, 1);
      const thrustMag = input.overburn
        ? config.mainDrive.overburnThrustN
        : config.mainDrive.nominalThrustN * cmd;
      mainForceZ = -thrustMag; // Forward is -Z
      mainVisual = input.overburn ? 1.45 : cmd;
      const rate = input.overburn
        ? config.mainDrive.overburnRateKgPerSec
        : config.mainDrive.nominalBurnRateKgPerSec * cmd;
      propellantBurnKg += rate * dt;
    } else if (input.throttleForward < -0.05) {
      const cmd = clamp(-input.throttleForward, 0, 1);
      mainForceZ = config.rcs.translationThrustN * cmd; // Retro RCS fires forward-facing nozzles -> +Z force
      propellantBurnKg += config.rcs.burnRateKgPerSec * cmd * dt;
    }
  }

  // Lateral & vertical RCS translation
  const rcsMax = config.rcs.translationThrustN;
  let rcsForceX = hasPropellant ? clamp(input.strafeRight, -1, 1) * rcsMax : 0;
  let rcsForceY = hasPropellant ? clamp(input.strafeUp, -1, 1) * rcsMax : 0;
  let rcsForceZ = 0;

  // 2. Flight Assist counter-thrust / velocity brake (explicit RCS forces, zero hidden drag)
  const localVel = inverseRotateVec3ByQuat(state.velocityWorld, state.orientation);
  const mass = state.massProps.totalMassKg;

  if (hasPropellant && (state.flightAssist || input.brake)) {
    const assistGain = input.brake ? 3.2 : 1.8;

    // Damp lateral X velocity if player isn't strafing horizontally
    if (input.brake || Math.abs(input.strafeRight) < 0.05) {
      const desiredFx = clamp(-localVel.x * mass * assistGain, -rcsMax, rcsMax);
      rcsForceX += desiredFx;
    }
    // Damp vertical Y velocity if player isn't strafing vertically
    if (input.brake || Math.abs(input.strafeUp) < 0.05) {
      const desiredFy = clamp(-localVel.y * mass * assistGain, -rcsMax, rcsMax);
      rcsForceY += desiredFy;
    }
    // Damp longitudinal Z velocity only on explicit Brake OR Flight Assist with zero throttle
    if (input.brake || (state.flightAssist && !input.overburn && Math.abs(input.throttleForward) < 0.05)) {
      const maxRetro = input.brake ? config.mainDrive.nominalThrustN * 0.65 : rcsMax;
      const desiredFz = clamp(-localVel.z * mass * (input.brake ? 2.6 : 1.15), -maxRetro, maxRetro);
      rcsForceZ += desiredFz;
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

  // 3. Angular Torque: Manual Keys OR War Thunder Mouse-Aim Attitude Controller + Flight Assist damping
  const maxTorque = config.rcs.angularTorqueNm;
  let pitchInput = clamp(input.pitch, -1, 1);
  let yawInput = clamp(input.yaw, -1, 1);
  const manualRotOverride = Math.abs(pitchInput) >= 0.05 || Math.abs(yawInput) >= 0.05;
  const usingMouseAim = !manualRotOverride && Boolean(input.desiredForwardWorld);

  if (usingMouseAim && input.desiredForwardWorld) {
    const dirLocal = normalizeVec3(
      inverseRotateVec3ByQuat(input.desiredForwardWorld, state.orientation)
    );
    // Cross product of ship forward (0,0,-1) with dirLocal yields exact pitch (+X) and yaw (+Y) errors
    let errPitch = dirLocal.y;
    let errYaw = -dirLocal.x;
    if (dirLocal.z > 0) {
      // Target direction is >90 deg off nose: command crisp max-authority turn
      const planar = Math.hypot(errPitch, errYaw);
      if (planar > 1e-4) {
        errPitch /= planar;
        errYaw /= planar;
      } else {
        errYaw = 1;
      }
    }
    pitchInput = clamp(errPitch * 2.8 - state.angularVelocityLocal.x * 1.45, -1, 1);
    yawInput = clamp(errYaw * 2.8 - state.angularVelocityLocal.y * 1.45, -1, 1);
  }

  let torqueLocal: Vec3 = {
    x: hasPropellant ? pitchInput * maxTorque.x : 0,
    y: hasPropellant ? yawInput * maxTorque.y : 0,
    z: hasPropellant ? clamp(input.roll, -1, 1) * maxTorque.z : 0,
  };

  const inertia = state.massProps.inertiaTensorDiag;
  if (hasPropellant && (state.flightAssist || input.brake)) {
    const angGain = 4.6;
    if (!usingMouseAim && Math.abs(input.pitch) < 0.05) {
      torqueLocal.x += clamp(-state.angularVelocityLocal.x * inertia.x * angGain, -maxTorque.x, maxTorque.x);
    }
    if (!usingMouseAim && Math.abs(input.yaw) < 0.05) {
      torqueLocal.y += clamp(-state.angularVelocityLocal.y * inertia.y * angGain, -maxTorque.y, maxTorque.y);
    }
    if (Math.abs(input.roll) < 0.05) {
      torqueLocal.z += clamp(-state.angularVelocityLocal.z * inertia.z * angGain, -maxTorque.z, maxTorque.z);
    }
  }

  const torqueNorm =
    Math.abs(torqueLocal.x) / maxTorque.x +
    Math.abs(torqueLocal.y) / maxTorque.y +
    Math.abs(torqueLocal.z) / maxTorque.z;
  if (hasPropellant && torqueNorm > 0.02) {
    propellantBurnKg += config.rcs.burnRateKgPerSec * 0.35 * Math.min(1.5, torqueNorm) * dt;
  }

  // 4. Propellant burn m(t) and live CoM / Inertia update
  state.propellantKg = Math.max(0, state.propellantKg - propellantBurnKg);
  state.massProps = calculateShipMassProperties(config, state.propellantKg);

  // 5. Angular dynamics (alpha = I^-1 * torque)
  const angularAccelLocal: Vec3 = {
    x: torqueLocal.x / state.massProps.inertiaTensorDiag.x,
    y: torqueLocal.y / state.massProps.inertiaTensorDiag.y,
    z: torqueLocal.z / state.massProps.inertiaTensorDiag.z,
  };

  state.angularVelocityLocal = addVec3(state.angularVelocityLocal, scaleVec3(angularAccelLocal, dt));

  // Clamp deadband when Flight Assist stabilizes near zero so ship rests rock-steady
  if (state.flightAssist && Math.abs(input.pitch) < 0.05 && Math.abs(state.angularVelocityLocal.x) < 0.002) {
    state.angularVelocityLocal.x = 0;
  }
  if (state.flightAssist && Math.abs(input.yaw) < 0.05 && Math.abs(state.angularVelocityLocal.y) < 0.002) {
    state.angularVelocityLocal.y = 0;
  }
  if (state.flightAssist && Math.abs(input.roll) < 0.05 && Math.abs(state.angularVelocityLocal.z) < 0.002) {
    state.angularVelocityLocal.z = 0;
  }

  state.orientation = integrateQuatLocalOmega(state.orientation, state.angularVelocityLocal, dt);

  // 6. Linear dynamics in world frame
  const linearAccelLocal = scaleVec3(netForceLocal, 1 / state.massProps.totalMassKg);
  const linearAccelWorld = rotateVec3ByQuat(linearAccelLocal, state.orientation);
  state.velocityWorld = addVec3(state.velocityWorld, scaleVec3(linearAccelWorld, dt));

  if (state.flightAssist && !input.overburn && Math.abs(input.throttleForward) < 0.05 && Math.abs(input.strafeRight) < 0.05 && Math.abs(input.strafeUp) < 0.05) {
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

  // 7. Solve Pilot Seat local G-force vector
  const gSolved = solveLocalGForce({
    netThrustForceLocalN: netForceLocal,
    totalMassKg: state.massProps.totalMassKg,
    angularAccelLocalRadS2: angularAccelLocal,
    angularVelLocalRadS: state.angularVelocityLocal,
    moduleLocalPos: config.pilotSeat.localOffset,
    centerOfMassLocal: state.massProps.centerOfMassLocal,
  });

  const strainUpdate = updatePilotGStrain(
    state.pilotG.gStrain,
    gSolved.gMagnitude,
    config.pilotSeat.sustainedSafeG,
    config.pilotSeat.criticalG,
    config.pilotSeat.gLocThresholdG,
    dt
  );

  state.pilotG = {
    ...gSolved,
    peakG: Math.max(state.pilotG.peakG, gSolved.gMagnitude),
    gStrain: strainUpdate.gStrain,
    status: strainUpdate.status,
  };

  // 8. Thruster VFX intensity state
  const totalZ = netForceLocal.z;
  state.thrusterVisuals = {
    mainDriveIntensity: mainVisual,
    rcsForward: totalZ > 5000 ? clamp(totalZ / rcsMax, 0, 1) : 0,
    rcsAft: totalZ < -5000 && mainVisual < 0.05 ? clamp(-totalZ / rcsMax, 0, 1) : 0,
    rcsLeft: netForceLocal.x > 5000 ? clamp(netForceLocal.x / rcsMax, 0, 1) : 0,
    rcsRight: netForceLocal.x < -5000 ? clamp(-netForceLocal.x / rcsMax, 0, 1) : 0,
    rcsUp: netForceLocal.y < -5000 ? clamp(-netForceLocal.y / rcsMax, 0, 1) : 0,
    rcsDown: netForceLocal.y > 5000 ? clamp(netForceLocal.y / rcsMax, 0, 1) : 0,
    rcsPitch: clamp(torqueLocal.x / maxTorque.x, -1, 1),
    rcsYaw: clamp(torqueLocal.y / maxTorque.y, -1, 1),
    rcsRoll: clamp(torqueLocal.z / maxTorque.z, -1, 1),
    rcsAngularIntensity: clamp(torqueNorm * 0.65, 0, 1),
  };

  // 9. Swept-segment Orbital Gate check (prevents tunneling at hypervelocity)
  state.elapsedSeconds += dt;
  const currTruePos = getTrueOrbitalPosition(state.floatingOrigin);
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

  // 10. Advance PDS Turrets, Bow Railgun Cannons, VLS Rockets & Target Drones
  state.lastCombatEvent = stepCombatSimulation(
    currTruePos,
    state.velocityWorld,
    state.orientation,
    state.pilotG.gMagnitude,
    state.turret,
    state.targets,
    state.projectiles,
    Boolean(input.fireTurret),
    Boolean(input.fireCannons),
    Boolean(input.fireRockets),
    input.manualAimWorldPoint ?? null,
    state.elapsedSeconds,
    dt
  );

  // 11. Swept Collectible Pod Pickup Check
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

export function getActiveGate(state: FlightSimulationState): OrbitalGate | null {
  return state.gates.find((g) => !g.cleared) ?? null;
}

export function getGateDistanceMeters(state: FlightSimulationState, gate: OrbitalGate): number {
  const truePos = getTrueOrbitalPosition(state.floatingOrigin);
  return lengthVec3(subVec3(gate.worldPosition, truePos));
}

export function getProgradeDirectionWorld(state: FlightSimulationState): Vec3 | null {
  if (lengthVec3(state.velocityWorld) < 0.5) return null;
  return normalizeVec3(state.velocityWorld);
}
