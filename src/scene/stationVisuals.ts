import * as THREE from 'three';
import {
  getStationSpinAngles,
  type RotatingStationConfig,
} from '../sim/stationHazard';
import type { DoubleVector3 } from '../sim/mathTypes';

export interface StationVisualsRig {
  root: THREE.Group;
  setVisible: (visible: boolean) => void;
  update: (
    station: RotatingStationConfig | null,
    originOffset: DoubleVector3,
    elapsedSec: number
  ) => void;
  dispose: () => void;
}

/**
 * Generates weathered industrial armor plating + recessed lighting strip textures
 * procedurally for the Tycho-class rotating shipyard & habitat rings.
 */
function createStationTextures(
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>
) {
  const size = 512;

  // 1. Dark weathered industrial shipyard outer-ring plating (warm grey-brown steel)
  const outerCanvas = document.createElement('canvas');
  outerCanvas.width = size;
  outerCanvas.height = size;
  const oCtx = outerCanvas.getContext('2d')!;
  oCtx.fillStyle = '#52524f';
  oCtx.fillRect(0, 0, size, size);

  const shades = ['#484947', '#5d5b55', '#4f514f', '#656159', '#3f4244'];
  for (let gx = 0; gx < size; gx += 64) {
    for (let gy = 0; gy < size; gy += 64) {
      oCtx.fillStyle = shades[((gx >> 6) * 7 + (gy >> 6) * 13) % shades.length];
      oCtx.fillRect(gx, gy, 64, 64);
      oCtx.strokeStyle = '#252627';
      oCtx.lineWidth = 3;
      oCtx.strokeRect(gx + 1, gy + 1, 62, 62);
      oCtx.strokeStyle = 'rgba(220,218,208,0.12)';
      oCtx.lineWidth = 1;
      oCtx.strokeRect(gx + 5, gy + 5, 54, 54);
    }
  }
  // Subtle grime/rust weathering streaks
  for (let i = 0; i < 42; i++) {
    const x = (i * 53) % size;
    const w = 14 + ((i * 19) % 28);
    oCtx.fillStyle = i % 3 === 0 ? 'rgba(130, 82, 54, 0.14)' : 'rgba(20, 22, 24, 0.18)';
    oCtx.fillRect(x, 0, w, size);
  }
  // Crisp white/warm recessed docking bay light windows along midline
  for (let i = 0; i < 24; i++) {
    const x = (i * 21 + 8) % size;
    const lit = (i * 7) % 5 !== 0;
    if (!lit) continue;
    oCtx.fillStyle = i % 4 === 0 ? '#dbeafe' : '#fef3c7';
    oCtx.fillRect(x, 222, 9, 14);
    if (i % 2 === 0) oCtx.fillRect(x, 276, 11, 12);
  }

  const outerTex = new THREE.CanvasTexture(outerCanvas);
  outerTex.colorSpace = THREE.SRGBColorSpace;
  outerTex.wrapS = THREE.RepeatWrapping;
  outerTex.wrapT = THREE.RepeatWrapping;
  outerTex.repeat.set(16, 2);
  outerTex.anisotropy = maxAnisotropy;
  disposables.push(outerTex);

  // 2. Lighter brushed-alloy rotating habitat ring plating with rust-red accent bands
  const habCanvas = document.createElement('canvas');
  habCanvas.width = size;
  habCanvas.height = size;
  const hCtx = habCanvas.getContext('2d')!;
  hCtx.fillStyle = '#9aa1a8';
  hCtx.fillRect(0, 0, size, size);

  const habShades = ['#a5acb2', '#8e969e', '#b1b6ba', '#969da5'];
  for (let gx = 0; gx < size; gx += 64) {
    for (let gy = 0; gy < size; gy += 32) {
      hCtx.fillStyle = habShades[((gx >> 6) * 5 + (gy >> 5) * 3) % habShades.length];
      hCtx.fillRect(gx, gy, 64, 32);
      hCtx.strokeStyle = '#333b44';
      hCtx.lineWidth = 2.5;
      hCtx.strokeRect(gx + 1, gy + 1, 62, 30);
    }
  }
  // Subtle Tycho-inspired weathered rust-red chevron stripes on select sectors
  hCtx.fillStyle = 'rgba(138, 66, 56, 0.42)';
  hCtx.fillRect(64, 0, 32, size);
  hCtx.fillRect(320, 0, 40, size);
  // Subtle dark viewport slots along the Hab ring face
  hCtx.fillStyle = '#e0f2fe';
  for (let x = 10; x < size; x += 28) {
    hCtx.fillRect(x, 118, 10, 6);
    hCtx.fillRect(x, 386, 10, 6);
  }

  const habTex = new THREE.CanvasTexture(habCanvas);
  habTex.colorSpace = THREE.SRGBColorSpace;
  habTex.wrapS = THREE.RepeatWrapping;
  habTex.wrapT = THREE.RepeatWrapping;
  habTex.repeat.set(14, 2);
  habTex.anisotropy = maxAnisotropy;
  disposables.push(habTex);

  // 3. Shared linear panel-seam bump map
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  bCtx.strokeStyle = '#202020';
  bCtx.lineWidth = 5;
  for (let p = 0; p <= size; p += 64) {
    bCtx.beginPath();
    bCtx.moveTo(p, 0);
    bCtx.lineTo(p, size);
    bCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, p);
    bCtx.lineTo(size, p);
    bCtx.stroke();
  }
  const bumpTex = new THREE.CanvasTexture(bumpCanvas);
  bumpTex.colorSpace = THREE.NoColorSpace;
  bumpTex.wrapS = THREE.RepeatWrapping;
  bumpTex.wrapT = THREE.RepeatWrapping;
  bumpTex.repeat.set(14, 2);
  bumpTex.anisotropy = maxAnisotropy;
  disposables.push(bumpTex);

  return { outerTex, habTex, bumpTex };
}

/**
 * Builds the monumental multi-tier Tycho-class rotating space station matching
 * `TychoStation_f536b0a6.webp`:
 *  - Massive weathered outer industrial shipyard band with bay lights, triple-nozzle
 *    exterior reactor port, moored bulk barge silhouette, and downward red-tipped masts
 *  - Brighter mid rotating habitat torus ring + 6 thick radial docking spokes
 *  - Smaller upper counter-rotating habitat torus ring + 6 radial spokes
 *  - Tall central reactor/command spindle tower with lit cyan slits & lower propellant sphere
 */
export function createStationVisuals(
  scene: THREE.Scene,
  maxAnisotropy: number
): StationVisualsRig {
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);

  const disposables: Array<{ dispose: () => void }> = [];
  const { outerTex, habTex, bumpTex } = createStationTextures(maxAnisotropy, disposables);

  // Materials varied in roughness/metalness for strong PBR contrast
  const outerHullMat = new THREE.MeshStandardMaterial({
    map: outerTex,
    bumpMap: bumpTex,
    bumpScale: 1.4,
    roughness: 0.78,
    metalness: 0.42,
    color: 0xd6d3cd,
  });
  const outerRimMat = new THREE.MeshStandardMaterial({
    color: 0x3b4046,
    roughness: 0.48,
    metalness: 0.76,
  });
  const habRingMat = new THREE.MeshStandardMaterial({
    map: habTex,
    bumpMap: bumpTex,
    bumpScale: 1.1,
    roughness: 0.56,
    metalness: 0.54,
    color: 0xdce2e8,
  });
  const spokeMat = new THREE.MeshStandardMaterial({
    color: 0x525b66,
    roughness: 0.52,
    metalness: 0.68,
  });
  const rustAccentMat = new THREE.MeshStandardMaterial({
    color: 0x7c4338,
    roughness: 0.72,
    metalness: 0.3,
  });
  const coreDarkMat = new THREE.MeshStandardMaterial({
    color: 0x262f3b,
    roughness: 0.44,
    metalness: 0.78,
  });
  const bayLightMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
  const warmLightMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
  const redBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff3b3b });
  const cyanStripMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  disposables.push(
    outerHullMat,
    outerRimMat,
    habRingMat,
    spokeMat,
    rustAccentMat,
    coreDarkMat,
    bayLightMat,
    warmLightMat,
    redBeaconMat,
    cyanStripMat
  );

  let builtForId = -1;
  let outerGroup: THREE.Group | null = null;
  let midGroup: THREE.Group | null = null;
  let innerGroup: THREE.Group | null = null;
  const beaconMeshes: THREE.Mesh[] = [];

  const buildStationGeometry = (s: RotatingStationConfig) => {
    while (root.children.length > 0) root.remove(root.children[0]);
    beaconMeshes.length = 0;

    const beaconGeo = new THREE.SphereGeometry(4.2, 8, 8);
    disposables.push(beaconGeo);

    // --- 1. Central Industrial Core & Command Spindle (stationary tilted spine) ---
    const coreHeight = s.coreMaxY - s.coreMinY;
    const coreCenterY = (s.coreMaxY + s.coreMinY) * 0.5;
    const coreGeo = new THREE.CylinderGeometry(s.coreRadiusM, s.coreRadiusM * 1.06, coreHeight, 16);
    disposables.push(coreGeo);
    const coreMesh = new THREE.Mesh(coreGeo, coreDarkMat);
    coreMesh.position.y = coreCenterY;
    root.add(coreMesh);

    // Tiered collars at mid-ring and inner-ring hub junctions
    for (const cy of [s.outerRingY, s.midRingY, s.innerRingY]) {
      const collarGeo = new THREE.CylinderGeometry(s.coreRadiusM + 10, s.coreRadiusM + 10, 26, 16);
      disposables.push(collarGeo);
      const collar = new THREE.Mesh(collarGeo, outerRimMat);
      collar.position.y = cy;
      root.add(collar);
    }

    // Upper reactor/command turret cap + top red strobe mast
    const capGeo = new THREE.CylinderGeometry(20, 28, 38, 12);
    const mastGeo = new THREE.CylinderGeometry(2.2, 3.6, 46, 8);
    disposables.push(capGeo, mastGeo);
    const cap = new THREE.Mesh(capGeo, habRingMat);
    cap.position.y = s.coreMaxY + 18;
    const mast = new THREE.Mesh(mastGeo, coreDarkMat);
    mast.position.y = s.coreMaxY + 56;
    const topBeacon = new THREE.Mesh(beaconGeo, redBeaconMat);
    topBeacon.position.y = s.coreMaxY + 80;
    beaconMeshes.push(topBeacon);
    root.add(cap, mast, topBeacon);

    // Vertical glowing cyan/amber observation slits around central tower
    const slitGeo = new THREE.BoxGeometry(2.4, 34, 2.0);
    disposables.push(slitGeo);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const slit = new THREE.Mesh(slitGeo, i % 3 === 0 ? warmLightMat : cyanStripMat);
      slit.position.set(
        Math.cos(ang) * (s.coreRadiusM + 0.8),
        s.innerRingY + 18,
        Math.sin(ang) * (s.coreRadiusM + 0.8)
      );
      slit.rotation.y = -ang + Math.PI * 0.5;
      root.add(slit);
    }

    // Lower spherical propellant storage tank tucked beneath core hub (iconic Tycho feature)
    const tankGeo = new THREE.SphereGeometry(34, 16, 12);
    disposables.push(tankGeo);
    const tank = new THREE.Mesh(tankGeo, coreDarkMat);
    tank.position.set(42, s.outerRingY - 58, 28);
    root.add(tank);

    // --- 2. Massive Outer Industrial Shipyard Ring (slow counter-rotation) ---
    outerGroup = new THREE.Group();
    const outerRIn = s.outerRingMeanRadiusM - s.outerRingHalfWidthM;
    const outerROut = s.outerRingMeanRadiusM + s.outerRingHalfWidthM;
    const outerH = s.outerRingHalfHeightM * 2;

    // Cross-section profile spun around Y via LatheGeometry for crisp solid hollow industrial band
    const profilePts = [
      new THREE.Vector2(outerRIn, -s.outerRingHalfHeightM),
      new THREE.Vector2(outerROut - 8, -s.outerRingHalfHeightM),
      new THREE.Vector2(outerROut, -s.outerRingHalfHeightM + 10),
      new THREE.Vector2(outerROut, s.outerRingHalfHeightM - 10),
      new THREE.Vector2(outerROut - 8, s.outerRingHalfHeightM),
      new THREE.Vector2(outerRIn + 6, s.outerRingHalfHeightM),
      new THREE.Vector2(outerRIn, s.outerRingHalfHeightM - 8),
      new THREE.Vector2(outerRIn, -s.outerRingHalfHeightM + 8),
      new THREE.Vector2(outerRIn, -s.outerRingHalfHeightM),
    ];
    const outerBandGeo = new THREE.LatheGeometry(profilePts, 40);
    disposables.push(outerBandGeo);
    const outerBand = new THREE.Mesh(outerBandGeo, outerHullMat);
    outerBand.position.y = s.outerRingY;
    outerGroup.add(outerBand);

    // Heavy inner structural docking piers & upper armored lip accents
    const pierGeo = new THREE.BoxGeometry(88, 28, 34);
    const lipGeo = new THREE.BoxGeometry(s.outerRingHalfWidthM * 2.15, 10, 42);
    const windowStripGeo = new THREE.BoxGeometry(22, 6, 3);
    disposables.push(pierGeo, lipGeo, windowStripGeo);

    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.35;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);

      // Structural docking shoulder caps around outer ridge
      const lip = new THREE.Mesh(lipGeo, outerRimMat);
      lip.position.set(
        cos * s.outerRingMeanRadiusM,
        s.outerRingY + s.outerRingHalfHeightM + 3,
        sin * s.outerRingMeanRadiusM
      );
      lip.rotation.y = -ang;
      outerGroup.add(lip);

      // Red navigation beacon atop each sector shoulder
      const b = new THREE.Mesh(beaconGeo, redBeaconMat);
      b.position.set(
        cos * (s.outerRingMeanRadiusM + 10),
        s.outerRingY + s.outerRingHalfHeightM + 14,
        sin * (s.outerRingMeanRadiusM + 10)
      );
      beaconMeshes.push(b);
      outerGroup.add(b);

      // Inward docking gantry struts bridging toward central core support level
      if (i % 2 === 0) {
        const pier = new THREE.Mesh(pierGeo, spokeMat);
        pier.position.set(cos * (outerRIn - 38), s.outerRingY - 12, sin * (outerRIn - 38));
        pier.rotation.y = -ang;
        outerGroup.add(pier);
      }
    }

    // Bright recessed docking-bay light panels around outer top/side rim
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2;
      const lit = new THREE.Mesh(windowStripGeo, i % 3 === 0 ? bayLightMat : warmLightMat);
      lit.position.set(
        Math.cos(ang) * (outerROut + 1.5),
        s.outerRingY + (i % 2 === 0 ? 12 : -8),
        Math.sin(ang) * (outerROut + 1.5)
      );
      lit.rotation.y = -ang + Math.PI * 0.5;
      outerGroup.add(lit);
    }

    // Massive exterior triple-nozzle circular drive/reactor housing on outer shipyard wall (2 faces)
    const portRingGeo = new THREE.TorusGeometry(32, 5.5, 10, 24);
    const portBackingGeo = new THREE.CylinderGeometry(28, 28, 12, 20).rotateX(Math.PI / 2);
    const nozzleGeo = new THREE.CylinderGeometry(7.5, 10.5, 14, 12).rotateX(Math.PI / 2);
    disposables.push(portRingGeo, portBackingGeo, nozzleGeo);

    for (const ang of [Math.PI * 0.25, Math.PI * 1.25]) {
      const port = new THREE.Group();
      const ring = new THREE.Mesh(portRingGeo, outerRimMat);
      const back = new THREE.Mesh(portBackingGeo, coreDarkMat);
      for (let k = 0; k < 3; k++) {
        const na = (k / 3) * Math.PI * 2 + Math.PI * 0.5;
        const noz = new THREE.Mesh(nozzleGeo, habRingMat);
        noz.position.set(Math.cos(na) * 12, Math.sin(na) * 12, 5);
        port.add(noz);
      }
      port.add(ring, back);
      port.position.set(Math.cos(ang) * (outerROut + 2), s.outerRingY, Math.sin(ang) * (outerROut + 2));
      port.rotation.y = -ang + Math.PI * 0.5;
      outerGroup.add(port);
    }

    // Long trailing downward sensor/mooring masts tipped with glowing red strobes (signature Tycho detail)
    const hangMastGeo = new THREE.CylinderGeometry(1.1, 1.8, 92, 6);
    disposables.push(hangMastGeo);
    for (let i = 0; i < 6; i++) {
      const ang = 0.9 + i * 0.19;
      const rad = s.outerRingMeanRadiusM + (i % 2 === 0 ? 12 : -8);
      const hm = new THREE.Mesh(hangMastGeo, coreDarkMat);
      const lenScale = 0.72 + (i % 3) * 0.24;
      hm.scale.y = lenScale;
      hm.position.set(
        Math.cos(ang) * rad,
        s.outerRingY - s.outerRingHalfHeightM - 46 * lenScale,
        Math.sin(ang) * rad
      );
      const hb = new THREE.Mesh(beaconGeo, redBeaconMat);
      hb.position.set(
        Math.cos(ang) * rad,
        s.outerRingY - s.outerRingHalfHeightM - 92 * lenScale,
        Math.sin(ang) * rad
      );
      beaconMeshes.push(hb);
      outerGroup.add(hm, hb);
    }

    // Massive moored industrial bulk cargo ship silhouette on lower edge (sells the gigantic scale!)
    const bargeGroup = new THREE.Group();
    const bBodyGeo = new THREE.BoxGeometry(58, 18, 96);
    const bBowGeo = new THREE.CylinderGeometry(12, 24, 34, 6).rotateX(Math.PI / 2);
    const bPodGeo = new THREE.BoxGeometry(22, 14, 46);
    disposables.push(bBodyGeo, bBowGeo, bPodGeo);
    const bBody = new THREE.Mesh(bBodyGeo, coreDarkMat);
    const bBow = new THREE.Mesh(bBowGeo, outerRimMat);
    bBow.position.set(0, 0, -58);
    const bPodL = new THREE.Mesh(bPodGeo, spokeMat);
    bPodL.position.set(-34, -2, 16);
    const bPodR = new THREE.Mesh(bPodGeo, spokeMat);
    bPodR.position.set(34, -2, 16);
    bargeGroup.add(bBody, bBow, bPodL, bPodR);
    bargeGroup.position.set(-s.outerRingMeanRadiusM * 0.62, s.outerRingY + outerH * 0.56, s.outerRingMeanRadiusM * 0.72);
    bargeGroup.rotation.y = 0.85;
    outerGroup.add(bargeGroup);

    root.add(outerGroup);

    // --- 3. Mid Rotating Habitat Ring + 6 Heavy Radial Spokes ---
    midGroup = new THREE.Group();
    midGroup.position.y = s.midRingY;
    const midTorusGeo = new THREE.TorusGeometry(s.midRingMajorRadiusM, s.midRingTubeRadiusM, 14, 48);
    midTorusGeo.rotateX(Math.PI / 2);
    const midSpokeGeo = new THREE.CylinderGeometry(
      s.midSpokeRadiusM * 0.92,
      s.midSpokeRadiusM * 1.04,
      s.midRingMajorRadiusM - s.coreRadiusM,
      10
    );
    const midCollarGeo = new THREE.TorusGeometry(s.midRingTubeRadiusM + 3.2, 4.2, 8, 14);
    disposables.push(midTorusGeo, midSpokeGeo, midCollarGeo);

    const midTorus = new THREE.Mesh(midTorusGeo, habRingMat);
    midGroup.add(midTorus);

    const midSpokeStep = (Math.PI * 2) / s.midSpokeCount;
    for (let i = 0; i < s.midSpokeCount; i++) {
      const ang = i * midSpokeStep;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const midDist = (s.coreRadiusM + s.midRingMajorRadiusM) * 0.5;

      // Cylinder default axis is +Y -> rotate so +Y points along (cos, 0, sin)
      const spoke = new THREE.Mesh(midSpokeGeo, spokeMat);
      spoke.position.set(cos * midDist, 0, sin * midDist);
      spoke.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(cos, 0, sin)
      );
      midGroup.add(spoke);

      // Heavy junction hub collar wrapping the Hab ring where each spoke joins
      const collar = new THREE.Mesh(midCollarGeo, i % 2 === 0 ? rustAccentMat : outerRimMat);
      collar.position.set(cos * s.midRingMajorRadiusM, 0, sin * s.midRingMajorRadiusM);
      collar.rotation.y = -ang + Math.PI * 0.5;
      midGroup.add(collar);

      // Crisp warning beacon atop each mid-ring spoke junction
      const mb = new THREE.Mesh(beaconGeo, i % 2 === 0 ? redBeaconMat : bayLightMat);
      mb.position.set(cos * (s.midRingMajorRadiusM + 8), s.midRingTubeRadiusM + 8, sin * (s.midRingMajorRadiusM + 8));
      beaconMeshes.push(mb);
      midGroup.add(mb);
    }
    root.add(midGroup);

    // --- 4. Inner Upper Counter-Rotating Habitat Ring + 6 Radial Spokes ---
    innerGroup = new THREE.Group();
    innerGroup.position.y = s.innerRingY;
    const innerTorusGeo = new THREE.TorusGeometry(s.innerRingMajorRadiusM, s.innerRingTubeRadiusM, 12, 36);
    innerTorusGeo.rotateX(Math.PI / 2);
    const innerSpokeGeo = new THREE.CylinderGeometry(
      s.innerSpokeRadiusM * 0.92,
      s.innerSpokeRadiusM * 1.04,
      s.innerRingMajorRadiusM - s.coreRadiusM,
      10
    );
    const innerCollarGeo = new THREE.TorusGeometry(s.innerRingTubeRadiusM + 2.4, 3.2, 8, 12);
    disposables.push(innerTorusGeo, innerSpokeGeo, innerCollarGeo);

    const innerTorus = new THREE.Mesh(innerTorusGeo, habRingMat);
    innerGroup.add(innerTorus);

    const innerSpokeStep = (Math.PI * 2) / s.innerSpokeCount;
    for (let i = 0; i < s.innerSpokeCount; i++) {
      const ang = i * innerSpokeStep;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const midDist = (s.coreRadiusM + s.innerRingMajorRadiusM) * 0.5;

      const spoke = new THREE.Mesh(innerSpokeGeo, spokeMat);
      spoke.position.set(cos * midDist, 0, sin * midDist);
      spoke.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(cos, 0, sin)
      );
      innerGroup.add(spoke);

      const collar = new THREE.Mesh(innerCollarGeo, outerRimMat);
      collar.position.set(cos * s.innerRingMajorRadiusM, 0, sin * s.innerRingMajorRadiusM);
      collar.rotation.y = -ang + Math.PI * 0.5;
      innerGroup.add(collar);
    }
    root.add(innerGroup);

    root.quaternion.set(s.orientation.x, s.orientation.y, s.orientation.z, s.orientation.w);
    builtForId = s.id;
  };

  const update = (
    station: RotatingStationConfig | null,
    originOffset: DoubleVector3,
    elapsedSec: number
  ) => {
    if (!station) {
      root.visible = false;
      return;
    }
    if (builtForId !== station.id) {
      buildStationGeometry(station);
    }
    root.visible = true;
    root.position.set(
      station.worldPosition.x - originOffset.x,
      station.worldPosition.y - originOffset.y,
      station.worldPosition.z - originOffset.z
    );

    const angles = getStationSpinAngles(station, elapsedSec);
    if (outerGroup) outerGroup.rotation.y = angles.outer;
    if (midGroup) midGroup.rotation.y = angles.mid;
    if (innerGroup) innerGroup.rotation.y = angles.inner;
  };

  return {
    root,
    setVisible: (visible: boolean) => {
      root.visible = visible;
    },
    update,
    dispose: () => {
      scene.remove(root);
      for (const d of disposables) d.dispose();
    },
  };
}
