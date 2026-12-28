import * as THREE from 'three';
import {
  PDC_MAX_TORPEDO_POOL,
  PDC_TRACER_POOL_SIZE,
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

const SPARK_POOL = 128;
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
  };
}

/**
 * Renders the complete Level 2 Orbital Debris & Missile Ambush arena:
 *  - Static and moving asteroids / derelict bulkhead trusses
 *  - Small destructible proximity hazards (red-orange flashing beacons)
 *  - 15 hostile missile corvettes
 *  - Pooled blueprint-accurate Expanse smart torpedoes with live micro-RCS jets
 *  - Pooled glowing Expanse 40mm caseless AP tracer streaks
 *  - Pooled kinetic & torpedo explosion bursts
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
    plumeOuterGeo: createEpsteinPlumeGeometry(0.56, 0.10, 6.2, 12, 3),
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

  // Explosion sparks pool
  const sparkGeo = new THREE.OctahedronGeometry(1.1, 0);
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xfb923c,
    transparent: true,
    opacity: 0.92,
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

  const spawnExplosion = (worldPos: DoubleVector3, large: boolean) => {
    const count = large ? 26 : 10;
    for (let i = 0; i < count; i++) {
      const s = sparks[sparkCursor];
      sparkCursor = (sparkCursor + 1) % SPARK_POOL;
      s.active = true;
      s.worldPos.x = worldPos.x;
      s.worldPos.y = worldPos.y;
      s.worldPos.z = worldPos.z;
      const theta = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = (large ? 58 : 28) * (0.4 + Math.random() * 0.9);
      s.vel.set(
        Math.sin(phi) * Math.cos(theta) * speed,
        Math.sin(phi) * Math.sin(theta) * speed,
        Math.cos(phi) * speed
      );
      s.age = 0;
      s.maxAge = large ? 0.72 + Math.random() * 0.45 : 0.34 + Math.random() * 0.2;
      s.scale = large ? 2.4 + Math.random() * 1.8 : 0.95 + Math.random() * 0.7;
    }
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

    // Trigger explosions from simulation events
    for (const exp of state.lastEvent.explosionPositions) {
      spawnExplosion(exp, state.lastEvent.enemyDestroyed || state.lastEvent.playerHitByMissile);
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

    // Update hostile missile ships (with live 3-nozzle Epstein drives & acceleration-driven RCS jets)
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
        const f = Math.max(0.05, e.koTimerSec / 0.65);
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
          p.scale.set(baseS * (0.9 + burnScale * 0.12), baseS * (0.9 + burnScale * 0.12), baseS * burnScale * flick);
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

    // Update Expanse smart torpedoes (with 2-layer torch plumes & directional micro-RCS vapor jets)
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

    // Update pooled 40mm AP caseless tracer streaks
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
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      tracerInstanced.setMatrixAt(tCount++, _dummy.matrix);
    }
    tracerInstanced.count = tCount;
    if (tCount > 0) tracerInstanced.instanceMatrix.needsUpdate = true;

    // Update explosion sparks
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
  };

  return {
    group,
    setVisible: (visible: boolean) => {
      group.visible = visible;
    },
    spawnExplosion,
    update,
    dispose: () => {
      scene.remove(group);
      for (const d of disposables) d.dispose();
    },
  };
}
