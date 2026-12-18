import test from 'node:test';
import assert from 'node:assert/strict';
import { rotateVec3ByQuat } from './mathTypes';
import {
  checkStationCollision,
  createLevel1TychoStation,
  getStationSpinAngles,
} from './stationHazard';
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

function toWorldFromStationLocal(
  station: ReturnType<typeof createLevel1TychoStation>,
  local: { x: number; y: number; z: number }
) {
  const off = rotateVec3ByQuat(local, station.orientation);
  return {
    x: station.worldPosition.x + off.x,
    y: station.worldPosition.y + off.y,
    z: station.worldPosition.z + off.z,
  };
}

test('Level 1 spawn, all 6 gates, and all 6 salvage pods are clear of Tycho station and drifting asteroids', () => {
  const state = createInitialFlightState(undefined, 1);
  assert.ok(state.station !== null, 'Level 1 must include the Tycho rotating station');
  assert.ok(state.level2.obstacles.length >= 12, 'Level 1 must include slow-moving asteroid hazards');

  // Check Level 2 stays clean without Level 1's Tycho station
  const l2State = createInitialFlightState(undefined, 2);
  assert.equal(l2State.station, null);

  const samplePoints = [
    { name: 'spawn', pos: { x: 0, y: 0, z: 0 }, r: 12 },
    ...state.gates.map((g) => ({ name: g.label, pos: g.worldPosition, r: 12 })),
    ...state.collectibles.map((p) => ({ name: p.name, pos: p.worldPosition, r: 12 })),
  ];

  // Sweep across multiple times covering full ring rotation and asteroid oscillation
  for (const t of [0, 6, 12, 18, 25, 35, 50]) {
    for (const pt of samplePoints) {
      const hit = checkStationCollision(state.station, pt.pos, pt.r, t);
      assert.equal(
        hit,
        null,
        `Expected ${pt.name} clear of Tycho station at t=${t}s, but hit ${hit?.partLabel}`
      );
    }
    for (const obs of state.level2.obstacles) {
      const phase = obs.movePhase + t * obs.moveSpeedRadS;
      const disp = obs.moveAmplitudeM > 0 ? Math.sin(phase) * obs.moveAmplitudeM : 0;
      const ox = obs.basePosition.x + obs.moveAxis.x * disp;
      const oy = obs.basePosition.y + obs.moveAxis.y * disp;
      const oz = obs.basePosition.z + obs.moveAxis.z * disp;
      for (const pt of samplePoints) {
        const d = Math.hypot(pt.pos.x - ox, pt.pos.y - oy, pt.pos.z - oz);
        assert.ok(
          d > obs.radiusMeters + pt.r,
          `Expected ${pt.name} clear of ${obs.name} at t=${t}s (dist=${d.toFixed(1)}, req>${(
            obs.radiusMeters + pt.r
          ).toFixed(1)})`
        );
      }
    }
  }
});

test('Tycho rotating station collides accurately on core, outer ring, Hab rings, and spinning spokes with tangential velocity', () => {
  const station = createLevel1TychoStation();

  // Open space far inside mid ring between spokes is clear at t=0
  const openPos = toWorldFromStationLocal(station, {
    x: 130 * Math.cos(Math.PI / 6),
    y: station.midRingY,
    z: 130 * Math.sin(Math.PI / 6),
  });
  assert.equal(checkStationCollision(station, openPos, 8, 0), null);

  // Mid Hab ring hit carries strong tangential velocity (omega * R ≈ 21.85 m/s)
  const midRingPos = toWorldFromStationLocal(station, {
    x: station.midRingMajorRadiusM + station.midRingTubeRadiusM + 2,
    y: station.midRingY,
    z: 0,
  });
  const midHit = checkStationCollision(station, midRingPos, 9, 0);
  assert.ok(midHit !== null);
  assert.equal(midHit.partId, 'mid-hab-ring');
  const surfSpeed = Math.hypot(
    midHit.surfaceVelocityWorld.x,
    midHit.surfaceVelocityWorld.y,
    midHit.surfaceVelocityWorld.z
  );
  assert.ok(surfSpeed > 20 && surfSpeed < 24, `Expected ~21.9 m/s rim speed, got ${surfSpeed}`);

  // Spoke #0 sits along +X at t=0, then rotates away once elapsedSec advances
  const spokePos0 = toWorldFromStationLocal(station, {
    x: 130,
    y: station.midRingY,
    z: 0,
  });
  const spokeHit0 = checkStationCollision(station, spokePos0, 9, 0);
  assert.ok(spokeHit0 !== null);
  assert.equal(spokeHit0.partId, 'mid-spoke');

  const anglesLater = getStationSpinAngles(station, 5.5);
  assert.ok(Math.abs(anglesLater.mid) > 0.5);
  const spokeLater = checkStationCollision(station, spokePos0, 9, 5.5);
  assert.equal(spokeLater, null, 'Spinning spoke must rotate away from stationary test point');

  // Outer industrial ring & central core checks
  const outerPos = toWorldFromStationLocal(station, {
    x: station.outerRingMeanRadiusM,
    y: station.outerRingY,
    z: 0,
  });
  assert.equal(checkStationCollision(station, outerPos, 5, 0)?.partId, 'outer-ring');

  const corePos = toWorldFromStationLocal(station, { x: 0, y: 0, z: 0 });
  assert.equal(checkStationCollision(station, corePos, 5, 0)?.partId, 'core');
});

test('Flying into the rotating Tycho Hab ring transfers momentum and deals hull damage', () => {
  const state = createInitialFlightState(undefined, 1);
  assert.ok(state.station);
  const station = state.station;

  // Place ship just outside mid Hab ring moving inward at 45 m/s
  const startLocal = {
    x: station.midRingMajorRadiusM + station.midRingTubeRadiusM + 14,
    y: station.midRingY,
    z: 0,
  };
  const startWorld = toWorldFromStationLocal(station, startLocal);
  state.floatingOrigin.localPosition = { ...startWorld };
  const inwardWorld = rotateVec3ByQuat({ x: -1, y: 0, z: 0 }, station.orientation);
  state.velocityWorld = {
    x: inwardWorld.x * 45,
    y: inwardWorld.y * 45,
    z: inwardWorld.z * 45,
  };

  let collided = false;
  for (let i = 0; i < 60; i++) {
    stepFlightSimulation(state, IDLE_INPUT, 1 / 60);
    if (state.level2.lastEvent.playerCollision) {
      collided = true;
      break;
    }
  }
  assert.equal(collided, true);
  assert.ok(state.level2.hullHp < state.level2.maxHullHp);
  assert.ok(state.level2.lastEventLabel.includes('Tycho Hab Ring'));
});
