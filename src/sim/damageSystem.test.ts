import assert from 'node:assert/strict';
import test from 'node:test';
import {
  WARHEAD_SPECS,
  buildDefaultCorvetteDamageZones,
  buildEnemyCorvetteDamageZones,
  buildShipDamageZonesFromBlueprint,
  computeSubsystemMultipliers,
  createMissileFragmentChunks,
  createShipBreakupChunks,
  rayIntersectObbLocal,
  resolveKineticImpact,
  resolveStandoffBlast,
  tickDamageZones,
} from './damageSystem';
import {
  createInitialLevel2State,
  cycleWarheadType,
  setPdcFireMode,
  setWarheadType,
  stepLevel2Simulation,
  togglePdcFireMode,
} from './level2System';

const IDENTITY_QUAT = { x: 0, y: 0, z: 0, w: 1 };
const ZERO_VEC = { x: 0, y: 0, z: 0 };

test('rayIntersectObbLocal detects hits, normals, and misses cleanly', () => {
  const hit = rayIntersectObbLocal(
    { x: 0, y: 0, z: -10 },
    { x: 0, y: 0, z: 1 },
    { x: 0, y: 0, z: 0 },
    { x: 2, y: 2, z: 2 },
    30
  );
  assert.ok(hit, 'expected ray to hit centered OBB');
  assert.ok(Math.abs(hit.tEnter - 8) < 1e-4, `expected tEnter=8, got ${hit.tEnter}`);
  assert.ok(Math.abs(hit.normal.z - -1) < 1e-4, 'expected -Z entry normal');

  const miss = rayIntersectObbLocal(
    { x: 10, y: 0, z: -10 },
    { x: 0, y: 0, z: 1 },
    { x: 0, y: 0, z: 0 },
    { x: 2, y: 2, z: 2 },
    30
  );
  assert.equal(miss, null, 'expected offset ray to miss OBB');
});

test('kinetic AP penetration generates internal spall cone and damages multiple decks', () => {
  const zones = buildEnemyCorvetteDamageZones(1);
  const res = resolveKineticImpact({
    zones,
    entryOriginLocal: { x: 0, y: 0.1, z: -18 },
    dirLocal: { x: 0, y: 0, z: 1 },
    warhead: WARHEAD_SPECS.ap_penetrator,
    targetKind: 'enemy',
    targetId: 1,
    targetName: 'MCRN Picket',
    attackerName: 'Rocinante',
    weaponName: 'AP Torpedo',
    targetWorldPos: ZERO_VEC,
    targetOrientation: IDENTITY_QUAT,
    targetVelWorld: ZERO_VEC,
    timestampSec: 12,
    replayId: 1,
    rngSeed: 42,
  });

  assert.ok(
    res.replay.outcome === 'penetration' || res.replay.outcome === 'over_pen',
    `expected penetration/over_pen, got ${res.replay.outcome}`
  );
  assert.ok(res.totalDamage > 0, 'expected positive total damage');
  assert.ok(res.replay.spallRays.length > 0, 'expected secondary spall rays');
  assert.ok(res.replay.hitModules.length >= 2, 'expected hit across multiple internal layers');
  assert.equal(res.replay.id, 1);
  assert.ok(res.replay.zoneSnapshots.length === zones.length);
});

test('tungsten dart over-penetrates deeper than standard AP', () => {
  const zonesAp = buildEnemyCorvetteDamageZones(1);
  const zonesDart = buildEnemyCorvetteDamageZones(1);

  const dartRes = resolveKineticImpact({
    zones: zonesDart,
    entryOriginLocal: { x: 0, y: 0.1, z: -18 },
    dirLocal: { x: 0, y: 0, z: 1 },
    warhead: WARHEAD_SPECS.tungsten_dart,
    targetKind: 'enemy',
    targetId: 2,
    targetName: 'Target B',
    attackerName: 'Player',
    weaponName: 'Tungsten Dart',
    targetWorldPos: ZERO_VEC,
    targetOrientation: IDENTITY_QUAT,
    targetVelWorld: ZERO_VEC,
    timestampSec: 1,
    replayId: 2,
    rngSeed: 7,
  });

  const apRes = resolveKineticImpact({
    zones: zonesAp,
    entryOriginLocal: { x: 0, y: 0.1, z: -18 },
    dirLocal: { x: 0, y: 0, z: 1 },
    warhead: WARHEAD_SPECS.ap_penetrator,
    targetKind: 'enemy',
    targetId: 2,
    targetName: 'Target B',
    attackerName: 'Player',
    weaponName: 'AP',
    targetWorldPos: ZERO_VEC,
    targetOrientation: IDENTITY_QUAT,
    targetVelWorld: ZERO_VEC,
    timestampSec: 1,
    replayId: 3,
    rngSeed: 7,
  });

  assert.ok(
    dartRes.replay.hitModules.length >= apRes.replay.hitModules.length,
    'expected tungsten dart to penetrate at least as many layers as AP'
  );
  assert.ok(WARHEAD_SPECS.tungsten_dart.spawnsDecoys === 4);
});

test('grazing shot on armor belt can ricochet', () => {
  const zones = buildEnemyCorvetteDamageZones(1);
  const res = resolveKineticImpact({
    zones,
    entryOriginLocal: { x: -6.4, y: 1.45, z: -2.0 },
    dirLocal: { x: 0, y: -0.12, z: 0.9928 },
    warhead: {
      ...WARHEAD_SPECS.flak_prox,
      armorPenMm: 35,
    },
    targetKind: 'enemy',
    targetId: 3,
    targetName: 'Target C',
    attackerName: 'Player',
    weaponName: 'PDC 40mm',
    targetWorldPos: ZERO_VEC,
    targetOrientation: IDENTITY_QUAT,
    targetVelWorld: ZERO_VEC,
    timestampSec: 4,
    replayId: 4,
    rngSeed: 12,
  });

  assert.equal(res.replay.outcome, 'ricochet');
});

test('1 Mt standoff nuclear blast peels exterior armor belts into tumbling debris chunks', () => {
  const zones = buildEnemyCorvetteDamageZones(1);
  const res = resolveStandoffBlast({
    zones,
    detonationLocal: { x: -16, y: 4, z: 0 },
    warhead: WARHEAD_SPECS.nuke_1mt,
    targetKind: 'enemy',
    targetId: 4,
    targetName: 'Target D',
    attackerName: 'Player',
    weaponName: '1 Mt Standoff Nuke',
    targetWorldPos: ZERO_VEC,
    targetOrientation: IDENTITY_QUAT,
    targetVelWorld: ZERO_VEC,
    timestampSec: 18,
    replayId: 5,
    rngSeed: 99,
    damageScale: 1.25,
  });

  assert.equal(res.replay.outcome, 'standoff_blast');
  assert.ok(res.totalDamage > 120, `expected heavy blast damage, got ${res.totalDamage}`);
  assert.ok(res.debrisChunks.length > 0, 'expected detached armor belt debris chunks');
  assert.ok(
    zones.some((z) => z.isArmorBelt && z.detached),
    'expected at least one armor belt zone to detach under 1 Mt blast'
  );
});

test('tickDamageZones burns active fires and triggers ammo/fuel cook-offs', () => {
  const zones = buildEnemyCorvetteDamageZones(1);
  const ammo = zones.find((z) => z.kind === 'ammo')!;
  assert.ok(ammo);
  ammo.onFire = true;
  ammo.cookOffTimerSec = 0.4;

  const r1 = tickDamageZones(zones, 0.2);
  assert.equal(r1.cookOffModules.length, 0);
  assert.ok(r1.fireDamageTotal > 0);

  const r2 = tickDamageZones(zones, 0.35);
  assert.equal(r2.cookOffModules.length, 1);
  assert.equal(r2.cookOffModules[0].id, ammo.id);
});

test('computeSubsystemMultipliers penalizes damaged drive/turrets and marks bridge loss fatal', () => {
  const zones = buildDefaultCorvetteDamageZones();
  const base = computeSubsystemMultipliers(zones);
  assert.equal(base.driveThrustScale, 1);
  assert.equal(base.disabledPdcIds.size, 0);
  assert.equal(base.fatalDestroyed, false);

  const drive = zones.find((z) => z.kind === 'drive')!;
  drive.hp = 0;
  drive.destroyed = true;

  const pdcTop = zones.find((z) => z.linkedPdcId === 'top')!;
  pdcTop.hp = 0;
  pdcTop.destroyed = true;

  const fuel = zones.find((z) => z.kind === 'fuel')!;
  fuel.onFire = true;

  const degraded = computeSubsystemMultipliers(zones);
  assert.ok(degraded.driveThrustScale < 0.5, 'expected destroyed drive to sharply reduce thrust');
  assert.ok(degraded.disabledPdcIds.has('top'), 'expected destroyed dorsal turret to disable top PDC');
  assert.ok(degraded.propellantLeakKgPerSec > 0, 'expected burning fuel tank to leak propellant');

  const bridge = zones.find((z) => z.kind === 'bridge')!;
  bridge.hp = 0;
  bridge.destroyed = true;
  const fatal = computeSubsystemMultipliers(zones);
  assert.equal(fatal.fatalDestroyed, true, 'expected destroyed bridge to trigger fatal loss');
});

test('createMissileFragmentChunks splits intercepted missile into 3 distinct pieces', () => {
  const chunks = createMissileFragmentChunks(
    { x: 10, y: 2, z: -50 },
    { x: 0, y: 0, z: 120 },
    { x: 0, y: 0, z: 1 },
    123
  );
  assert.equal(chunks.length, 3);
  const kinds = chunks.map((c) => c.kind).sort();
  assert.deepEqual(kinds, ['missile_bell', 'missile_nose', 'missile_tank']);
});

test('buildShipDamageZonesFromBlueprint and breakup chunks reflect custom modules', () => {
  const zones = buildShipDamageZonesFromBlueprint([
    {
      id: 'mod_bridge',
      label: 'Gunship Bridge',
      category: 'bridge',
      localPosition: { x: 0, y: 0, z: -4 },
      halfExtents: { x: 1.5, y: 1.2, z: 2.0 },
    },
    {
      id: 'mod_drive',
      label: 'Dual Epstein Drive',
      category: 'engine',
      localPosition: { x: 0, y: 0, z: 6 },
      halfExtents: { x: 2.2, y: 1.6, z: 2.5 },
    },
  ]);
  assert.equal(zones.length, 2);
  assert.equal(zones[0].kind, 'bridge');
  assert.equal(zones[1].kind, 'drive');

  const breakup = createShipBreakupChunks(zones, ZERO_VEC, IDENTITY_QUAT, ZERO_VEC, 55);
  assert.equal(breakup.length, 2);
});

test('level2 warhead cycling, decoy deployment, and shotgun PDC fire mode operate in sim', () => {
  const state = createInitialLevel2State({ isCombatArena: true });
  assert.equal(state.warheadType, 'ap_penetrator');
  assert.equal(cycleWarheadType(state), 'nuke_1mt');
  assert.equal(state.warheadType, 'nuke_1mt');
  setWarheadType(state, 'tungsten_dart');

  assert.equal(state.pdcFireMode, 'rotary');
  assert.equal(togglePdcFireMode(state), 'shotgun');
  assert.equal(state.pdcFireMode, 'shotgun');
  setPdcFireMode(state, 'rotary');

  // Ensure an alive enemy is targeted and launch a tungsten dart torpedo
  const enemy = state.enemies[0];
  assert.ok(enemy);
  enemy.worldPosition = { x: 0, y: 0, z: -380 };
  enemy.velocityWorld = { x: 0, y: 0, z: 0 };
  state.selectedEnemyId = enemy.id;
  state.firingSolutionReady = true;
  state.lockProgress01 = 1;

  let elapsed = 0;
  const mkParams = (overrides: Partial<Parameters<typeof stepLevel2Simulation>[1]> = {}) => {
    elapsed += 1 / 60;
    return {
      shipPrevPos: ZERO_VEC,
      shipTruePos: ZERO_VEC,
      shipVelWorld: ZERO_VEC,
      shipMassKg: 250000,
      shipOrientation: IDENTITY_QUAT,
      gVectorLocal: ZERO_VEC,
      manualAimWorldPoint: null,
      fireManualPdc: false,
      launchTorpedo: false,
      cycleTarget: false,
      reloadPdc: false,
      togglePdc: false,
      elapsedSec: elapsed,
      dt: 1 / 60,
      ...overrides,
    };
  };

  const res = stepLevel2Simulation(state, mkParams({ launchTorpedo: true }));

  assert.ok(res.event.torpedoLaunched, 'expected torpedo launch');
  const launched = state.torpedoes.find((t) => t.owner === 'player' && t.active && !t.isDecoy);
  assert.ok(launched, 'expected active player torpedo');
  assert.equal(launched.warheadType, 'tungsten_dart');

  // Advance until decoy deployment window (90m–620m range)
  let decoysSeen = 0;
  for (let i = 0; i < 60; i++) {
    stepLevel2Simulation(state, mkParams());
    decoysSeen = Math.max(decoysSeen, state.torpedoes.filter((t) => t.isDecoy && t.active).length);
    if (decoysSeen >= 4) break;
  }
  assert.equal(decoysSeen, 4, `expected 4 deployed tungsten decoy darts, got ${decoysSeen}`);

  // Switch to shotgun PDC mode and fire manual burst -> spawns pellet tracers
  setPdcFireMode(state, 'shotgun');
  state.pdcSystemActive = true;
  for (const p of state.pdcs) {
    p.deployProgress01 = 1;
    p.status = 'ready';
    p.fireCooldownSec = 0;
  }
  let shotgunFired = 0;
  for (let i = 0; i < 15; i++) {
    const r = stepLevel2Simulation(
      state,
      mkParams({ fireManualPdc: true, manualAimWorldPoint: { x: 0, y: 0, z: -200 } })
    );
    shotgunFired += r.event.shotgunFiredCount ?? 0;
    if (shotgunFired > 0) break;
  }
  assert.ok(shotgunFired > 0, 'expected shotgun PDC burst to fire');
  assert.ok(
    state.tracers.some((tr) => tr.active && tr.isPellet),
    'expected active shotgun pellet tracers'
  );
});

test('1 Mt nuke standoff detonate triggers replay and slow-motion near enemy', () => {
  const state = createInitialLevel2State({ isCombatArena: true });
  state.obstacles = [];
  setWarheadType(state, 'nuke_1mt');
  const enemy = state.enemies[0];
  enemy.worldPosition = { x: 0, y: 0, z: -180 };
  enemy.velocityWorld = { x: 0, y: 0, z: 0 };
  state.selectedEnemyId = enemy.id;
  state.firingSolutionReady = true;
  state.lockProgress01 = 1;

  let elapsed = 0;
  const mkParams = (launchTorpedo = false) => {
    elapsed += 1 / 60;
    return {
      shipPrevPos: ZERO_VEC,
      shipTruePos: ZERO_VEC,
      shipVelWorld: ZERO_VEC,
      shipMassKg: 250000,
      shipOrientation: IDENTITY_QUAT,
      gVectorLocal: ZERO_VEC,
      manualAimWorldPoint: null,
      fireManualPdc: false,
      launchTorpedo,
      cycleTarget: false,
      reloadPdc: false,
      togglePdc: false,
      elapsedSec: elapsed,
      dt: 1 / 60,
    };
  };

  stepLevel2Simulation(state, mkParams(true));

  let detonated = false;
  for (let i = 0; i < 180; i++) {
    const r = stepLevel2Simulation(state, mkParams(false));
    if (r.event.nukeDetonated) {
      detonated = true;
      break;
    }
  }
  assert.ok(detonated, 'expected 1 Mt nuke standoff detonation');
  assert.ok(state.lastEnemyReplay, 'expected War Thunder enemy damage replay record');
  assert.equal(state.lastEnemyReplay.outcome, 'standoff_blast');
  assert.ok(state.timeScale01 < 1, 'expected brief slow-mo bullet time after nuke blast');
});

test('fatal enemy torpedo hit on player records playerDeathReplay and death cause', () => {
  const state = createInitialLevel2State({ isCombatArena: true });
  state.hullHp = 20;
  // Spawn an enemy torpedo right on top of the player
  const torp = state.torpedoes.find((t) => !t.active)!;
  assert.ok(torp);
  torp.active = true;
  torp.owner = 'enemy';
  torp.worldPosition = { x: 0, y: 0, z: -2 };
  torp.velocityWorld = { x: 0, y: 0, z: 180 };
  torp.forwardWorld = { x: 0, y: 0, z: 1 };
  torp.lifeRemainingSec = 20;
  torp.ageSec = 1;
  torp.isDecoy = false;
  torp.warheadType = 'ap_penetrator';

  stepLevel2Simulation(state, {
    shipPrevPos: ZERO_VEC,
    shipTruePos: ZERO_VEC,
    shipVelWorld: ZERO_VEC,
    shipMassKg: 250000,
    shipOrientation: IDENTITY_QUAT,
    gVectorLocal: ZERO_VEC,
    manualAimWorldPoint: null,
    fireManualPdc: false,
    launchTorpedo: false,
    cycleTarget: false,
    reloadPdc: false,
    togglePdc: false,
    elapsedSec: 1,
    dt: 1 / 60,
  });

  assert.equal(state.playerDestroyed, true);
  assert.ok(state.playerDeathReplay, 'expected playerDeathReplay to be recorded');
  assert.ok(state.playerDeathCause.length > 0, 'expected non-empty playerDeathCause');
});
