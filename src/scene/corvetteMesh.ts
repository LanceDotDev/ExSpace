import * as THREE from 'three';
import type { ActiveThrusterVisuals, FlightSimulationState } from '../sim/flightController';
import type { ProceduralTextureSet } from './proceduralTextures';

export interface CorvetteVisualRig {
  root: THREE.Group;
  setXrayMode: (enabled: boolean) => void;
  updateVisuals: (state: FlightSimulationState, elapsedSec: number) => void;
  dispose: () => void;
}

interface HullStation {
  z: number;
  halfW: number;
  halfH: number;
  bevel: number;
  yCenter: number;
}

function createXrayFresnelMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color('#38bdf8') },
      uBaseAlpha: { value: 0.08 },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uBaseAlpha;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vec3 viewDir = normalize(vViewPos);
        float fresnel = pow(1.0 - abs(dot(viewDir, normalize(vNormal))), 2.4);
        float alpha = clamp(uBaseAlpha + fresnel * 0.65, 0.06, 0.78);
        gl_FragColor = vec4(uColor * (0.45 + fresnel * 0.9), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function createOctagonRingPoints(s: HullStation): Array<[number, number, number]> {
  const bw = s.halfW * (1 - s.bevel);
  const bh = s.halfH * (1 - s.bevel);
  const yc = s.yCenter;
  return [
    [-bw, yc - s.halfH, s.z],
    [bw, yc - s.halfH, s.z],
    [s.halfW, yc - bh, s.z],
    [s.halfW, yc + bh, s.z],
    [bw, yc + s.halfH, s.z],
    [-bw, yc + s.halfH, s.z],
    [-s.halfW, yc + bh, s.z],
    [-s.halfW, yc - bh, s.z],
  ];
}

/**
 * Builds a clean multi-station lofted octagonal hull with flat-shaded crisp panel normals
 * and box-projected UVs for hull plate textures.
 */
function createLoftedOctagonGeometry(stations: HullStation[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const rings = stations.map(createOctagonRingPoints);

  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number]
  ) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    uvs.push(
      a[2] * 0.14,
      (a[0] + a[1]) * 0.14,
      b[2] * 0.14,
      (b[0] + b[1]) * 0.14,
      c[2] * 0.14,
      (c[0] + c[1]) * 0.14
    );
  };

  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i];
    const r1 = rings[i + 1];
    for (let k = 0; k < 8; k++) {
      const kNext = (k + 1) % 8;
      // Outward-facing winding across -Z -> +Z stations
      pushTri(r0[k], r0[kNext], r1[kNext]);
      pushTri(r0[k], r1[kNext], r1[k]);
    }
  }

  // Forward nose cap (-Z facing)
  const frontRing = rings[0];
  const frontCenter: [number, number, number] = [0, stations[0].yCenter, stations[0].z];
  for (let k = 0; k < 8; k++) {
    const kNext = (k + 1) % 8;
    pushTri(frontCenter, frontRing[kNext], frontRing[k]);
  }

  // Aft stern cap (+Z facing)
  const lastIdx = rings.length - 1;
  const backRing = rings[lastIdx];
  const backCenter: [number, number, number] = [0, stations[lastIdx].yCenter, stations[lastIdx].z];
  for (let k = 0; k < 8; k++) {
    const kNext = (k + 1) % 8;
    pushTri(backCenter, backRing[k], backRing[kNext]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the Modular Light Corvette (BP-01) refined 1:1 from all 5 views of the blueprint:
 *  - Continuous lofted octagonal fuselage (chiseled asymmetric bow -> 3-bay midship -> tapered engine cowl)
 *  - Notched bow sensor brow & Twin Fixed Bow Cannons (with recoil & cyan muzzle flash)
 *  - Forward Cheek Dual-Nozzle RCS Pods + Forward Cheek VLS Micro-Rocket Bays
 *  - Mirrored Dorsal & Ventral 40mm Dual-Barrel PDS Turrets (both articulated with flashes)
 *  - 3x3 Starfield/Gummi hardpoint sockets + louvered bevel vents + side EVA airlocks + orange bulkhead collar
 *  - Chamfered Outrigger Nacelles (dual forward retro-brake burners + dual aft booster nozzles)
 *  - Stern 4-corner diagonal twin-nozzle RCS clusters, 12/6 o'clock amber thermal louvers, 4 diagonal strakes,
 *    and stepped Concentric Magnetic Fusion Burner with 3 inner rings & central choke pintle.
 */
export function createCorvetteRig(textures: ProceduralTextureSet): CorvetteVisualRig {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // --- MATERIALS ---
  const armorMat = new THREE.MeshStandardMaterial({
    color: 0xd1d9e4,
    map: textures.hullAlbedo,
    bumpMap: textures.hullBump,
    bumpScale: 0.032,
    roughness: 0.56,
    metalness: 0.42,
  });
  const darkFrameMat = new THREE.MeshStandardMaterial({
    color: 0x1e2633,
    roughness: 0.36,
    metalness: 0.72,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.42,
    metalness: 0.25,
  });
  const thermalGlowMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xea580c,
    emissiveIntensity: 0.75,
    roughness: 0.3,
    metalness: 0.4,
  });
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: 0x09111f,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.32,
    roughness: 0.14,
    metalness: 0.4,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const nozzleMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.24,
    metalness: 0.88,
  });
  const xrayHullMat = createXrayFresnelMaterial();
  const edgeWireMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.28,
  });

  disposables.push(
    armorMat,
    darkFrameMat,
    hazardMat,
    thermalGlowMat,
    visorMat,
    nozzleMat,
    xrayHullMat,
    edgeWireMat
  );

  const outerShellEntries: Array<{ mesh: THREE.Mesh; solidMat: THREE.Material }> = [];
  const wireframeOverlays: THREE.LineSegments[] = [];

  const registerOuterPart = (mesh: THREE.Mesh, solidMat: THREE.Material, addWireframe = true) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    outerShellEntries.push({ mesh, solidMat });
    if (addWireframe) {
      const edges = new THREE.EdgesGeometry(mesh.geometry, 24);
      const wire = new THREE.LineSegments(edges, edgeWireMat);
      wire.visible = false;
      mesh.add(wire);
      wireframeOverlays.push(wire);
      disposables.push(edges);
    }
  };

  const createOctagonShape = (halfW: number, halfH: number, bevelFrac = 0.42) => {
    const bw = halfW * (1 - bevelFrac);
    const bh = halfH * (1 - bevelFrac);
    const s = new THREE.Shape();
    s.moveTo(-bw, -halfH);
    s.lineTo(bw, -halfH);
    s.lineTo(halfW, -bh);
    s.lineTo(halfW, bh);
    s.lineTo(bw, halfH);
    s.lineTo(-bw, halfH);
    s.lineTo(-halfW, bh);
    s.lineTo(-halfW, -bh);
    s.closePath();
    return s;
  };

  // --- 1. CONTINUOUS LOFTED OCTAGONAL FUSELAGE (z = -7.95 to +5.95) ---
  const hullGeo = createLoftedOctagonGeometry([
    { z: -7.95, halfW: 0.78, halfH: 0.54, bevel: 0.36, yCenter: -0.08 }, // Chisel nose face
    { z: -6.7, halfW: 1.08, halfH: 0.82, bevel: 0.40, yCenter: -0.04 },
    { z: -4.1, halfW: 1.66, halfH: 1.36, bevel: 0.42, yCenter: -0.01 }, // PDS turret slope
    { z: -1.6, halfW: 2.08, halfH: 1.74, bevel: 0.42, yCenter: 0.0 },   // Midship Bay 1 front
    { z: 3.2, halfW: 2.08, halfH: 1.74, bevel: 0.42, yCenter: 0.0 },    // Midship Bay 3 aft
    { z: 3.55, halfW: 1.90, halfH: 1.58, bevel: 0.42, yCenter: 0.0 },   // Aft collar step-in
    { z: 5.95, halfW: 1.36, halfH: 1.18, bevel: 0.42, yCenter: 0.0 },   // Stern bulkhead
  ]);
  disposables.push(hullGeo);
  const hullMesh = new THREE.Mesh(hullGeo, armorMat);
  registerOuterPart(hullMesh, armorMat);
  root.add(hullMesh);

  // Bulkhead collar ribs separating the 3 modular bays + orange aft hazard bulkhead
  const ribGeo = new THREE.ExtrudeGeometry(createOctagonShape(2.14, 1.80, 0.42), {
    depth: 0.16,
    bevelEnabled: false,
  });
  disposables.push(ribGeo);
  for (const rz of [-1.55, 0.0, 1.6, 3.16]) {
    const ribMat = rz > 3.0 ? hazardMat : darkFrameMat;
    const rib = new THREE.Mesh(ribGeo, ribMat);
    rib.position.set(0, 0, rz - 0.08);
    registerOuterPart(rib, ribMat, false);
    root.add(rib);
  }

  // Modular Hardpoint Socket Collars (Starfield / Gummi-ship 3x3 grid + louvered Bay 1 cheek grilles)
  const collarBaseGeo = new THREE.BoxGeometry(0.90, 0.14, 0.90);
  const collarPortGeo = new THREE.CylinderGeometry(0.28, 0.34, 0.18, 8);
  const louverVentGeo = new THREE.BoxGeometry(0.68, 0.12, 0.72);
  const airlockGeo = new THREE.BoxGeometry(0.14, 0.90, 0.98);
  const airlockLatchGeo = new THREE.BoxGeometry(0.18, 0.62, 0.12);
  disposables.push(collarBaseGeo, collarPortGeo, louverVentGeo, airlockGeo, airlockLatchGeo);

  const bayZCoords = [-0.8, 0.8, 2.4];
  const radialFacets: Array<{ x: number; y: number; rz: number }> = [
    { x: 0, y: 1.75, rz: 0 },           // Dorsal crown
    { x: -1.48, y: 1.24, rz: 0.68 },    // Port upper bevel
    { x: 1.48, y: 1.24, rz: -0.68 },    // Starboard upper bevel
    { x: 0, y: -1.75, rz: Math.PI },    // Ventral keel
  ];
  for (const bz of bayZCoords) {
    for (const f of radialFacets) {
      // Forward upper-bevel bays carry louvered thermal grilles matching Isometric & Top blueprint
      if (bz < -0.5 && Math.abs(f.x) > 0.5) {
        const vent = new THREE.Mesh(louverVentGeo, darkFrameMat);
        vent.position.set(f.x, f.y, bz);
        vent.rotation.z = f.rz;
        registerOuterPart(vent, darkFrameMat, false);
        root.add(vent);
        continue;
      }
      const collar = new THREE.Mesh(collarBaseGeo, armorMat);
      collar.position.set(f.x, f.y, bz);
      collar.rotation.z = f.rz;
      registerOuterPart(collar, armorMat, false);
      root.add(collar);

      const port = new THREE.Mesh(collarPortGeo, darkFrameMat);
      port.position.set(
        f.x - Math.sin(f.rz) * 0.06,
        f.y + Math.cos(f.rz) * 0.06,
        bz
      );
      port.rotation.z = f.rz;
      registerOuterPart(port, darkFrameMat, false);
      root.add(port);
    }
  }

  // Side EVA docking airlocks on midship Bay 2 flanks
  for (const sx of [-2.09, 2.09]) {
    const hatch = new THREE.Mesh(airlockGeo, darkFrameMat);
    hatch.position.set(sx, 0, 0.8);
    registerOuterPart(hatch, darkFrameMat, false);
    root.add(hatch);

    for (const lz of [0.58, 1.02]) {
      const latch = new THREE.Mesh(airlockLatchGeo, armorMat);
      latch.position.set(sx + Math.sign(sx) * 0.04, 0, lz);
      registerOuterPart(latch, armorMat, false);
      root.add(latch);
    }
  }

  // --- 2. SECTION A: NOTCHED BOW VISOR COWL & TWIN FIXED BOW CANNONS (RAILGUNS) ---
  const noseRecessGeo = new THREE.BoxGeometry(1.26, 0.72, 0.34);
  const browHoodGeo = new THREE.BoxGeometry(1.16, 0.16, 0.56);
  const visorLensGeo = new THREE.CylinderGeometry(0.11, 0.12, 0.16, 12);
  visorLensGeo.rotateX(Math.PI / 2);
  disposables.push(noseRecessGeo, browHoodGeo, visorLensGeo);

  const noseRecess = new THREE.Mesh(noseRecessGeo, darkFrameMat);
  noseRecess.position.set(0, -0.06, -7.88);
  registerOuterPart(noseRecess, darkFrameMat, false);
  root.add(noseRecess);

  const browHood = new THREE.Mesh(browHoodGeo, armorMat);
  browHood.position.set(0, 0.36, -7.82);
  browHood.rotation.x = 0.22;
  registerOuterPart(browHood, armorMat, false);
  root.add(browHood);

  for (const vx of [-0.30, 0.30]) {
    const lens = new THREE.Mesh(visorLensGeo, visorMat);
    lens.position.set(vx, 0.08, -8.02);
    registerOuterPart(lens, visorMat, false);
    root.add(lens);
  }

  // Twin Fixed Bow Cannons (protruding from lower nose recess, with animated recoil & cyan muzzle flash)
  const bowCannonGroup = new THREE.Group();
  const railShroudGeo = new THREE.BoxGeometry(0.24, 0.22, 1.15);
  const railBarrelGeo = new THREE.CylinderGeometry(0.065, 0.082, 2.25, 10);
  railBarrelGeo.rotateX(Math.PI / 2);
  const railMuzzleGeo = new THREE.CylinderGeometry(0.092, 0.092, 0.30, 10);
  railMuzzleGeo.rotateX(Math.PI / 2);
  const cannonFlashGeo = new THREE.ConeGeometry(0.22, 1.45, 10);
  cannonFlashGeo.rotateX(-Math.PI / 2);
  const cannonFlashMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(railShroudGeo, railBarrelGeo, railMuzzleGeo, cannonFlashGeo, cannonFlashMat);

  const cannonFlashMeshes: THREE.Mesh[] = [];
  for (const rx of [-0.44, 0.44]) {
    const shroud = new THREE.Mesh(railShroudGeo, darkFrameMat);
    shroud.position.set(rx, -0.22, -7.55);
    registerOuterPart(shroud, darkFrameMat, false);
    bowCannonGroup.add(shroud);

    const barrel = new THREE.Mesh(railBarrelGeo, nozzleMat);
    barrel.position.set(rx, -0.22, -8.48);
    registerOuterPart(barrel, nozzleMat, false);
    bowCannonGroup.add(barrel);

    const muzzle = new THREE.Mesh(railMuzzleGeo, darkFrameMat);
    muzzle.position.set(rx, -0.22, -9.52);
    registerOuterPart(muzzle, darkFrameMat, false);
    bowCannonGroup.add(muzzle);

    const flash = new THREE.Mesh(cannonFlashGeo, cannonFlashMat);
    flash.position.set(rx, -0.22, -10.35);
    flash.visible = false;
    bowCannonGroup.add(flash);
    cannonFlashMeshes.push(flash);
  }
  root.add(bowCannonGroup);

  // --- 3. SECTION B: MIRRORED DORSAL & VENTRAL 40mm PDS TURRETS (z = -3.8) ---
  const turretRingGeo = new THREE.CylinderGeometry(0.60, 0.76, 0.34, 8);
  const turretHousingGeo = new THREE.BoxGeometry(0.76, 0.34, 0.88);
  const trunnionGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.92, 10);
  trunnionGeo.rotateZ(Math.PI / 2);
  const barrelGeo = new THREE.CylinderGeometry(0.055, 0.068, 1.62, 8);
  barrelGeo.rotateX(Math.PI / 2);
  const barrelClampGeo = new THREE.BoxGeometry(0.46, 0.12, 0.18);
  const muzzleFlashGeo = new THREE.ConeGeometry(0.20, 0.92, 8);
  muzzleFlashGeo.rotateX(-Math.PI / 2);
  const muzzleFlashMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(
    turretRingGeo,
    turretHousingGeo,
    trunnionGeo,
    barrelGeo,
    barrelClampGeo,
    muzzleFlashGeo,
    muzzleFlashMat
  );

  const buildPdsTurret = (yPos: number, inverted: boolean) => {
    const yawGroup = new THREE.Group();
    yawGroup.position.set(0, yPos, -3.8);
    if (inverted) yawGroup.rotation.z = Math.PI;

    const pitchGroup = new THREE.Group();
    pitchGroup.position.set(0, 0.2, 0);

    const ring = new THREE.Mesh(turretRingGeo, darkFrameMat);
    const housing = new THREE.Mesh(turretHousingGeo, armorMat);
    const trunnion = new THREE.Mesh(trunnionGeo, darkFrameMat);
    const barrelL = new THREE.Mesh(barrelGeo, nozzleMat);
    barrelL.position.set(-0.18, 0.04, -0.84);
    const barrelR = new THREE.Mesh(barrelGeo, nozzleMat);
    barrelR.position.set(0.18, 0.04, -0.84);
    const clamp = new THREE.Mesh(barrelClampGeo, darkFrameMat);
    clamp.position.set(0, 0.04, -1.02);

    const flashGroup = new THREE.Group();
    const flashL = new THREE.Mesh(muzzleFlashGeo, muzzleFlashMat);
    flashL.position.set(-0.18, 0.04, -1.92);
    const flashR = new THREE.Mesh(muzzleFlashGeo, muzzleFlashMat);
    flashR.position.set(0.18, 0.04, -1.92);
    flashGroup.add(flashL, flashR);
    flashGroup.visible = false;

    pitchGroup.add(housing, trunnion, barrelL, barrelR, clamp, flashGroup);
    yawGroup.add(ring, pitchGroup);
    registerOuterPart(ring, darkFrameMat, false);
    registerOuterPart(housing, armorMat, false);
    root.add(yawGroup);
    return { yawGroup, pitchGroup, flashGroup };
  };

  const dorsalPds = buildPdsTurret(1.36, false);
  const ventralPds = buildPdsTurret(-1.36, true);

  // --- 4. FORWARD CHEEK VLS MICRO-ROCKET CELLS (z = -2.35) ---
  const vlsPodGeo = new THREE.BoxGeometry(0.68, 0.18, 1.18);
  const vlsTubeGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.22, 8);
  const vlsFlashGeo = new THREE.ConeGeometry(0.28, 0.85, 8);
  const vlsFlashMat = new THREE.MeshBasicMaterial({
    color: 0xfb923c,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(vlsPodGeo, vlsTubeGeo, vlsFlashGeo, vlsFlashMat);

  const rocketFlashMeshes: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const vlsGroup = new THREE.Group();
    vlsGroup.position.set(side * 1.48, 0.98, -2.35);
    vlsGroup.rotation.z = side * -0.68;

    const pod = new THREE.Mesh(vlsPodGeo, darkFrameMat);
    registerOuterPart(pod, darkFrameMat, false);
    vlsGroup.add(pod);

    for (const tz of [-0.30, 0.30]) {
      for (const tx of [-0.14, 0.14]) {
        const tube = new THREE.Mesh(vlsTubeGeo, nozzleMat);
        tube.position.set(tx, 0.05, tz);
        registerOuterPart(tube, nozzleMat, false);
        vlsGroup.add(tube);
      }
    }

    const rFlash = new THREE.Mesh(vlsFlashGeo, vlsFlashMat);
    rFlash.position.set(0, 0.45, 0);
    rFlash.visible = false;
    vlsGroup.add(rFlash);
    rocketFlashMeshes.push(rFlash);

    root.add(vlsGroup);
  }

  // --- 5. CHAMFERED LATERAL OUTRIGGER BURNERS & RETRO-BRAKE NACELLES (z = +3.9) ---
  const outriggerStrutGeo = new THREE.BoxGeometry(0.95, 0.92, 2.0);
  const outriggerPodGeo = new THREE.ExtrudeGeometry(createOctagonShape(0.54, 0.72, 0.36), {
    depth: 3.1,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 1,
  });
  outriggerPodGeo.translate(0, 0, -1.55);
  const outriggerRecessGeo = new THREE.BoxGeometry(0.68, 0.96, 0.18);
  const outriggerRetroPortGeo = new THREE.BoxGeometry(0.46, 0.32, 0.16);
  const outriggerNozzleGeo = new THREE.CylinderGeometry(0.24, 0.31, 0.48, 10);
  outriggerNozzleGeo.rotateX(Math.PI / 2);
  const outriggerCollarTrimGeo = new THREE.BoxGeometry(0.92, 0.12, 2.1);
  disposables.push(
    outriggerStrutGeo,
    outriggerPodGeo,
    outriggerRecessGeo,
    outriggerRetroPortGeo,
    outriggerNozzleGeo,
    outriggerCollarTrimGeo
  );

  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(outriggerStrutGeo, darkFrameMat);
    strut.position.set(side * 1.98, 0, 3.9);
    registerOuterPart(strut, darkFrameMat, false);
    root.add(strut);

    for (const ty of [-0.50, 0.50]) {
      const trim = new THREE.Mesh(outriggerCollarTrimGeo, hazardMat);
      trim.position.set(side * 1.98, ty, 3.9);
      registerOuterPart(trim, hazardMat, false);
      root.add(trim);
    }

    const pod = new THREE.Mesh(outriggerPodGeo, armorMat);
    pod.position.set(side * 2.74, 0, 3.9);
    registerOuterPart(pod, armorMat);
    root.add(pod);

    const frontFrame = new THREE.Mesh(outriggerRecessGeo, darkFrameMat);
    frontFrame.position.set(side * 2.74, 0, 2.34);
    registerOuterPart(frontFrame, darkFrameMat, false);
    root.add(frontFrame);

    // Stacked dual forward retro-burner throats
    for (const vy of [-0.26, 0.26]) {
      const throat = new THREE.Mesh(outriggerRetroPortGeo, nozzleMat);
      throat.position.set(side * 2.74, vy, 2.28);
      registerOuterPart(throat, nozzleMat, false);
      root.add(throat);
    }

    // Stacked dual aft auxiliary burner bells
    for (const ny of [-0.28, 0.28]) {
      const noz = new THREE.Mesh(outriggerNozzleGeo, nozzleMat);
      noz.position.set(side * 2.74, ny, 5.58);
      registerOuterPart(noz, nozzleMat, false);
      root.add(noz);
    }
  }

  // --- 6. STERN 4-CORNER VERNIERS, 12/6 THERMAL LOUVERS & 4 DIAGONAL STRAKES ---
  const strakeFinShape = new THREE.Shape();
  strakeFinShape.moveTo(0, 0);
  strakeFinShape.lineTo(2.45, 0);
  strakeFinShape.lineTo(2.95, 0.62);
  strakeFinShape.lineTo(0.45, 0.62);
  strakeFinShape.closePath();
  const strakeFinGeo = new THREE.ExtrudeGeometry(strakeFinShape, {
    depth: 0.12,
    bevelEnabled: false,
  });
  strakeFinGeo.center();

  const sternVernierPodGeo = new THREE.BoxGeometry(0.42, 0.36, 0.72);
  const sternVernierNozGeo = new THREE.CylinderGeometry(0.085, 0.11, 0.22, 8);
  sternVernierNozGeo.rotateX(Math.PI / 2);
  const louverHousingGeo = new THREE.BoxGeometry(1.1, 0.28, 0.42);
  const louverStripGeo = new THREE.BoxGeometry(0.42, 0.12, 0.08);
  disposables.push(
    strakeFinGeo,
    sternVernierPodGeo,
    sternVernierNozGeo,
    louverHousingGeo,
    louverStripGeo
  );

  // 4 diagonal strakes + 4 corner twin-nozzle stern RCS clusters
  const finAngles = [Math.PI * 0.25, Math.PI * 0.75, -Math.PI * 0.25, -Math.PI * 0.75];
  for (const ang of finAngles) {
    const finGroup = new THREE.Group();
    finGroup.rotation.z = ang;
    const fin = new THREE.Mesh(strakeFinGeo, darkFrameMat);
    fin.rotation.y = Math.PI / 2;
    fin.position.set(0, 1.54, 5.25);
    registerOuterPart(fin, darkFrameMat, false);
    finGroup.add(fin);

    // Corner vernier housing just inboard of the strake root (Back view corners)
    const vPod = new THREE.Mesh(sternVernierPodGeo, darkFrameMat);
    vPod.position.set(0.24, 1.26, 5.55);
    registerOuterPart(vPod, darkFrameMat, false);
    finGroup.add(vPod);

    for (const vx of [0.14, 0.34]) {
      const vNoz = new THREE.Mesh(sternVernierNozGeo, nozzleMat);
      vNoz.position.set(vx, 1.26, 5.95);
      registerOuterPart(vNoz, nozzleMat, false);
      finGroup.add(vNoz);
    }

    root.add(finGroup);
  }

  // Top (12 o'clock) & Bottom (6 o'clock) Stern Thermal Exhaust Louvers (visible in Back view)
  for (const ly of [-1.20, 1.20]) {
    const housing = new THREE.Mesh(louverHousingGeo, darkFrameMat);
    housing.position.set(0, ly, 5.76);
    registerOuterPart(housing, darkFrameMat, false);
    root.add(housing);

    for (const lx of [-0.26, 0.26]) {
      const strip = new THREE.Mesh(louverStripGeo, thermalGlowMat);
      strip.position.set(lx, ly, 5.98);
      registerOuterPart(strip, thermalGlowMat, false);
      root.add(strip);
    }
  }

  // --- 7. STERN CONCENTRIC MAGNETIC FUSION DRIVE BURNER BELL ---
  const bellPoints = [
    new THREE.Vector2(0.58, 0),
    new THREE.Vector2(0.95, 0.45),
    new THREE.Vector2(1.22, 1.15),
    new THREE.Vector2(1.44, 1.85),
    new THREE.Vector2(1.50, 2.28),
    new THREE.Vector2(1.30, 2.28),
    new THREE.Vector2(0.74, 0.55),
  ];
  const bellGeo = new THREE.LatheGeometry(bellPoints, 24);
  bellGeo.rotateX(Math.PI / 2);
  const magRingGeo = new THREE.TorusGeometry(0.95, 0.055, 8, 24);
  const chokeCoreGeo = new THREE.ConeGeometry(0.42, 0.85, 16);
  chokeCoreGeo.rotateX(Math.PI / 2);
  disposables.push(bellGeo, magRingGeo, chokeCoreGeo);

  const mainBellMesh = new THREE.Mesh(bellGeo, nozzleMat);
  mainBellMesh.position.set(0, 0, 5.92);
  registerOuterPart(mainBellMesh, nozzleMat, false);
  root.add(mainBellMesh);

  // Concentric accelerator rings + central choke pintle inside the fusion bell
  for (const [rz, rScale] of [
    [6.65, 0.82],
    [7.25, 1.05],
    [7.85, 1.24],
  ] as const) {
    const ring = new THREE.Mesh(magRingGeo, darkFrameMat);
    ring.position.set(0, 0, rz);
    ring.scale.setScalar(rScale);
    registerOuterPart(ring, darkFrameMat, false);
    root.add(ring);
  }
  const chokeMesh = new THREE.Mesh(chokeCoreGeo, thermalGlowMat);
  chokeMesh.position.set(0, 0, 6.42);
  registerOuterPart(chokeMesh, thermalGlowMat, false);
  root.add(chokeMesh);

  // --- 8. MAIN FUSION & AUXILIARY OUTRIGGER BURNER PLUMES ---
  const plumeGroup = new THREE.Group();
  plumeGroup.position.set(0, 0, 8.1);
  const outerPlumeGeo = new THREE.ConeGeometry(0.95, 6.6, 24, 1, true);
  outerPlumeGeo.rotateX(Math.PI / 2);
  outerPlumeGeo.translate(0, 0, 3.3);

  const innerCoreGeo = new THREE.ConeGeometry(0.46, 3.8, 20, 1, true);
  innerCoreGeo.rotateX(Math.PI / 2);
  innerCoreGeo.translate(0, 0, 1.9);

  const createPlumeShaderMat = (hexColor: number, baseAlpha: number) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(hexColor) },
        uAlpha: { value: baseAlpha },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vUv = uv;
          vNormal = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uAlpha;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          float axialFade = smoothstep(0.0, 0.72, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
          float centerGlow = pow(abs(dot(normalize(vNormal), normalize(vViewPos))), 1.1);
          float alpha = axialFade * (0.35 + 0.65 * centerGlow) * uAlpha;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

  const outerPlumeMat = createPlumeShaderMat(0x38bdf8, 0.58);
  const innerCoreMat = createPlumeShaderMat(0xe0f2fe, 0.92);
  disposables.push(outerPlumeGeo, innerCoreGeo, outerPlumeMat, innerCoreMat);

  const outerPlumeMesh = new THREE.Mesh(outerPlumeGeo, outerPlumeMat);
  const innerCoreMesh = new THREE.Mesh(innerCoreGeo, innerCoreMat);
  plumeGroup.add(outerPlumeMesh, innerCoreMesh);
  plumeGroup.visible = false;
  root.add(plumeGroup);

  // Auxiliary Outrigger Aft Burner Plumes (4 nozzles at ±2.74, ±0.28, 5.8)
  const auxPlumeGeo = new THREE.ConeGeometry(0.24, 2.4, 12, 1, true);
  auxPlumeGeo.rotateX(Math.PI / 2);
  auxPlumeGeo.translate(0, 0, 1.2);
  disposables.push(auxPlumeGeo);
  const auxBurnerPlumes: THREE.Mesh[] = [];
  for (const sx of [-2.74, 2.74]) {
    for (const ny of [-0.28, 0.28]) {
      const m = new THREE.Mesh(auxPlumeGeo, outerPlumeMat);
      m.position.set(sx, ny, 5.82);
      m.visible = false;
      root.add(m);
      auxBurnerPlumes.push(m);
    }
  }

  // --- 9. BOW CHEEK RCS PODS & ALL DIRECTIONAL/TORQUE RCS VERNIER CONES ---
  const cheekPodGeo = new THREE.BoxGeometry(0.44, 0.40, 0.96);
  const cheekNozGeo = new THREE.CylinderGeometry(0.06, 0.075, 0.24, 8);
  cheekNozGeo.rotateZ(Math.PI / 2);
  const rcsConeGeo = new THREE.ConeGeometry(0.16, 1.15, 10, 1, true);
  rcsConeGeo.translate(0, 0.575, 0);
  const rcsJetMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.48,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  disposables.push(cheekPodGeo, cheekNozGeo, rcsConeGeo, rcsJetMat);

  for (const sx of [-1.42, 1.42]) {
    const cheekPod = new THREE.Mesh(cheekPodGeo, darkFrameMat);
    cheekPod.position.set(sx, -0.04, -5.6);
    cheekPod.rotation.y = sx < 0 ? 0.18 : -0.18;
    registerOuterPart(cheekPod, darkFrameMat, false);
    root.add(cheekPod);

    // Dual recessed lateral/forward vernier nozzles per cheek pod
    for (const nz of [-5.82, -5.38]) {
      const noz = new THREE.Mesh(cheekNozGeo, nozzleMat);
      noz.position.set(sx + Math.sign(sx) * 0.24, -0.04, nz);
      noz.rotation.y = sx < 0 ? 0.28 : -0.28;
      registerOuterPart(noz, nozzleMat, false);
      root.add(noz);
    }
  }

  const createJet = (pos: [number, number, number], rotEuler: [number, number, number]) => {
    const m = new THREE.Mesh(rcsConeGeo, rcsJetMat);
    m.position.set(...pos);
    m.rotation.set(...rotEuler);
    m.visible = false;
    root.add(m);
    return m;
  };

  // Mapped 1:1 to physical blueprint verniers:
  // Bow Cheeks (±1.42, -0.04, -5.6), Outrigger Retro/Aft (±2.74, ±0.26, 2.2/5.8), Stern 4-Corners (±1.1, ±1.1, 5.95)
  const rcsJets = {
    // Forward retro braking fires out of the 4 forward outrigger retro-burner throats
    forward: [
      createJet([-2.74, 0.26, 2.22], [-Math.PI / 2, 0, 0]),
      createJet([-2.74, -0.26, 2.22], [-Math.PI / 2, 0, 0]),
      createJet([2.74, 0.26, 2.22], [-Math.PI / 2, 0, 0]),
      createJet([2.74, -0.26, 2.22], [-Math.PI / 2, 0, 0]),
    ],
    // Aft RCS forward surge (when main bell isn't lit)
    aft: [
      createJet([-1.05, 1.05, 5.98], [Math.PI / 2, 0, 0]),
      createJet([1.05, 1.05, 5.98], [Math.PI / 2, 0, 0]),
      createJet([-1.05, -1.05, 5.98], [Math.PI / 2, 0, 0]),
      createJet([1.05, -1.05, 5.98], [Math.PI / 2, 0, 0]),
    ],
    // Port/Starboard bow & stern lateral jets
    bowPortOut: [createJet([-1.68, -0.04, -5.6], [0, 0, Math.PI / 2])],
    bowStbdOut: [createJet([1.68, -0.04, -5.6], [0, 0, -Math.PI / 2])],
    sternPortOut: [createJet([-3.28, 0.0, 3.9], [0, 0, Math.PI / 2])],
    sternStbdOut: [createJet([3.28, 0.0, 3.9], [0, 0, -Math.PI / 2])],
    // Dorsal/Ventral bow & stern vertical jets (for strafe + pitch couples)
    bowDorsalUp: [
      createJet([-1.42, 0.20, -5.6], [0, 0, 0]),
      createJet([1.42, 0.20, -5.6], [0, 0, 0]),
    ],
    bowVentralDown: [
      createJet([-1.42, -0.28, -5.6], [Math.PI, 0, 0]),
      createJet([1.42, -0.28, -5.6], [Math.PI, 0, 0]),
    ],
    sternDorsalUp: [
      createJet([-1.1, 1.38, 5.55], [0, 0, 0]),
      createJet([1.1, 1.38, 5.55], [0, 0, 0]),
    ],
    sternVentralDown: [
      createJet([-1.1, -1.38, 5.55], [Math.PI, 0, 0]),
      createJet([1.1, -1.38, 5.55], [Math.PI, 0, 0]),
    ],
    // Roll torque couples at port/starboard outriggers
    rollLeft: [
      createJet([-2.74, -0.78, 3.9], [Math.PI, 0, 0]),
      createJet([2.74, 0.78, 3.9], [0, 0, 0]),
    ],
    rollRight: [
      createJet([-2.74, 0.78, 3.9], [0, 0, 0]),
      createJet([2.74, -0.78, 3.9], [Math.PI, 0, 0]),
    ],
  };

  // --- 10. BLUEPRINT-MAPPED INTERNAL SUBSYSTEMS (X-Ray Cutaway Mode) ---
  const internalGroup = new THREE.Group();
  internalGroup.visible = false;
  root.add(internalGroup);

  // Module 02: Bow Armored CIC Crash Couch (0, +0.15, -6.4)
  const seatGeo = new THREE.BoxGeometry(0.82, 0.88, 1.15);
  const seatMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.72,
    roughness: 0.3,
    metalness: 0.2,
  });
  disposables.push(seatGeo, seatMat);
  const pilotSeatMesh = new THREE.Mesh(seatGeo, seatMat);
  pilotSeatMesh.position.set(0, 0.15, -6.4);
  internalGroup.add(pilotSeatMesh);

  // Module 01: Bow Railgun Capacitor & Breech Core (0, -0.22, -7.2)
  const railCoreGeo = new THREE.BoxGeometry(1.06, 0.40, 1.3);
  const railCoreMat = new THREE.MeshStandardMaterial({
    color: 0xa78bfa,
    emissive: 0x7c3aed,
    emissiveIntensity: 0.65,
    roughness: 0.28,
    metalness: 0.4,
  });
  disposables.push(railCoreGeo, railCoreMat);
  const railCoreMesh = new THREE.Mesh(railCoreGeo, railCoreMat);
  railCoreMesh.position.set(0, -0.22, -7.2);
  internalGroup.add(railCoreMesh);

  // Module 04/05: Forward PDC Magazine & Vertical Dual-Turret Feed Shaft (0, 0, -3.8)
  const feedShaftGeo = new THREE.CylinderGeometry(0.38, 0.38, 2.55, 12);
  const ammoBoxGeo = new THREE.BoxGeometry(1.4, 1.1, 1.2);
  const ammoMat = new THREE.MeshStandardMaterial({
    color: 0xfb7185,
    emissive: 0xe11d48,
    emissiveIntensity: 0.62,
    roughness: 0.3,
    metalness: 0.35,
  });
  disposables.push(feedShaftGeo, ammoBoxGeo, ammoMat);
  const feedShaftMesh = new THREE.Mesh(feedShaftGeo, ammoMat);
  feedShaftMesh.position.set(0, 0, -3.8);
  const ammoBoxMesh = new THREE.Mesh(ammoBoxGeo, ammoMat);
  ammoBoxMesh.position.set(0, 0.1, -0.8);
  internalGroup.add(feedShaftMesh, ammoBoxMesh);

  // Module 06: Midship Center Magnetic Fusion Reactor (0, -0.05, +0.8)
  const reactorTorusGeo = new THREE.TorusGeometry(0.96, 0.26, 12, 28);
  const reactorCoreGeo = new THREE.SphereGeometry(0.56, 16, 16);
  const reactorMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.85,
    roughness: 0.25,
    metalness: 0.5,
  });
  disposables.push(reactorTorusGeo, reactorCoreGeo, reactorMat);
  const reactorTorus = new THREE.Mesh(reactorTorusGeo, reactorMat);
  reactorTorus.position.set(0, -0.05, 0.8);
  const reactorSphere = new THREE.Mesh(reactorCoreGeo, reactorMat);
  reactorSphere.position.set(0, -0.05, 0.8);
  internalGroup.add(reactorTorus, reactorSphere);

  // Module 07: Midship Aft Reaction Mass Tanks (0, 0, +2.4)
  const tankShellGeo = new THREE.CylinderGeometry(0.5, 0.5, 2.5, 16);
  tankShellGeo.rotateX(Math.PI / 2);
  const tankFrameMat = new THREE.MeshBasicMaterial({
    color: 0x64748b,
    wireframe: true,
    transparent: true,
    opacity: 0.45,
  });
  const tankFluidMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x0891b2,
    emissiveIntensity: 0.65,
    roughness: 0.2,
    metalness: 0.1,
  });
  disposables.push(tankShellGeo, tankFrameMat, tankFluidMat);

  const tankFluidMeshes: THREE.Mesh[] = [];
  for (const xOffset of [-0.68, 0.68]) {
    const cage = new THREE.Mesh(tankShellGeo, tankFrameMat);
    cage.position.set(xOffset, 0, 2.4);
    const fluid = new THREE.Mesh(tankShellGeo, tankFluidMat);
    fluid.scale.set(0.84, 0.84, 0.94);
    fluid.position.set(xOffset, 0, 2.4);
    internalGroup.add(cage, fluid);
    tankFluidMeshes.push(fluid);
  }

  // Live Center of Mass (CoM) Reticle
  const comGroup = new THREE.Group();
  const comSphereGeo = new THREE.SphereGeometry(0.28, 14, 14);
  const comRingGeo = new THREE.RingGeometry(0.95, 1.08, 28);
  const comMat = new THREE.MeshBasicMaterial({
    color: 0xa3e635,
    side: THREE.DoubleSide,
  });
  disposables.push(comSphereGeo, comRingGeo, comMat);
  const comSphere = new THREE.Mesh(comSphereGeo, comMat);
  const comRingA = new THREE.Mesh(comRingGeo, comMat);
  const comRingB = new THREE.Mesh(comRingGeo, comMat);
  comRingB.rotation.y = Math.PI / 2;
  comGroup.add(comSphere, comRingA, comRingB);
  internalGroup.add(comGroup);

  let isXray = false;

  const setXrayMode = (enabled: boolean) => {
    if (isXray === enabled) return;
    isXray = enabled;
    internalGroup.visible = enabled;
    for (const entry of outerShellEntries) {
      entry.mesh.material = enabled ? xrayHullMat : entry.solidMat;
    }
    for (const wire of wireframeOverlays) {
      wire.visible = enabled;
    }
  };

  const applyJetGroup = (jets: THREE.Mesh[], intensity: number, flicker: number) => {
    const clamped = Math.max(0, Math.min(1.4, intensity));
    const active = clamped > 0.06;
    for (const j of jets) {
      j.visible = active;
      if (active) {
        const s = (0.55 + clamped * 0.85) * flicker;
        j.scale.set(0.85 + clamped * 0.35, s, 0.85 + clamped * 0.35);
      }
    }
  };

  const updateVisuals = (state: FlightSimulationState, elapsedSec: number) => {
    root.quaternion.set(
      state.orientation.x,
      state.orientation.y,
      state.orientation.z,
      state.orientation.w
    );

    const tv: ActiveThrusterVisuals = state.thrusterVisuals;
    const flicker = 0.92 + 0.16 * Math.sin(elapsedSec * 42);

    // 1. Main Fusion Burner + 4 Outrigger Auxiliary Burners + Stern Thermal Glow
    if (tv.mainDriveIntensity > 0.04) {
      plumeGroup.visible = true;
      const lenScale = (0.45 + tv.mainDriveIntensity * 0.78) * flicker;
      const radScale = 0.78 + tv.mainDriveIntensity * 0.25;
      plumeGroup.scale.set(radScale, radScale, lenScale);
      outerPlumeMat.uniforms.uAlpha.value = Math.min(0.75, 0.35 + tv.mainDriveIntensity * 0.3);
      outerPlumeMat.uniforms.uColor.value.setHex(
        tv.mainDriveIntensity > 1.1 ? 0x93c5fd : 0x38bdf8
      );
      for (const aux of auxBurnerPlumes) {
        aux.visible = true;
        aux.scale.set(radScale, radScale, lenScale * 0.95);
      }
      thermalGlowMat.emissiveIntensity = 0.85 + tv.mainDriveIntensity * 0.9;
    } else {
      plumeGroup.visible = false;
      for (const aux of auxBurnerPlumes) {
        aux.visible = false;
      }
      thermalGlowMat.emissiveIntensity = 0.45;
    }

    // 2. Translation + Rotational RCS Jet Couples across Bow Cheeks, Outriggers & Stern Corners
    applyJetGroup(rcsJets.forward, tv.rcsForward, flicker);
    applyJetGroup(rcsJets.aft, tv.rcsAft, flicker);

    // Yaw (+Y left): fires Bow Stbd outward + Stern Port outward; Yaw (-Y right): opposite
    applyJetGroup(rcsJets.bowPortOut, tv.rcsLeft + Math.max(0, -tv.rcsYaw) * 0.8, flicker);
    applyJetGroup(rcsJets.bowStbdOut, tv.rcsRight + Math.max(0, tv.rcsYaw) * 0.8, flicker);
    applyJetGroup(rcsJets.sternPortOut, tv.rcsLeft + Math.max(0, tv.rcsYaw) * 0.8, flicker);
    applyJetGroup(rcsJets.sternStbdOut, tv.rcsRight + Math.max(0, -tv.rcsYaw) * 0.8, flicker);

    // Pitch (+X nose up): fires Bow Ventral downward + Stern Dorsal upward
    applyJetGroup(rcsJets.bowDorsalUp, tv.rcsUp + Math.max(0, -tv.rcsPitch) * 0.85, flicker);
    applyJetGroup(rcsJets.bowVentralDown, tv.rcsDown + Math.max(0, tv.rcsPitch) * 0.85, flicker);
    applyJetGroup(rcsJets.sternDorsalUp, tv.rcsUp + Math.max(0, tv.rcsPitch) * 0.85, flicker);
    applyJetGroup(rcsJets.sternVentralDown, tv.rcsDown + Math.max(0, -tv.rcsPitch) * 0.85, flicker);

    // Roll (+Z left / -Z right) torque couples on outriggers
    applyJetGroup(rcsJets.rollLeft, Math.max(0, tv.rcsRoll) * 0.9, flicker);
    applyJetGroup(rcsJets.rollRight, Math.max(0, -tv.rcsRoll) * 0.9, flicker);

    // 3. Articulated Dorsal & Ventral 40mm PDS Turrets + Muzzle Flashes
    dorsalPds.yawGroup.rotation.y = state.turret.yawRad;
    dorsalPds.pitchGroup.rotation.x = state.turret.pitchRad;
    dorsalPds.flashGroup.visible = state.turret.muzzleFlashTimerSec > 0;
    if (dorsalPds.flashGroup.visible) {
      dorsalPds.flashGroup.scale.set(1, 1, 0.85 + 0.35 * Math.sin(elapsedSec * 90));
    }

    // Ventral turret is inverted (rotation.z = PI), so local yaw & pitch signs invert cleanly
    ventralPds.yawGroup.rotation.y = -state.turret.ventralYawRad;
    ventralPds.pitchGroup.rotation.x = -state.turret.ventralPitchRad;
    ventralPds.flashGroup.visible = state.turret.ventralMuzzleFlashTimerSec > 0;
    if (ventralPds.flashGroup.visible) {
      ventralPds.flashGroup.scale.set(1, 1, 0.85 + 0.35 * Math.sin(elapsedSec * 90));
    }

    // 4. Twin Fixed Bow Cannons Recoil & Cyan Muzzle Flash + VLS Rocket Ignition Flash
    const cFlash = state.turret.cannonFlashTimerSec > 0;
    bowCannonGroup.position.z = cFlash ? (state.turret.cannonFlashTimerSec / 0.11) * 0.28 : 0;
    for (const fm of cannonFlashMeshes) {
      fm.visible = cFlash;
      if (cFlash) fm.scale.set(1, 1, 0.8 + 0.4 * Math.sin(elapsedSec * 100));
    }

    const rFlash = state.turret.rocketFlashTimerSec > 0;
    for (const rm of rocketFlashMeshes) {
      rm.visible = rFlash;
    }

    // 5. Internal X-Ray Module updates
    if (isXray) {
      const propRatio =
        state.propellantKg / Math.max(1, state.config.propellantTank.maxPropellantKg);
      for (const fluid of tankFluidMeshes) {
        fluid.scale.set(0.84, 0.84, Math.max(0.05, propRatio * 0.94));
      }

      const com = state.massProps.centerOfMassLocal;
      comGroup.position.set(com.x, com.y, com.z);
      comGroup.rotation.y = elapsedSec * 1.4;

      const g = state.pilotG.gMagnitude;
      if (g >= state.config.pilotSeat.criticalG) {
        seatMat.color.setHex(0xef4444);
        seatMat.emissive.setHex(0xdc2626);
      } else if (g >= state.config.pilotSeat.sustainedSafeG) {
        seatMat.color.setHex(0xf59e0b);
        seatMat.emissive.setHex(0xd97706);
      } else {
        seatMat.color.setHex(0x38bdf8);
        seatMat.emissive.setHex(0x0ea5e9);
      }

      reactorTorus.rotation.z = elapsedSec * 1.8;
    }
  };

  return {
    root,
    setXrayMode,
    updateVisuals,
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
