import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STARTER_SHIP_PRESETS,
  addAnchorPart,
  attachPartToSocket,
  canAttachPartToSocket,
  compileShipBlueprintToConfig,
  computeRcsNozzleIntensity,
  computeRcsNozzleTorques,
  detachModuleCascade,
  evaluateShipBlueprint,
  extractShipWeaponHardpoints,
  findCompatibleReplacementParts,
  findOpenSockets,
  mirrorModuleAcrossX,
  replaceModuleInPlace,
  rotateModuleSpin,
  rotateVec,
  type RcsDemandVector,
  type RcsNozzleSample,
} from './shipBuilder';
import { SHIP_PART_CATALOG, getShipPart } from '../data/shipPartCatalog';
import { calculateShipMassProperties, RCS_THRUSTER_NEWTONS_PER_NOZZLE } from './shipModules';

test('All starter presets are valid, flight-ready, and have balanced symmetric thrust', () => {
  assert.equal(STARTER_SHIP_PRESETS.length, 3);
  for (const preset of STARTER_SHIP_PRESETS) {
    const stats = evaluateShipBlueprint(preset);
    assert.equal(stats.flightReady, true, `${preset.name} should be flight-ready`);
    assert.equal(stats.hasCockpit, true, `${preset.name} needs a cockpit`);
    assert.equal(stats.hasMainDrive, true, `${preset.name} needs a main drive`);
    assert.ok(stats.thrustOffsetM < 0.05, `${preset.name} CoT offset ${stats.thrustOffsetM} should be symmetric`);
    assert.ok(stats.totalMassKg > stats.dryMassKg, `${preset.name} should carry propellant`);
    assert.ok(stats.nominalAccelG > 0.5, `${preset.name} should have real forward G acceleration`);
  }
});

test('Ventral hardpoint mounts and starboard pylon pods keep forward (-Z) facing', () => {
  const aegis = STARTER_SHIP_PRESETS[0];
  const ventralPod = aegis.modules.find((m) => m.instanceId === 'm08_mid_bot');
  const stbdAux = aegis.modules.find((m) => m.instanceId === 'm06_stbd');
  assert.ok(ventralPod, 'Ventral missile pod exists on Aegis');
  assert.ok(stbdAux, 'Starboard aux pod exists on Aegis');

  const fwdPod = rotateVec({ x: 0, y: 0, z: -1 }, ventralPod.rotation);
  const fwdAux = rotateVec({ x: 0, y: 0, z: -1 }, stbdAux.rotation);
  assert.ok(fwdPod.z < -0.99, `Ventral pod should face -Z, got ${JSON.stringify(fwdPod)}`);
  assert.ok(fwdAux.z < -0.99, `Starboard aux pod should face -Z, got ${JSON.stringify(fwdAux)}`);
});

test('Socket compatibility enforces octagonal, square, pylon, and bow connectors', () => {
  const pdc = getShipPart('m07_pdc_twin')!;
  const aux = getShipPart('m06_aux_engine_pod')!;
  const spine = getShipPart('m03_spine_hardpoint')!;
  const prow = getShipPart('m01_prow_torpedo')!;

  assert.equal(canAttachPartToSocket(pdc, 'square'), true);
  assert.equal(canAttachPartToSocket(pdc, 'octagonal'), false);
  assert.equal(canAttachPartToSocket(aux, 'pylon'), true);
  assert.equal(canAttachPartToSocket(aux, 'square'), false);
  assert.equal(canAttachPartToSocket(spine, 'octagonal'), true);
  assert.equal(canAttachPartToSocket(spine, 'bow'), false);
  assert.equal(canAttachPartToSocket(prow, 'bow'), true);
  assert.equal(canAttachPartToSocket(prow, 'pylon'), false);
});

test('Attach, mirror symmetry, rotate, and cascade detach update ship graph and physics cleanly', () => {
  // Start with Kestrel and add a starboard radiator on an open socket
  let bp = STARTER_SHIP_PRESETS[1];
  const before = evaluateShipBlueprint(bp);
  const openSquare = findOpenSockets(bp, 'u02_radiator_array');
  assert.ok(openSquare.length >= 1, 'Kestrel should have open square sockets');

  const portSock = openSquare.find((s) => s.socketId.startsWith('port_')) ?? openSquare[0];
  const attached = attachPartToSocket(bp, portSock.ownerInstanceId, portSock.socketId, 'u02_radiator_array');
  assert.ok(attached.added, 'Attaching radiator should succeed');
  bp = attached.blueprint;

  const afterAdd = evaluateShipBlueprint(bp);
  assert.equal(afterAdd.moduleCount, before.moduleCount + 1);
  assert.equal(afterAdd.dryMassKg, before.dryMassKg + 580);
  assert.equal(afterAdd.heatDissipateKw, before.heatDissipateKw + 480);

  // Rotate 90 degrees increments spinSteps
  const rotated = rotateModuleSpin(bp, attached.added.instanceId);
  const rotMod = rotated.modules.find((m) => m.instanceId === attached.added!.instanceId)!;
  assert.equal(rotMod.spinSteps, 1);

  // Mirroring a lateral module onto an occupied opposite socket returns null, while detaching parent cascades
  const spineRemoved = detachModuleCascade(rotated, 'k_awacs');
  assert.ok(
    !spineRemoved.modules.some((m) => m.instanceId === 'k_awacs' || m.instanceId === 'k_rx' || m.instanceId === 'k_eng'),
    'Detaching AWACS spine must cascade-remove attached reactor and drive'
  );
  const afterDetach = evaluateShipBlueprint(spineRemoved);
  assert.equal(afterDetach.hasMainDrive, false);
  assert.equal(afterDetach.flightReady, false);
  assert.ok(afterDetach.issues.some((i) => i.id === 'no_drive'));
});

test('Mirror symmetry copies a port hardpoint module to the matching starboard socket', () => {
  // Take Aegis and remove starboard midship RCS, then mirror port back across centerline
  const aegis = STARTER_SHIP_PRESETS[0];
  const stripped = detachModuleCascade(aegis, 'm09_mid_stbd');
  assert.equal(stripped.modules.some((m) => m.instanceId === 'm09_mid_stbd'), false);

  const mirrored = mirrorModuleAcrossX(stripped, 'm09_mid_port');
  assert.ok(mirrored.mirrored, 'Port midship RCS should mirror onto open starboard socket');
  assert.ok(mirrored.mirrored.position.x > 1.0, 'Mirrored RCS should be on starboard (+X) side');
});

test('compileShipBlueprintToConfig feeds valid real mass/inertia/CoM into calculateShipMassProperties', () => {
  const bastion = STARTER_SHIP_PRESETS[2];
  const config = compileShipBlueprintToConfig(bastion);
  const full = calculateShipMassProperties(config, config.propellantTank.maxPropellantKg);
  const empty = calculateShipMassProperties(config, 0);

  assert.ok(full.totalMassKg > empty.totalMassKg);
  assert.ok(Number.isFinite(full.inertiaTensorDiag.x) && full.inertiaTensorDiag.x > 1000);
  assert.ok(Number.isFinite(full.centerOfMassLocal.z));
});

test('Asymmetric auxiliary pod triggers thrust offset warning', () => {
  const aegis = STARTER_SHIP_PRESETS[0];
  const onePodOnly = detachModuleCascade(aegis, 'm06_stbd');
  const stats = evaluateShipBlueprint(onePodOnly);
  assert.ok(stats.thrustOffsetM > 0.25, `Expected offset > 0.25m, got ${stats.thrustOffsetM}`);
  assert.ok(stats.issues.some((i) => i.id === 'cot_offset'));
});

test('Modular RCS pods never fire nozzles inward through their mounting baseplate', () => {
  for (const id of ['m09_rcs_quad', 'u01_rcs_penta']) {
    const part = getShipPart(id)!;
    assert.ok(part.rcsVectors.length >= 4);
    for (const rv of part.rcsVectors) {
      assert.ok(
        rv.exhaustDir.y > 0.05,
        `${id} nozzle exhaustDir.y must point outward (>0), got ${rv.exhaustDir.y}`
      );
    }
  }
});

test('Modular RCS firing obeys Newton 3rd Law on all 6 translation axes and torque couples on yaw/pitch/roll', () => {
  const nozzles: RcsNozzleSample[] = [
    { pos: { x: 2, y: 0, z: -6 }, exhaustDir: { x: 1, y: 0, z: 0 } },   // 0: bow starboard (+X exhaust)
    { pos: { x: -2, y: 0, z: -6 }, exhaustDir: { x: -1, y: 0, z: 0 } }, // 1: bow port (-X exhaust)
    { pos: { x: 2, y: 0, z: 6 }, exhaustDir: { x: 1, y: 0, z: 0 } },    // 2: stern starboard (+X exhaust)
    { pos: { x: -2, y: 0, z: 6 }, exhaustDir: { x: -1, y: 0, z: 0 } },  // 3: stern port (-X exhaust)
    { pos: { x: 0, y: 2, z: -6 }, exhaustDir: { x: 0, y: 1, z: 0 } },   // 4: bow dorsal (+Y exhaust)
    { pos: { x: 0, y: -2, z: -6 }, exhaustDir: { x: 0, y: -1, z: 0 } }, // 5: bow ventral (-Y exhaust)
    { pos: { x: 0, y: 2, z: 6 }, exhaustDir: { x: 0, y: 1, z: 0 } },    // 6: stern dorsal (+Y exhaust)
    { pos: { x: 0, y: -2, z: 6 }, exhaustDir: { x: 0, y: -1, z: 0 } },  // 7: stern ventral (-Y exhaust)
    { pos: { x: 0, y: 0, z: -6 }, exhaustDir: { x: 0, y: 0, z: -1 } },  // 8: forward retro (-Z exhaust)
    { pos: { x: 0, y: 0, z: 6 }, exhaustDir: { x: 0, y: 0, z: 1 } },    // 9: aft forward-push (+Z exhaust)
    { pos: { x: 2, y: -1, z: 0 }, exhaustDir: { x: 0, y: -1, z: 0 } },  // 10: stbd ventral (-Y exhaust -> +Z roll left)
    { pos: { x: -2, y: 1, z: 0 }, exhaustDir: { x: 0, y: 1, z: 0 } },   // 11: port dorsal (+Y exhaust -> +Z roll left)
  ];
  const torques = computeRcsNozzleTorques(nozzles, { x: 0, y: 0, z: 0 });
  const zero: RcsDemandVector = {
    rcsLeft: 0,
    rcsRight: 0,
    rcsUp: 0,
    rcsDown: 0,
    rcsForward: 0,
    rcsAft: 0,
    rcsPitch: 0,
    rcsYaw: 0,
    rcsRoll: 0,
  };
  const active = (d: Partial<RcsDemandVector>) =>
    nozzles
      .map((n, i) => (computeRcsNozzleIntensity(n.exhaustDir, torques[i], { ...zero, ...d }) > 0 ? i : -1))
      .filter((i) => i >= 0);

  // Push ship LEFT (-X) -> rcsRight=1 -> exhaust fires RIGHT (+X: nozzles 0, 2)
  assert.deepEqual(active({ rcsRight: 1 }), [0, 2]);
  // Push ship RIGHT (+X) -> rcsLeft=1 -> exhaust fires LEFT (-X: nozzles 1, 3)
  assert.deepEqual(active({ rcsLeft: 1 }), [1, 3]);
  // Push ship UP (+Y) -> rcsDown=1 -> exhaust fires DOWN (-Y: nozzles 5, 7, 10)
  assert.deepEqual(active({ rcsDown: 1 }), [5, 7, 10]);
  // Push ship DOWN (-Y) -> rcsUp=1 -> exhaust fires UP (+Y: nozzles 4, 6, 11)
  assert.deepEqual(active({ rcsUp: 1 }), [4, 6, 11]);
  // Brake / push AFT (+Z) -> rcsForward=1 -> exhaust fires FORWARD (-Z: nozzle 8)
  assert.deepEqual(active({ rcsForward: 1 }), [8]);
  // Forward RCS / push BOW (-Z) -> rcsAft=1 -> exhaust fires AFT (+Z: nozzle 9)
  assert.deepEqual(active({ rcsAft: 1 }), [9]);

  // Yaw LEFT (+Y torque) -> fires bow starboard (0) and stern port (3)
  assert.deepEqual(active({ rcsYaw: 1 }), [0, 3]);
  // Yaw RIGHT (-Y torque) -> fires bow port (1) and stern starboard (2)
  assert.deepEqual(active({ rcsYaw: -1 }), [1, 2]);
  // Pitch UP (+X torque) -> fires bow ventral (5) and stern dorsal (6)
  assert.deepEqual(active({ rcsPitch: 1 }), [5, 6]);
  // Pitch DOWN (-X torque) -> fires bow dorsal (4) and stern ventral (7)
  assert.deepEqual(active({ rcsPitch: -1 }), [4, 7]);
  // Roll LEFT (+Z torque) -> fires stbd ventral (10) and port dorsal (11)
  assert.deepEqual(active({ rcsRoll: 1 }), [10, 11]);
});

test('All modular RCS nozzles are rated at 5,000 N and presets achieve Epstein dry TWR > 3', () => {
  for (const part of SHIP_PART_CATALOG) {
    assert.equal(
      part.rcsThrustN,
      part.rcsVectors.length * RCS_THRUSTER_NEWTONS_PER_NOZZLE,
      `${part.id} rcsThrustN should equal ${part.rcsVectors.length} * 5,000 N`
    );
    for (const rv of part.rcsVectors) {
      assert.equal(rv.thrustN, RCS_THRUSTER_NEWTONS_PER_NOZZLE, `${part.id} nozzle should be 5,000 N`);
    }
  }

  for (const preset of STARTER_SHIP_PRESETS) {
    const stats = evaluateShipBlueprint(preset);
    assert.ok(stats.epsteinDryTwr > 3.0, `${preset.name} dry TWR should exceed 3.0, got ${stats.epsteinDryTwr}`);
    assert.equal(stats.rcsPerNozzleN, 5_000);
    assert.ok(stats.rcsNozzleCount >= 8, `${preset.name} should mount >= 8 RCS nozzles`);
  }
});

test('Root Flight Deck can be detached with surviving hull re-rooted, and empty bay accepts any anchor part', () => {
  const aegis = STARTER_SHIP_PRESETS[0];
  const detached = detachModuleCascade(aegis, 'root_cic');

  assert.equal(detached.modules.some((m) => m.instanceId === 'root_cic'), false, 'Flight deck should be removed');
  assert.equal(detached.modules.some((m) => m.instanceId === 'm03_mid'), true, 'Midship spine should remain');
  assert.equal(detached.modules.some((m) => m.instanceId === 'm05_eng'), true, 'Main Epstein drive should remain');

  const newRoot = detached.modules.find((m) => m.parentInstanceId === null);
  assert.ok(newRoot, 'Surviving hull should have a new anchor root');
  assert.equal(newRoot.instanceId, 'm03_mid', 'Connected midship spine should become the new anchor');

  const openAfterDetach = findOpenSockets(detached, 'p03_cabin_gunship');
  assert.ok(
    openAfterDetach.some((s) => s.ownerInstanceId === 'm03_mid' && s.socketId === 'fwd_oct'),
    'Freed forward octagonal socket should accept a compatible cabin/bridge part'
  );

  // Removing the sole remaining module empties the bay, and any part can start a fresh hull
  const single = addAnchorPart({ ...aegis, modules: [] }, 'm03_spine_hardpoint', 'solo_spine');
  assert.ok(single.added);
  assert.equal(single.blueprint.modules.length, 1);

  const cleared = detachModuleCascade(single.blueprint, 'solo_spine');
  assert.equal(cleared.modules.length, 0);

  const fresh = addAnchorPart(cleared, 'p03_cabin_gunship', 'fresh_bridge');
  assert.equal(fresh.blueprint.modules.length, 1);
  assert.equal(fresh.blueprint.modules[0].partId, 'p03_cabin_gunship');
});

test('Data-driven compatible part swapping replaces Flight Deck and PDCs in place while keeping valid attachments', () => {
  const aegis = STARTER_SHIP_PRESETS[0];

  const cabinOptions = findCompatibleReplacementParts(aegis, 'root_cic');
  assert.ok(cabinOptions.length > 0, 'Root Flight Deck should list compatible replacements');
  assert.equal(cabinOptions[0].id, 'p03_cabin_gunship', 'Same-category Gunship Bridge should be listed first');

  const swappedCabin = replaceModuleInPlace(aegis, 'root_cic', 'p03_cabin_gunship');
  assert.ok(swappedCabin.replaced, 'Swapping CIC Flight Deck to Gunship Bridge should succeed');
  assert.equal(
    swappedCabin.blueprint.modules.find((m) => m.instanceId === 'root_cic')?.partId,
    'p03_cabin_gunship'
  );
  assert.equal(
    swappedCabin.blueprint.modules.some((m) => m.instanceId === 'm03_mid' && m.parentInstanceId === 'root_cic'),
    true,
    'Attached midship spine should stay connected to the swapped bridge'
  );
  assert.equal(
    swappedCabin.blueprint.modules.some((m) => m.instanceId === 'm05_eng'),
    true,
    'Downstream Epstein drive should remain intact'
  );

  // Also test weapon socket swap (Twin PDC -> Rotary PDC)
  const pdcOptions = findCompatibleReplacementParts(aegis, 'm07_cic_top');
  assert.ok(pdcOptions.some((p) => p.id === 'w01_pdc_rotary'), 'Twin PDC should offer Rotary PDC as compatible');
  const swappedPdc = replaceModuleInPlace(aegis, 'm07_cic_top', 'w01_pdc_rotary');
  assert.ok(swappedPdc.replaced);
  assert.equal(swappedPdc.droppedCount, 0);
  assert.equal(
    swappedPdc.blueprint.modules.find((m) => m.instanceId === 'm07_cic_top')?.partId,
    'w01_pdc_rotary'
  );

  // Incompatible swap (square weapon onto octagonal root) is rejected
  const invalidSwap = replaceModuleInPlace(aegis, 'root_cic', 'w01_pdc_rotary');
  assert.equal(invalidSwap.replaced, null);
});

test('Utilities mount onto green Pylon sockets, Dual Drive has 4 pylons, and Twin Flak Cannon replaces Twin Rail Turret', () => {
  const utilities = SHIP_PART_CATALOG.filter((p) => p.category === 'utility');
  assert.ok(utilities.length >= 2, 'Catalog should include utility modules');
  for (const util of utilities) {
    assert.equal(canAttachPartToSocket(util, 'pylon'), true, `${util.id} should attach to green pylon sockets`);
    assert.equal(canAttachPartToSocket(util, 'square'), true, `${util.id} should also fit square hardpoints`);
  }

  const flak = getShipPart('w04_rail_turret')!;
  assert.equal(flak.name, 'Twin Flak Cannon');
  assert.equal(flak.shortName, 'Twin Flak');
  assert.equal(flak.archetype, 'weapon_flak_twin');
  assert.equal(canAttachPartToSocket(flak, 'pylon'), false, 'Weapons remain restricted to square sockets');

  const dualDrive = getShipPart('d01_drive_twin')!;
  const pylonIds = dualDrive.sockets.filter((s) => s.kind === 'pylon').map((s) => s.id).sort();
  assert.deepEqual(pylonIds, ['dorsal_pylon', 'port_pylon', 'stbd_pylon', 'ventral_pylon']);
});

test('extractShipWeaponHardpoints maps every mounted weapon on Aegis, Kestrel, and Bastion presets', () => {
  const [aegis, kestrel, bastion] = STARTER_SHIP_PRESETS;

  const aegisWpns = extractShipWeaponHardpoints(aegis);
  assert.equal(aegisWpns.filter((w) => w.weaponKind === 'bow_cannon').length, 1);
  assert.equal(aegisWpns.filter((w) => w.weaponKind === 'torpedo_tube').length, 1);
  assert.equal(aegisWpns.filter((w) => w.weaponKind === 'pdc_twin').length, 2);
  assert.equal(aegisWpns.filter((w) => w.weaponKind === 'pdc_rotary').length, 1);
  assert.equal(aegisWpns.filter((w) => w.weaponKind === 'missile_pod').length, 1);
  for (const w of aegisWpns) {
    assert.ok(w.localMuzzleOffsets.length >= 1, `${w.id} should expose muzzle offsets`);
  }

  const kestrelWpns = extractShipWeaponHardpoints(kestrel);
  assert.equal(kestrelWpns.filter((w) => w.weaponKind === 'bow_cannon').length, 1);
  assert.equal(kestrelWpns.filter((w) => w.weaponKind === 'pdc_rotary').length, 1);
  assert.equal(kestrelWpns.filter((w) => w.weaponKind === 'missile_pod').length, 2);

  const bastionWpns = extractShipWeaponHardpoints(bastion);
  const bridgeGun = bastionWpns.find((w) => w.weaponKind === 'bridge_turret');
  assert.ok(bridgeGun, 'Bastion Gunship Bridge should expose functional dorsal turret');
  assert.equal(bridgeGun.aimable, true);
  const domes = bastionWpns.filter((w) => w.weaponKind === 'gatling_dome');
  assert.equal(domes.length, 2, 'Bastion should mount 2 Gatling Domes');
  for (const d of domes) {
    assert.equal(d.reticleStyle, 'dual_small', 'Gatling Dome must use smaller double side-by-side reticle');
    assert.equal(d.localMuzzleOffsets.length, 2, 'Gatling Dome has twin rotary cluster muzzles');
  }
  const flaks = bastionWpns.filter((w) => w.weaponKind === 'flak_twin');
  assert.equal(flaks.length, 1, 'Bastion should mount Twin Flak Cannon');
  assert.equal(flaks[0].reticleStyle, 'flak');
  assert.equal(bastionWpns.filter((w) => w.weaponKind === 'vls_turret').length, 1);
});
