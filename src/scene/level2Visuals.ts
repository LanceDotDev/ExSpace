import * as THREE from 'three';
import {
  PDC_MAX_TORPEDO_POOL,
  PDC_TRACER_POOL_SIZE,
  type Level2State,
} from '../sim/level2System';
import type { DoubleVector3 } from '../sim/mathTypes';
import { createTorpedoMeshGroup, type TorpedoMeshVisual } from './weaponModels';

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

function createEnemyCorvetteMesh(
  bodyGeo: THREE.BufferGeometry,
  wingGeo: THREE.BufferGeometry,
  engineGeo: THREE.BufferGeometry,
  hullMat: THREE.MeshStandardMaterial,
  darkMat: THREE.Material,
  glowMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(bodyGeo, hullMat);
  const wings = new THREE.Mesh(wingGeo, darkMat);
  wings.position.set(0, 0, 1.5);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 5.2), darkMat);
  bridge.position.set(0, 2.6, -2.5);
  const engL = new THREE.Mesh(engineGeo, glowMat);
  engL.position.set(-4.5, 0, 11.2);
  const engR = new THREE.Mesh(engineGeo, glowMat);
  engR.position.set(4.5, 0, 11.2);
  const engC = new THREE.Mesh(engineGeo, glowMat);
  engC.position.set(0, 0, 11.8);
  g.add(hull, wings, bridge, engL, engR, engC);
  return g;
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

  // Enemy ships
  const enemyBodyGeo = new THREE.ConeGeometry(5.6, 24, 6);
  enemyBodyGeo.rotateX(-Math.PI / 2);
  const enemyWingGeo = new THREE.BoxGeometry(16, 1.4, 8.5);
  const enemyEngGeo = new THREE.CylinderGeometry(1.4, 1.8, 2.2, 8);
  enemyEngGeo.rotateX(Math.PI / 2);
  disposables.push(enemyBodyGeo, enemyWingGeo, enemyEngGeo);

  const enemyMeshes: Array<{ root: THREE.Group; hullMat: THREE.MeshStandardMaterial; body: THREE.Mesh }> = [];
  for (let i = 0; i < 16; i++) {
    const hullMat = new THREE.MeshStandardMaterial({
      color: 0x3f4c5c,
      roughness: 0.46,
      metalness: 0.6,
    });
    disposables.push(hullMat);
    const root = createEnemyCorvetteMesh(
      enemyBodyGeo,
      enemyWingGeo,
      enemyEngGeo,
      hullMat,
      enemyDarkMat,
      enemyGlowMat
    );
    root.visible = false;
    group.add(root);
    enemyMeshes.push({ root, hullMat, body: root.children[0] as THREE.Mesh });
  }

  // Shared torpedo geometries & materials
  const torpShared = {
    bodyGeo: new THREE.CylinderGeometry(0.58, 0.58, 5.2, 8).rotateX(Math.PI / 2),
    noseGeo: new THREE.CylinderGeometry(0.28, 0.58, 1.5, 8).rotateX(Math.PI / 2),
    lensGeo: new THREE.CylinderGeometry(0.18, 0.18, 0.18, 10).rotateX(Math.PI / 2),
    collarGeo: new THREE.CylinderGeometry(0.64, 0.64, 0.24, 8).rotateX(Math.PI / 2),
    railGeo: new THREE.BoxGeometry(0.14, 0.14, 2.6),
    rcsPodGeo: new THREE.BoxGeometry(0.32, 0.32, 0.72),
    finGeo: new THREE.BoxGeometry(0.28, 0.12, 1.15),
    bellGeo: new THREE.CylinderGeometry(0.36, 0.62, 1.45, 12).rotateX(Math.PI / 2),
    plumeGeo: new THREE.ConeGeometry(0.58, 4.2, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, 2.1),
    rcsJetGeo: new THREE.ConeGeometry(0.22, 1.5, 8, 1, true).translate(0, 0.75, 0),
    darkMat: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.36, metalness: 0.78 }),
    hazardMat: new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.42, metalness: 0.3 }),
    lensMat: new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    plumePlayerMat: new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    plumeEnemyMat: new THREE.MeshBasicMaterial({
      color: 0xfb7185,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    rcsJetMat: new THREE.MeshBasicMaterial({
      color: 0xfef3c7,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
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
    torpShared.plumeGeo,
    torpShared.rcsJetGeo,
    torpShared.darkMat,
    torpShared.hazardMat,
    torpShared.lensMat,
    torpShared.plumePlayerMat,
    torpShared.plumeEnemyMat,
    torpShared.rcsJetMat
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

    // Update hostile missile ships (hide pool slots when showEnemies is false or unused)
    for (let i = 0; i < enemyMeshes.length; i++) {
      const vis = enemyMeshes[i];
      if (!vis) continue;
      const e = showEnemies ? state.enemies[i] : undefined;
      if (!e || (e.destroyed && e.koTimerSec <= 0)) {
        vis.root.visible = false;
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
      } else {
        vis.root.scale.setScalar(1);
        vis.root.quaternion.set(e.orientation.x, e.orientation.y, e.orientation.z, e.orientation.w);
      }
      vis.body.material = e.hitFlashTimerSec > 0 ? flashMat : vis.hullMat;
    }

    // Update Expanse smart torpedoes (with micro-RCS jets)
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
      vis.setBurnAndRcs(t.owner, t.driveBurn01, t.rcs.intensity, t.avoidingObstacle, elapsedSec);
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
