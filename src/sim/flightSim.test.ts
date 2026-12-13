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
  // Aft propellant tank is at +Z (2.8m); burning it shifts CoM toward nose (-Z)
  assert.ok(empty.centerOfMassLocal.z < full.centerOfMassLocal.z);
  assert.ok(empty.inertiaTensorDiag.x < full.inertiaTensorDiag.x);
});

test('solveLocalGForce captures linear, tangential (alpha x r), and centripetal (omega x (omega x r)) G', () => {
  const seatOffset = { x: 0, y: 0, z: -7 };
  const com = { x: 0, y: 0, z: 0 };

  // 1. Pure axial thrust
  const linearOnly = solveLocalGForce({
    netThrustForceLocalN: { x: 0, y: 0, z: -100000 },
    totalMassKg: 10000,
    angularAccelLocalRadS2: { x: 0, y: 0, z: 0 },
    angularVelLocalRadS: { x: 0, y: 0, z: 0 },
    moduleLocalPos: seatOffset,
    centerOfMassLocal: com,
  });
  assert.ok(Math.abs(linearOnly.gVector.z - -10 / STANDARD_GRAVITY_MPS2) < 1e-6);

  // 2. Pure pitch angular acceleration alpha.x = +2 rad/s^2 -> alpha x r = (2,0,0) x (0,0,-7) = (0, +14, 0)
  const tangentialOnly = solveLocalGForce({
    netThrustForceLocalN: { x: 0, y: 0, z: 0 },
    totalMassKg: 10000,
    angularAccelLocalRadS2: { x: 2, y: 0, z: 0 },
    angularVelLocalRadS: { x: 0, y: 0, z: 0 },
    moduleLocalPos: seatOffset,
    centerOfMassLocal: com,
  });
  assert.ok(Math.abs(tangentialOnly.tangentialAccelMps2.y - 14) < 1e-6);

  // 3. Pure yaw spin omega.y = 2 rad/s -> centripetal pushes toward CoM (+Z = +28 m/s^2)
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

test('Flight Assist OFF preserves pure Newtonian drift with zero hidden damping', () => {
  const state = createInitialFlightState();
  state.flightAssist = false;

  // Burn forward for 1s
  for (let i = 0; i < 60; i++) {
    stepFlightSimulation(state, { ...IDLE_INPUT, throttleForward: 1 }, 1 / 60);
  }
  const speedAfterBurn = Math.hypot(
    state.velocityWorld.x,
    state.velocityWorld.y,
    state.velocityWorld.z
  );
  assert.ok(speedAfterBurn > 20);
  assert.ok(state.propellantKg < DEFAULT_CORVETTE_CONFIG.propellantTank.maxPropellantKg);

  // Coast for 2s with no input: velocity must remain constant in Flight Assist OFF
  const propBeforeCoast = state.propellantKg;
  for (let i = 0; i < 120; i++) {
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
