import * as THREE from 'three';
import {
  PDC_MAX_TORPEDO_POOL,
  PDC_TRACER_POOL_SIZE,
  type DebrisChunkEvent,
  type ExplosionKind,
  type Level2State,
} from '../sim/level2System';
import type { DoubleVector3 } from '../sim/mathTypes';
import { createTorpedoMeshGroup, type TorpedoMeshVisual } from './weaponModels';
import {
  createEpsteinPlumeGeometry,
  createEpsteinPlumeMaterial,
  createExpandingRcsConeGeometry,
  createRcsVaporPlumeMaterial,
} from './thrusterShaders';

export interface Level2VisualsRig {
  group: THREE.Group;
  setVisible: (visible: boolean) => void;
  spawnExplosion: (worldPos: DoubleVector3, large: boolean) => void;
  spawnTypedExplosion: (worldPos: DoubleVector3, kind: ExplosionKind, radiusM: number) => void;
  spawnDebrisChunk: (chunk: DebrisChunkEvent) => void;
  update: (
    state: Level2State,
    originOffset: DoubleVector3,
    elapsedSec: number,
    dt: number,
    showEnemies?: boolean
  ) => void;
  dispose: () => void;
}

interface ExplosionSpark {
  active: boolean;
  worldPos: DoubleVector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  scale: number;
}

interface VacuumFlash {
  active: boolean;
  worldPos: DoubleVector3;
  age: number;
  maxAge: number;
  maxRadius: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

interface VacuumShockShell {
  active: boolean;
  worldPos: DoubleVector3;
  age: number;
  maxAge: number;
  maxRadius: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

interface DebrisChunkState {
  active: boolean;
  worldPos: DoubleVector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  scale: THREE.Vector3;
  age: number;
  maxAge: number;
  color: THREE.Color;
}

interface CryoVentPuff {
  active: boolean;
  worldPos: DoubleVector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  scale: number;
}

const SPARK_POOL = 192;
const FLASH_POOL = 14;
const SHOCK_POOL = 12;
const DEBRIS_POOL = 96;
const VENT_POOL = 80;
const _dummy = new THREE.Object3D();
const _dir = new THREE.Vector3();
const _fwdNegZ = new THREE.Vector3(0, 0, -1);
const _fwdPosZ = new THREE.Vector3(0, 0, 1);

function createRockyAsteroidGeometry(radius: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      1 +
      0.16 * Math.sin(x * 0.17 + seed * 1.7) +
      0.13 * Math.cos(y * 0.21 + seed * 2.9) +
      0.12 * Math.sin(z * 0.15 - seed * 1.3);
    pos.setXYZ(i, x * n, y * n, z * n);
  }
  geo.computeVertexNormals();
  return geo;
}

interface EnemyVisualEntry {
  root: THREE.Group;
  hullMat: THREE.MeshStandardMaterial;
  body: THREE.Mesh;
  plumes: THREE.Group[];
  rcsPort: THREE.Mesh;
  rcsStbd: THREE.Mesh;
  rcsDorsal: THREE.Mesh;
  rcsVentral: THREE.Mesh;
  prevVel: THREE.Vector3;
  hasPrevVel: boolean;
  ventAccum: number;
}

const _enemyAccel = new THREE.Vector3();
const _enemyQuatInv = new THREE.Quaternion();

function createEnemyCorvetteMesh(
  bodyGeo: THREE.BufferGeometry,
  wingGeo: THREE.BufferGeometry,
  engineGeo: THREE.BufferGeometry,
  plumeOuterGeo: THREE.BufferGeometry,
  plumeCoreGeo: THREE.BufferGeometry,
  rcsGeo: THREE.BufferGeometry,
  hullMat: THREE.MeshStandardMaterial,
  darkMat: THREE.Material,
  plumeOuterMat: THREE.Material,
  plumeCoreMat: THREE.Material,
  rcsMat: THREE.Material
): EnemyVisualEntry {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(bodyGeo, hullMat);
  const wings = new THREE.Mesh(wingGeo, darkMat);
  wings.position.set(0, 0, 1.5);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 5.2), darkMat);
  bridge.position.set(0, 2.6, -2.5);
  g.add(hull, wings, bridge);

  // 3 armored drive bells + 2-layer Expanse Epstein fusion plumes
  const bellOffsets: Array<[number, number, number, number]> = [
    [-4.5, 0, 11.2, 0.88],
    [4.5, 0, 11.2, 0.88],
    [0, 0, 11.8, 1.15],
  ];
  const plumes: THREE.Group[] = [];
  for (const [bx, by, bz, scale] of bellOffsets) {
    const bell = new THREE.Mesh(engineGeo, darkMat);
    bell.position.set(bx, by, bz);
    g.add(bell);

    const pGrp = new THREE.Group();
    pGrp.position.set(bx, by, bz + 1.0);
    pGrp.scale.setScalar(scale);
    const outer = new THREE.Mesh(plumeOuterGeo, plumeOuterMat);
    const core = new THREE.Mesh(plumeCoreGeo, plumeCoreMat);
    pGrp.add(outer, core);
    g.add(pGrp);
    plumes.push(pGrp);
  }

  // Forward/midship quad RCS vapor jets fired from orbital acceleration maneuvers
  const rcsPort = new THREE.Mesh(rcsGeo, rcsMat);
  rcsPort.position.set(-3.2, 0.0, -5.2);
  rcsPort.rotation.z = Math.PI / 2;
  rcsPort.visible = false;

  const rcsStbd = new THREE.Mesh(rcsGeo, rcsMat);
  rcsStbd.position.set(3.2, 0.0, -5.2);
  rcsStbd.rotation.z = -Math.PI / 2;
  rcsStbd.visible = false;

  const rcsDorsal = new THREE.Mesh(rcsGeo, rcsMat);
  rcsDorsal.position.set(0, 2.6, -5.8);
  rcsDorsal.visible = false;

  const rcsVentral = new THREE.Mesh(rcsGeo, rcsMat);
  rcsVentral.position.set(0, -2.4, -5.8);
  rcsVentral.rotation.z = Math.PI;
  rcsVentral.visible = false;

  g.add(rcsPort, rcsStbd, rcsDorsal, rcsVentral);

  return {
    root: g,
    hullMat,
    body: hull,
    plumes,
    rcsPort,
    rcsStbd,
    rcsDorsal,
    rcsVentral,
    prevVel: new THREE.Vector3(),
    hasPrevVel: false,
    ventAccum: 0,
  };
}

/**
 * Renders the complete Level 2 Orbital Debris & Missile Ambush arena:
 *  - Static and moving asteroids / derelict bulkhead trusses
 *  - Small destructible proximity hazards (red-orange flashing beacons)
 *  - 15 hostile missile corvettes with cryo venting jets when breached
 *  - Pooled Expanse smart torpedoes (plus slim tungsten decoy darts)
 *  - Pooled glowing Expanse 40mm caseless AP / shotgun pellet streaks
 *  - Expanse vacuum explosions: blinding thermal flash spheres + thin expanding ionization shock shells
 *  - Ballistic tumbling armor plate & split missile fragment debris chunk pool
 */
export function createLevel2Visuals(scene: THREE.Scene): Level2VisualsRig {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);
  const disposables: Array<{ dispose: () => void }> = [];

  // Shared materials (dark Belt basalt & weathered hull steel for crisp contrast against tracers & reticles)
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x3f4754,
    roughness: 0.94,
    metalness: 0.14,
    flatShading: true,
  });
  const debrisMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.62,
    metalness: 0.68,
    flatShading: true,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xea580c,
    emissiveIntensity: 0.85,
    roughness: 0.4,
    metalness: 0.45,
  });
  const flashMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xf97316,
    emissiveIntensity: 1.6,
    roughness: 0.3,
    metalness: 0.2,
  });
  const enemyDarkMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.4,
    metalness: 0.72,
  });
  const enemyGlowMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  disposables.push(rockMat, debrisMat, hazardMat, flashMat, enemyDarkMat, enemyGlowMat);

  // Obstacles (built lazily/matched by array index to initial Level2State)
  const obstacleMeshes: Array<{ mesh: THREE.Object3D; baseMat: THREE.Material }> = [];
  let obstaclesBuiltForCount = 0;

  // Shared Expanse Epstein drive & supersonic RCS vapor shaders for enemies and smart torpedoes
  const enemyPlumeOuterGeo = createEpsteinPlumeGeometry(1.55, 0.24, 14.5, 16, 4);
  const enemyPlumeCoreGeo = createEpsteinPlumeGeometry(0.75, 0.08, 8.8, 12, 3);
  const enemyRcsGeo = createExpandingRcsConeGeometry(0.14, 0.85, 5.8, 8);
  const enemyPlumeOuterMat = createEpsteinPlumeMaterial({
    coreColor: 0xfed7aa,
    outerColor: 0xdc2626,
    overburnColor: 0xfef3c7,
    baseAlpha: 0.82,
    diamondCount: 4.5,
    scrollSpeed: 16,
    edgePower: 1.35,
    isInnerCore: false,
  });
  const enemyPlumeCoreMat = createEpsteinPlumeMaterial({
    coreColor: 0xffffff,
    outerColor: 0xf97316,
    overburnColor: 0xffffff,
    baseAlpha: 0.96,
    diamondCount: 5.5,
    scrollSpeed: 22,
    edgePower: 1.0,
    isInnerCore: true,
  });
  const sharedRcsVaporMat = createRcsVaporPlumeMaterial({
    coreColor: 0xffffff,
    vaporColor: 0xbae6fd,
    baseAlpha: 0.78,
  });
  disposables.push(
    enemyPlumeOuterGeo,
    enemyPlumeCoreGeo,
    enemyRcsGeo,
    enemyPlumeOuterMat,
    enemyPlumeCoreMat,
    sharedRcsVaporMat
  );

  // Enemy ships
  const enemyBodyGeo = new THREE.ConeGeometry(5.6, 24, 6);
  enemyBodyGeo.rotateX(-Math.PI / 2);
  const enemyWingGeo = new THREE.BoxGeometry(16, 1.4, 8.5);
  const enemyEngGeo = new THREE.CylinderGeometry(1.4, 1.8, 2.2, 8);
  enemyEngGeo.rotateX(Math.PI / 2);
  disposables.push(enemyBodyGeo, enemyWingGeo, enemyEngGeo);

  const enemyMeshes: EnemyVisualEntry[] = [];
  for (let i = 0; i < 16; i++) {
    const hullMat = new THREE.MeshStandardMaterial({
      color: 0x3f4c5c,
      roughness: 0.46,
      metalness: 0.6,
    });
    disposables.push(hullMat);
    const vis = createEnemyCorvetteMesh(
      enemyBodyGeo,
      enemyWingGeo,
      enemyEngGeo,
      enemyPlumeOuterGeo,
      enemyPlumeCoreGeo,
      enemyRcsGeo,
      hullMat,
      enemyDarkMat,
      enemyPlumeOuterMat,
      enemyPlumeCoreMat,
      sharedRcsVaporMat
    );
    vis.root.visible = false;
    group.add(vis.root);
    enemyMeshes.push(vis);
  }

  // Shared torpedo geometries & Expanse torch/RCS shader materials
  const torpShared = {
    bodyGeo: new THREE.CylinderGeometry(0.58, 0.58, 5.2, 8).rotateX(Math.PI / 2),
    noseGeo: new THREE.CylinderGeometry(0.28, 0.58, 1.5, 8).rotateX(Math.PI / 2),
    lensGeo: new THREE.CylinderGeometry(0.18, 0.18, 0.18, 10).rotateX(Math.PI / 2),
    collarGeo: new THREE.CylinderGeometry(0.64, 0.64, 0.24, 8).rotateX(Math.PI / 2),
    railGeo: new THREE.BoxGeometry(0.14, 0.14, 2.6),
    rcsPodGeo: new THREE.BoxGeometry(0.32, 0.32, 0.72),
    finGeo: new THREE.BoxGeometry(0.28, 0.12, 1.15),
    bellGeo: new THREE.CylinderGeometry(0.36, 0.62, 1.45, 12).rotateX(Math.PI / 2),
    plumeOuterGeo: createEpsteinPlumeGeometry(0.56, 0.1, 6.2, 12, 3),
    plumeCoreGeo: createEpsteinPlumeGeometry(0.28, 0.03, 3.8, 10, 2),
    rcsJetGeo: createExpandingRcsConeGeometry(0.08, 0.42, 2.35, 8),
    darkMat: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.36, metalness: 0.78 }),
    hazardMat: new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.42, metalness: 0.3 }),
    lensMat: new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    plumePlayerOuterMat: createEpsteinPlumeMaterial({
      coreColor: 0xe0f2fe,
      outerColor: 0x38bdf8,
      overburnColor: 0xffffff,
      baseAlpha: 0.88,
      diamondCount: 4.5,
      scrollSpeed: 22,
      edgePower: 1.25,
      isInnerCore: false,
    }),
    plumePlayerCoreMat: createEpsteinPlumeMaterial({
      coreColor: 0xffffff,
      outerColor: 0x7dd3fc,
      overburnColor: 0xffffff,
      baseAlpha: 0.98,
      diamondCount: 5.5,
      scrollSpeed: 28,
      edgePower: 0.95,
      isInnerCore: true,
    }),
    plumeEnemyOuterMat: createEpsteinPlumeMaterial({
      coreColor: 0xfef3c7,
      outerColor: 0xf97316,
      overburnColor: 0xffffff,
      baseAlpha: 0.9,
      diamondCount: 4.5,
      scrollSpeed: 22,
      edgePower: 1.25,
      isInnerCore: false,
    }),
    plumeEnemyCoreMat: createEpsteinPlumeMaterial({
      coreColor: 0xffffff,
      outerColor: 0xfb923c,
      overburnColor: 0xffffff,
      baseAlpha: 0.98,
      diamondCount: 5.5,
      scrollSpeed: 28,
      edgePower: 0.95,
      isInnerCore: true,
    }),
    rcsJetMat: sharedRcsVaporMat,
  };
  disposables.push(
    torpShared.bodyGeo,
    torpShared.noseGeo,
    torpShared.lensGeo,
    torpShared.collarGeo,
    torpShared.railGeo,
    torpShared.rcsPodGeo,
    torpShared.finGeo,
    torpShared.bellGeo,
    torpShared.plumeOuterGeo,
    torpShared.plumeCoreGeo,
    torpShared.rcsJetGeo,
    torpShared.darkMat,
    torpShared.hazardMat,
    torpShared.lensMat,
    torpShared.plumePlayerOuterMat,
    torpShared.plumePlayerCoreMat,
    torpShared.plumeEnemyOuterMat,
    torpShared.plumeEnemyCoreMat
  );

  const torpedoVisuals: TorpedoMeshVisual[] = [];
  for (let i = 0; i < PDC_MAX_TORPEDO_POOL; i++) {
    const v = createTorpedoMeshGroup(torpShared, disposables);
    v.root.visible = false;
    group.add(v.root);
    torpedoVisuals.push(v);
  }

  // Expanse-style hypervelocity 40mm caseless AP tracer streaks (golden-white elongated bolts)
  const tracerGeo = new THREE.CylinderGeometry(0.14, 0.14, 19.5, 5);
  tracerGeo.rotateX(Math.PI / 2);
  const tracerMat = new THREE.MeshBasicMaterial({
    color: 0xffe4a3,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(tracerGeo, tracerMat);
  const tracerInstanced = new THREE.InstancedMesh(tracerGeo, tracerMat, PDC_TRACER_POOL_SIZE);
  tracerInstanced.frustumCulled = false;
  tracerInstanced.count = 0;
  group.add(tracerInstanced);

  // Ballistic molten shrapnel / spark pool (zero air drag in vacuum!)
  const sparkGeo = new THREE.OctahedronGeometry(0.95, 0);
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xfde68a,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(sparkGeo, sparkMat);
  const sparkInstanced = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_POOL);
  sparkInstanced.frustumCulled = false;
  sparkInstanced.count = 0;
  group.add(sparkInstanced);

  const sparks: ExplosionSpark[] = [];
  for (let i = 0; i < SPARK_POOL; i++) {
    sparks.push({
      active: false,
      worldPos: { x: 0, y: 0, z: 0 },
      vel: new THREE.Vector3(),
      age: 0,
      maxAge: 0.6,
      scale: 1,
    });
  }
  let sparkCursor = 0;

  // Vacuum thermal flash spheres (blinding instant white-blue/amber burst fading rapidly — no billowing smoke)
  const flashSphereGeo = new THREE.SphereGeometry(1, 16, 12);
  disposables.push(flashSphereGeo);
  const flashes: VacuumFlash[] = [];
  for (let i = 0; i < FLASH_POOL; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xf0f9ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(flashSphereGeo, mat);
    mesh.visible = false;
    group.add(mesh);
    disposables.push(mat);
    flashes.push({
      active: false,
      worldPos: { x: 0, y: 0, z: 0 },
      age: 0,
      maxAge: 0.28,
      maxRadius: 16,
      mesh,
      mat,
    });
  }
  let flashCursor = 0;

  // Thin expanding ionization/shock shells (authentic Expanse vacuum nuclear/intercept wave)
  const shockShellGeo = new THREE.SphereGeometry(1, 20, 14);
  disposables.push(shockShellGeo);
  const shocks: VacuumShockShell[] = [];
  for (let i = 0; i < SHOCK_POOL; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0,
      wireframe: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(shockShellGeo, mat);
    mesh.visible = false;
    group.add(mesh);
    disposables.push(mat);
    shocks.push({
      active: false,
      worldPos: { x: 0, y: 0, z: 0 },
      age: 0,
      maxAge: 0.55,
      maxRadius: 28,
      mesh,
      mat,
    });
  }
  let shockCursor = 0;

  // Tumbling physical debris chunks (peeled armor belts, severed hull modules, split missile nose/tank/bell)
  const debrisBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const debrisChunkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.55,
    metalness: 0.72,
  });
  disposables.push(debrisBoxGeo, debrisChunkMat);
  const debrisInstanced = new THREE.InstancedMesh(debrisBoxGeo, debrisChunkMat, DEBRIS_POOL);
  debrisInstanced.frustumCulled = false;
  debrisInstanced.count = 0;
  group.add(debrisInstanced);

  const debrisPool: DebrisChunkState[] = [];
  for (let i = 0; i < DEBRIS_POOL; i++) {
    debrisPool.push({
      active: false,
      worldPos: { x: 0, y: 0, z: 0 },
      vel: new THREE.Vector3(),
      rot: new THREE.Euler(),
      angVel: new THREE.Vector3(),
      scale: new THREE.Vector3(1, 1, 1),
      age: 0,
      maxAge: 7,
      color: new THREE.Color(0x64748b),
    });
  }
  let debrisCursor = 0;

  // Cryo venting vapor puffs (pale blue gas jets streaming from ruptured fuel tanks)
  const ventGeo = new THREE.OctahedronGeometry(0.65, 0);
  const ventMat = new THREE.MeshBasicMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(ventGeo, ventMat);
  const ventInstanced = new THREE.InstancedMesh(ventGeo, ventMat, VENT_POOL);
  ventInstanced.frustumCulled = false;
  ventInstanced.count = 0;
  group.add(ventInstanced);

  const ventPool: CryoVentPuff[] = [];
  for (let i = 0; i < VENT_POOL; i++) {
    ventPool.push({
      active: false,
      worldPos: { x: 0, y: 0, z: 0 },
      vel: new THREE.Vector3(),
      age: 0,
      maxAge: 1.0,
      scale: 1,
    });
  }
  let ventCursor = 0;

  const spawnDebrisChunk = (chunk: DebrisChunkEvent) => {
    const d = debrisPool[debrisCursor];
    debrisCursor = (debrisCursor + 1) % DEBRIS_POOL;
    d.active = true;
    d.worldPos.x = chunk.worldPos.x;
    d.worldPos.y = chunk.worldPos.y;
    d.worldPos.z = chunk.worldPos.z;
    d.vel.set(chunk.velWorld.x, chunk.velWorld.y, chunk.velWorld.z);
    d.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    d.angVel.set(chunk.angVel.x, chunk.angVel.y, chunk.angVel.z);
    d.scale.set(chunk.scale.x, chunk.scale.y, chunk.scale.z);
    d.age = 0;
    d.maxAge = chunk.lifetimeSec;
    d.color.setHex(chunk.colorHex);
  };

  const spawnTypedExplosion = (worldPos: DoubleVector3, kind: ExplosionKind, radiusM: number) => {
    const isNuke = kind === 'nuke_1mt';
    const isLarge = isNuke || kind === 'cookoff' || kind === 'hull_breach';

    // 1. Instant blinding vacuum thermal flash core (NO billowing fireball)
    const fl = flashes[flashCursor];
    flashCursor = (flashCursor + 1) % FLASH_POOL;
    fl.active = true;
    fl.worldPos.x = worldPos.x;
    fl.worldPos.y = worldPos.y;
    fl.worldPos.z = worldPos.z;
    fl.age = 0;
    fl.maxAge = isNuke ? 0.58 : isLarge ? 0.28 : 0.16;
    fl.maxRadius = isNuke
      ? Math.max(48, radiusM * 0.42)
      : kind === 'cookoff'
      ? 22
      : kind === 'flak_airburst'
      ? 12
      : 9;
    fl.mat.color.setHex(
      isNuke ? 0xffffff : kind === 'ap_penetration' ? 0xe0f2fe : kind === 'flak_airburst' ? 0xfef3c7 : 0xfed7aa
    );
    fl.mesh.visible = true;

    // 2. Thin expanding ionization / shock shell in vacuum
    const sh = shocks[shockCursor];
    shockCursor = (shockCursor + 1) % SHOCK_POOL;
    sh.active = true;
    sh.worldPos.x = worldPos.x;
    sh.worldPos.y = worldPos.y;
    sh.worldPos.z = worldPos.z;
    sh.age = 0;
    sh.maxAge = isNuke ? 1.15 : isLarge ? 0.48 : 0.28;
    sh.maxRadius = isNuke ? Math.max(95, radiusM) : Math.max(12, radiusM * 1.15);
    sh.mat.color.setHex(isNuke ? 0x93c5fd : kind === 'cookoff' ? 0xfb923c : 0xbae6fd);
    sh.mesh.visible = true;

    // 3. Ballistic hypervelocity molten shrapnel sparks (straight vacuum trajectories, zero air drag!)
    const count = isNuke ? 48 : isLarge ? 28 : 12;
    for (let i = 0; i < count; i++) {
      const s = sparks[sparkCursor];
      sparkCursor = (sparkCursor + 1) % SPARK_POOL;
      s.active = true;
      s.worldPos.x = worldPos.x;
      s.worldPos.y = worldPos.y;
      s.worldPos.z = worldPos.z;
      const theta = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = (isNuke ? 185 : isLarge ? 95 : 52) * (0.45 + Math.random() * 0.9);
      s.vel.set(
        Math.sin(phi) * Math.cos(theta) * speed,
        Math.sin(phi) * Math.sin(theta) * speed,
        Math.cos(phi) * speed
      );
      s.age = 0;
      s.maxAge = isNuke ? 1.4 + Math.random() * 0.8 : isLarge ? 0.85 + Math.random() * 0.5 : 0.42 + Math.random() * 0.25;
      s.scale = isNuke ? 2.6 + Math.random() * 2.2 : isLarge ? 1.6 + Math.random() * 1.2 : 0.85 + Math.random() * 0.6;
    }
  };

  const spawnExplosion = (worldPos: DoubleVector3, large: boolean) => {
    spawnTypedExplosion(worldPos, large ? 'cookoff' : 'small_intercept', large ? 26 : 12);
  };

  const ensureObstaclesBuilt = (state: Level2State) => {
    if (obstaclesBuiltForCount === state.obstacles.length) return;
    for (const old of obstacleMeshes) {
      group.remove(old.mesh);
    }
    obstacleMeshes.length = 0;

    for (let i = 0; i < state.obstacles.length; i++) {
      const obs = state.obstacles[i];
      let mesh: THREE.Object3D;
      let baseMat: THREE.Material;
      if (obs.kind === 'hazard') {
        const g = new THREE.OctahedronGeometry(obs.radiusMeters, 0);
        const ringGeo = new THREE.TorusGeometry(obs.radiusMeters * 0.86, obs.radiusMeters * 0.12, 6, 12);
        disposables.push(g, ringGeo);
        const grp = new THREE.Group();
        const core = new THREE.Mesh(g, hazardMat);
        const band = new THREE.Mesh(ringGeo, debrisMat);
        band.rotation.x = Math.PI * 0.5;
        grp.add(core, band);
        mesh = grp;
        baseMat = hazardMat;
      } else if (obs.kind === 'debris') {
        const grp = new THREE.Group();
        const plateGeo = new THREE.BoxGeometry(obs.radiusMeters * 1.45, obs.radiusMeters * 0.36, obs.radiusMeters * 1.85);
        const beamGeo = new THREE.BoxGeometry(obs.radiusMeters * 1.6, obs.radiusMeters * 0.24, obs.radiusMeters * 0.26);
        const ribGeo = new THREE.BoxGeometry(obs.radiusMeters * 0.28, obs.radiusMeters * 0.65, obs.radiusMeters * 1.65);
        disposables.push(plateGeo, beamGeo, ribGeo);
        const plate = new THREE.Mesh(plateGeo, debrisMat);
        const beamF = new THREE.Mesh(beamGeo, rockMat);
        beamF.position.set(0, obs.radiusMeters * 0.28, -obs.radiusMeters * 0.62);
        const beamA = new THREE.Mesh(beamGeo, rockMat);
        beamA.position.set(0, obs.radiusMeters * 0.28, obs.radiusMeters * 0.62);
        const rib = new THREE.Mesh(ribGeo, enemyDarkMat);
        rib.position.set(-obs.radiusMeters * 0.32, obs.radiusMeters * 0.14, 0);
        grp.add(plate, beamF, beamA, rib);
        mesh = grp;
        baseMat = debrisMat;
      } else {
        const g = createRockyAsteroidGeometry(obs.radiusMeters, obs.id);
        const tint = new THREE.MeshStandardMaterial({
          color: obs.id % 3 === 0 ? 0x4b4744 : obs.id % 3 === 1 ? 0x3d4653 : 0x52555c,
          roughness: 0.92 + (obs.id % 3) * 0.02,
          metalness: 0.12 + (obs.id % 2) * 0.08,
          flatShading: true,
        });
        disposables.push(g, tint);
        const m = new THREE.Mesh(g, tint);
        mesh = m;
        baseMat = tint;
      }
      group.add(mesh);
      obstacleMeshes.push({ mesh, baseMat });
    }
    obstaclesBuiltForCount = state.obstacles.length;
  };

  const update = (
    state: Level2State,
    originOffset: DoubleVector3,
    elapsedSec: number,
    dt: number,
    showEnemies = true
  ) => {
    ensureObstaclesBuilt(state);

    // Trigger typed Expanse vacuum explosions (dedupe if pendingExplosions supplied)
    if (state.lastEvent.pendingExplosions && state.lastEvent.pendingExplosions.length > 0) {
      for (const exp of state.lastEvent.pendingExplosions) {
        spawnTypedExplosion(exp.worldPos, exp.kind, exp.radiusM);
      }
    } else {
      for (const exp of state.lastEvent.explosionPositions) {
        spawnExplosion(exp, state.lastEvent.enemyDestroyed || state.lastEvent.playerHitByMissile);
      }
    }

    // Spawn ballistic armor/module/missile breakup debris chunks
    if (state.lastEvent.pendingDebrisChunks && state.lastEvent.pendingDebrisChunks.length > 0) {
      for (const ch of state.lastEvent.pendingDebrisChunks) {
        spawnDebrisChunk(ch);
      }
    }

    // Update obstacles & hazards
    for (let i = 0; i < state.obstacles.length; i++) {
      const obs = state.obstacles[i];
      const entry = obstacleMeshes[i];
      if (!entry) continue;
      if (obs.destroyed) {
        entry.mesh.visible = false;
        continue;
      }
      entry.mesh.visible = true;
      entry.mesh.position.set(
        obs.worldPosition.x - originOffset.x,
        obs.worldPosition.y - originOffset.y,
        obs.worldPosition.z - originOffset.z
      );
      entry.mesh.rotation.set(
        elapsedSec * obs.tumbleRate.x + obs.id,
        elapsedSec * obs.tumbleRate.y + obs.id * 0.7,
        elapsedSec * obs.tumbleRate.z
      );
      const flashTarget =
        entry.mesh instanceof THREE.Mesh
          ? entry.mesh
          : entry.mesh.children[0] instanceof THREE.Mesh
          ? entry.mesh.children[0]
          : null;
      if (flashTarget) {
        flashTarget.material =
          obs.destructible && obs.hitFlashTimerSec > 0 ? flashMat : entry.baseMat;
      }
    }

    // Update shared Expanse propulsion shader clocks
    enemyPlumeOuterMat.uniforms.uTime.value = elapsedSec;
    enemyPlumeCoreMat.uniforms.uTime.value = elapsedSec;
    sharedRcsVaporMat.uniforms.uTime.value = elapsedSec;
    torpShared.plumePlayerOuterMat.uniforms.uTime.value = elapsedSec;
    torpShared.plumePlayerCoreMat.uniforms.uTime.value = elapsedSec;
    torpShared.plumeEnemyOuterMat.uniforms.uTime.value = elapsedSec;
    torpShared.plumeEnemyCoreMat.uniforms.uTime.value = elapsedSec;

    // Update hostile missile ships (with live 3-nozzle Epstein drives, RCS jets, & venting plumes)
    for (let i = 0; i < enemyMeshes.length; i++) {
      const vis = enemyMeshes[i];
      if (!vis) continue;
      const e = showEnemies ? state.enemies[i] : undefined;
      if (!e || (e.destroyed && e.koTimerSec <= 0)) {
        vis.root.visible = false;
        vis.hasPrevVel = false;
        continue;
      }
      vis.root.visible = true;
      vis.root.position.set(
        e.worldPosition.x - originOffset.x,
        e.worldPosition.y - originOffset.y,
        e.worldPosition.z - originOffset.z
      );
      if (e.destroyed) {
        const f = Math.max(0.05, e.koTimerSec / 0.85);
        vis.root.scale.setScalar(f);
        vis.root.rotation.x += dt * 4.2;
        vis.root.rotation.z += dt * 5.0;
        for (const p of vis.plumes) p.visible = false;
        vis.rcsPort.visible = false;
        vis.rcsStbd.visible = false;
        vis.rcsDorsal.visible = false;
        vis.rcsVentral.visible = false;
      } else {
        vis.root.scale.setScalar(1);
        vis.root.quaternion.set(e.orientation.x, e.orientation.y, e.orientation.z, e.orientation.w);

        const speed = Math.hypot(e.velocityWorld.x, e.velocityWorld.y, e.velocityWorld.z);
        const burnScale = Math.min(1.5, 0.55 + (speed / 28) * 0.65);
        for (let pIdx = 0; pIdx < vis.plumes.length; pIdx++) {
          const p = vis.plumes[pIdx];
          p.visible = true;
          const baseS = pIdx === 2 ? 1.15 : 0.88;
          const flick = 0.92 + 0.16 * Math.sin(elapsedSec * 46 + i * 1.3 + pIdx * 1.9);
          p.scale.set(
            baseS * (0.9 + burnScale * 0.12),
            baseS * (0.9 + burnScale * 0.12),
            baseS * burnScale * flick
          );
        }

        // Emit pale-blue cryo venting plumes if enemy fuel/reactor zones are leaking or burning
        const leaking = e.damageZones?.some((z) => z.onFire || (z.kind === 'fuel' && z.hp < z.maxHp * 0.6));
        if (leaking) {
          vis.ventAccum += dt;
          if (vis.ventAccum >= 0.08) {
            vis.ventAccum = 0;
            const vp = ventPool[ventCursor];
            ventCursor = (ventCursor + 1) % VENT_POOL;
            vp.active = true;
            vp.worldPos.x = e.worldPosition.x + (Math.random() - 0.5) * 4;
            vp.worldPos.y = e.worldPosition.y + (Math.random() - 0.5) * 3;
            vp.worldPos.z = e.worldPosition.z + (Math.random() - 0.5) * 4;
            vp.vel.set(
              e.velocityWorld.x + (Math.random() - 0.5) * 18,
              e.velocityWorld.y + (Math.random() - 0.5) * 18,
              e.velocityWorld.z + (Math.random() - 0.5) * 18
            );
            vp.age = 0;
            vp.maxAge = 0.9 + Math.random() * 0.4;
            vp.scale = 1.4 + Math.random() * 1.1;
          }
        }

        // Compute ship-local orbital acceleration to fire realistic RCS attitude puffs
        if (vis.hasPrevVel && dt > 1e-4) {
          _enemyAccel.set(
            (e.velocityWorld.x - vis.prevVel.x) / dt,
            (e.velocityWorld.y - vis.prevVel.y) / dt,
            (e.velocityWorld.z - vis.prevVel.z) / dt
          );
          _enemyQuatInv.copy(vis.root.quaternion).invert();
          _enemyAccel.applyQuaternion(_enemyQuatInv);
          const latPulse = 0.85 + 0.3 * Math.sin(elapsedSec * 52 + i * 2.4);
          const rcsShow = (v: number) => Math.abs(v) > 0.25;
          vis.rcsPort.visible = rcsShow(_enemyAccel.x) && _enemyAccel.x > 0;
          vis.rcsStbd.visible = rcsShow(_enemyAccel.x) && _enemyAccel.x < 0;
          vis.rcsDorsal.visible = rcsShow(_enemyAccel.y) && _enemyAccel.y < 0;
          vis.rcsVentral.visible = rcsShow(_enemyAccel.y) && _enemyAccel.y > 0;
          if (vis.rcsPort.visible) vis.rcsPort.scale.set(1, Math.min(1.5, 0.7 + Math.abs(_enemyAccel.x) * 0.28) * latPulse, 1);
          if (vis.rcsStbd.visible) vis.rcsStbd.scale.set(1, Math.min(1.5, 0.7 + Math.abs(_enemyAccel.x) * 0.28) * latPulse, 1);
          if (vis.rcsDorsal.visible) vis.rcsDorsal.scale.set(1, Math.min(1.5, 0.7 + Math.abs(_enemyAccel.y) * 0.28) * latPulse, 1);
          if (vis.rcsVentral.visible) vis.rcsVentral.scale.set(1, Math.min(1.5, 0.7 + Math.abs(_enemyAccel.y) * 0.28) * latPulse, 1);
        } else {
          vis.rcsPort.visible = false;
          vis.rcsStbd.visible = false;
          vis.rcsDorsal.visible = false;
          vis.rcsVentral.visible = false;
        }
        vis.prevVel.set(e.velocityWorld.x, e.velocityWorld.y, e.velocityWorld.z);
        vis.hasPrevVel = true;
      }
      vis.body.material = e.hitFlashTimerSec > 0 ? flashMat : vis.hullMat;
    }

    // Update Expanse smart torpedoes (slim scale for decoy tungsten darts!)
    for (let i = 0; i < state.torpedoes.length; i++) {
      const t = state.torpedoes[i];
      const vis = torpedoVisuals[i];
      if (!vis) continue;
      if (!t.active) {
        vis.root.visible = false;
        continue;
      }
      vis.root.visible = true;
      vis.root.position.set(
        t.worldPosition.x - originOffset.x,
        t.worldPosition.y - originOffset.y,
        t.worldPosition.z - originOffset.z
      );
      if (t.isDecoy) {
        vis.root.scale.set(0.42, 0.42, 1.15);
      } else if (t.warheadType === 'nuke_1mt') {
        vis.root.scale.set(1.28, 1.28, 1.2);
      } else {
        vis.root.scale.set(1, 1, 1);
      }
      _dir.set(t.forwardWorld.x, t.forwardWorld.y, t.forwardWorld.z);
      if (_dir.lengthSq() > 1e-4) {
        _dir.normalize();
        vis.root.quaternion.setFromUnitVectors(_fwdNegZ, _dir);
      }
      vis.setBurnAndRcs(
        t.owner,
        t.driveBurn01,
        t.rcs.pitch,
        t.rcs.yaw,
        t.rcs.intensity,
        t.avoidingObstacle,
        t.flightMode === 'eject',
        elapsedSec
      );
    }

    // Update pooled 40mm AP caseless tracer streaks & compact shotgun pellets
    let tCount = 0;
    for (let i = 0; i < state.tracers.length; i++) {
      const r = state.tracers[i];
      if (!r.active) continue;
      _dummy.position.set(
        r.worldPosition.x - originOffset.x,
        r.worldPosition.y - originOffset.y,
        r.worldPosition.z - originOffset.z
      );
      _dir.set(r.velocityWorld.x, r.velocityWorld.y, r.velocityWorld.z);
      if (_dir.lengthSq() > 1e-4) {
        _dir.normalize();
        _dummy.quaternion.setFromUnitVectors(_fwdPosZ, _dir);
      }
      if (r.isPellet) {
        _dummy.scale.set(0.75, 0.75, 0.24);
      } else if (r.isFlak) {
        _dummy.scale.set(1.5, 1.5, 0.65);
      } else {
        _dummy.scale.set(1, 1, 1);
      }
      _dummy.updateMatrix();
      tracerInstanced.setMatrixAt(tCount++, _dummy.matrix);
    }
    tracerInstanced.count = tCount;
    if (tCount > 0) tracerInstanced.instanceMatrix.needsUpdate = true;

    // Update blinding thermal flash spheres
    for (let i = 0; i < FLASH_POOL; i++) {
      const fl = flashes[i];
      if (!fl.active) continue;
      fl.age += dt;
      if (fl.age >= fl.maxAge) {
        fl.active = false;
        fl.mesh.visible = false;
        continue;
      }
      const p = fl.age / fl.maxAge;
      fl.mesh.position.set(
        fl.worldPos.x - originOffset.x,
        fl.worldPos.y - originOffset.y,
        fl.worldPos.z - originOffset.z
      );
      const r = Math.max(0.2, fl.maxRadius * (0.25 + 0.75 * Math.pow(p, 0.35)));
      fl.mesh.scale.setScalar(r);
      fl.mat.opacity = Math.max(0, (1 - p) * (1 - p) * 0.96);
    }

    // Update thin expanding ionization shock shells
    for (let i = 0; i < SHOCK_POOL; i++) {
      const sh = shocks[i];
      if (!sh.active) continue;
      sh.age += dt;
      if (sh.age >= sh.maxAge) {
        sh.active = false;
        sh.mesh.visible = false;
        continue;
      }
      const p = sh.age / sh.maxAge;
      sh.mesh.position.set(
        sh.worldPos.x - originOffset.x,
        sh.worldPos.y - originOffset.y,
        sh.worldPos.z - originOffset.z
      );
      sh.mesh.scale.setScalar(Math.max(0.5, sh.maxRadius * Math.pow(p, 0.62)));
      sh.mat.opacity = Math.max(0, (1 - p) * 0.28);
    }

    // Update ballistic shrapnel sparks (zero air drag!)
    let sCount = 0;
    for (let i = 0; i < SPARK_POOL; i++) {
      const s = sparks[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        continue;
      }
      s.worldPos.x += s.vel.x * dt;
      s.worldPos.y += s.vel.y * dt;
      s.worldPos.z += s.vel.z * dt;
      const life = 1 - s.age / s.maxAge;
      _dummy.position.set(
        s.worldPos.x - originOffset.x,
        s.worldPos.y - originOffset.y,
        s.worldPos.z - originOffset.z
      );
      _dummy.rotation.set(s.age * 4, s.age * 3, 0);
      _dummy.scale.setScalar(s.scale * life);
      _dummy.updateMatrix();
      sparkInstanced.setMatrixAt(sCount++, _dummy.matrix);
    }
    sparkInstanced.count = sCount;
    if (sCount > 0) sparkInstanced.instanceMatrix.needsUpdate = true;

    // Update tumbling armor/module/missile debris chunk pool
    let dCount = 0;
    for (let i = 0; i < DEBRIS_POOL; i++) {
      const d = debrisPool[i];
      if (!d.active) continue;
      d.age += dt;
      if (d.age >= d.maxAge) {
        d.active = false;
        continue;
      }
      d.worldPos.x += d.vel.x * dt;
      d.worldPos.y += d.vel.y * dt;
      d.worldPos.z += d.vel.z * dt;
      d.rot.x += d.angVel.x * dt;
      d.rot.y += d.angVel.y * dt;
      d.rot.z += d.angVel.z * dt;
      const fade = d.age > d.maxAge * 0.72 ? 1 - (d.age - d.maxAge * 0.72) / (d.maxAge * 0.28) : 1;
      _dummy.position.set(
        d.worldPos.x - originOffset.x,
        d.worldPos.y - originOffset.y,
        d.worldPos.z - originOffset.z
      );
      _dummy.rotation.copy(d.rot);
      _dummy.scale.set(d.scale.x * fade, d.scale.y * fade, d.scale.z * fade);
      _dummy.updateMatrix();
      debrisInstanced.setMatrixAt(dCount, _dummy.matrix);
      debrisInstanced.setColorAt(dCount, d.color);
      dCount += 1;
    }
    debrisInstanced.count = dCount;
    if (dCount > 0) {
      debrisInstanced.instanceMatrix.needsUpdate = true;
      if (debrisInstanced.instanceColor) debrisInstanced.instanceColor.needsUpdate = true;
    }

    // Update cold-gas cryo venting plumes
    let vCount = 0;
    for (let i = 0; i < VENT_POOL; i++) {
      const vp = ventPool[i];
      if (!vp.active) continue;
      vp.age += dt;
      if (vp.age >= vp.maxAge) {
        vp.active = false;
        continue;
      }
      vp.worldPos.x += vp.vel.x * dt;
      vp.worldPos.y += vp.vel.y * dt;
      vp.worldPos.z += vp.vel.z * dt;
      const p = vp.age / vp.maxAge;
      _dummy.position.set(
        vp.worldPos.x - originOffset.x,
        vp.worldPos.y - originOffset.y,
        vp.worldPos.z - originOffset.z
      );
      _dummy.rotation.set(vp.age, vp.age * 1.4, 0);
      _dummy.scale.setScalar(vp.scale * (0.6 + p * 2.2) * (1 - p * 0.45));
      _dummy.updateMatrix();
      ventInstanced.setMatrixAt(vCount++, _dummy.matrix);
    }
    ventInstanced.count = vCount;
    if (vCount > 0) ventInstanced.instanceMatrix.needsUpdate = true;
  };

  return {
    group,
    setVisible: (visible: boolean) => {
      group.visible = visible;
    },
    spawnExplosion,
    spawnTypedExplosion,
    spawnDebrisChunk,
    update,
    dispose: () => {
      scene.remove(group);
      for (const d of disposables) d.dispose();
    },
  };
}
