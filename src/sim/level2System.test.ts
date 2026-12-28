import assert from 'node:assert/strict';
import test from 'node:test';
import { IDENTITY_QUAT, dotVec3 } from './mathTypes';
import {
  LEVEL2_PLAYER_MAX_HULL_HP,
  LEVEL2_TORPEDO_MAG_SIZE,
  PDC_MAX_AMMO,
  canPdcEngageDirection,
  computeDirectionalGSlewFactor,
  computeTorpedoSteerDirection,
  createInitialLevel2State,
  launchPlayerTorpedo,
  stepLevel2Simulation,
} from './level2System';

function makeBaseStepParams(overrides: Partial<Parameters<typeof stepLevel2Simulation>[1]> = {}) {
  return {
    shipPrevPos: { x: 0, y: 0, z: 0 },
    shipTruePos: { x: 0, y: 0, z: 0 },
    shipVelWorld: { x: 0, y: 0, z: 0 },
    shipMassKg: 42000,
    shipOrientation: { ...IDENTITY_QUAT },
    gVectorLocal: { x: 0, y: 0, z: 0 },
    manualAimWorldPoint: null,
    fireManualPdc: false,
    launchTorpedo: false,
    cycleTarget: false,
    reloadPdc: false,
    elapsedSec: 0,
    dt: 1 / 60,
    ...overrides,
  };
}

test('Level 2 spawns static cover, moving obstacles, destructible hazards, 15 enemies, 4 stowed PDCs (2000 rnds), and 10 bow torpedoes', () => {
  const s = createInitialLevel2State();
  assert.equal(s.enemies.length, 15);
  assert.equal(s.pdcs.length, 4);
  assert.equal(s.pdcSystemActive, false, 'PDC system starts stowed until activated with key 1');
  assert.equal(s.torpedoMagRemaining, LEVEL2_TORPEDO_MAG_SIZE);
  assert.equal(s.hullHp, LEVEL2_PLAYER_MAX_HULL_HP);
  assert.ok(s.obstacles.some((o) => o.moveAmplitudeM > 0), 'must include moving obstacles');
  assert.ok(s.obstacles.some((o) => !o.destructible && o.moveAmplitudeM === 0), 'must include static cover');
  assert.ok(s.obstacles.some((o) => o.destructible && o.kind === 'hazard'), 'must include destructible hazards');
  for (const pdc of s.pdcs) {
    assert.equal(pdc.ammo, PDC_MAX_AMMO);
    assert.equal(pdc.maxAmmo, PDC_MAX_AMMO);
  }
});

test('Moving obstacles displace with finite velocity over time', () => {
  const s = createInitialLevel2State();
  const mover = s.obstacles.find((o) => o.moveAmplitudeM > 0)!;
  const startX = mover.worldPosition.x;

  stepLevel2Simulation(s, makeBaseStepParams({ elapsedSec: 1.5, dt: 1 / 60 }));
  assert.ok(Math.abs(mover.worldPosition.x - startX) > 1.0, 'moving obstacle should translate');
});

test('Ship-obstacle high-momentum collision applies impulse bounce and hull damage', () => {
  const s = createInitialLevel2State();
  const rock = s.obstacles[0];
  // Place ship just inside rock radius approaching head-on at 60 m/s
  const startPos = { x: rock.worldPosition.x, y: rock.worldPosition.y, z: rock.worldPosition.z + rock.radiusMeters + 12 };
  const hitPos = { x: rock.worldPosition.x, y: rock.worldPosition.y, z: rock.worldPosition.z + rock.radiusMeters + 4 };

  const res = stepLevel2Simulation(
    s,
    makeBaseStepParams({
      shipPrevPos: startPos,
      shipTruePos: hitPos,
      shipVelWorld: { x: 0, y: 0, z: -60 },
    })
  );

  assert.equal(res.event.playerCollision, true);
  assert.ok(res.event.collisionDamageHp > 0, 'collision must deal HP damage');
  assert.ok(s.hullHp < LEVEL2_PLAYER_MAX_HULL_HP);
  assert.ok(res.shipVelWorld.z > 0, 'ship must bounce away along contact normal');
  assert.ok(res.shipPosCorrection.z > 0, 'ship must be pushed outside obstacle');
});

test('Cold-launched bow torpedo launches unguided and receives post-launch targeting solution once lock completes', () => {
  const s = createInitialLevel2State();
  assert.equal(s.firingSolutionReady, false);

  // Cold-launch immediately without firing solution
  const ok = launchPlayerTorpedo(s, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, IDENTITY_QUAT);
  assert.equal(ok, true);
  assert.equal(s.torpedoMagRemaining, LEVEL2_TORPEDO_MAG_SIZE - 1);

  const torp = s.torpedoes.find((t) => t.active)!;
  assert.equal(torp.hasSolution, false);
  assert.equal(torp.solutionAssignedPostLaunch, false);

  // Advance simulation until player fire-control finishes locking
  for (let i = 0; i < 95; i++) {
    stepLevel2Simulation(s, makeBaseStepParams({ elapsedSec: (i + 1) / 60 }));
  }

  assert.equal(s.firingSolutionReady, true);
  assert.equal(torp.hasSolution, true, 'torpedo must receive post-launch targeting solution');
  assert.equal(torp.solutionAssignedPostLaunch, true);
  assert.ok(torp.targetId !== null);
});

test('Expanse smart torpedo computes lateral obstacle-avoidance bypass when rock blocks target line', () => {
  const s = createInitialLevel2State();
  const blocker = {
    ...s.obstacles[0],
    worldPosition: { x: 0, y: 0, z: -200 },
    radiusMeters: 45,
    destroyed: false,
  };

  const nav = computeTorpedoSteerDirection(
    { x: 4, y: 0, z: 0 },
    { x: 0, y: 0, z: -260 },
    { x: 0, y: 0, z: -480 },
    [blocker]
  );

  assert.equal(nav.avoiding, true);
  assert.ok(Math.abs(nav.steerDir.x) > 0.25, 'steer vector should deflect laterally around blocking obstacle');
  // Still generally heading downrange (-Z)
  assert.ok(dotVec3(nav.steerDir, { x: 0, y: 0, z: -1 }) > 0.1);
});

test('Obstacle blocks and detonates missile on direct impact', () => {
  const s = createInitialLevel2State();
  const rock = s.obstacles[0];
  rock.worldPosition = { x: 0, y: 0, z: -200 };
  rock.radiusMeters = 40;
  // Disable enemies so they don't add noise
  for (const e of s.enemies) e.destroyed = true;

  const torp = s.torpedoes[0];
  torp.active = true;
  torp.owner = 'player';
  torp.hasSolution = false;
  torp.ageSec = 1.0;
  torp.lifeRemainingSec = 10;
  torp.worldPosition = { x: 0, y: 0, z: -158 };
  torp.prevWorldPosition = { x: 0, y: 0, z: -158 };
  torp.forwardWorld = { x: 0, y: 0, z: -1 };
  torp.velocityWorld = { x: 0, y: 0, z: -300 };

  const res = stepLevel2Simulation(s, makeBaseStepParams({ dt: 0.05 }));
  assert.equal(torp.active, false, 'missile colliding with obstacle must detonate');
  assert.ok(res.event.explosionPositions.length >= 1);
});

test('PDC hull self-avoidance prevents port turret from shooting through hull toward starboard', () => {
  // Port outward normal is (-1, 0, 0)
  assert.equal(canPdcEngageDirection({ x: -1, y: 0, z: 0 }, { x: -0.9, y: 0.1, z: -0.2 }), true);
  assert.equal(canPdcEngageDirection({ x: -1, y: 0, z: 0 }, { x: 0.9, y: 0, z: 0 }), false);
});

test('Directional G-force CIWS slew penalty slows perpendicular G-loads more than axial G-loads', () => {
  const aimLocal = { x: 0, y: 0, z: -1 };
  const calmFactor = computeDirectionalGSlewFactor({ x: 0, y: 0, z: 0 }, aimLocal);
  const axialFactor = computeDirectionalGSlewFactor({ x: 0, y: 0, z: 7 }, aimLocal);
  const perpFactor = computeDirectionalGSlewFactor({ x: 7, y: 0, z: 0 }, aimLocal);

  assert.equal(calmFactor, 1);
  assert.ok(axialFactor < calmFactor);
  assert.ok(perpFactor < axialFactor, 'perpendicular G must degrade turret slew harder than axial G');
});

test('Enemy missile AI mirrors player lock -> firing solution -> launch stages', () => {
  const s = createInitialLevel2State();
  for (const e of s.enemies) {
    e.aiState = 'cooldown';
    e.fireCooldownSec = 99;
  }
  const shooter = s.enemies[1];
  shooter.aiState = 'locking';
  shooter.lockProgress01 = 0;
  shooter.lockDurationSec = 0.5;
  shooter.solutionDurationSec = 0.5;

  let enteredSolution = false;
  let sawSolvingAlert = false;
  let launched = false;
  for (let i = 0; i < 240; i++) {
    const res = stepLevel2Simulation(s, makeBaseStepParams({ elapsedSec: (i + 1) / 60 }));
    if (s.alert.solvingEnemyCount >= 1) sawSolvingAlert = true;
    const stateNow: string = shooter.aiState;
    if (stateNow === 'computing_solution') enteredSolution = true;
    if (res.event.enemyTorpedoLaunched) {
      launched = true;
      break;
    }
  }
  assert.equal(enteredSolution, true, 'enemy must pass through computing_solution stage before firing');
  assert.equal(sawSolvingAlert, true, 'alert state must expose solvingEnemyCount while computing solution');
  assert.equal(launched, true, 'enemy must launch torpedo after lock and firing solution finish');
});

test('Staged Red Alert escalates clear -> lock -> missile -> critical and PDCs require manual [1] activation', () => {
  const s = createInitialLevel2State();
  // Start all enemies in cooldown so initial state is clear
  for (const e of s.enemies) {
    e.aiState = 'cooldown';
    e.fireCooldownSec = 30;
  }
  stepLevel2Simulation(s, makeBaseStepParams());
  assert.equal(s.alert.level, 'clear');

  // Enemy 1 begins locking -> Stage 1 LOCK
  s.enemies[0].aiState = 'locking';
  stepLevel2Simulation(s, makeBaseStepParams());
  assert.equal(s.alert.level, 'lock');
  assert.equal(s.alert.lockingEnemyCount, 1);

  // Spawn distant enemy torpedo (900m dorsal) -> Stage 2 MISSILE
  const m = s.torpedoes[0];
  m.active = true;
  m.owner = 'enemy';
  m.targetId = -1;
  m.hasSolution = true;
  m.ageSec = 1.0;
  m.lifeRemainingSec = 15;
  m.worldPosition = { x: 0, y: 400, z: -800 };
  m.prevWorldPosition = { x: 0, y: 400, z: -800 };
  m.forwardWorld = { x: 0, y: -0.45, z: 0.89 };
  m.velocityWorld = { x: 0, y: -120, z: 220 };
  stepLevel2Simulation(s, makeBaseStepParams());
  assert.equal(s.alert.level, 'missile');
  assert.equal(s.alert.incomingMissileCount, 1);

  // Confirm PDCs stay stowed and do NOT fire before key [1] is pressed
  const topPdc = s.pdcs.find((p) => p.id === 'top')!;
  for (let i = 0; i < 15; i++) {
    stepLevel2Simulation(s, makeBaseStepParams({ elapsedSec: (i + 2) / 60 }));
  }
  assert.equal(topPdc.status, 'stowed');
  assert.equal(topPdc.shotsFired, 0);

  // Move missile inside 400m -> Stage 3 CRITICAL, then press [1] (togglePdc: true)
  m.worldPosition = { x: 0, y: 180, z: -320 };
  m.prevWorldPosition = { x: 0, y: 180, z: -320 };
  stepLevel2Simulation(s, makeBaseStepParams({ togglePdc: true }));
  assert.equal(s.alert.level, 'critical');
  assert.equal(s.pdcSystemActive, true);

  // Step 1 second and confirm dorsal PDC deployed & fired rounds from its 2000-round drum
  for (let i = 0; i < 60; i++) {
    if (!m.active) break;
    stepLevel2Simulation(s, makeBaseStepParams({ elapsedSec: (i + 20) / 60 }));
  }
  assert.ok(topPdc.deployProgress01 > 0.7, 'dorsal PDC should deploy after [1] activation');
  assert.ok(topPdc.shotsFired > 0 || s.missilesIntercepted > 0, 'dorsal PDC should open fire at inbound torpedo');
});

test('Idle and stowed PDCs rest nose-forward without spinning housing or barrels near zenith pole', () => {
  const s = createInitialLevel2State({
    isCombatArena: false,
    obstacles: [],
    enemies: [],
  });
  // Activate PDCs with zero targets in range
  stepLevel2Simulation(s, makeBaseStepParams({ togglePdc: true }));
  for (let i = 0; i < 60; i++) {
    stepLevel2Simulation(s, makeBaseStepParams({ elapsedSec: (i + 1) / 60 }));
  }
  for (const pdc of s.pdcs) {
    assert.equal(pdc.status, 'ready');
    assert.equal(pdc.barrelSpinSpeedRadS, 0, `${pdc.id} barrels must remain stationary when idle`);
    assert.ok(Math.abs(pdc.yawRad) < 0.05, `${pdc.id} yaw must stay forward, got ${pdc.yawRad}`);
    assert.ok(pdc.pitchRad < 0.25, `${pdc.id} must not point straight up onto zenith pole, got ${pdc.pitchRad}`);
  }

  // Force top PDC aim directly on zenith gimbal pole (+Y) and verify yawRad holds steady without jumping
  const top = s.pdcs.find((p) => p.id === 'top')!;
  top.yawRad = 0.42;
  top.aimDirWorld = { x: 0.001, y: 0.999999, z: 0.001 };
  stepLevel2Simulation(
    s,
    makeBaseStepParams({
      manualAimWorldPoint: { x: 0, y: 500, z: -4.15 },
      elapsedSec: 2,
    })
  );
  assert.ok(Math.abs(top.yawRad - 0.42) < 0.05, `zenith pole must not flip yawRad, got ${top.yawRad}`);
});

test('Telemetry events fire cleanly for player lock, post-launch datalink, and enemy lock/solution warnings', () => {
  const s = createInitialLevel2State();
  for (const e of s.enemies) {
    e.aiState = 'cooldown';
    e.fireCooldownSec = 99;
  }
  const shooter = s.enemies[0];
  shooter.fireCooldownSec = 0.05;
  shooter.lockDurationSec = 0.45;
  shooter.solutionDurationSec = 0.45;

  // Cold launch before player lock finishes so we also observe playerDatalinkAssigned
  assert.equal(
    launchPlayerTorpedo(s, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, IDENTITY_QUAT),
    true
  );

  let lockAcquiredCount = 0;
  let datalinkCount = 0;
  let enemyLockStartedCount = 0;
  let enemySolutionStartedCount = 0;
  let enemyLaunchCount = 0;

  for (let i = 0; i < 160; i++) {
    const { event } = stepLevel2Simulation(s, makeBaseStepParams({ elapsedSec: (i + 1) / 60 }));
    if (event.playerLockAcquired) lockAcquiredCount += 1;
    if (event.playerDatalinkAssigned) datalinkCount += 1;
    if (event.enemyLockStarted) enemyLockStartedCount += 1;
    if (event.enemySolutionStarted) enemySolutionStartedCount += 1;
    if (event.enemyTorpedoLaunched) enemyLaunchCount += 1;
  }

  assert.equal(lockAcquiredCount, 1, 'player lock acquired event should fire once on rising edge');
  assert.equal(datalinkCount, 1, 'datalink event should fire once when cold-launched torpedo links');
  assert.equal(enemyLockStartedCount, 1, 'enemy lock warning should fire once when lock begins');
  assert.equal(enemySolutionStartedCount, 1, 'enemy solution warning should fire once on transition');
  assert.equal(enemyLaunchCount, 1, 'enemy torpedo launch warning should fire once on launch');
});


