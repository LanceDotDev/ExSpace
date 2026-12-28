import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CORVETTE_CONFIG,
  EPSTEIN_DRIVE_SPEC,
  RCS_THRUSTER_NEWTONS_PER_NOZZLE,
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
  // 1 s of 0.5 G -> 0.875 G ramp averages ~0.6875 G (~6.74 m/s)
  assert.ok(speedAfterBurn > 6.0 && speedAfterBurn < 7.5, `Expected ~6.7 m/s, got ${speedAfterBurn}`);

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

test('Normal forward drive ramps from 0.5 G to 2.0 G over 4 seconds, and boost governs at 5.0 G', () => {
  const normalState = createInitialFlightState();
  stepFlightSimulation(normalState, { ...IDLE_INPUT, throttleForward: 1 }, 1 / 60);
  assert.ok(
    Math.abs(normalState.pilotG.gMagnitude - 0.5) < 0.03,
    `Expected ~0.50 G at t=0, got ${normalState.pilotG.gMagnitude}`
  );

  // Advance to t = 2.0 s -> halfway up the ramp (~1.25 G)
  for (let i = 1; i < 120; i++) {
    stepFlightSimulation(normalState, { ...IDLE_INPUT, throttleForward: 1 }, 1 / 60);
  }
  assert.ok(
    Math.abs(normalState.pilotG.gMagnitude - 1.25) < 0.05,
    `Expected ~1.25 G at t=2s, got ${normalState.pilotG.gMagnitude}`
  );

  // Advance to t = 4.2 s -> capped at 2.0 G
  for (let i = 120; i < 252; i++) {
    stepFlightSimulation(normalState, { ...IDLE_INPUT, throttleForward: 1 }, 1 / 60);
  }
  assert.ok(
    Math.abs(normalState.pilotG.gMagnitude - 2.0) < 0.03,
    `Expected ~2.00 G at t>=4s, got ${normalState.pilotG.gMagnitude}`
  );

  // Verify boost/overburn governs at 5.0 G both full and low on fuel
  const boostFull = createInitialFlightState();
  stepFlightSimulation(boostFull, { ...IDLE_INPUT, overburn: true }, 1 / 60);
  assert.ok(
    Math.abs(boostFull.pilotG.gMagnitude - 5.0) < 0.05,
    `Expected 5.0 G boost at full mass, got ${boostFull.pilotG.gMagnitude}`
  );

  const boostLight = createInitialFlightState();
  boostLight.propellantKg = 2000;
  boostLight.massProps = calculateShipMassProperties(DEFAULT_CORVETTE_CONFIG, 2000);
  stepFlightSimulation(boostLight, { ...IDLE_INPUT, overburn: true }, 1 / 60);
  assert.ok(
    Math.abs(boostLight.pilotG.gMagnitude - 5.0) < 0.05,
    `Expected 5.0 G boost at low mass, got ${boostLight.pilotG.gMagnitude}`
  );
});

test('Flight Assist ON damps drift velocity toward zero when controls are released', () => {
  const state = createInitialFlightState();
  state.flightAssist = true;
  // Realistic drift velocity scaled to 5,000 N/nozzle (20,000 N/axis) RCS braking authority
  state.velocityWorld = { x: 1.0, y: -0.6, z: -1.4 };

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

test('Unified Level 1 & Level 2 ship uses 4 deployable rotary PDCs (stowed until [1], AI lead, manual C cursor requires leading)', () => {
  // 1. Level 1 shares the exact same unified weapons rig: 4 stowed PDCs (2000 rnds), 10 bow torpedoes, 1000 HP
  const stateAiHoldFire = createInitialFlightState();
  assert.equal(stateAiHoldFire.level2.pdcs.length, 4);
  assert.equal(stateAiHoldFire.level2.pdcSystemActive, false);
  assert.equal(stateAiHoldFire.level2.torpedoMaxMag, 10);
  assert.equal(stateAiHoldFire.level2.maxHullHp, 1000);

  for (let k = 1; k < stateAiHoldFire.targets.length; k++) {
    stateAiHoldFire.targets[k].destroyed = true;
  }
  const targetHold = stateAiHoldFire.targets[0];
  targetHold.basePosition = { x: 0, y: 20, z: -260 };
  targetHold.worldPosition = { x: 0, y: 20, z: -260 };
  targetHold.orbitRadiusM = 0;

  // Before pressing [1], even holding manual trigger fires 0 rounds
  for (let i = 0; i < 30; i++) {
    stepFlightSimulation(stateAiHoldFire, { ...IDLE_INPUT, fireTurret: true }, 1 / 60);
  }
  assert.equal(
    stateAiHoldFire.level2.pdcs.reduce((acc, p) => acc + p.shotsFired, 0),
    0
  );

  // Activate PDCs with [1] and pull trigger on a moving drone: automated AI lead tracks & destroys it
  const stateAiFire = createInitialFlightState();
  for (let k = 1; k < stateAiFire.targets.length; k++) {
    stateAiFire.targets[k].destroyed = true;
  }
  const targetAi = stateAiFire.targets[0];
  targetAi.basePosition = { x: 0, y: 30, z: -260 };
  targetAi.orbitRadiusM = 36;
  targetAi.orbitSpeedRadS = 0.55;
  targetAi.orbitPhase = 0;
  targetAi.hp = 60;
  for (let i = 0; i < 180; i++) {
    stepFlightSimulation(
      stateAiFire,
      { ...IDLE_INPUT, togglePdc: i === 0, fireTurret: i >= 20 },
      1 / 60
    );
  }
  assert.equal(stateAiFire.level2.pdcSystemActive, true);
  assert.ok(stateAiFire.level2.pdcs.reduce((acc, p) => acc + p.shotsFired, 0) >= 3);
  assert.equal(targetAi.destroyed, true);

  // 2. Manual cursor override (holding C): aiming directly at current hull position misses a fast distant target
  const stateMiss = createInitialFlightState();
  for (let k = 1; k < stateMiss.targets.length; k++) {
    stateMiss.targets[k].destroyed = true;
  }
  const targetMiss = stateMiss.targets[0];
  targetMiss.basePosition = { x: 0, y: 30, z: -850 };
  targetMiss.worldPosition = { x: 0, y: 30, z: -850 };
  targetMiss.orbitRadiusM = 0;
  targetMiss.hp = 100;

  for (let i = 0; i < 150; i++) {
    targetMiss.worldPosition.x += 180 / 60;
    targetMiss.velocityWorld = { x: 180, y: 0, z: 0 };
    stepFlightSimulation(
      stateMiss,
      {
        ...IDLE_INPUT,
        togglePdc: i === 0,
        fireTurret: i >= 30 && i < 65,
        manualAimWorldPoint: { ...targetMiss.worldPosition }, // Unled direct hull aim
      },
      1 / 60
    );
  }
  assert.equal(stateMiss.level2.pdcs[0].targetKind, 'manual');
  assert.equal(targetMiss.destroyed, false);

  // Manual cursor override aimed at ballistic lead point intercepts and hits the moving target
  const stateHit = createInitialFlightState();
  for (let k = 1; k < stateHit.targets.length; k++) {
    stateHit.targets[k].destroyed = true;
  }
  const targetHit = stateHit.targets[0];
  targetHit.basePosition = { x: 0, y: 40, z: -520 };
  targetHit.worldPosition = { x: 0, y: 40, z: -520 };
  targetHit.orbitRadiusM = 0;
  targetHit.hp = 50;

  for (let i = 0; i < 180; i++) {
    targetHit.worldPosition.x += 90 / 60;
    targetHit.velocityWorld = { x: 90, y: 0, z: 0 };
    const leadPt = solveBallisticLeadPoint(
      { x: 0, y: 2.35, z: -4.2 },
      stateHit.velocityWorld,
      targetHit.worldPosition,
      { x: 90, y: 0, z: 0 },
      1380
    );
    stepFlightSimulation(
      stateHit,
      {
        ...IDLE_INPUT,
        togglePdc: i === 0,
        fireTurret: i >= 25 && i < 120,
        manualAimWorldPoint: leadPt,
      },
      1 / 60
    );
  }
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

test('Twin bow cannons fire along ship boresight and bow smart torpedo homes onto moving Level 1 targets', () => {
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

  // 2. Single bow submarine smart torpedo locks onto Level 1 drone, launches, and destroys it
  const torpState = createInitialFlightState();
  for (let k = 1; k < torpState.targets.length; k++) {
    torpState.targets[k].destroyed = true;
  }
  const tOffset = torpState.targets[0];
  tOffset.basePosition = { x: 45, y: 22, z: -380 };
  tOffset.worldPosition = { x: 45, y: 22, z: -380 };
  tOffset.orbitRadiusM = 28;
  tOffset.orbitSpeedRadS = 0.45;
  tOffset.hp = 150;

  for (let i = 0; i < 90; i++) {
    stepFlightSimulation(torpState, IDLE_INPUT, 1 / 60);
  }
  assert.equal(torpState.level2.firingSolutionReady, true);
  stepFlightSimulation(torpState, { ...IDLE_INPUT, launchTorpedo: true }, 1 / 60);
  assert.equal(torpState.level2.torpedoMagRemaining, 9);

  for (let i = 0; i < 360; i++) {
    stepFlightSimulation(torpState, IDLE_INPUT, 1 / 60);
    if (tOffset.destroyed) break;
  }
  assert.equal(tOffset.destroyed, true);
});

test('Ventral 40mm PDC engages lower-hemisphere targets in Level 1 and RCS torque lights pitch/yaw/roll jets', () => {
  const state = createInitialFlightState();
  for (let k = 1; k < state.targets.length; k++) {
    state.targets[k].destroyed = true;
  }
  const tBelow = state.targets[0];
  tBelow.basePosition = { x: 0, y: -180, z: -220 };
  tBelow.worldPosition = { x: 0, y: -180, z: -220 };
  tBelow.orbitRadiusM = 0;

  let maxBotPitchRad = 0;
  for (let i = 0; i < 45; i++) {
    stepFlightSimulation(
      state,
      { ...IDLE_INPUT, togglePdc: i === 0, fireTurret: i >= 20 },
      1 / 60
    );
    const b = state.level2.pdcs.find((p) => p.id === 'bot');
    if (b && b.pitchRad > maxBotPitchRad) maxBotPitchRad = b.pitchRad;
  }
  const botPdc = state.level2.pdcs.find((p) => p.id === 'bot');
  assert.ok(maxBotPitchRad > 0.4, `Expected ventral PDC peak pitchRad > 0.4, got ${maxBotPitchRad}`);
  assert.ok(botPdc && botPdc.shotsFired >= 1, 'Ventral PDC must fire at lower-hemisphere target');

  stepFlightSimulation(
    state,
    { ...IDLE_INPUT, pitch: 1, yaw: -1, roll: 1 },
    1 / 60
  );
  assert.ok(state.thrusterVisuals.rcsPitch > 0.5);
  assert.ok(state.thrusterVisuals.rcsYaw < -0.5);
  assert.ok(state.thrusterVisuals.rcsRoll > 0.5);
});

test('Sustained high-G overburn knocks pilot unconscious (G-LOC), engages dead-man Newtonian Assist to slow down, and revives accurately', () => {
  const state = createInitialFlightState();
  assert.equal(state.flightAssist, false);

  // Sustained 5.0 G Overburn for ~14 seconds should trigger G-LOC before radiator throttle
  for (let i = 0; i < 960; i++) {
    stepFlightSimulation(state, { ...IDLE_INPUT, overburn: true }, 1 / 60);
    if (state.pilotG.unconscious) break;
  }

  assert.equal(state.pilotG.unconscious, true);
  assert.equal(state.pilotG.status, 'gloc');
  assert.equal(state.pilotG.gLocCount, 1);
  assert.equal(state.flightAssist, true);
  assert.ok(Math.abs(state.pilotG.unconsciousTimerSec - 5.0) < 0.05);

  const speedAtGloc = Math.hypot(
    state.velocityWorld.x,
    state.velocityWorld.y,
    state.velocityWorld.z
  );
  assert.ok(speedAtGloc > 200);

  // Even if player holds Overburn + pitch while unconscious, dead-man cutout cuts main drive
  // while Newtonian Assist actively fires retro RCS to slow the ship safely (< 3.8G)
  for (let i = 0; i < 120; i++) {
    stepFlightSimulation(state, { ...IDLE_INPUT, overburn: true, pitch: 1 }, 1 / 60);
    assert.ok(state.pilotG.gMagnitude < 3.8);
  }
  const speedAfterTwoSeconds = Math.hypot(
    state.velocityWorld.x,
    state.velocityWorld.y,
    state.velocityWorld.z
  );
  assert.equal(state.thrusterVisuals.mainDriveIntensity, 0);
  // At 20,000 N retro RCS (~0.37 m/s^2), 2 s decelerates by ~0.74 m/s
  assert.ok(speedAfterTwoSeconds < speedAtGloc - 0.5);
  // 2.0s elapsed -> timer should be ~3.0s accurately
  assert.ok(Math.abs(state.pilotG.unconsciousTimerSec - 3.0) < 0.05);

  // After remaining 3.05s, pilot regains consciousness with Newtonian Assist still active
  for (let i = 0; i < 185; i++) {
    stepFlightSimulation(state, IDLE_INPUT, 1 / 60);
  }
  assert.equal(state.pilotG.unconscious, false);
  assert.equal(state.flightAssist, true);
  assert.ok(state.pilotG.consciousness > 0.5);
});

test('Crash-couch Juice delays G-LOC and Flip-Retrograde + RCS snap ship 180 deg with high agility', () => {
  const noJuice = createInitialFlightState();
  const withJuice = createInitialFlightState();

  for (let i = 0; i < 180; i++) {
    stepFlightSimulation(noJuice, { ...IDLE_INPUT, overburn: true }, 1 / 60);
    stepFlightSimulation(
      withJuice,
      { ...IDLE_INPUT, overburn: true, injectJuice: i === 0 },
      1 / 60
    );
    if (i === 0) {
      assert.equal(withJuice.pilotG.juiceDosesLeft, 2);
    }
  }

  assert.ok(withJuice.pilotG.juiceRemainingSec > 5.0);
  assert.ok(withJuice.pilotG.gStrain < noJuice.pilotG.gStrain);

  // Flip-Retrograde test: moving forward along -Z, engage flipRetrograde -> nose turns toward +Z within 2.5s
  const flipState = createInitialFlightState();
  flipState.velocityWorld = { x: 0, y: 0, z: -400 };
  for (let i = 0; i < 150; i++) {
    stepFlightSimulation(flipState, { ...IDLE_INPUT, flipRetrograde: true }, 1 / 60);
  }
  // Ship forward (-Z local) rotated by orientation should now point close to +Z world
  const q = flipState.orientation;
  const fwdZ = -(1 - 2 * (q.x * q.x + q.y * q.y));
  assert.ok(fwdZ > 0.85, `Expected ship nose near +Z retrograde, got fwdZ=${fwdZ}`);

  // Twin bow railgun salvo imparts backward Newtonian recoil
  const recoilState = createInitialFlightState();
  stepFlightSimulation(recoilState, { ...IDLE_INPUT, fireCannons: true }, 1 / 60);
  assert.ok(recoilState.velocityWorld.z > 0.8);
});

test('Epstein Drive specs and 5,000 N/nozzle forward retro RCS plumes trigger on reverse (S) and brake (B)', () => {
  assert.equal(EPSTEIN_DRIVE_SPEC.ratedThrustN, 6_370_000);
  assert.equal(EPSTEIN_DRIVE_SPEC.specificImpulseSec, 1_927_000);
  assert.equal(EPSTEIN_DRIVE_SPEC.exhaustVelocityMps, 18_900_000);
  assert.equal(EPSTEIN_DRIVE_SPEC.massFlowRateKgPerSec, 2.2);
  assert.equal(EPSTEIN_DRIVE_SPEC.thrustPowerTw, 60.2);
  assert.equal(EPSTEIN_DRIVE_SPEC.totalPowerOutputTw, 96.8);
  assert.equal(EPSTEIN_DRIVE_SPEC.fusionType, 'D-He3 (1:2)');
  assert.equal(RCS_THRUSTER_NEWTONS_PER_NOZZLE, 5_000);
  assert.equal(DEFAULT_CORVETTE_CONFIG.rcs.translationThrustN, 20_000);

  // Holding S (reverse thrust without turning around) fires forward-facing (-Z) RCS plumes
  const reverseState = createInitialFlightState();
  stepFlightSimulation(reverseState, { ...IDLE_INPUT, throttleForward: -1 }, 1 / 60);
  assert.ok(
    reverseState.thrusterVisuals.rcsForward > 0.5,
    `Expected rcsForward > 0.5 when reversing (S), got ${reverseState.thrusterVisuals.rcsForward}`
  );
  assert.equal(reverseState.thrusterVisuals.mainDriveIntensity, 0);

  // Holding B (brake while drifting forward along -Z) fires forward-facing (-Z) RCS plumes
  const brakeState = createInitialFlightState();
  brakeState.velocityWorld = { x: 0, y: 0, z: -20 };
  stepFlightSimulation(brakeState, { ...IDLE_INPUT, brake: true }, 1 / 60);
  assert.ok(
    brakeState.thrusterVisuals.rcsForward > 0.5,
    `Expected rcsForward > 0.5 when braking (B), got ${brakeState.thrusterVisuals.rcsForward}`
  );
  assert.equal(brakeState.thrusterVisuals.mainDriveIntensity, 0);
});


