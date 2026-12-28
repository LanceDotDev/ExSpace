import * as THREE from 'three';
import type { ActiveThrusterVisuals, FlightSimulationState } from '../sim/flightController';
import type { ProceduralTextureSet } from './proceduralTextures';
import { createDeployablePdcAssembly, type DeployablePdcVisual } from './weaponModels';
import {
  createEpsteinPlumeGeometry,
  createEpsteinPlumeMaterial,
  createExpandingRcsConeGeometry,
  createRcsVaporPlumeMaterial,
} from './thrusterShaders';

export interface LiveWeaponAimState {
  id: string;
  code: string;
  label: string;
  style: 'crosshair' | 'dual_small' | 'flak' | 'diamond' | 'bracket' | 'rail';
  aimable: boolean;
  /** World-space point along weapon's current pointing direction */
  aimWorldX: number;
  aimWorldY: number;
  aimWorldZ: number;
  /** Live world-space muzzle origin for projectile/missile spawning */
  muzzleWorldX: number;
  muzzleWorldY: number;
  muzzleWorldZ: number;
  active: boolean;
  firing: boolean;
  status: 'stowed' | 'ready' | 'tracking' | 'firing' | 'reloading';
}

export interface CorvetteVisualRig {
  root: THREE.Group;
  setXrayMode: (enabled: boolean) => void;
  updateVisuals: (state: FlightSimulationState, elapsedSec: number, applyOrientation?: boolean) => void;
  dispose: () => void;
  weaponAimStates?: LiveWeaponAimState[];
  hasGatlingDome?: boolean;
  hasFlakCannon?: boolean;
  hasBridgeTurret?: boolean;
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
      pushTri(r0[k], r0[kNext], r1[kNext]);
      pushTri(r0[k], r1[kNext], r1[k]);
    }
  }

  const frontRing = rings[0];
  const frontCenter: [number, number, number] = [0, stations[0].yCenter, stations[0].z];
  for (let k = 0; k < 8; k++) {
    const kNext = (k + 1) % 8;
    pushTri(frontCenter, frontRing[kNext], frontRing[k]);
  }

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
 * Builds the Modular Light Corvette (BP-01) refined 1:1 to all 5 orthographic & orthogonal views:
 *  - Section A (Bow, z=-8.3..-1.6): Chisel wedge nose, notched brow visor, twin fixed bow railgun cannons,
 *    sculpted dual-barrel canted cheek RCS pods, and forward cheek VLS rocket hatches
 *  - Section B (Fwd Bay, z=-4.2): Recessed horseshoe armored wells housing dorsal & ventral twin-barrel 40mm PDS turrets
 *  - Section C (Midship, z=-1.6..+3.2): Bay 1 & Bay 2 wide octagon (with X-louvered vents + EVA airlocks + 3x3 socket pads)
 *    separated by the ORANGE HAZARD BULKHEAD at z=+1.60 from Bay 3 (Outrigger Collar Bay, z=+1.6..+3.2)
 *  - Section D (Stern, z=+1.6..+8.2): Chamfered octagonal outriggers centered at Bay 3 (z=+3.0) with stacked dual
 *    forward retro-brake throats & dual aft boosters; 4 tapered stern armor cowlings ending at z=+4.75 to expose
 *    the ribbed cylindrical turbine neck (z=+4.4..+5.9); 4 diagonal fin strakes; 4-corner twin-nozzle verniers;
 *    12/6 o'clock amber thermal louvers; and stepped concentric 3-ring magnetic fusion bell with radial vanes.
 */
export function createCorvetteRig(textures: ProceduralTextureSet): CorvetteVisualRig {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // --- MATERIALS ---
  const armorMat = new THREE.MeshStandardMaterial({
    color: 0xdbe3ee,
    map: textures.hullAlbedo,
    bumpMap: textures.hullBump,
    bumpScale: 0.036,
    roughness: 0.52,
    metalness: 0.44,
  });
  const trimArmorMat = new THREE.MeshStandardMaterial({
    color: 0xb7c2d1,
    roughness: 0.48,
    metalness: 0.48,
  });
  const darkFrameMat = new THREE.MeshStandardMaterial({
    color: 0x1c2430,
    roughness: 0.36,
    metalness: 0.74,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.42,
    metalness: 0.25,
  });
  const thermalGlowMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xea580c,
    emissiveIntensity: 0.78,
    roughness: 0.3,
    metalness: 0.4,
  });
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: 0x09111f,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.35,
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
    trimArmorMat,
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
    // Only major structural hull/outrigger meshes cast and receive shadows to cut shadow-pass draw calls
    mesh.castShadow = addWireframe;
    mesh.receiveShadow = addWireframe;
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

  // --- 1. MAIN LOFTED OCTAGONAL HULL (Bow -> Bay 1 -> Bay 2 -> Bay 3 Collar -> Stern Cowling) ---
  const hullGeo = createLoftedOctagonGeometry([
    { z: -8.35, halfW: 0.72, halfH: 0.46, bevel: 0.36, yCenter: -0.06 }, // Chisel nose tip
    { z: -6.95, halfW: 1.06, halfH: 0.80, bevel: 0.40, yCenter: -0.04 },
    { z: -4.2, halfW: 1.66, halfH: 1.38, bevel: 0.42, yCenter: -0.01 },  // Dorsal/Ventral PDS well slope
    { z: -1.6, halfW: 2.12, halfH: 1.76, bevel: 0.42, yCenter: 0.0 },    // Midship Bay 1 shoulder
    { z: 1.56, halfW: 2.12, halfH: 1.76, bevel: 0.42, yCenter: 0.0 },    // End of Bay 2 (Orange Bulkhead)
    { z: 1.70, halfW: 1.98, halfH: 1.66, bevel: 0.42, yCenter: 0.0 },    // Bay 3 stepped collar
    { z: 3.22, halfW: 1.98, halfH: 1.66, bevel: 0.42, yCenter: 0.0 },    // Aft Bay 3 ring
    { z: 4.78, halfW: 1.44, halfH: 1.24, bevel: 0.42, yCenter: 0.0 },    // Tapered stern cowl exit (exposes turbine neck)
  ]);
  disposables.push(hullGeo);
  const hullMesh = new THREE.Mesh(hullGeo, armorMat);
  registerOuterPart(hullMesh, armorMat);
  root.add(hullMesh);

  // Bulkhead Collar Ribs: Bay 1 front (-1.56), Bay 1/2 seam (0.0), ORANGE BULKHEAD SEAM (+1.60), Aft Bay 3 (+3.20)
  const wideRibGeo = new THREE.ExtrudeGeometry(createOctagonShape(2.18, 1.82, 0.42), {
    depth: 0.14,
    bevelEnabled: false,
  });
  const collarRibGeo = new THREE.ExtrudeGeometry(createOctagonShape(2.04, 1.71, 0.42), {
    depth: 0.14,
    bevelEnabled: false,
  });
  disposables.push(wideRibGeo, collarRibGeo);

  for (const rz of [-1.56, 0.0]) {
    const rib = new THREE.Mesh(wideRibGeo, darkFrameMat);
    rib.position.set(0, 0, rz - 0.07);
    registerOuterPart(rib, darkFrameMat, false);
    root.add(rib);
  }
  const orangeBulkhead = new THREE.Mesh(wideRibGeo, hazardMat);
  orangeBulkhead.position.set(0, 0, 1.54);
  registerOuterPart(orangeBulkhead, hazardMat, false);
  root.add(orangeBulkhead);

  const aftCollarRib = new THREE.Mesh(collarRibGeo, darkFrameMat);
  aftCollarRib.position.set(0, 0, 3.16);
  registerOuterPart(aftCollarRib, darkFrameMat, false);
  root.add(aftCollarRib);

  // --- 2. STARFIELD / GUMMI 3x3 MODULAR HARDPOINT SOCKETS, LOUVERS & AIRLOCKS ---
  const padOuterGeo = new THREE.BoxGeometry(0.92, 0.10, 0.92);
  const padSocketGeo = new THREE.CylinderGeometry(0.32, 0.36, 0.12, 8);
  const padCapGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.14, 8);
  const louverFrameGeo = new THREE.BoxGeometry(0.68, 0.10, 0.68);
  const louverBarGeo = new THREE.BoxGeometry(0.60, 0.12, 0.08);
  const airlockFrameGeo = new THREE.BoxGeometry(0.16, 0.94, 1.02);
  const airlockCoreGeo = new THREE.BoxGeometry(0.18, 0.72, 0.78);
  const airlockLatchGeo = new THREE.BoxGeometry(0.22, 0.56, 0.12);
  disposables.push(
    padOuterGeo,
    padSocketGeo,
    padCapGeo,
    louverFrameGeo,
    louverBarGeo,
    airlockFrameGeo,
    airlockCoreGeo,
    airlockLatchGeo
  );

  const addModularHardpointSocket = (x: number, y: number, z: number, rz: number, scale = 1.0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.z = rz;
    g.scale.setScalar(scale);

    const base = new THREE.Mesh(padOuterGeo, trimArmorMat);
    const cup = new THREE.Mesh(padSocketGeo, darkFrameMat);
    cup.position.y = 0.03;
    const cap = new THREE.Mesh(padCapGeo, armorMat);
    cap.position.y = 0.04;

    registerOuterPart(base, trimArmorMat, false);
    registerOuterPart(cup, darkFrameMat, false);
    registerOuterPart(cap, armorMat, false);
    g.add(base, cup, cap);
    root.add(g);
  };

  // Bay 1 (z=-0.8), Bay 2 (z=+0.8), Bay 3 (z=+2.4 between outriggers)
  const midFacets = [
    { x: 0, y: 1.77, rz: 0 },
    { x: -1.50, y: 1.26, rz: 0.68 },
    { x: 1.50, y: 1.26, rz: -0.68 },
    { x: 0, y: -1.77, rz: Math.PI },
    { x: -1.50, y: -1.26, rz: Math.PI - 0.68 },
    { x: 1.50, y: -1.26, rz: Math.PI + 0.68 },
  ];

  for (const bz of [-0.8, 0.8]) {
    for (const f of midFacets) {
      // Bay 1 upper 45-deg bevels carry cross-louvered thermal/VLS grilles (Isometric + Top views)
      if (bz < 0 && f.y > 0.5 && Math.abs(f.x) > 0.5) {
        const lg = new THREE.Group();
        lg.position.set(f.x, f.y, bz);
        lg.rotation.z = f.rz;
        const frame = new THREE.Mesh(louverFrameGeo, darkFrameMat);
        registerOuterPart(frame, darkFrameMat, false);
        lg.add(frame);
        for (const barZ of [-0.18, 0, 0.18]) {
          const bar = new THREE.Mesh(louverBarGeo, trimArmorMat);
          bar.position.z = barZ;
          registerOuterPart(bar, trimArmorMat, false);
          lg.add(bar);
        }
        root.add(lg);
        continue;
      }
      addModularHardpointSocket(f.x, f.y, bz, f.rz, 1.0);
    }
  }

  // Bay 3 (z=+2.4, slightly stepped inward) — Dorsal/Ventral center sockets + bevel relay hatches
  addModularHardpointSocket(0, 1.67, 2.4, 0, 0.96);
  addModularHardpointSocket(0, -1.67, 2.4, Math.PI, 0.96);
  for (const [bx, by, brz] of [
    [-1.40, 1.18, 0.68],
    [1.40, 1.18, -0.68],
  ] as const) {
    const hatch = new THREE.Mesh(louverFrameGeo, trimArmorMat);
    hatch.position.set(bx, by, 2.4);
    hatch.rotation.z = brz;
    hatch.scale.set(0.8, 0.9, 0.85);
    registerOuterPart(hatch, trimArmorMat, false);
    root.add(hatch);
  }

  // Bay 2 Side EVA Docking Airlocks (x = ±2.12, z = +0.8) & Bay 1 Side Utility Ports
  for (const sx of [-2.12, 2.12]) {
    const frame = new THREE.Mesh(airlockFrameGeo, darkFrameMat);
    frame.position.set(sx, 0, 0.8);
    const door = new THREE.Mesh(airlockCoreGeo, trimArmorMat);
    door.position.set(sx + Math.sign(sx) * 0.02, 0, 0.8);
    registerOuterPart(frame, darkFrameMat, false);
    registerOuterPart(door, trimArmorMat, false);
    root.add(frame, door);

    for (const lz of [0.58, 1.02]) {
      const latch = new THREE.Mesh(airlockLatchGeo, darkFrameMat);
      latch.position.set(sx + Math.sign(sx) * 0.04, 0, lz);
      registerOuterPart(latch, darkFrameMat, false);
      root.add(latch);
    }

    addModularHardpointSocket(sx, 0, -0.8, sx < 0 ? Math.PI / 2 : -Math.PI / 2, 0.72);
  }

  // --- 3. SECTION A: CHISELED BOW NOTCH, SENSOR VISOR & TWIN BOW RAILGUN CANNONS ---
  const noseRecessGeo = new THREE.BoxGeometry(1.16, 0.64, 0.36);
  const browHoodGeo = new THREE.BoxGeometry(1.08, 0.16, 0.64);
  const chinLipGeo = new THREE.BoxGeometry(1.04, 0.14, 0.48);
  const visorLensGeo = new THREE.CylinderGeometry(0.10, 0.11, 0.16, 12);
  visorLensGeo.rotateX(Math.PI / 2);
  const bowSlottedPanelGeo = new THREE.BoxGeometry(0.26, 0.08, 0.56);
  disposables.push(noseRecessGeo, browHoodGeo, chinLipGeo, visorLensGeo, bowSlottedPanelGeo);

  const noseRecess = new THREE.Mesh(noseRecessGeo, darkFrameMat);
  noseRecess.position.set(0, -0.06, -8.28);
  registerOuterPart(noseRecess, darkFrameMat, false);
  root.add(noseRecess);

  const browHood = new THREE.Mesh(browHoodGeo, armorMat);
  browHood.position.set(0, 0.30, -8.24);
  browHood.rotation.x = 0.24;
  registerOuterPart(browHood, armorMat, false);
  root.add(browHood);

  const chinLip = new THREE.Mesh(chinLipGeo, trimArmorMat);
  chinLip.position.set(0, -0.38, -8.20);
  chinLip.rotation.x = -0.15;
  registerOuterPart(chinLip, trimArmorMat, false);
  root.add(chinLip);

  for (const vx of [-0.28, 0.28]) {
    const lens = new THREE.Mesh(visorLensGeo, visorMat);
    lens.position.set(vx, 0.08, -8.42);
    registerOuterPart(lens, visorMat, false);
    root.add(lens);
  }

  // Slotted upper-bow sensor grilles (visible in Top & Isometric views ahead of turret)
  for (const sx of [-0.46, 0.46]) {
    const slot = new THREE.Mesh(bowSlottedPanelGeo, darkFrameMat);
    slot.position.set(sx, 0.62, -6.95);
    slot.rotation.x = 0.20;
    registerOuterPart(slot, darkFrameMat, false);
    root.add(slot);
  }

  // Twin Fixed Bow Cannons (Railguns with recoil, fluted sleeves, and cyan muzzle flashes)
  const bowCannonGroup = new THREE.Group();
  const railShroudGeo = new THREE.BoxGeometry(0.24, 0.22, 1.25);
  const railBarrelGeo = new THREE.CylinderGeometry(0.062, 0.08, 2.35, 10);
  railBarrelGeo.rotateX(Math.PI / 2);
  const railMuzzleGeo = new THREE.CylinderGeometry(0.088, 0.088, 0.32, 10);
  railMuzzleGeo.rotateX(Math.PI / 2);
  const cannonFlashGeo = new THREE.ConeGeometry(0.22, 1.5, 10);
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
  for (const rx of [-0.42, 0.42]) {
    const shroud = new THREE.Mesh(railShroudGeo, darkFrameMat);
    shroud.position.set(rx, -0.22, -7.85);
    registerOuterPart(shroud, darkFrameMat, false);
    bowCannonGroup.add(shroud);

    const barrel = new THREE.Mesh(railBarrelGeo, nozzleMat);
    barrel.position.set(rx, -0.22, -8.85);
    registerOuterPart(barrel, nozzleMat, false);
    bowCannonGroup.add(barrel);

    const muzzle = new THREE.Mesh(railMuzzleGeo, darkFrameMat);
    muzzle.position.set(rx, -0.22, -9.95);
    registerOuterPart(muzzle, darkFrameMat, false);
    bowCannonGroup.add(muzzle);

    const flash = new THREE.Mesh(cannonFlashGeo, cannonFlashMat);
    flash.position.set(rx, -0.22, -10.8);
    flash.visible = false;
    bowCannonGroup.add(flash);
    cannonFlashMeshes.push(flash);
  }
  root.add(bowCannonGroup);

  // --- 4. SECTION B & MIDSHIP: 4 DEPLOYABLE 40mm CASELESS AP ROTARY PDC TURRETS ---
  const muzzleFlashMat = new THREE.MeshBasicMaterial({
    color: 0xffe4a3,
    transparent: true,
    opacity: 0.94,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(muzzleFlashMat);

  const pdcSharedMats = {
    armorMat,
    trimArmorMat,
    darkFrameMat,
    nozzleMat,
    hazardMat,
    sensorGlassMat: visorMat,
    muzzleFlashMat,
    registerOuterPart,
  };

  // Mount positions matching Corvette BP-01 & user hardpoint spec (TOP, BOT, PORT, STBD)
  const pdcMounts: Record<'top' | 'bot' | 'port' | 'stbd', DeployablePdcVisual> = {
    top: createDeployablePdcAssembly(pdcSharedMats, disposables, {
      position: [0, 1.38, -4.15],
      rotationEuler: [0, 0, 0],
      scale: 1.05,
    }),
    bot: createDeployablePdcAssembly(pdcSharedMats, disposables, {
      position: [0, -1.38, -4.15],
      rotationEuler: [0, 0, Math.PI],
      scale: 1.05,
    }),
    port: createDeployablePdcAssembly(pdcSharedMats, disposables, {
      position: [-2.12, 0.0, -0.8],
      rotationEuler: [0, 0, Math.PI / 2],
      scale: 0.96,
    }),
    stbd: createDeployablePdcAssembly(pdcSharedMats, disposables, {
      position: [2.12, 0.0, -0.8],
      rotationEuler: [0, 0, -Math.PI / 2],
      scale: 0.96,
    }),
  };
  root.add(
    pdcMounts.top.mountGroup,
    pdcMounts.bot.mountGroup,
    pdcMounts.port.mountGroup,
    pdcMounts.stbd.mountGroup
  );

  // --- 5. FORWARD CHEEK VLS MICRO-ROCKET CELLS (z = -2.45) ---
  const vlsPodGeo = new THREE.BoxGeometry(0.68, 0.16, 1.16);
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
    vlsGroup.position.set(side * 1.48, 0.98, -2.45);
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

  // --- 6. CHAMFERED LATERAL OUTRIGGERS AT BAY 3 COLLAR (z = +1.70 to +4.55, center +3.12) ---
  const outriggerStrutGeo = new THREE.BoxGeometry(0.95, 0.96, 1.85);
  const outriggerPodGeo = new THREE.ExtrudeGeometry(createOctagonShape(0.54, 0.72, 0.36), {
    depth: 2.85,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 1,
  });
  outriggerPodGeo.translate(0, 0, -1.425);
  const outriggerRecessGeo = new THREE.BoxGeometry(0.70, 0.98, 0.18);
  const outriggerRetroPortGeo = new THREE.BoxGeometry(0.46, 0.32, 0.18);
  const outriggerNozzleGeo = new THREE.CylinderGeometry(0.24, 0.31, 0.48, 10);
  outriggerNozzleGeo.rotateX(Math.PI / 2);
  const outriggerCollarTrimGeo = new THREE.BoxGeometry(0.92, 0.12, 1.92);
  const outriggerSidePlateGeo = new THREE.BoxGeometry(0.10, 0.56, 1.65);
  disposables.push(
    outriggerStrutGeo,
    outriggerPodGeo,
    outriggerRecessGeo,
    outriggerRetroPortGeo,
    outriggerNozzleGeo,
    outriggerCollarTrimGeo,
    outriggerSidePlateGeo
  );

  for (const side of [-1, 1]) {
    const cz = 3.12;
    const strut = new THREE.Mesh(outriggerStrutGeo, darkFrameMat);
    strut.position.set(side * 1.98, 0, cz - 0.15);
    registerOuterPart(strut, darkFrameMat, false);
    root.add(strut);

    for (const ty of [-0.52, 0.52]) {
      const trim = new THREE.Mesh(outriggerCollarTrimGeo, hazardMat);
      trim.position.set(side * 1.98, ty, cz - 0.15);
      registerOuterPart(trim, hazardMat, false);
      root.add(trim);
    }

    const pod = new THREE.Mesh(outriggerPodGeo, armorMat);
    pod.position.set(side * 2.74, 0, cz);
    registerOuterPart(pod, armorMat);
    root.add(pod);

    const sidePlate = new THREE.Mesh(outriggerSidePlateGeo, trimArmorMat);
    sidePlate.position.set(side * 3.28, 0, cz);
    registerOuterPart(sidePlate, trimArmorMat, false);
    root.add(sidePlate);

    const frontFrame = new THREE.Mesh(outriggerRecessGeo, darkFrameMat);
    frontFrame.position.set(side * 2.74, 0, cz - 1.44);
    registerOuterPart(frontFrame, darkFrameMat, false);
    root.add(frontFrame);

    for (const vy of [-0.26, 0.26]) {
      const throat = new THREE.Mesh(outriggerRetroPortGeo, nozzleMat);
      throat.position.set(side * 2.74, vy, cz - 1.50);
      registerOuterPart(throat, nozzleMat, false);
      root.add(throat);
    }

    for (const ny of [-0.28, 0.28]) {
      const noz = new THREE.Mesh(outriggerNozzleGeo, nozzleMat);
      noz.position.set(side * 2.74, ny, cz + 1.54);
      registerOuterPart(noz, nozzleMat, false);
      root.add(noz);
    }
  }

  // --- 7. EXPOSED RIBBED STERN TURBINE NECK, 4 DIAGONAL STRAKES, VERNIERS & LOUVERS ---
  const turbineCoreGeo = new THREE.CylinderGeometry(1.06, 1.10, 1.65, 16);
  turbineCoreGeo.rotateX(Math.PI / 2);
  const turbineRibGeo = new THREE.TorusGeometry(1.12, 0.075, 8, 20);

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

  const sternVernierPodGeo = new THREE.BoxGeometry(0.44, 0.36, 0.72);
  const sternVernierNozGeo = new THREE.CylinderGeometry(0.085, 0.11, 0.22, 8);
  sternVernierNozGeo.rotateX(Math.PI / 2);
  const sideRcsNozGeo = new THREE.CylinderGeometry(0.075, 0.095, 0.22, 8);
  sideRcsNozGeo.rotateX(Math.PI / 2);
  const louverHousingGeo = new THREE.BoxGeometry(1.12, 0.28, 0.42);
  const louverStripGeo = new THREE.BoxGeometry(0.42, 0.12, 0.08);
  disposables.push(
    turbineCoreGeo,
    turbineRibGeo,
    strakeFinGeo,
    sternVernierPodGeo,
    sternVernierNozGeo,
    sideRcsNozGeo,
    louverHousingGeo,
    louverStripGeo
  );

  // Exposed cylindrical turbine manifold bridging the tapered armor cowls (z=4.78) to main bell (z=5.92)
  const turbineCore = new THREE.Mesh(turbineCoreGeo, darkFrameMat);
  turbineCore.position.set(0, 0, 5.18);
  registerOuterPart(turbineCore, darkFrameMat, false);
  root.add(turbineCore);

  for (const tz of [4.86, 5.18, 5.50, 5.78]) {
    const tRib = new THREE.Mesh(turbineRibGeo, nozzleMat);
    tRib.position.set(0, 0, tz);
    registerOuterPart(tRib, nozzleMat, false);
    root.add(tRib);
  }

  // 4 diagonal strakes + 4 corner twin-nozzle stern RCS clusters
  const finAngles = [Math.PI * 0.25, Math.PI * 0.75, -Math.PI * 0.25, -Math.PI * 0.75];
  for (const ang of finAngles) {
    const finGroup = new THREE.Group();
    finGroup.rotation.z = ang;
    const fin = new THREE.Mesh(strakeFinGeo, darkFrameMat);
    fin.rotation.y = Math.PI / 2;
    fin.position.set(0, 1.54, 4.95);
    registerOuterPart(fin, darkFrameMat, false);
    finGroup.add(fin);

    const vPod = new THREE.Mesh(sternVernierPodGeo, darkFrameMat);
    vPod.position.set(0.24, 1.24, 4.88);
    registerOuterPart(vPod, darkFrameMat, false);
    finGroup.add(vPod);

    for (const vx of [0.14, 0.34]) {
      const vNoz = new THREE.Mesh(sternVernierNozGeo, nozzleMat);
      vNoz.position.set(vx, 1.24, 5.26);
      registerOuterPart(vNoz, nozzleMat, false);
      finGroup.add(vNoz);
    }

    root.add(finGroup);
  }

  // 9h & 3h inner cheek vertical twin RCS ports (seen flanking the bell in Back View)
  for (const sx of [-1.42, 1.42]) {
    for (const sy of [-0.22, 0.22]) {
      const sNoz = new THREE.Mesh(sideRcsNozGeo, nozzleMat);
      sNoz.position.set(sx, sy, 4.88);
      registerOuterPart(sNoz, nozzleMat, false);
      root.add(sNoz);
    }
  }

  // Top (12h) & Bottom (6h) Stern Thermal Exhaust Louvers
  for (const ly of [-1.20, 1.20]) {
    const housing = new THREE.Mesh(louverHousingGeo, darkFrameMat);
    housing.position.set(0, ly, 4.92);
    registerOuterPart(housing, darkFrameMat, false);
    root.add(housing);

    for (const lx of [-0.26, 0.26]) {
      const strip = new THREE.Mesh(louverStripGeo, thermalGlowMat);
      strip.position.set(lx, ly, 5.14);
      registerOuterPart(strip, thermalGlowMat, false);
      root.add(strip);
    }
  }

  // --- 8. STERN CONCENTRIC MAGNETIC FUSION DRIVE BURNER BELL ---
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
  const turbineVaneGeo = new THREE.BoxGeometry(0.06, 0.65, 0.35);
  const chokeCoreGeo = new THREE.ConeGeometry(0.42, 0.85, 16);
  chokeCoreGeo.rotateX(Math.PI / 2);
  disposables.push(bellGeo, magRingGeo, turbineVaneGeo, chokeCoreGeo);

  const mainBellMesh = new THREE.Mesh(bellGeo, nozzleMat);
  mainBellMesh.position.set(0, 0, 5.92);
  registerOuterPart(mainBellMesh, nozzleMat, false);
  root.add(mainBellMesh);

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
  for (let i = 0; i < 8; i++) {
    const vane = new THREE.Mesh(turbineVaneGeo, darkFrameMat);
    const a = (i / 8) * Math.PI * 2;
    vane.position.set(Math.cos(a) * 0.45, Math.sin(a) * 0.45, 6.45);
    vane.rotation.z = a + Math.PI / 2;
    registerOuterPart(vane, darkFrameMat, false);
    root.add(vane);
  }
  const chokeMesh = new THREE.Mesh(chokeCoreGeo, thermalGlowMat);
  chokeMesh.position.set(0, 0, 6.42);
  registerOuterPart(chokeMesh, thermalGlowMat, false);
  root.add(chokeMesh);

  // --- 9. MAIN EXPANSE EPSTEIN FUSION DRIVE & AUXILIARY OUTRIGGER PLUMES ---
  const plumeGroup = new THREE.Group();
  plumeGroup.position.set(0, 0, 8.05);

  const outerHaloGeo = createEpsteinPlumeGeometry(1.38, 0.32, 9.2, 24, 6);
  const midPlasmaGeo = createEpsteinPlumeGeometry(1.06, 0.14, 7.2, 22, 6);
  const innerCoreGeo = createEpsteinPlumeGeometry(0.56, 0.04, 4.9, 18, 5);

  const outerHaloMat = createEpsteinPlumeMaterial({
    coreColor: 0x7dd3fc,
    outerColor: 0x2563eb,
    overburnColor: 0xc4b5fd,
    baseAlpha: 0.56,
    diamondCount: 3.5,
    scrollSpeed: 12,
    edgePower: 1.32,
    isInnerCore: false,
  });
  const midPlasmaMat = createEpsteinPlumeMaterial({
    coreColor: 0xe0f2fe,
    outerColor: 0x38bdf8,
    overburnColor: 0xffffff,
    baseAlpha: 0.86,
    diamondCount: 5.5,
    scrollSpeed: 18,
    edgePower: 1.12,
    isInnerCore: false,
  });
  const innerCoreMat = createEpsteinPlumeMaterial({
    coreColor: 0xffffff,
    outerColor: 0x93c5fd,
    overburnColor: 0xffffff,
    baseAlpha: 1.0,
    diamondCount: 6.5,
    scrollSpeed: 24,
    edgePower: 0.82,
    isInnerCore: true,
  });
  disposables.push(
    outerHaloGeo,
    midPlasmaGeo,
    innerCoreGeo,
    outerHaloMat,
    midPlasmaMat,
    innerCoreMat
  );

  const outerHaloMesh = new THREE.Mesh(outerHaloGeo, outerHaloMat);
  const midPlasmaMesh = new THREE.Mesh(midPlasmaGeo, midPlasmaMat);
  const innerCoreMesh = new THREE.Mesh(innerCoreGeo, innerCoreMat);
  plumeGroup.add(outerHaloMesh, midPlasmaMesh, innerCoreMesh);
  plumeGroup.visible = false;
  root.add(plumeGroup);

  // Subtle dynamic stern plasma illumination light casting blue-white Epstein glow on cowlings & strakes
  const driveGlowLight = new THREE.PointLight(0x7dd3fc, 0, 26, 1.8);
  driveGlowLight.position.set(0, 0, 9.2);
  root.add(driveGlowLight);

  // Auxiliary Outrigger Aft Burner Plumes (4 nozzles at ±2.74, ±0.28, z=4.85)
  const auxPlumeGeo = createEpsteinPlumeGeometry(0.24, 0.04, 3.1, 14, 3);
  disposables.push(auxPlumeGeo);
  const auxBurnerPlumes: THREE.Mesh[] = [];
  for (const sx of [-2.74, 2.74]) {
    for (const ny of [-0.28, 0.28]) {
      const m = new THREE.Mesh(auxPlumeGeo, midPlasmaMat);
      m.position.set(sx, ny, 4.86);
      m.visible = false;
      root.add(m);
      auxBurnerPlumes.push(m);
    }
  }

  // --- 10. SCULPTED BOW CHEEK DUAL-BARREL RCS PODS & EXPANSE SUPERSONIC VAPOR JETS ---
  const cheekPodGeo = new THREE.ExtrudeGeometry(createOctagonShape(0.24, 0.21, 0.35), {
    depth: 0.92,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 1,
  });
  cheekPodGeo.translate(0, 0, -0.46);
  const cheekNozGeo = new THREE.CylinderGeometry(0.065, 0.08, 0.34, 8);
  cheekNozGeo.rotateZ(Math.PI / 2);
  const rcsOuterConeGeo = createExpandingRcsConeGeometry(0.06, 0.42, 2.75, 10);
  const rcsCoreConeGeo = createExpandingRcsConeGeometry(0.036, 0.17, 1.45, 8);
  const rcsOuterMat = createRcsVaporPlumeMaterial({
    coreColor: 0xe0f2fe,
    vaporColor: 0x7dd3fc,
    baseAlpha: 0.85,
  });
  const rcsCoreMat = createRcsVaporPlumeMaterial({
    coreColor: 0xffffff,
    vaporColor: 0xe0f2fe,
    baseAlpha: 0.98,
  });
  disposables.push(
    cheekPodGeo,
    cheekNozGeo,
    rcsOuterConeGeo,
    rcsCoreConeGeo,
    rcsOuterMat,
    rcsCoreMat
  );

  for (const sx of [-1.36, 1.36]) {
    const cheekPod = new THREE.Mesh(cheekPodGeo, trimArmorMat);
    cheekPod.position.set(sx, -0.04, -5.85);
    cheekPod.rotation.y = sx < 0 ? 0.20 : -0.20;
    registerOuterPart(cheekPod, trimArmorMat, false);
    root.add(cheekPod);

    // Staggered dual cylindrical thruster barrels protruding cleanly as in Top/Side/Iso views
    for (const [nz, ny] of [
      [-6.05, 0.07],
      [-5.65, -0.09],
    ] as const) {
      const noz = new THREE.Mesh(cheekNozGeo, nozzleMat);
      noz.position.set(sx + Math.sign(sx) * 0.28, ny, nz);
      noz.rotation.y = sx < 0 ? 0.45 : -0.45;
      registerOuterPart(noz, nozzleMat, false);
      root.add(noz);
    }
  }

  const addRcsJetPlume = (pos: [number, number, number], rotEuler: [number, number, number]) => {
    const g = new THREE.Group();
    g.position.set(...pos);
    g.rotation.set(...rotEuler);
    const outer = new THREE.Mesh(rcsOuterConeGeo, rcsOuterMat);
    const core = new THREE.Mesh(rcsCoreConeGeo, rcsCoreMat);
    g.add(outer, core);
    g.visible = false;
    root.add(g);
    return g;
  };

  const rcsJets = {
    // Forward retro braking fires out of the 4 forward outrigger retro-burner throats (z=1.54)
    forward: [
      addRcsJetPlume([-2.74, 0.26, 1.54], [-Math.PI / 2, 0, 0]),
      addRcsJetPlume([-2.74, -0.26, 1.54], [-Math.PI / 2, 0, 0]),
      addRcsJetPlume([2.74, 0.26, 1.54], [-Math.PI / 2, 0, 0]),
      addRcsJetPlume([2.74, -0.26, 1.54], [-Math.PI / 2, 0, 0]),
    ],
    // Aft RCS surge out of stern 4-corner verniers (z=5.3)
    aft: [
      addRcsJetPlume([-1.02, 1.02, 5.32], [Math.PI / 2, 0, 0]),
      addRcsJetPlume([1.02, 1.02, 5.32], [Math.PI / 2, 0, 0]),
      addRcsJetPlume([-1.02, -1.02, 5.32], [Math.PI / 2, 0, 0]),
      addRcsJetPlume([1.02, -1.02, 5.32], [Math.PI / 2, 0, 0]),
    ],
    bowPortOut: [addRcsJetPlume([-1.68, -0.04, -5.85], [0, 0, Math.PI / 2])],
    bowStbdOut: [addRcsJetPlume([1.68, -0.04, -5.85], [0, 0, -Math.PI / 2])],
    sternPortOut: [addRcsJetPlume([-3.30, 0.0, 3.12], [0, 0, Math.PI / 2])],
    sternStbdOut: [addRcsJetPlume([3.30, 0.0, 3.12], [0, 0, -Math.PI / 2])],
    bowDorsalUp: [
      addRcsJetPlume([-1.36, 0.20, -5.85], [0, 0, 0]),
      addRcsJetPlume([1.36, 0.20, -5.85], [0, 0, 0]),
    ],
    bowVentralDown: [
      addRcsJetPlume([-1.36, -0.28, -5.85], [Math.PI, 0, 0]),
      addRcsJetPlume([1.36, -0.28, -5.85], [Math.PI, 0, 0]),
    ],
    sternDorsalUp: [
      addRcsJetPlume([-1.05, 1.38, 4.95], [0, 0, 0]),
      addRcsJetPlume([1.05, 1.38, 4.95], [0, 0, 0]),
    ],
    sternVentralDown: [
      addRcsJetPlume([-1.05, -1.38, 4.95], [Math.PI, 0, 0]),
      addRcsJetPlume([1.05, -1.38, 4.95], [Math.PI, 0, 0]),
    ],
    rollLeft: [
      addRcsJetPlume([-2.74, -0.78, 3.12], [Math.PI, 0, 0]),
      addRcsJetPlume([2.74, 0.78, 3.12], [0, 0, 0]),
    ],
    rollRight: [
      addRcsJetPlume([-2.74, 0.78, 3.12], [0, 0, 0]),
      addRcsJetPlume([2.74, -0.78, 3.12], [Math.PI, 0, 0]),
    ],
  };

  // --- 11. BLUEPRINT-MAPPED INTERNAL SUBSYSTEMS (X-Ray Cutaway Mode) ---
  const internalGroup = new THREE.Group();
  internalGroup.visible = false;
  root.add(internalGroup);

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
  pilotSeatMesh.position.set(0, 0.12, -6.5);
  internalGroup.add(pilotSeatMesh);

  const railCoreGeo = new THREE.BoxGeometry(1.04, 0.40, 1.3);
  const railCoreMat = new THREE.MeshStandardMaterial({
    color: 0xa78bfa,
    emissive: 0x7c3aed,
    emissiveIntensity: 0.65,
    roughness: 0.28,
    metalness: 0.4,
  });
  disposables.push(railCoreGeo, railCoreMat);
  const railCoreMesh = new THREE.Mesh(railCoreGeo, railCoreMat);
  railCoreMesh.position.set(0, -0.22, -7.4);
  internalGroup.add(railCoreMesh);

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
  feedShaftMesh.position.set(0, 0, -4.15);
  const ammoBoxMesh = new THREE.Mesh(ammoBoxGeo, ammoMat);
  ammoBoxMesh.position.set(0, 0.1, -0.8);
  internalGroup.add(feedShaftMesh, ammoBoxMesh);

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

  const tankShellGeo = new THREE.CylinderGeometry(0.5, 0.5, 2.3, 16);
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
  for (const xOffset of [-0.66, 0.66]) {
    const cage = new THREE.Mesh(tankShellGeo, tankFrameMat);
    cage.position.set(xOffset, 0, 2.4);
    const fluid = new THREE.Mesh(tankShellGeo, tankFluidMat);
    fluid.scale.set(0.84, 0.84, 0.94);
    fluid.position.set(xOffset, 0, 2.4);
    internalGroup.add(cage, fluid);
    tankFluidMeshes.push(fluid);
  }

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
  let lastOverburnTint = false;
  let lastHotHeatBand = false;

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

  const updateRcsJetGroup = (jets: THREE.Object3D[], intensity: number, elapsedSec: number, seed: number) => {
    const clamped = Math.max(0, Math.min(1.4, intensity));
    const active = clamped > 0.04;
    for (let i = 0; i < jets.length; i++) {
      const jet = jets[i];
      jet.visible = active;
      if (active) {
        // Per-nozzle staggered pressure ripple gives authentic Expanse teakettle pulse feel
        const ripple = 0.88 + 0.24 * Math.sin(elapsedSec * 54 + seed + i * 2.1);
        const lenScale = (0.68 + clamped * 1.02) * ripple;
        const radScale = 0.84 + clamped * 0.44;
        jet.scale.set(radScale, lenScale, radScale);
      }
    }
  };

  const updateVisuals = (
    state: FlightSimulationState,
    elapsedSec: number,
    applyOrientation = true
  ) => {
    if (applyOrientation) {
      root.quaternion.set(
        state.orientation.x,
        state.orientation.y,
        state.orientation.z,
        state.orientation.w
      );
    }

    const tv: ActiveThrusterVisuals = state.thrusterVisuals;
    const pulseHz = tv.mainDriveIntensity > 0.04 ? Math.min(200, 10 + Math.min(1.5, tv.mainDriveIntensity) * 126) : 0;
    const flicker =
      0.91 +
      0.09 * Math.sin(elapsedSec * pulseHz * 0.42 * Math.PI * 2) +
      0.05 * Math.sin(elapsedSec * 48);
    outerHaloMat.uniforms.uTime.value = elapsedSec;
    midPlasmaMat.uniforms.uTime.value = elapsedSec;
    innerCoreMat.uniforms.uTime.value = elapsedSec;
    rcsOuterMat.uniforms.uTime.value = elapsedSec;
    rcsCoreMat.uniforms.uTime.value = elapsedSec;

    if (tv.mainDriveIntensity > 0.04) {
      plumeGroup.visible = true;
      const m = tv.mainDriveIntensity;
      const overburnFrac = Math.max(0, Math.min(1, (m - 1.0) / 0.5));
      const lenScale = (0.64 + m * 1.05 + overburnFrac * 0.38) * flicker;
      const radScale = 0.88 + m * 0.24 + overburnFrac * 0.12;
      plumeGroup.scale.set(radScale, radScale, lenScale);

      outerHaloMat.uniforms.uAlpha.value = Math.min(0.76, 0.38 + m * 0.26);
      midPlasmaMat.uniforms.uAlpha.value = Math.min(0.96, 0.62 + m * 0.28);
      innerCoreMat.uniforms.uAlpha.value = Math.min(1.0, 0.84 + m * 0.16);
      outerHaloMat.uniforms.uOverburn.value = overburnFrac;
      midPlasmaMat.uniforms.uOverburn.value = overburnFrac;
      innerCoreMat.uniforms.uOverburn.value = overburnFrac;

      driveGlowLight.intensity = (2.4 + m * 4.4 + overburnFrac * 3.0) * flicker;
      const isOverburn = m > 1.1;
      if (isOverburn !== lastOverburnTint) {
        lastOverburnTint = isOverburn;
        driveGlowLight.color.setHex(isOverburn ? 0xe0e7ff : 0x7dd3fc);
      }

      for (let i = 0; i < auxBurnerPlumes.length; i++) {
        const aux = auxBurnerPlumes[i];
        aux.visible = true;
        const auxFlick = 0.9 + 0.18 * Math.sin(elapsedSec * 52 + i * 1.7);
        aux.scale.set(radScale * 0.92, radScale * 0.92, lenScale * 0.68 * auxFlick);
      }
    } else {
      plumeGroup.visible = false;
      driveGlowLight.intensity = 0;
      for (const aux of auxBurnerPlumes) {
        aux.visible = false;
      }
    }

    const heat = Math.max(0, Math.min(1, state.hullHeat01));
    thermalGlowMat.emissiveIntensity = 0.45 + heat * 1.55 + tv.mainDriveIntensity * 0.42;
    const isHot = heat > 0.72;
    if (isHot !== lastHotHeatBand) {
      lastHotHeatBand = isHot;
      thermalGlowMat.emissive.setHex(isHot ? 0xef4444 : 0xd97706);
    }

    updateRcsJetGroup(rcsJets.forward, tv.rcsForward, elapsedSec, 0.0);
    updateRcsJetGroup(rcsJets.aft, tv.rcsAft, elapsedSec, 1.3);

    updateRcsJetGroup(rcsJets.bowPortOut, tv.rcsLeft + Math.max(0, -tv.rcsYaw) * 0.95, elapsedSec, 2.1);
    updateRcsJetGroup(rcsJets.bowStbdOut, tv.rcsRight + Math.max(0, tv.rcsYaw) * 0.95, elapsedSec, 2.9);
    updateRcsJetGroup(rcsJets.sternPortOut, tv.rcsLeft + Math.max(0, tv.rcsYaw) * 0.95, elapsedSec, 3.7);
    updateRcsJetGroup(rcsJets.sternStbdOut, tv.rcsRight + Math.max(0, -tv.rcsYaw) * 0.95, elapsedSec, 4.4);

    updateRcsJetGroup(rcsJets.bowDorsalUp, tv.rcsUp + Math.max(0, -tv.rcsPitch) * 0.95, elapsedSec, 5.1);
    updateRcsJetGroup(rcsJets.bowVentralDown, tv.rcsDown + Math.max(0, tv.rcsPitch) * 0.95, elapsedSec, 5.8);
    updateRcsJetGroup(rcsJets.sternDorsalUp, tv.rcsUp + Math.max(0, tv.rcsPitch) * 0.95, elapsedSec, 6.5);
    updateRcsJetGroup(rcsJets.sternVentralDown, tv.rcsDown + Math.max(0, -tv.rcsPitch) * 0.95, elapsedSec, 7.2);

    updateRcsJetGroup(rcsJets.rollLeft, Math.max(0, tv.rcsRoll) * 1.0, elapsedSec, 8.0);
    updateRcsJetGroup(rcsJets.rollRight, Math.max(0, -tv.rcsRoll) * 1.0, elapsedSec, 8.9);

    for (const pdc of state.level2.pdcs) {
      pdcMounts[pdc.id].update(
        pdc.deployProgress01,
        pdc.yawRad,
        pdc.pitchRad,
        pdc.barrelSpinAngleRad,
        pdc.muzzleFlashTimerSec > 0,
        elapsedSec
      );
    }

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
