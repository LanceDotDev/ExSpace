import * as THREE from 'three';

export interface DeployablePdcVisual {
  mountGroup: THREE.Group;
  deployGroup: THREE.Group;
  yawGroup: THREE.Group;
  pitchGroup: THREE.Group;
  barrelSpinGroup: THREE.Group;
  flashGroup: THREE.Group;
  /** Updates deploy/retract lift, gimbal slew, 6-barrel rotation, and muzzle flash */
  update: (
    deployProgress01: number,
    yawRad: number,
    pitchRad: number,
    barrelSpinAngleRad: number,
    flashVisible: boolean,
    elapsedSec: number
  ) => void;
}

export interface SharedWeaponMaterials {
  armorMat: THREE.Material;
  trimArmorMat: THREE.Material;
  darkFrameMat: THREE.Material;
  nozzleMat: THREE.Material;
  hazardMat: THREE.Material;
  sensorGlassMat: THREE.Material;
  muzzleFlashMat: THREE.MeshBasicMaterial;
  registerOuterPart?: (mesh: THREE.Mesh, solidMat: THREE.Material, addWireframe?: boolean) => void;
}

/**
 * Builds a single deployable 40mm Caseless AP Rotary PDC assembly modeled after the blueprint:
 *  - Square bolted base deck plate over cylindrical recessed turret well
 *  - Vertically translating deploy carriage (`deployProgress01`: 0 stowed -> 1 deployed)
 *  - Angled twin-arm gimbal yoke
 *  - Louvered blocky receiver housing + rear cooling fins
 *  - Starboard dual-lens EO/IR + radar sensor pod
 *  - Port cylindrical servo/ammo drum + curved ribbed feed chute
 *  - Rotating 6-barrel Gatling bundle + 2 clamp rings + bronze-collared slotted muzzle brake
 */
export function createDeployablePdcAssembly(
  mats: SharedWeaponMaterials,
  disposables: Array<{ dispose: () => void }>,
  options: {
    position: [number, number, number];
    rotationEuler: [number, number, number];
    scale?: number;
  }
): DeployablePdcVisual {
  const mountGroup = new THREE.Group();
  mountGroup.position.set(...options.position);
  mountGroup.rotation.set(...options.rotationEuler);
  if (options.scale) mountGroup.scale.setScalar(options.scale);

  // Reusable geometries cached per factory invocation
  const basePlateGeo = new THREE.BoxGeometry(1.16, 0.1, 1.16);
  const boltGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.14, 6);
  const wellGeo = new THREE.CylinderGeometry(0.46, 0.48, 0.36, 12);
  const turntableGeo = new THREE.CylinderGeometry(0.42, 0.46, 0.12, 12);
  const yokeArmGeo = new THREE.BoxGeometry(0.11, 0.42, 0.34);
  const receiverGeo = new THREE.BoxGeometry(0.42, 0.36, 0.72);
  const receiverTopGeo = new THREE.BoxGeometry(0.32, 0.08, 0.56);
  const receiverLouverGeo = new THREE.BoxGeometry(0.45, 0.2, 0.035);
  const sensorPodGeo = new THREE.BoxGeometry(0.18, 0.3, 0.26);
  const sensorLensGeo = new THREE.CylinderGeometry(0.055, 0.06, 0.06, 10);
  sensorLensGeo.rotateX(Math.PI / 2);
  const drumGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.26, 12);
  drumGeo.rotateZ(Math.PI / 2);
  const feedChuteGeo = new THREE.BoxGeometry(0.1, 0.22, 0.18);
  const barrelGeo = new THREE.CylinderGeometry(0.022, 0.024, 1.32, 6);
  barrelGeo.rotateX(Math.PI / 2);
  const clampRingGeo = new THREE.CylinderGeometry(0.105, 0.105, 0.075, 10);
  clampRingGeo.rotateX(Math.PI / 2);
  const muzzleBrakeGeo = new THREE.CylinderGeometry(0.118, 0.118, 0.26, 12);
  muzzleBrakeGeo.rotateX(Math.PI / 2);
  const muzzleRingGeo = new THREE.TorusGeometry(0.122, 0.018, 6, 12);
  const flashGeo = new THREE.ConeGeometry(0.14, 1.15, 8);
  flashGeo.rotateX(-Math.PI / 2);
  const flashStarGeo = new THREE.PlaneGeometry(0.58, 0.14);
  const flashCoreGeo = new THREE.SphereGeometry(0.11, 8, 6);

  disposables.push(
    basePlateGeo,
    boltGeo,
    wellGeo,
    turntableGeo,
    yokeArmGeo,
    receiverGeo,
    receiverTopGeo,
    receiverLouverGeo,
    sensorPodGeo,
    sensorLensGeo,
    drumGeo,
    feedChuteGeo,
    barrelGeo,
    clampRingGeo,
    muzzleBrakeGeo,
    muzzleRingGeo,
    flashGeo,
    flashStarGeo,
    flashCoreGeo
  );

  const register = (mesh: THREE.Mesh, mat: THREE.Material) => {
    if (mats.registerOuterPart) {
      mats.registerOuterPart(mesh, mat, false);
    }
  };

  // Fixed bolted deck base plate + recessed turret well
  const basePlate = new THREE.Mesh(basePlateGeo, mats.trimArmorMat);
  basePlate.position.y = 0.02;
  const well = new THREE.Mesh(wellGeo, mats.darkFrameMat);
  well.position.y = -0.14;
  register(basePlate, mats.trimArmorMat);
  register(well, mats.darkFrameMat);
  mountGroup.add(basePlate, well);

  for (const bx of [-0.46, 0.46]) {
    for (const bz of [-0.46, 0.46]) {
      const bolt = new THREE.Mesh(boltGeo, mats.darkFrameMat);
      bolt.position.set(bx, 0.05, bz);
      register(bolt, mats.darkFrameMat);
      mountGroup.add(bolt);
    }
  }

  // Animated pop-out vertical carriage
  const deployGroup = new THREE.Group();
  mountGroup.add(deployGroup);

  const yawGroup = new THREE.Group();
  deployGroup.add(yawGroup);

  const turntable = new THREE.Mesh(turntableGeo, mats.armorMat);
  turntable.position.y = 0.12;
  register(turntable, mats.armorMat);
  yawGroup.add(turntable);

  // Angled twin-arm gimbal yoke
  for (const sx of [-0.28, 0.28]) {
    const arm = new THREE.Mesh(yokeArmGeo, mats.trimArmorMat);
    arm.position.set(sx, 0.34, 0.03);
    arm.rotation.x = 0.12;
    register(arm, mats.trimArmorMat);
    yawGroup.add(arm);
  }

  // Port ribbed curved feed chute from base to trunnion
  const feedChute = new THREE.Mesh(feedChuteGeo, mats.darkFrameMat);
  feedChute.position.set(-0.32, 0.28, 0.12);
  feedChute.rotation.z = 0.35;
  register(feedChute, mats.darkFrameMat);
  yawGroup.add(feedChute);

  // Pitch trunnion assembly
  const pitchGroup = new THREE.Group();
  pitchGroup.position.set(0, 0.48, 0);
  yawGroup.add(pitchGroup);

  const receiver = new THREE.Mesh(receiverGeo, mats.armorMat);
  receiver.position.set(0, 0.02, 0.08);
  const receiverTop = new THREE.Mesh(receiverTopGeo, mats.trimArmorMat);
  receiverTop.position.set(0, 0.21, 0.12);
  register(receiver, mats.armorMat);
  register(receiverTop, mats.trimArmorMat);
  pitchGroup.add(receiver, receiverTop);

  // Rear cooling louvers matching blueprint
  for (const lz of [0.22, 0.28, 0.34]) {
    const louver = new THREE.Mesh(receiverLouverGeo, mats.darkFrameMat);
    louver.position.set(0, 0.02, lz);
    register(louver, mats.darkFrameMat);
    pitchGroup.add(louver);
  }

  // Starboard dual-lens EO/IR + radar sensor pod
  const sensorPod = new THREE.Mesh(sensorPodGeo, mats.armorMat);
  sensorPod.position.set(0.36, 0.05, -0.02);
  register(sensorPod, mats.armorMat);
  pitchGroup.add(sensorPod);
  for (const ly of [-0.06, 0.08]) {
    const lens = new THREE.Mesh(sensorLensGeo, mats.sensorGlassMat);
    lens.position.set(0.36, 0.05 + ly, -0.15);
    register(lens, mats.sensorGlassMat);
    pitchGroup.add(lens);
  }

  // Port cylindrical servo / caseless ammo drive drum
  const drum = new THREE.Mesh(drumGeo, mats.darkFrameMat);
  drum.position.set(-0.36, 0.02, 0.02);
  register(drum, mats.darkFrameMat);
  pitchGroup.add(drum);

  // Rotating 6-barrel Gatling rotary bundle
  const barrelSpinGroup = new THREE.Group();
  barrelSpinGroup.position.set(0, 0.0, -0.32);
  pitchGroup.add(barrelSpinGroup);

  const ringRadius = 0.072;
  for (let b = 0; b < 6; b++) {
    const ang = (b / 6) * Math.PI * 2;
    const barrel = new THREE.Mesh(barrelGeo, mats.nozzleMat);
    barrel.position.set(Math.cos(ang) * ringRadius, Math.sin(ang) * ringRadius, -0.66);
    register(barrel, mats.nozzleMat);
    barrelSpinGroup.add(barrel);
  }

  // Two perforated clamp rings
  for (const cz of [-0.36, -0.82]) {
    const clamp = new THREE.Mesh(clampRingGeo, mats.trimArmorMat);
    clamp.position.z = cz;
    register(clamp, mats.trimArmorMat);
    barrelSpinGroup.add(clamp);
  }

  // Slotted bronze-collared muzzle brake ring
  const muzzleBrake = new THREE.Mesh(muzzleBrakeGeo, mats.darkFrameMat);
  muzzleBrake.position.z = -1.24;
  const ringFront = new THREE.Mesh(muzzleRingGeo, mats.hazardMat);
  ringFront.position.z = -1.35;
  const ringBack = new THREE.Mesh(muzzleRingGeo, mats.hazardMat);
  ringBack.position.z = -1.12;
  register(muzzleBrake, mats.darkFrameMat);
  register(ringFront, mats.hazardMat);
  register(ringBack, mats.hazardMat);
  barrelSpinGroup.add(muzzleBrake, ringFront, ringBack);

  // Crisp Vulcan rotary muzzle flash assembly attached to pitchGroup (does NOT spin with barrel housing)
  const flashGroup = new THREE.Group();
  flashGroup.position.set(0, 0, -1.72);
  flashGroup.visible = false;
  const flashCone = new THREE.Mesh(flashGeo, mats.muzzleFlashMat);
  flashCone.position.set(0, 0, -0.5);
  const flashCore = new THREE.Mesh(flashCoreGeo, mats.muzzleFlashMat);
  flashCore.position.set(0, 0, 0.04);
  const starMat = mats.muzzleFlashMat.clone();
  starMat.side = THREE.DoubleSide;
  disposables.push(starMat);
  const starA = new THREE.Mesh(flashStarGeo, starMat);
  const starB = new THREE.Mesh(flashStarGeo, starMat);
  starB.rotation.z = Math.PI / 3;
  const starC = new THREE.Mesh(flashStarGeo, starMat);
  starC.rotation.z = -Math.PI / 3;
  flashGroup.add(flashCone, flashCore, starA, starB, starC);
  pitchGroup.add(flashGroup);

  const update = (
    deployProgress01: number,
    yawRad: number,
    pitchRad: number,
    barrelSpinAngleRad: number,
    flashVisible: boolean,
    elapsedSec: number
  ) => {
    const d = Math.max(0, Math.min(1, deployProgress01));
    // Rigid vertical pop-out carriage lift from recessed armored turret well
    deployGroup.position.y = (d - 1) * 0.62;
    deployGroup.visible = d > 0.05;

    // Entire cannon assembly (turntable, yoke, receiver, optics, drum, barrels) tracks target via yaw/pitch
    yawGroup.rotation.y = yawRad;
    pitchGroup.rotation.x = pitchRad;
    // Only the 6-barrel Gatling cluster rotates like a Vulcan rotary cannon
    barrelSpinGroup.rotation.z = barrelSpinAngleRad;

    flashGroup.visible = flashVisible && d > 0.68;
    if (flashGroup.visible) {
      const f = 0.72 + 0.45 * Math.abs(Math.sin(elapsedSec * 145));
      flashGroup.scale.set(0.85 + f * 0.25, 0.85 + f * 0.25, f * 1.15);
      // Slight per-round spark orientation jitter on the flash only (not the gun body!)
      flashGroup.rotation.z = Math.sin(elapsedSec * 290) * 1.1;
    }
  };

  return {
    mountGroup,
    deployGroup,
    yawGroup,
    pitchGroup,
    barrelSpinGroup,
    flashGroup,
    update,
  };
}

export interface TorpedoMeshVisual {
  root: THREE.Group;
  mainPlumeGroup: THREE.Group;
  mainPlumeOuter: THREE.Mesh;
  mainPlumeCore: THREE.Mesh;
  rcsJets: THREE.Mesh[];
  hullMat: THREE.MeshStandardMaterial;
  setBurnAndRcs: (
    owner: 'player' | 'enemy',
    burn01: number,
    rcsPitch: number,
    rcsYaw: number,
    rcsIntensity: number,
    avoidObs: boolean,
    isEjecting: boolean,
    elapsedSec: number
  ) => void;
}

/**
 * Builds an Expanse-inspired smart torpedo matching the attached orthographic blueprint:
 *  - Chamfered octagonal body aligned so -Z is forward (seeker nose) and +Z is aft drive bell
 *  - Tapered seeker cone w/ recessed circular dark optical lens
 *  - 4 forward diagonal micro-RCS pods (each holding 2x2 quad nozzles)
 *  - 2 amber/copper hazard collar bands + longitudinal launch-rail ribs
 *  - 4 aft corner finlet fairings & flared concentric aft drive bell
 *  - 2-layer Expanse micro-Epstein torch plume + 4 directionally fired supersonic vapor RCS jets
 */
export function createTorpedoMeshGroup(
  shared: {
    bodyGeo: THREE.BufferGeometry;
    noseGeo: THREE.BufferGeometry;
    lensGeo: THREE.BufferGeometry;
    collarGeo: THREE.BufferGeometry;
    railGeo: THREE.BufferGeometry;
    rcsPodGeo: THREE.BufferGeometry;
    finGeo: THREE.BufferGeometry;
    bellGeo: THREE.BufferGeometry;
    plumeOuterGeo: THREE.BufferGeometry;
    plumeCoreGeo: THREE.BufferGeometry;
    rcsJetGeo: THREE.BufferGeometry;
    darkMat: THREE.Material;
    hazardMat: THREE.Material;
    lensMat: THREE.Material;
    plumePlayerOuterMat: THREE.Material;
    plumePlayerCoreMat: THREE.Material;
    plumeEnemyOuterMat: THREE.Material;
    plumeEnemyCoreMat: THREE.Material;
    rcsJetMat: THREE.Material;
  },
  disposables: Array<{ dispose: () => void }>
): TorpedoMeshVisual {
  const root = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.42,
    metalness: 0.58,
  });
  disposables.push(hullMat);

  // Main octagonal fuselage (rotated so axis is Z)
  const body = new THREE.Mesh(shared.bodyGeo, hullMat);
  const nose = new THREE.Mesh(shared.noseGeo, hullMat);
  nose.position.z = -3.35;
  const lens = new THREE.Mesh(shared.lensGeo, shared.lensMat);
  lens.position.z = -4.02;

  root.add(body, nose, lens);

  // 2 amber/copper hazard collar bands
  for (const cz of [-1.25, 1.15]) {
    const collar = new THREE.Mesh(shared.collarGeo, shared.hazardMat);
    collar.position.z = cz;
    root.add(collar);
  }

  // 4 longitudinal launch-rail ribs (top, bottom, left, right)
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2;
    const rail = new THREE.Mesh(shared.railGeo, shared.darkMat);
    rail.position.set(Math.cos(ang) * 0.62, Math.sin(ang) * 0.62, -0.05);
    rail.rotation.z = ang;
    root.add(rail);
  }

  // 4 forward diagonal micro-RCS thruster pods + supersonic vapor puffer cones
  // Angles: i=0 (+45 deg, +X +Y), i=1 (+135 deg, -X +Y), i=2 (+225 deg, -X -Y), i=3 (+315 deg, +X -Y)
  const rcsJets: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const ang = Math.PI * 0.25 + (i / 4) * Math.PI * 2;
    const pod = new THREE.Mesh(shared.rcsPodGeo, shared.darkMat);
    pod.position.set(Math.cos(ang) * 0.68, Math.sin(ang) * 0.68, -2.05);
    pod.rotation.z = ang;
    root.add(pod);

    const jet = new THREE.Mesh(shared.rcsJetGeo, shared.rcsJetMat);
    jet.position.set(Math.cos(ang) * 0.88, Math.sin(ang) * 0.88, -2.05);
    jet.rotation.z = ang - Math.PI / 2;
    jet.visible = false;
    root.add(jet);
    rcsJets.push(jet);
  }

  // 4 aft corner stabilizer finlet fairings
  for (let i = 0; i < 4; i++) {
    const ang = Math.PI * 0.25 + (i / 4) * Math.PI * 2;
    const fin = new THREE.Mesh(shared.finGeo, shared.darkMat);
    fin.position.set(Math.cos(ang) * 0.68, Math.sin(ang) * 0.68, 2.2);
    fin.rotation.z = ang;
    root.add(fin);
  }

  // Flared concentric aft drive bell
  const bell = new THREE.Mesh(shared.bellGeo, shared.darkMat);
  bell.position.z = 3.25;
  root.add(bell);

  // 2-layer Expanse micro-Epstein drive plume (outer plasma lance + white-hot diamond core)
  const mainPlumeGroup = new THREE.Group();
  mainPlumeGroup.position.z = 3.92;
  const mainPlumeOuter = new THREE.Mesh(shared.plumeOuterGeo, shared.plumePlayerOuterMat);
  const mainPlumeCore = new THREE.Mesh(shared.plumeCoreGeo, shared.plumePlayerCoreMat);
  mainPlumeGroup.add(mainPlumeOuter, mainPlumeCore);
  root.add(mainPlumeGroup);

  // 20% smaller overall length (1.35 * 0.8 = 1.08) and half as skinny radially (1.08 * 0.5 = 0.54)
  root.scale.set(0.54, 0.54, 1.08);

  const jetDirs: Array<[number, number]> = [
    [0.707, 0.707],   // +X +Y
    [-0.707, 0.707],  // -X +Y
    [-0.707, -0.707], // -X -Y
    [0.707, -0.707],  // +X -Y
  ];

  const setBurnAndRcs = (
    owner: 'player' | 'enemy',
    burn01: number,
    rcsPitch: number,
    rcsYaw: number,
    rcsIntensity: number,
    avoidObs: boolean,
    isEjecting: boolean,
    elapsedSec: number
  ) => {
    hullMat.color.setHex(owner === 'enemy' ? 0x64748b : 0xb8c4d4);
    mainPlumeOuter.material =
      owner === 'enemy' ? shared.plumeEnemyOuterMat : shared.plumePlayerOuterMat;
    mainPlumeCore.material =
      owner === 'enemy' ? shared.plumeEnemyCoreMat : shared.plumePlayerCoreMat;

    const flicker = 0.9 + 0.2 * Math.sin(elapsedSec * 64);
    if (isEjecting) {
      // Cold-gas eject puff before Epstein torch ignites
      mainPlumeGroup.visible = true;
      mainPlumeOuter.visible = false;
      mainPlumeCore.visible = true;
      mainPlumeCore.scale.set(1.15, 1.15, 0.42 * flicker);
    } else if (burn01 > 0.05) {
      mainPlumeGroup.visible = true;
      mainPlumeOuter.visible = true;
      mainPlumeCore.visible = true;
      const len = (0.72 + burn01 * 2.15) * flicker;
      const rad = 0.85 + burn01 * 0.45;
      mainPlumeOuter.scale.set(rad, rad, len);
      mainPlumeCore.scale.set(rad * 0.9, rad * 0.9, len * 0.72);
    } else {
      mainPlumeGroup.visible = false;
    }

    // Fire only the forward micro-RCS nozzles opposing the desired turn vector
    const demandMag = Math.hypot(rcsYaw, rcsPitch);
    const anyRcs = rcsIntensity > 0.08 || demandMag > 0.06 || avoidObs || isEjecting;
    for (let i = 0; i < rcsJets.length; i++) {
      const jet = rcsJets[i];
      if (!anyRcs) {
        jet.visible = false;
        continue;
      }
      const [dx, dy] = jetDirs[i];
      // Opposite exhaust produces +yaw/+pitch torque
      const dirStrength = isEjecting
        ? 0.45
        : Math.max(0, -(rcsYaw * dx + rcsPitch * dy)) * 1.45 + (avoidObs ? 0.55 : 0);
      const fireAmt = Math.min(1.4, Math.max(0, dirStrength * Math.max(0.55, rcsIntensity)));
      const show = fireAmt > 0.14 || (isEjecting && i % 2 === 0);
      jet.visible = show;
      if (show) {
        const pulse = 0.84 + 0.32 * Math.sin(elapsedSec * 58 + i * 1.9);
        const sLen = (0.75 + fireAmt * 1.35) * pulse;
        const sRad = 0.95 + fireAmt * 0.45;
        jet.scale.set(sRad, sLen, sRad);
      }
    }
  };

  return {
    root,
    mainPlumeGroup,
    mainPlumeOuter,
    mainPlumeCore,
    rcsJets,
    hullMat,
    setBurnAndRcs,
  };
}
