import * as THREE from 'three';
import {
  TURRET_MAX_PROJECTILES,
  type CollectiblePod,
  type CombatStepEvent,
  type ProjectileBolt,
  type TargetDrone,
} from '../sim/combatSystem';
import type { DoubleVector3 } from '../sim/mathTypes';

export interface CombatVisualsRig {
  spawnHitBurst: (worldPos: DoubleVector3, isKill: boolean) => void;
  update: (
    targets: TargetDrone[],
    collectibles: CollectiblePod[],
    projectiles: ProjectileBolt[],
    originOffset: DoubleVector3,
    combatEvt: CombatStepEvent,
    elapsedSec: number,
    dt: number
  ) => void;
  dispose: () => void;
}

const TARGET_POOL_SIZE = 6;
const COLLECTIBLE_POOL_SIZE = 6;
const SPARK_POOL_SIZE = 96;

interface SparkParticle {
  active: boolean;
  worldPos: DoubleVector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  scale: number;
}

const _dummy = new THREE.Object3D();
const _dir = new THREE.Vector3();
// Geometry for bolts/cannons/rockets is rotated so +Z points downrange
const _boltForwardAxis = new THREE.Vector3(0, 0, 1);

/**
 * Renders composite armored target drones, pooled hypervelocity PDS tracers,
 * Twin Bow Railgun streaks, Guided VLS Micro-Rockets, and hit spark bursts.
 */
export function createCombatVisuals(scene: THREE.Scene): CombatVisualsRig {
  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Target Drone Composite Meshes
  const targetsGroup = new THREE.Group();
  scene.add(targetsGroup);

  const droneHullGeo = new THREE.OctahedronGeometry(4.2, 0);
  const droneRingGeo = new THREE.TorusGeometry(6.2, 0.58, 6, 8);
  const droneCoreGeo = new THREE.SphereGeometry(2.1, 14, 12);
  const droneFinGeo = new THREE.BoxGeometry(11.6, 0.65, 2.2);

  const hullMatBase = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.55,
    metalness: 0.62,
  });
  const ringMatBase = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.35,
    metalness: 0.8,
  });
  const coreMatBase = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xea580c,
    emissiveIntensity: 0.9,
    roughness: 0.25,
    metalness: 0.2,
  });
  const flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  disposables.push(
    droneHullGeo,
    droneRingGeo,
    droneCoreGeo,
    droneFinGeo,
    hullMatBase,
    ringMatBase,
    coreMatBase,
    flashMat
  );

  const droneVisuals: Array<{
    root: THREE.Group;
    hull: THREE.Mesh;
    ring: THREE.Mesh;
    core: THREE.Mesh;
    hullMat: THREE.MeshStandardMaterial;
  }> = [];

  for (let i = 0; i < TARGET_POOL_SIZE; i++) {
    const root = new THREE.Group();
    const hullMat = hullMatBase.clone();
    disposables.push(hullMat);

    const hull = new THREE.Mesh(droneHullGeo, hullMat);
    const ring = new THREE.Mesh(droneRingGeo, ringMatBase);
    const core = new THREE.Mesh(droneCoreGeo, coreMatBase);
    const finA = new THREE.Mesh(droneFinGeo, hullMat);
    const finB = new THREE.Mesh(droneFinGeo, hullMat);
    finB.rotation.z = Math.PI / 2;

    root.visible = false;
    root.add(hull, ring, core, finA, finB);
    targetsGroup.add(root);
    droneVisuals.push({ root, hull, ring, core, hullMat });
  }

  // 1b. Collectible Fuel / Salvage Pods (Glowing Emerald-Teal Beacons)
  const collectibleGeo = new THREE.OctahedronGeometry(3.2, 0);
  const collectibleRingGeo = new THREE.TorusGeometry(5.2, 0.35, 6, 16);
  const collectibleCoreMat = new THREE.MeshStandardMaterial({
    color: 0x34d399,
    emissive: 0x10b981,
    emissiveIntensity: 1.05,
    roughness: 0.25,
    metalness: 0.3,
  });
  const collectibleRingMat = new THREE.MeshBasicMaterial({
    color: 0x6ee7b7,
    transparent: true,
    opacity: 0.72,
  });
  disposables.push(collectibleGeo, collectibleRingGeo, collectibleCoreMat, collectibleRingMat);

  const collectibleVisuals: Array<{ root: THREE.Group; ring: THREE.Mesh }> = [];
  for (let i = 0; i < COLLECTIBLE_POOL_SIZE; i++) {
    const root = new THREE.Group();
    const core = new THREE.Mesh(collectibleGeo, collectibleCoreMat);
    const ring = new THREE.Mesh(collectibleRingGeo, collectibleRingMat);
    root.visible = false;
    root.add(core, ring);
    scene.add(root);
    collectibleVisuals.push({ root, ring });
  }

  // 2A. Pooled PDS Tracer Bolts (Warm Amber InstancedMesh)
  const boltGeo = new THREE.CylinderGeometry(0.16, 0.16, 11.5, 6);
  boltGeo.rotateX(Math.PI / 2);
  const boltMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  disposables.push(boltGeo, boltMat);
  const boltInstanced = new THREE.InstancedMesh(boltGeo, boltMat, TURRET_MAX_PROJECTILES);
  boltInstanced.frustumCulled = false;
  boltInstanced.count = 0;
  scene.add(boltInstanced);

  // 2B. Pooled Bow Railgun Cannon Streaks (Bright Cyan AP Slugs)
  const cannonGeo = new THREE.CylinderGeometry(0.24, 0.24, 22, 8);
  cannonGeo.rotateX(Math.PI / 2);
  const cannonMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  disposables.push(cannonGeo, cannonMat);
  const cannonInstanced = new THREE.InstancedMesh(cannonGeo, cannonMat, TURRET_MAX_PROJECTILES);
  cannonInstanced.frustumCulled = false;
  cannonInstanced.count = 0;
  scene.add(cannonInstanced);

  // 2C. Pooled Guided Micro-Rockets (Orange-Red Burner Missiles)
  const rocketGeo = new THREE.ConeGeometry(0.45, 5.5, 8);
  rocketGeo.rotateX(Math.PI / 2);
  const rocketMat = new THREE.MeshBasicMaterial({ color: 0xfb923c });
  disposables.push(rocketGeo, rocketMat);
  const rocketInstanced = new THREE.InstancedMesh(rocketGeo, rocketMat, TURRET_MAX_PROJECTILES);
  rocketInstanced.frustumCulled = false;
  rocketInstanced.count = 0;
  scene.add(rocketInstanced);

  // 3. Pooled Hit / Explosion Sparks Ring Buffer (InstancedMesh)
  const sparkGeo = new THREE.OctahedronGeometry(0.65, 0);
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xfb923c,
    transparent: true,
    opacity: 0.9,
  });
  disposables.push(sparkGeo, sparkMat);
  const sparkInstanced = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_POOL_SIZE);
  sparkInstanced.frustumCulled = false;
  sparkInstanced.count = 0;
  scene.add(sparkInstanced);

  const sparks: SparkParticle[] = [];
  for (let i = 0; i < SPARK_POOL_SIZE; i++) {
    sparks.push({
      active: false,
      worldPos: { x: 0, y: 0, z: 0 },
      vel: new THREE.Vector3(),
      age: 0,
      maxAge: 0.5,
      scale: 1,
    });
  }
  let sparkCursor = 0;

  const spawnHitBurst = (worldPos: DoubleVector3, isKill: boolean) => {
    const count = isKill ? 24 : 8;
    for (let i = 0; i < count; i++) {
      const s = sparks[sparkCursor];
      sparkCursor = (sparkCursor + 1) % SPARK_POOL_SIZE;
      s.active = true;
      s.worldPos.x = worldPos.x;
      s.worldPos.y = worldPos.y;
      s.worldPos.z = worldPos.z;
      const theta = (i / count) * Math.PI * 2 + Math.random() * 0.6;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = (isKill ? 38 : 22) * (0.5 + Math.random() * 0.9);
      s.vel.set(
        Math.sin(phi) * Math.cos(theta) * speed,
        Math.sin(phi) * Math.sin(theta) * speed,
        Math.cos(phi) * speed
      );
      s.age = 0;
      s.maxAge = isKill ? 0.65 + Math.random() * 0.35 : 0.28 + Math.random() * 0.18;
      s.scale = isKill ? 1.6 + Math.random() * 1.4 : 0.75 + Math.random() * 0.5;
    }
  };

  const update = (
    targets: TargetDrone[],
    collectibles: CollectiblePod[],
    projectiles: ProjectileBolt[],
    originOffset: DoubleVector3,
    combatEvt: CombatStepEvent,
    elapsedSec: number,
    dt: number
  ) => {
    if (combatEvt.hitPositionWorld) {
      spawnHitBurst(combatEvt.hitPositionWorld, combatEvt.targetDestroyed);
    }

    // Update target drones (hide any unused pool slots so empty arrays never leave meshes at origin)
    for (let i = 0; i < TARGET_POOL_SIZE; i++) {
      const vis = droneVisuals[i];
      if (!vis) continue;
      const t = targets[i];
      if (!t || (t.destroyed && t.koTimerSec <= 0)) {
        vis.root.visible = false;
        continue;
      }

      vis.root.visible = true;
      vis.root.position.set(
        t.worldPosition.x - originOffset.x,
        t.worldPosition.y - originOffset.y,
        t.worldPosition.z - originOffset.z
      );

      const baseScale = t.radiusMeters / 7.5;
      if (t.destroyed) {
        const frac = Math.max(0.01, t.koTimerSec / 0.4);
        vis.root.scale.setScalar(baseScale * frac);
        vis.root.rotation.x += dt * 7.5;
        vis.root.rotation.z += dt * 6.0;
      } else {
        vis.root.scale.setScalar(baseScale);
        vis.root.rotation.y = elapsedSec * 0.45 + i;
        vis.ring.rotation.x = elapsedSec * 0.8 + i;
      }

      vis.hull.material = t.hitFlashTimerSec > 0 ? flashMat : vis.hullMat;
    }

    // Update Collectible Salvage / Propellant Pods (hide unused pool slots)
    for (let i = 0; i < COLLECTIBLE_POOL_SIZE; i++) {
      const vis = collectibleVisuals[i];
      if (!vis) continue;
      const pod = collectibles[i];
      if (!pod || (pod.collected && pod.pickupBurstTimerSec <= 0)) {
        vis.root.visible = false;
        continue;
      }

      vis.root.visible = true;
      vis.root.position.set(
        pod.worldPosition.x - originOffset.x,
        pod.worldPosition.y - originOffset.y,
        pod.worldPosition.z - originOffset.z
      );
      if (pod.collected) {
        const frac = Math.max(0.01, pod.pickupBurstTimerSec / 0.45);
        vis.root.scale.setScalar(1 + (1 - frac) * 1.4);
        vis.root.rotation.y += dt * 12;
      } else {
        vis.root.scale.setScalar(1);
        vis.root.rotation.y = elapsedSec * 1.1 + i * 0.9;
        vis.ring.rotation.x = elapsedSec * 1.6;
        vis.ring.rotation.z = elapsedSec * 0.9;
      }
    }

    // Update active projectiles split by kind (PDS, Cannon, Rocket)
    let boltCount = 0;
    let cannonCount = 0;
    let rocketCount = 0;

    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      if (!p.active) continue;

      _dummy.position.set(
        p.worldPosition.x - originOffset.x,
        p.worldPosition.y - originOffset.y,
        p.worldPosition.z - originOffset.z
      );
      _dir.set(p.velocityWorld.x, p.velocityWorld.y, p.velocityWorld.z);
      if (_dir.lengthSq() > 1e-4) {
        _dir.normalize();
        _dummy.quaternion.setFromUnitVectors(_boltForwardAxis, _dir);
      }
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();

      if (p.kind === 'cannon') {
        cannonInstanced.setMatrixAt(cannonCount++, _dummy.matrix);
      } else if (p.kind === 'rocket') {
        rocketInstanced.setMatrixAt(rocketCount++, _dummy.matrix);
      } else {
        boltInstanced.setMatrixAt(boltCount++, _dummy.matrix);
      }
    }

    boltInstanced.count = boltCount;
    if (boltCount > 0) boltInstanced.instanceMatrix.needsUpdate = true;
    cannonInstanced.count = cannonCount;
    if (cannonCount > 0) cannonInstanced.instanceMatrix.needsUpdate = true;
    rocketInstanced.count = rocketCount;
    if (rocketCount > 0) rocketInstanced.instanceMatrix.needsUpdate = true;

    // Update pooled hit sparks
    let sparkCount = 0;
    for (let i = 0; i < SPARK_POOL_SIZE; i++) {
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

      const lifeFrac = 1 - s.age / s.maxAge;
      _dummy.position.set(
        s.worldPos.x - originOffset.x,
        s.worldPos.y - originOffset.y,
        s.worldPos.z - originOffset.z
      );
      _dummy.rotation.set(s.age * 5, s.age * 3, 0);
      _dummy.scale.setScalar(s.scale * lifeFrac);
      _dummy.updateMatrix();
      sparkInstanced.setMatrixAt(sparkCount++, _dummy.matrix);
    }
    sparkInstanced.count = sparkCount;
    if (sparkCount > 0) sparkInstanced.instanceMatrix.needsUpdate = true;
  };

  return {
    spawnHitBurst,
    update,
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
