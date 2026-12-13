import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CORVETTE_CONFIG,
  calculateShipMassProperties,
} from './shipModules';
import {
  checkAndApplyFloatingOrigin,
  createFloatingOriginState,
  getTrueOrbitalPosition,
} from './floatingOrigin';
import { STANDARD_GRAVITY_MPS2, solveLocalGForce } from './gForceSolver';
import {
  createInitialFlightState,
  stepFlightSimulation,
  type FlightControlInput,
} from './flightController';
import {
  TURRET_MUZZLE_SPEED_MPS,
  solveBallisticLeadPoint,
} from './combatSystem';
import {
  computeRadarBlips,
  projectDirectionEdgeClamped,
} from './hudProjection';
import { IDENTITY_QUAT } from './mathTypes';

const IDLE_INPUT: FlightControlInput = {
  throttleForward: 0,
  overburn: false,
  strafeRight: 0,
  strafeUp: 0,
  pitch: 0,
  yaw: 0,
  roll: 0,
  brake: false,
};

test('calculateShipMassProperties shifts CoM forward as aft propellant burns', () => {
  const full = calculateShipMassProperties(DEFAULT_CORVETTE_CONFIG, 18000);
  const empty = calculateShipMassProperties(DEFAULT_CORVETTE_CONFIG, 0);

  assert.equal(full.totalMassKg - empty.totalMassKg, 18000);
  assert.ok(empty.centerOfMassLocal.z < full.centerOfMassLocal.z);
  assert.ok(empty.inertiaTensorDiag.x < full.inertiaTensorDiag.x);
});

test('solveLocalGForce captures linear, tangential (alpha x r), and centripetal (omega x (omega x r)) G', () => {
  const seatOffset = { x: 0, y: 0, z: -7 };
  const com = { x: 0, y: 0, z: 0 };

  const linearOnly = solveLocalGForce({
    netThrustForceLocalN: { x: 0, y: 0, z: -100000 },
    totalMassKg: 10000,
    angularAccelLocalRadS2: { x: 0, y: 0, z: 0 },
    angularVelLocalRadS: { x: 0, y: 0, z: 0 },
    moduleLocalPos: seatOffset,
    centerOfMassLocal: com,
  });
  assert.ok(Math.abs(linearOnly.gVector.z - -10 / STANDARD_GRAVITY_MPS2) < 1e-6);

  const tangentialOnly = solveLocalGForce({
    netThrustForceLocalN: { x: 0, y: 0, z: 0 },
    totalMassKg: 10000,
    angularAccelLocalRadS2: { x: 2, y: 0, z: 0 },
    angularVelLocalRadS: { x: 0, y: 0, z: 0 },
    moduleLocalPos: seatOffset,
    centerOfMassLocal: com,
  });
  assert.ok(Math.abs(tangentialOnly.tangentialAccelMps2.y - 14) < 1e-6);

  const centripetalOnly = solveLocalGForce({
    netThrustForceLocalN: { x: 0, y: 0, z: 0 },
    totalMassKg: 10000,
    angularAccelLocalRadS2: { x: 0, y: 0, z: 0 },
    angularVelLocalRadS: { x: 0, y: 2, z: 0 },
    moduleLocalPos: seatOffset,
    centerOfMassLocal: com,
  });
  assert.ok(Math.abs(centripetalOnly.centripetalAccelMps2.z - 28) < 1e-6);
});

test('FloatingOrigin triggers only past 2,000m and preserves 64-bit true world coordinates', () => {
  const origin = createFloatingOriginState({ x: 0, y: 0, z: -1999 });
  assert.equal(checkAndApplyFloatingOrigin(origin, 2000), false);
  assert.equal(origin.shiftCount, 0);

  origin.localPosition.z = -2050;
  assert.equal(checkAndApplyFloatingOrigin(origin, 2000), true);
  assert.equal(origin.shiftCount, 1);
  assert.deepEqual(origin.localPosition, { x: 0, y: 0, z: 0 });
  assert.deepEqual(getTrueOrbitalPosition(origin), { x: 0, y: 0, z: -2050 });
});

test('Default flight state preserves pure Newtonian momentum with zero slowdown after thrust', () => {
  const state = createInitialFlightState();
  assert.equal(state.flightAssist, false);

  for (let i = 0; i < 60; i++) {
    stepFlightSimulation(state, { ...IDLE_INPUT, throttleForward: 1 }, 1 / 60);
  }
  const speedAfterBurn = Math.hypot(
    state.velocityWorld.x,
    state.velocityWorld.y,
    state.velocityWorld.z
  );
  assert.ok(speedAfterBurn > 20);

  const propBeforeCoast = state.propellantKg;
  for (let i = 0; i < 180; i++) {
    stepFlightSimulation(state, IDLE_INPUT, 1 / 60);
  }
  const speedAfterCoast = Math.hypot(
    state.velocityWorld.x,
    state.velocityWorld.y,
    state.velocityWorld.z
  );
  assert.ok(Math.abs(speedAfterCoast - speedAfterBurn) < 1e-5);
  assert.equal(state.propellantKg, propBeforeCoast);
});

test('Flight Assist ON damps drift velocity toward zero when controls are released', () => {
  const state = createInitialFlightState();
  state.flightAssist = true;
  state.velocityWorld = { x: 18, y: -10, z: -25 };

  for (let i = 0; i < 360; i++) {
    stepFlightSimulation(state, IDLE_INPUT, 1 / 60);
  }
  const residualSpeed = Math.hypot(
    state.velocityWorld.x,
    state.velocityWorld.y,
    state.velocityWorld.z
  );
  assert.ok(residualSpeed < 0.25);
});

test('Default automated AI tracking leads moving enemy on manual trigger, and manual cursor mode requires leading', () => {
  // 1. Default mode (manualAimWorldPoint = null): automated AI tracks & leads moving target, fires ONLY when trigger pulled
  const stateAiHoldFire = createInitialFlightState();
  for (let k = 1; k < stateAiHoldFire.targets.length; k++) {
    stateAiHoldFire.targets[k].destroyed = true;
  }
  const targetHold = stateAiHoldFire.targets[0];
  targetHold.basePosition = { x: 0, y: 1.75, z: -320 };
  targetHold.orbitRadiusM = 48;
  targetHold.orbitSpeedRadS = 0.72;
  targetHold.orbitPhase = 0;
  for (let i = 0; i < 60; i++) {
    stepFlightSimulation(stateAiHoldFire, { ...IDLE_INPUT, fireTurret: false }, 1 / 60);
  }
  assert.equal(stateAiHoldFire.turret.mode, 'ai-track');
  assert.equal(stateAiHoldFire.turret.shotsFired, 0);

  // Now pull trigger in AI tracking mode: AI lead destroys moving patrol drone!
  const stateAiFire = createInitialFlightState();
  for (let k = 1; k < stateAiFire.targets.length; k++) {
    stateAiFire.targets[k].destroyed = true;
  }
  const targetAi = stateAiFire.targets[0];
  targetAi.basePosition = { x: 0, y: 1.75, z: -320 };
  targetAi.orbitRadiusM = 48;
  targetAi.orbitSpeedRadS = 0.72;
  targetAi.orbitPhase = 0;
  targetAi.hp = 70;
  for (let i = 0; i < 120; i++) {
    stepFlightSimulation(
      stateAiFire,
      { ...IDLE_INPUT, fireTurret: i >= 12 && i < 42 },
      1 / 60
    );
  }
  assert.ok(stateAiFire.turret.hitsScored >= 2);
  assert.equal(targetAi.destroyed, true);

  // 2. Manual cursor override (holding C): aiming directly at current hull position misses a fast target
  const stateMiss = createInitialFlightState();
  const targetMiss = stateMiss.targets[0];
  targetMiss.basePosition = { x: 0, y: 1.75, z: -800 };
  targetMiss.worldPosition = { x: 0, y: 1.75, z: -800 };
  targetMiss.orbitRadiusM = 0;
  targetMiss.hp = 100;

  for (let i = 0; i < 120; i++) {
    targetMiss.worldPosition.x += 120 / 60;
    targetMiss.velocityWorld = { x: 120, y: 0, z: 0 };
    stepFlightSimulation(
      stateMiss,
      {
        ...IDLE_INPUT,
        fireTurret: i < 25,
        manualAimWorldPoint: { ...targetMiss.worldPosition }, // Unled direct hull aim
      },
      1 / 60
    );
  }
  assert.equal(stateMiss.turret.mode, 'manual-cursor');
  assert.equal(stateMiss.turret.hitsScored, 0);

  // Manual cursor override aimed at ballistic lead point intercepts and destroys the moving target
  const stateHit = createInitialFlightState();
  const targetHit = stateHit.targets[0];
  targetHit.basePosition = { x: 0, y: 1.75, z: -800 };
  targetHit.worldPosition = { x: 0, y: 1.75, z: -800 };
  targetHit.orbitRadiusM = 0;
  targetHit.hp = 70;

  for (let i = 0; i < 120; i++) {
    targetHit.worldPosition.x += 120 / 60;
    targetHit.velocityWorld = { x: 120, y: 0, z: 0 };
    const leadPt = solveBallisticLeadPoint(
      { x: 0, y: 1.75, z: -2.4 },
      stateHit.velocityWorld,
      targetHit.worldPosition,
      { x: 120, y: 0, z: 0 },
      TURRET_MUZZLE_SPEED_MPS
    );
    stepFlightSimulation(
      stateHit,
      {
        ...IDLE_INPUT,
        fireTurret: i < 25,
        manualAimWorldPoint: leadPt,
      },
      1 / 60
    );
  }
  assert.ok(stateHit.turret.hitsScored >= 2);
  assert.equal(targetHit.destroyed, true);
});

test('EVE-style edge clamping keeps prograde momentum marker locked to viewport edges even behind camera', () => {
  const forward = projectDirectionEdgeClamped(
    { x: 0, y: 0, z: -1 },
    IDENTITY_QUAT,
    62,
    1440,
    900,
    30
  );
  assert.equal(forward.edgeClamped, false);
  assert.ok(Math.abs(forward.x - 720) < 1);

  // 90 deg starboard -> clamped cleanly to right viewport border (1410)
  const right = projectDirectionEdgeClamped(
    { x: 1, y: 0, z: 0 },
    IDENTITY_QUAT,
    62,
    1440,
    900,
    30
  );
  assert.equal(right.edgeClamped, true);
  assert.equal(right.behindCamera, true);
  assert.ok(Math.abs(right.x - 1410) < 1);

  // Directly behind camera -> clamped to edge, never disappears
  const behind = projectDirectionEdgeClamped(
    { x: 0, y: -0.2, z: 1 },
    IDENTITY_QUAT,
    62,
    1440,
    900,
    30
  );
  assert.equal(behind.edgeClamped, true);
  assert.equal(behind.behindCamera, true);
  assert.ok(behind.x >= 30 && behind.x <= 1410);
  assert.ok(behind.y >= 30 && behind.y <= 870);
});

test('Radar minimap computes ship-relative coordinates and clamps out-of-range collectibles & enemies', () => {
  const blips = computeRadarBlips(
    { x: 0, y: 0, z: 0 },
    IDENTITY_QUAT,
    [
      { id: 'enemy-1', kind: 'enemy', worldPosition: { x: 1250, y: 0, z: -1250 }, locked: true },
      { id: 'pod-1', kind: 'collectible', worldPosition: { x: 0, y: 500, z: -5000 } },
    ],
    2500
  );
  assert.equal(blips.length, 2);
  assert.ok(Math.abs(blips[0].nx - 0.5) < 1e-6);
  assert.ok(Math.abs(blips[0].ny - 0.5) < 1e-6);
  assert.equal(blips[0].outOfRange, false);
  assert.equal(blips[0].locked, true);

  assert.equal(blips[1].outOfRange, true);
  assert.ok(Math.abs(blips[1].ny - 1.0) < 1e-6);
  assert.ok(blips[1].elevation > 0.3);
});

test('Collectible pods are recovered on swept flyby and replenish propellant', () => {
  const state = createInitialFlightState();
  state.propellantKg = 10000;
  const pod = state.collectibles[0];
  pod.worldPosition = { x: 0, y: 0, z: -30 };
  state.velocityWorld = { x: 0, y: 0, z: -200 };

  for (let i = 0; i < 20; i++) {
    stepFlightSimulation(state, IDLE_INPUT, 1 / 60);
  }
  assert.equal(pod.collected, true);
  assert.equal(state.collectiblesCollected, 1);
  assert.ok(state.propellantKg > 10000);
});

test('Twin bow cannons fire along ship boresight and VLS rockets home onto moving targets', () => {
  // 1. Twin fixed bow railgun cannons fire dual AP slugs straight ahead (-Z)
  const cannonState = createInitialFlightState();
  for (let k = 1; k < cannonState.targets.length; k++) {
    cannonState.targets[k].destroyed = true;
  }
  const tAhead = cannonState.targets[0];
  tAhead.basePosition = { x: 0, y: -0.2, z: -480 };
  tAhead.worldPosition = { x: 0, y: -0.2, z: -480 };
  tAhead.orbitRadiusM = 0;
  tAhead.hp = 120;

  for (let i = 0; i < 45; i++) {
    stepFlightSimulation(cannonState, { ...IDLE_INPUT, fireCannons: i === 0 }, 1 / 60);
  }
  assert.equal(cannonState.turret.cannonsFired, 2);
  assert.equal(tAhead.destroyed, true);

  // 2. Micro-rocket VLS salvo launches 2 guided rockets that curve and intercept an offset moving target
  const rocketState = createInitialFlightState();
  for (let k = 1; k < rocketState.targets.length; k++) {
    rocketState.targets[k].destroyed = true;
  }
  const tOffset = rocketState.targets[0];
  tOffset.basePosition = { x: 45, y: 22, z: -320 };
  tOffset.worldPosition = { x: 45, y: 22, z: -320 };
  tOffset.orbitRadiusM = 36;
  tOffset.orbitSpeedRadS = 0.65;
  tOffset.hp = 150;

  for (let i = 0; i < 150; i++) {
    stepFlightSimulation(rocketState, { ...IDLE_INPUT, fireRockets: i === 0 }, 1 / 60);
  }
  assert.equal(rocketState.turret.rocketsFired, 2);
  assert.equal(tOffset.destroyed, true);
});

test('Ventral PDS engages lower-hemisphere targets and RCS torque lights pitch/yaw/roll jets', () => {
  const state = createInitialFlightState();
  for (let k = 1; k < state.targets.length; k++) {
    state.targets[k].destroyed = true;
  }
  const tBelow = state.targets[0];
  tBelow.basePosition = { x: 0, y: -180, z: -220 };
  tBelow.worldPosition = { x: 0, y: -180, z: -220 };
  tBelow.orbitRadiusM = 0;

  for (let i = 0; i < 30; i++) {
    stepFlightSimulation(
      state,
      { ...IDLE_INPUT, fireTurret: i === 25, pitch: 1, yaw: -1, roll: 1 },
      1 / 60
    );
  }
  assert.ok(state.turret.ventralPitchRad < -0.2);
  assert.ok(state.turret.shotsFired >= 1);
  assert.ok(state.thrusterVisuals.rcsPitch > 0.5);
  assert.ok(state.thrusterVisuals.rcsYaw < -0.5);
  assert.ok(state.thrusterVisuals.rcsRoll > 0.5);
});

