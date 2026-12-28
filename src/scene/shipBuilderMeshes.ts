import * as THREE from 'three';
import { getShipPart, type PartMeshArchetype, type ShipPartDef } from '../data/shipPartCatalog';
import {
  computeRcsNozzleIntensity,
  computeRcsNozzleTorques,
  evaluateShipBlueprint,
  extractShipWeaponHardpoints,
  type PrecomputedRcsTorque,
  type RcsNozzleSample,
  type ShipBlueprint,
  type ShipWeaponHardpoint,
} from '../sim/shipBuilder';
import type { FlightSimulationState } from '../sim/flightController';
import type { ProceduralTextureSet } from './proceduralTextures';
import type { CorvetteVisualRig, LiveWeaponAimState } from './corvetteMesh';
import {
  createEpsteinPlumeGeometry,
  createEpsteinPlumeMaterial,
  createExpandingRcsConeGeometry,
  createRcsVaporPlumeMaterial,
  createSquareEpsteinPlumeGeometry,
} from './thrusterShaders';

export interface ModularMaterialPalette {
  armor: THREE.MeshStandardMaterial;
  armorLight: THREE.MeshStandardMaterial;
  weaponArmor: THREE.MeshStandardMaterial;
  driveArmor: THREE.MeshStandardMaterial;
  hazardStripe: THREE.MeshStandardMaterial;
  darkFrame: THREE.MeshStandardMaterial;
  hazard: THREE.MeshStandardMaterial;
  redStripe: THREE.MeshStandardMaterial;
  pylonGreen: THREE.MeshStandardMaterial;
  nozzle: THREE.MeshStandardMaterial;
  visor: THREE.MeshPhysicalMaterial;
  reactorGlow: THREE.MeshStandardMaterial;
  tankSilver: THREE.MeshStandardMaterial;
  xrayHull: THREE.MeshBasicMaterial;
  dispose: () => void;
}

export function createModularMaterialPalette(textures: ProceduralTextureSet): ModularMaterialPalette {
  // Always keep color = 0xffffff when binding albedo maps so textures aren't darkened
  const armor = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.hullAlbedo,
    bumpMap: textures.hullBump,
    bumpScale: 0.042,
    roughness: 0.54,
    metalness: 0.4,
  });
  const armorLight = new THREE.MeshStandardMaterial({
    color: 0xa2b0c2,
    map: textures.hullAlbedo,
    bumpMap: textures.hullBump,
    bumpScale: 0.02,
    roughness: 0.44,
    metalness: 0.36,
  });
  const weaponArmor = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.weaponAlbedo,
    bumpMap: textures.weaponBump,
    bumpScale: 0.036,
    roughness: 0.42,
    metalness: 0.62,
  });
  const driveArmor = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.driveAlbedo,
    bumpMap: textures.driveBump,
    bumpScale: 0.05,
    roughness: 0.34,
    metalness: 0.78,
  });
  const hazardStripe = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.hazardStripe,
    roughness: 0.46,
    metalness: 0.25,
  });
  const darkFrame = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.38,
    metalness: 0.74,
  });
  const hazard = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.4,
    metalness: 0.28,
  });
  const redStripe = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.44,
    metalness: 0.22,
  });
  const pylonGreen = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x059669,
    emissiveIntensity: 0.22,
    roughness: 0.36,
    metalness: 0.42,
  });
  const nozzle = new THREE.MeshStandardMaterial({
    color: 0x3b485b,
    map: textures.driveAlbedo,
    bumpMap: textures.driveBump,
    bumpScale: 0.025,
    roughness: 0.25,
    metalness: 0.88,
  });
  const visor = new THREE.MeshPhysicalMaterial({
    color: 0x0b1526,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.4,
    roughness: 0.14,
    metalness: 0.35,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const reactorGlow = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xea580c,
    emissiveIntensity: 0.9,
    roughness: 0.26,
    metalness: 0.3,
  });
  const tankSilver = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.tankAlbedo,
    bumpMap: textures.tankBump,
    bumpScale: 0.028,
    roughness: 0.28,
    metalness: 0.68,
  });
  const xrayHull = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    wireframe: true,
    transparent: true,
    opacity: 0.36,
  });

  return {
    armor,
    armorLight,
    weaponArmor,
    driveArmor,
    hazardStripe,
    darkFrame,
    hazard,
    redStripe,
    pylonGreen,
    nozzle,
    visor,
    reactorGlow,
    tankSilver,
    xrayHull,
    dispose: () => {
      armor.dispose();
      armorLight.dispose();
      weaponArmor.dispose();
      driveArmor.dispose();
      hazardStripe.dispose();
      darkFrame.dispose();
      hazard.dispose();
      redStripe.dispose();
      pylonGreen.dispose();
      nozzle.dispose();
      visor.dispose();
      reactorGlow.dispose();
      tankSilver.dispose();
      xrayHull.dispose();
    },
  };
}

function makeOctagonShape(halfW: number, halfH: number, bevel = 0.42): THREE.Shape {
  const bw = halfW * (1 - bevel);
  const bh = halfH * (1 - bevel);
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
}

/** Smooth triplanar/box UV projection so armor/weapon/drive plates align cleanly to part geography */
function normalizeArmorUvs(geo: THREE.BufferGeometry, uvScale = 0.22): THREE.BufferGeometry {
  if (!geo.getAttribute('normal')) {
    geo.computeVertexNormals();
  }
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  if (!pos || !uv) return geo;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = norm ? Math.abs(norm.getX(i)) : 0;
    const ny = norm ? Math.abs(norm.getY(i)) : 1;
    const nz = norm ? Math.abs(norm.getZ(i)) : 0;
    if (ny >= nx && ny >= nz) {
      uv.setXY(i, x * uvScale + 0.5, z * uvScale + 0.5);
    } else if (nx >= nz) {
      uv.setXY(i, z * uvScale + 0.5, y * uvScale + 0.5);
    } else {
      uv.setXY(i, x * uvScale + 0.5, y * uvScale + 0.5);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

function addOctagonalRingCollar(
  group: THREE.Group,
  z: number,
  halfW: number,
  halfH: number,
  mats: ModularMaterialPalette,
  accentMat: THREE.Material
): void {
  const ringGeo = normalizeArmorUvs(
    new THREE.ExtrudeGeometry(makeOctagonShape(halfW + 0.08, halfH + 0.08, 0.42), {
      depth: 0.22,
      bevelEnabled: false,
    }),
    0.25
  );
  ringGeo.translate(0, 0, -0.11);
  const ring = new THREE.Mesh(ringGeo, mats.darkFrame);
  ring.position.z = z;
  group.add(ring);

  // 4 hazard-amber lock latches on cardinal facets matching blueprint docking collars
  const latchGeo = new THREE.BoxGeometry(0.42, 0.14, 0.28);
  for (const [lx, ly, rz] of [
    [0, halfH + 0.08, 0],
    [0, -(halfH + 0.08), 0],
    [-(halfW + 0.08), 0, Math.PI / 2],
    [halfW + 0.08, 0, Math.PI / 2],
  ] as const) {
    const latch = new THREE.Mesh(latchGeo, accentMat);
    latch.position.set(lx, ly, z);
    latch.rotation.z = rz;
    group.add(latch);
  }
}

function addSquareSocketPad(
  group: THREE.Group,
  pos: [number, number, number],
  normal: [number, number, number],
  mats: ModularMaterialPalette
): void {
  const g = new THREE.Group();
  g.position.set(pos[0], pos[1], pos[2]);
  const n = new THREE.Vector3(normal[0], normal[1], normal[2]).normalize();
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);

  const rim = new THREE.Mesh(normalizeArmorUvs(new THREE.BoxGeometry(1.06, 0.12, 1.06), 0.35), mats.armorLight);
  const well = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.14, 8), mats.darkFrame);
  well.position.y = 0.02;
  g.add(rim, well);
  group.add(g);
}

function addPylonSocketCollar(
  group: THREE.Group,
  pos: [number, number, number],
  normal: [number, number, number],
  mats: ModularMaterialPalette
): void {
  const g = new THREE.Group();
  g.position.set(pos[0], pos[1], pos[2]);
  const n = new THREE.Vector3(normal[0], normal[1], normal[2]).normalize();
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);

  const flange = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.16, 1.38), mats.darkFrame);
  const greenRim = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.2, 1.24), mats.pylonGreen);
  const core = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.88), mats.darkFrame);
  g.add(flange, greenRim, core);
  group.add(g);
}

function buildLoftedHull(
  frontHalfW: number,
  frontHalfH: number,
  rearHalfW: number,
  rearHalfH: number,
  length: number
): THREE.BufferGeometry {
  const hz = length * 0.5;
  const ring = (w: number, h: number, z: number): Array<[number, number, number]> => {
    const bw = w * 0.58;
    const bh = h * 0.58;
    return [
      [-bw, -h, z],
      [bw, -h, z],
      [w, -bh, z],
      [w, bh, z],
      [bw, h, z],
      [-bw, h, z],
      [-w, bh, z],
      [-w, -bh, z],
    ];
  };
  const r0 = ring(frontHalfW, frontHalfH, -hz);
  const r1 = ring(rearHalfW, rearHalfH, hz);
  const positions: number[] = [];
  const uvs: number[] = [];
  const tri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    uvs.push(0, 0, 0, 0, 0, 0);
  };
  for (let i = 0; i < 8; i++) {
    const n = (i + 1) % 8;
    tri(r0[i], r0[n], r1[n]);
    tri(r0[i], r1[n], r1[i]);
  }
  const fC: [number, number, number] = [0, 0, -hz];
  const bC: [number, number, number] = [0, 0, hz];
  for (let i = 0; i < 8; i++) {
    const n = (i + 1) % 8;
    tri(fC, r0[n], r0[i]);
    tri(bC, r1[i], r1[n]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return normalizeArmorUvs(geo, 0.2);
}

export interface DriveNozzleSpec {
  pos: THREE.Vector3;
  shape: 'round' | 'square';
  width: number;
  height: number;
}

export interface RetractablePdcController {
  mountId: 'top' | 'bot' | 'port' | 'stbd';
  kind: 'twin' | 'rotary' | 'gatling_dome' | 'flak_twin' | 'bridge_turret';
  update: (
    deployProgress01: number,
    yawRad: number,
    pitchRad: number,
    barrelSpinRad: number,
    muzzleFlash: boolean,
    elapsedSec: number
  ) => void;
}

export interface NonPdcWeaponVisualController {
  kind: 'bow_cannon' | 'missile_pod' | 'vls_turret' | 'torpedo_bow' | 'spine_railgun';
  update: (
    cannonFlash01: number,
    rocketFlash01: number,
    elapsedSec: number
  ) => void;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Builds a recessed hexagonal micro blast-door iris hatch modeled on an industrial
 * 6-petal armored bulkhead door with chamfered rim, grated inner well, hydraulic
 * actuator pistons, and a hexagonal elevator pedestal that pops out Twin PDC,
 * Rotary PDC, or Twin Flak Cannon turrets.
 */
function buildHexBlastDoorPdcAssembly(
  kind: 'twin' | 'rotary' | 'flak_twin',
  mats: ModularMaterialPalette,
  accentMat: THREE.Material,
  baseY: number
): { group: THREE.Group; controller: RetractablePdcController } {
  const root = new THREE.Group();
  const isFlak = kind === 'flak_twin';

  // Flush square mounting flange on the hull socket
  const flange = new THREE.Mesh(
    normalizeArmorUvs(new THREE.BoxGeometry(isFlak ? 1.32 : 1.16, 0.08, isFlak ? 1.32 : 1.16), 0.45),
    mats.weaponArmor
  );
  flange.position.y = baseY + 0.04;
  root.add(flange);

  // Corner mounting bolts for crisp industrial read
  const boltGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.1, 6);
  const boltOff = isFlak ? 0.56 : 0.48;
  for (const bx of [-boltOff, boltOff]) {
    for (const bz of [-boltOff, boltOff]) {
      const bolt = new THREE.Mesh(boltGeo, mats.nozzle);
      bolt.position.set(bx, baseY + 0.045, bz);
      root.add(bolt);
    }
  }

  const hatchTopY = baseY + 0.2;
  const wellOuterR = isFlak ? 0.65 : 0.57;
  const wellInnerR = isFlak ? 0.52 : 0.455;
  const wellDepth = 0.14;

  // Heavy chamfered hexagonal outer bezel collar (hollow hexagon extruded)
  const hexOuter = new THREE.Shape();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const px = Math.cos(a) * wellOuterR;
    const py = Math.sin(a) * wellOuterR;
    if (i === 0) hexOuter.moveTo(px, py);
    else hexOuter.lineTo(px, py);
  }
  hexOuter.closePath();

  const hexHole = new THREE.Path();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const px = Math.cos(a) * wellInnerR;
    const py = Math.sin(a) * wellInnerR;
    if (i === 0) hexHole.moveTo(px, py);
    else hexHole.lineTo(px, py);
  }
  hexHole.closePath();
  hexOuter.holes.push(hexHole);

  const bezelGeo = normalizeArmorUvs(
    new THREE.ExtrudeGeometry(hexOuter, {
      depth: wellDepth,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.022,
      bevelSegments: 1,
    }),
    0.6
  );
  bezelGeo.rotateX(Math.PI / 2);
  const bezel = new THREE.Mesh(bezelGeo, mats.darkFrame);
  bezel.position.y = hatchTopY;
  root.add(bezel);

  // Subtle hazard bevel accent ring along outer hex edge
  const accentRimGeo = new THREE.RingGeometry(wellInnerR + 0.015, wellInnerR + 0.045, 6);
  accentRimGeo.rotateX(-Math.PI / 2);
  const accentRim = new THREE.Mesh(accentRimGeo, isFlak ? mats.hazardStripe : accentMat);
  accentRim.position.y = hatchTopY + 0.022;
  root.add(accentRim);

  // Dark recessed inner pit floor + steel cross-grating bars (inspired by blast-door reference)
  const pitGeo = new THREE.CylinderGeometry(wellInnerR * 0.99, wellInnerR * 0.99, 0.04, 6);
  const pit = new THREE.Mesh(pitGeo, mats.darkFrame);
  pit.rotation.y = Math.PI / 6;
  pit.position.y = baseY + 0.07;
  root.add(pit);

  const grateGroup = new THREE.Group();
  grateGroup.position.y = baseY + 0.095;
  const barLen = wellInnerR * 1.56;
  const barGeo = new THREE.BoxGeometry(barLen, 0.014, 0.022);
  for (let i = -3; i <= 3; i++) {
    const off = i * (isFlak ? 0.115 : 0.1);
    const g1 = new THREE.Mesh(barGeo, mats.nozzle);
    g1.position.z = off;
    const scale = Math.max(0.28, Math.sqrt(Math.max(0.08, 1 - (off / wellInnerR) ** 2)));
    g1.scale.x = scale;
    const g2 = new THREE.Mesh(barGeo, mats.nozzle);
    g2.rotation.y = Math.PI / 2;
    g2.position.x = off;
    g2.scale.x = scale;
    grateGroup.add(g1, g2);
  }
  root.add(grateGroup);

  // 6 armored hexagonal blast-door petals + 6 radial hydraulic actuator pistons
  const petals: Array<{
    pivot: THREE.Group;
    pistonRod: THREE.Mesh;
    pistonHousing: THREE.Mesh;
  }> = [];

  const innerEdge = wellInnerR * 1.005;
  const halfChord = innerEdge * Math.tan(Math.PI / 6);
  const apothem = innerEdge * Math.cos(Math.PI / 6);
  const petalLocalShape = new THREE.Shape();
  petalLocalShape.moveTo(-halfChord * 0.995, 0);
  petalLocalShape.lineTo(halfChord * 0.995, 0);
  petalLocalShape.lineTo(0.006, -apothem * 0.995);
  petalLocalShape.lineTo(-0.006, -apothem * 0.995);
  petalLocalShape.closePath();

  const petalGeo = normalizeArmorUvs(
    new THREE.ExtrudeGeometry(petalLocalShape, {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.004,
      bevelSegments: 1,
    }),
    0.75
  );
  petalGeo.rotateX(Math.PI / 2);

  const ribGeo = new THREE.BoxGeometry(0.11, 0.024, apothem * 0.56);
  const seamStripeGeo = new THREE.BoxGeometry(0.032, 0.02, 0.14);
  const housingGeo = new THREE.CylinderGeometry(0.024, 0.028, 0.14, 6);
  housingGeo.rotateX(Math.PI / 2);
  const rodGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.22, 6);
  rodGeo.rotateX(Math.PI / 2);

  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3;
    const holder = new THREE.Group();
    holder.rotation.y = angle;
    holder.position.y = hatchTopY + 0.006;

    const pivot = new THREE.Group();
    pivot.position.set(0, 0, apothem * 0.99);

    const plate = new THREE.Mesh(petalGeo, mats.weaponArmor);
    plate.position.set(0, 0.036, 0);
    pivot.add(plate);

    const rib = new THREE.Mesh(ribGeo, mats.darkFrame);
    rib.position.set(0, 0.044, -apothem * 0.42);
    pivot.add(rib);

    const mark = new THREE.Mesh(seamStripeGeo, accentMat);
    mark.position.set(0, 0.048, -apothem * 0.16);
    pivot.add(mark);

    holder.add(pivot);

    const seamAngle = (i * Math.PI) / 3 + Math.PI / 6;
    const seamHolder = new THREE.Group();
    seamHolder.rotation.y = seamAngle;
    seamHolder.position.y = hatchTopY + 0.014;

    const pistonHousing = new THREE.Mesh(housingGeo, mats.darkFrame);
    pistonHousing.position.set(0, 0.004, wellOuterR * 0.94);
    const pistonRod = new THREE.Mesh(rodGeo, mats.nozzle);
    pistonRod.position.set(0, 0.004, wellInnerR * 0.91);
    seamHolder.add(pistonHousing, pistonRod);

    root.add(holder, seamHolder);
    petals.push({ pivot, pistonRod, pistonHousing });
  }

  // Central hexagonal pop-out elevator pedestal + weapon turret
  const elevatorGroup = new THREE.Group();
  root.add(elevatorGroup);

  const pedR = isFlak ? 0.4 : 0.32;
  const hexPedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(pedR, pedR + 0.04, 0.4, 6),
    mats.darkFrame
  );
  hexPedestal.rotation.y = Math.PI / 6;
  hexPedestal.position.y = -0.14;
  elevatorGroup.add(hexPedestal);

  const collarRing = new THREE.Mesh(
    new THREE.CylinderGeometry(pedR + 0.05, pedR + 0.07, 0.085, 6),
    mats.hazardStripe
  );
  collarRing.rotation.y = Math.PI / 6;
  collarRing.position.y = 0.06;
  elevatorGroup.add(collarRing);

  const yawPivot = new THREE.Group();
  yawPivot.position.y = 0.1;
  elevatorGroup.add(yawPivot);

  const pitchPivot = new THREE.Group();
  pitchPivot.position.y = kind === 'rotary' ? 0.28 : isFlak ? 0.24 : 0.18;
  yawPivot.add(pitchPivot);

  const flashMat = new THREE.MeshBasicMaterial({
    color: isFlak ? 0xffedd5 : 0xfef08a,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const flashMeshes: THREE.Mesh[] = [];
  const recoilBarrels: Array<{ group: THREE.Group; baseZ: number; phase: number }> = [];
  let rotaryCluster: THREE.Group | null = null;

  if (kind === 'twin') {
    const body = new THREE.Mesh(
      normalizeArmorUvs(new THREE.BoxGeometry(0.68, 0.38, 0.78), 0.7),
      mats.weaponArmor
    );
    body.position.y = 0.04;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 0.1, 6), mats.armorLight);
    cap.position.y = 0.26;
    const optic = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.36), mats.visor);
    optic.position.set(0.4, 0.08, -0.1);
    const barrelGeo = new THREE.CylinderGeometry(0.046, 0.056, 1.18, 8).rotateX(Math.PI / 2);
    const bandGeo = new THREE.CylinderGeometry(0.062, 0.062, 0.1, 8).rotateX(Math.PI / 2);
    const flashGeo = new THREE.ConeGeometry(0.13, 0.65, 8).rotateX(-Math.PI / 2);

    [-0.2, 0.2].forEach((bx, idx) => {
      const bg = new THREE.Group();
      bg.position.set(bx, 0.04, 0);
      const b = new THREE.Mesh(barrelGeo, mats.nozzle);
      b.position.z = -0.78;
      const band = new THREE.Mesh(bandGeo, mats.hazardStripe);
      band.position.z = -1.26;
      const fm = new THREE.Mesh(flashGeo, flashMat);
      fm.position.z = -1.66;
      fm.visible = false;
      flashMeshes.push(fm);
      bg.add(b, band, fm);
      pitchPivot.add(bg);
      recoilBarrels.push({ group: bg, baseZ: 0, phase: idx * Math.PI });
    });
    pitchPivot.add(body, cap, optic);
  } else if (kind === 'rotary') {
    // Closely follows W-01 Heavy 40mm Rotary PDC blueprint sheet
    const trunnion = new THREE.Mesh(
      normalizeArmorUvs(new THREE.BoxGeometry(0.56, 0.3, 0.56), 0.7),
      mats.weaponArmor
    );
    trunnion.position.y = 0.08;
    yawPivot.add(trunnion);

    const housing = new THREE.Mesh(
      normalizeArmorUvs(new THREE.BoxGeometry(0.44, 0.38, 0.74), 0.8),
      mats.weaponArmor
    );
    housing.position.y = 0.06;
    const rearRad = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.28, 0.12), mats.driveArmor);
    rearRad.position.set(0, 0.06, 0.39);
    // Twin-lens electro-optical targeting pod on starboard trunnion
    const opticPod = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.38), mats.weaponArmor);
    opticPod.position.set(0.34, 0.08, -0.06);
    const lensTop = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.08, 10).rotateX(Math.PI / 2), mats.visor);
    lensTop.position.set(0.34, 0.16, -0.24);
    const lensBot = lensTop.clone();
    lensBot.position.set(0.34, 0.0, -0.24);
    // Side electric rotary drive motor cylinder on port trunnion
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.28, 10).rotateZ(Math.PI / 2), mats.darkFrame);
    motor.position.set(-0.34, 0.08, 0.02);
    pitchPivot.add(housing, rearRad, opticPod, lensTop, lensBot, motor);

    rotaryCluster = new THREE.Group();
    rotaryCluster.position.set(0, 0.06, -0.92);
    const barrelGeo = new THREE.CylinderGeometry(0.022, 0.022, 1.38, 6).rotateX(Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI) / 3;
      const b = new THREE.Mesh(barrelGeo, mats.nozzle);
      b.position.set(Math.cos(ang) * 0.068, Math.sin(ang) * 0.068, 0);
      rotaryCluster.add(b);
    }
    const midClamp = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.1, 0.08, 10).rotateX(Math.PI / 2),
      mats.darkFrame
    );
    midClamp.position.z = 0.05;
    const muzzleBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.118, 0.118, 0.18, 10).rotateX(Math.PI / 2),
      mats.hazardStripe
    );
    muzzleBand.position.z = -0.56;
    rotaryCluster.add(midClamp, muzzleBand);
    pitchPivot.add(rotaryCluster);

    const flashGeo = new THREE.ConeGeometry(0.2, 0.9, 8).rotateX(-Math.PI / 2);
    const fm = new THREE.Mesh(flashGeo, flashMat);
    fm.position.set(0, 0.06, -1.96);
    fm.visible = false;
    flashMeshes.push(fm);
    pitchPivot.add(fm);
  } else {
    // Heavy Twin Flak Cannon turret with recuperator sleeves, wide-bore fluted barrels & perforated muzzle brakes
    const trunnionL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.62), mats.weaponArmor);
    trunnionL.position.set(-0.36, 0.1, 0.06);
    const trunnionR = trunnionL.clone();
    trunnionR.position.x = 0.36;
    yawPivot.add(trunnionL, trunnionR);

    const breechBody = new THREE.Mesh(
      normalizeArmorUvs(new THREE.BoxGeometry(0.84, 0.48, 0.96), 0.72),
      mats.weaponArmor
    );
    breechBody.position.y = 0.1;
    const bustles = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.36, 0.32), mats.driveArmor);
    bustles.position.set(0, 0.12, 0.56);
    const fcsPod = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.44), mats.darkFrame);
    fcsPod.position.set(0.5, 0.18, -0.1);
    const fcsLens = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.08, 10).rotateX(Math.PI / 2), mats.visor);
    fcsLens.position.set(0.5, 0.18, -0.32);
    const topStripe = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.18), accentMat);
    topStripe.position.set(0, 0.35, -0.18);
    pitchPivot.add(breechBody, bustles, fcsPod, fcsLens, topStripe);

    const jacketGeo = new THREE.CylinderGeometry(0.092, 0.108, 0.56, 10).rotateX(Math.PI / 2);
    const barrelGeo = new THREE.CylinderGeometry(0.066, 0.078, 1.48, 10).rotateX(Math.PI / 2);
    const brakeGeo = new THREE.CylinderGeometry(0.098, 0.094, 0.24, 8).rotateX(Math.PI / 2);
    const brakeBandGeo = new THREE.CylinderGeometry(0.104, 0.104, 0.09, 8).rotateX(Math.PI / 2);
    const flakFlashGeo = new THREE.ConeGeometry(0.32, 0.95, 8).rotateX(-Math.PI / 2);

    [-0.24, 0.24].forEach((bx, idx) => {
      const bg = new THREE.Group();
      bg.position.set(bx, 0.12, 0);
      const jacket = new THREE.Mesh(jacketGeo, mats.darkFrame);
      jacket.position.z = -0.58;
      const b = new THREE.Mesh(barrelGeo, mats.nozzle);
      b.position.z = -1.06;
      const brake = new THREE.Mesh(brakeGeo, mats.darkFrame);
      brake.position.z = -1.78;
      const band = new THREE.Mesh(brakeBandGeo, mats.hazardStripe);
      band.position.z = -1.66;
      const fm = new THREE.Mesh(flakFlashGeo, flashMat);
      fm.position.z = -2.28;
      fm.visible = false;
      flashMeshes.push(fm);
      bg.add(jacket, b, brake, band, fm);
      pitchPivot.add(bg);
      recoilBarrels.push({ group: bg, baseZ: 0, phase: idx * Math.PI });
    });
  }

  const update = (
    deployProgress01: number,
    yawRad: number,
    pitchRad: number,
    barrelSpinRad: number,
    muzzleFlash: boolean,
    elapsedSec: number
  ) => {
    const p = clamp01(deployProgress01);
    const doorOpen01 = smoothstep01(0.0, 0.58, p);
    const popUp01 = smoothstep01(0.28, 1.0, p);

    for (let i = 0; i < petals.length; i++) {
      const pt = petals[i];
      pt.pivot.rotation.x = doorOpen01 * 1.24;
      pt.pivot.position.z = apothem * (0.99 + doorOpen01 * 0.22);
      pt.pistonRod.position.z = wellInnerR * 0.88 + doorOpen01 * 0.2;
      pt.pistonRod.rotation.x = doorOpen01 * 0.16;
      pt.pistonHousing.position.z = wellOuterR * 0.95 + doorOpen01 * 0.05;
    }

    const visibleTurret = popUp01 > 0.02;
    elevatorGroup.visible = visibleTurret;
    if (visibleTurret) {
      elevatorGroup.position.y = hatchTopY - (isFlak ? 0.62 : 0.54) + popUp01 * (isFlak ? 0.65 : 0.56);
      const s = 0.72 + popUp01 * 0.28;
      elevatorGroup.scale.set(s, 0.55 + popUp01 * 0.45, s);
      yawPivot.rotation.y = yawRad * popUp01;
      pitchPivot.rotation.x = pitchRad * popUp01;
      if (rotaryCluster) {
        rotaryCluster.rotation.z = barrelSpinRad;
      }
      const showFlash = muzzleFlash && popUp01 > 0.8;
      for (let i = 0; i < recoilBarrels.length; i++) {
        const rb = recoilBarrels[i];
        const kick = showFlash
          ? (isFlak ? 0.28 : 0.09) * Math.max(0, Math.sin(elapsedSec * (isFlak ? 24 : 58) + rb.phase))
          : 0;
        rb.group.position.z = rb.baseZ + kick;
      }
      for (let i = 0; i < flashMeshes.length; i++) {
        const fm = flashMeshes[i];
        fm.visible = showFlash;
        if (showFlash) {
          const fl = 0.82 + 0.38 * Math.sin(elapsedSec * (isFlak ? 44 : 96) + i * 2.1);
          fm.scale.set(isFlak ? fl : 1, isFlak ? fl : 1, fl);
        }
      }
    }
  };

  update(0, 0, 0, 0, false, 0);
  return {
    group: root,
    controller: { mountId: 'top', kind, update },
  };
}

/**
 * Armored Twin-Gatling Dome (`w02_pdc_dome`) modeled directly from the uploaded blueprint sheet:
 * chamfered octagonal dome, central spherical sensor cupola, hazard-striped azimuth collar,
 * central optical lens housing, trapezoid side cooling vents, and TWO articulated 6-barrel
 * rotating gatling clusters with hazard muzzle shrouds.
 */
function buildGatlingDomeAssembly(
  mats: ModularMaterialPalette,
  baseY: number
): { group: THREE.Group; controller: RetractablePdcController } {
  const root = new THREE.Group();

  // 4-bolt square baseplate
  const basePlate = new THREE.Mesh(
    normalizeArmorUvs(new THREE.BoxGeometry(1.42, 0.12, 1.42), 0.45),
    mats.weaponArmor
  );
  basePlate.position.y = baseY + 0.06;
  root.add(basePlate);

  const boltGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.14, 6);
  for (const bx of [-0.58, 0.58]) {
    for (const bz of [-0.58, 0.58]) {
      const bolt = new THREE.Mesh(boltGeo, mats.nozzle);
      bolt.position.set(bx, baseY + 0.065, bz);
      root.add(bolt);
    }
  }

  // Hazard-striped azimuth ring collar (matches isometric blueprint view)
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.66, 0.14, 16),
    mats.hazardStripe
  );
  collar.position.y = baseY + 0.18;
  root.add(collar);

  const yawPivot = new THREE.Group();
  yawPivot.position.y = baseY + 0.28;
  root.add(yawPivot);

  // Chamfered octagonal armored dome shell
  const lowerSkirt = new THREE.Mesh(
    normalizeArmorUvs(new THREE.CylinderGeometry(0.76, 0.8, 0.22, 8), 0.55),
    mats.weaponArmor
  );
  lowerSkirt.rotation.y = Math.PI / 8;
  lowerSkirt.position.y = 0.08;
  const upperCap = new THREE.Mesh(
    normalizeArmorUvs(new THREE.CylinderGeometry(0.56, 0.76, 0.26, 8), 0.55),
    mats.weaponArmor
  );
  upperCap.rotation.y = Math.PI / 8;
  upperCap.position.y = 0.32;
  // Recessed spherical central sensor dome
  const sensorRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.32, 0.08, 12),
    mats.darkFrame
  );
  sensorRing.position.y = 0.45;
  const sensorDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6),
    mats.armorLight
  );
  sensorDome.position.y = 0.46;
  // Side cooling vent hoods matching isometric view
  const ventGeo = new THREE.BoxGeometry(0.14, 0.18, 0.36);
  const ventL = new THREE.Mesh(ventGeo, mats.darkFrame);
  ventL.position.set(-0.74, 0.18, 0.02);
  ventL.rotation.z = 0.32;
  const ventR = ventL.clone();
  ventR.position.x = 0.74;
  ventR.rotation.z = -0.32;
  // Central cylindrical EO/IR camera pod between barrels
  const opticHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.38, 10).rotateX(Math.PI / 2), mats.darkFrame);
  opticHousing.position.set(0, 0.22, -0.58);
  const opticLens = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.06, 10).rotateX(Math.PI / 2), mats.visor);
  opticLens.position.set(0, 0.22, -0.77);

  yawPivot.add(lowerSkirt, upperCap, sensorRing, sensorDome, ventL, ventR, opticHousing, opticLens);

  const pitchPivot = new THREE.Group();
  pitchPivot.position.set(0, 0.18, -0.45);
  yawPivot.add(pitchPivot);

  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const clusters: THREE.Group[] = [];
  const recoilGroups: THREE.Group[] = [];
  const flashMeshes: THREE.Mesh[] = [];
  const barrelGeo = new THREE.CylinderGeometry(0.019, 0.019, 0.98, 6).rotateX(Math.PI / 2);
  const muzzleGeo = new THREE.CylinderGeometry(0.092, 0.092, 0.18, 10).rotateX(Math.PI / 2);
  const flashGeo = new THREE.ConeGeometry(0.15, 0.78, 8).rotateX(-Math.PI / 2);

  for (const sx of [-0.34, 0.34]) {
    const rg = new THREE.Group();
    rg.position.set(sx, 0, 0);
    const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.36), mats.darkFrame);
    shroud.position.z = -0.14;
    rg.add(shroud);

    const cluster = new THREE.Group();
    cluster.position.z = -0.54;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const b = new THREE.Mesh(barrelGeo, mats.nozzle);
      b.position.set(Math.cos(a) * 0.056, Math.sin(a) * 0.056, 0);
      cluster.add(b);
    }
    const muzzle = new THREE.Mesh(muzzleGeo, mats.hazardStripe);
    muzzle.position.z = -0.42;
    cluster.add(muzzle);
    rg.add(cluster);

    const fm = new THREE.Mesh(flashGeo, flashMat);
    fm.position.z = -1.42;
    fm.visible = false;
    rg.add(fm);

    pitchPivot.add(rg);
    clusters.push(cluster);
    recoilGroups.push(rg);
    flashMeshes.push(fm);
  }

  const update = (
    deployProgress01: number,
    yawRad: number,
    pitchRad: number,
    barrelSpinRad: number,
    muzzleFlash: boolean,
    elapsedSec: number
  ) => {
    // Low-profile dome stays mounted externally and tracks live targets smoothly
    const activeFactor = Math.max(0.15, clamp01(deployProgress01));
    yawPivot.rotation.y = yawRad * activeFactor;
    pitchPivot.rotation.x = THREE.MathUtils.clamp(pitchRad * activeFactor, -0.16, 0.65);

    clusters[0].rotation.z = barrelSpinRad * 1.15;
    clusters[1].rotation.z = -barrelSpinRad * 1.15;

    for (let i = 0; i < 2; i++) {
      const altWave = Math.sin(elapsedSec * 72 + i * Math.PI);
      recoilGroups[i].position.z = muzzleFlash ? Math.max(0, altWave) * 0.065 : 0;
      const show = muzzleFlash && altWave > -0.25;
      flashMeshes[i].visible = show;
      if (show) {
        const fl = 0.8 + 0.4 * Math.sin(elapsedSec * 110 + i * 2.2);
        flashMeshes[i].scale.set(1, 1, fl);
      }
    }
  };

  update(0.9, 0, 0, 0, false, 0);
  return {
    group: root,
    controller: { mountId: 'top', kind: 'gatling_dome', update },
  };
}

/**
 * Articulated dorsal twin-autocannon cupola mounted on top of the Gunship Bridge (`p03_cabin_gunship`).
 */
function buildBridgeGunCupola(
  mats: ModularMaterialPalette,
  accentMat: THREE.Material,
  topY: number
): { group: THREE.Group; controller: RetractablePdcController } {
  const root = new THREE.Group();
  root.position.set(0, topY, -0.1);

  const ring = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.72, 0.18, 10),
    mats.hazardStripe
  );
  ring.position.y = 0.09;
  root.add(ring);

  const yawPivot = new THREE.Group();
  yawPivot.position.y = 0.2;
  root.add(yawPivot);

  const turretBody = new THREE.Mesh(
    normalizeArmorUvs(new THREE.BoxGeometry(0.76, 0.34, 0.86), 0.75),
    mats.weaponArmor
  );
  turretBody.position.y = 0.12;
  const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.1, 8), mats.armorLight);
  hatch.position.set(0, 0.32, 0.12);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 0.16), accentMat);
  stripe.position.set(0, 0.3, -0.22);
  yawPivot.add(turretBody, hatch, stripe);

  const pitchPivot = new THREE.Group();
  pitchPivot.position.set(0, 0.14, -0.26);
  yawPivot.add(pitchPivot);

  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xfde68a,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const gGeo = new THREE.CylinderGeometry(0.056, 0.066, 1.48, 8).rotateX(Math.PI / 2);
  const sleeveGeo = new THREE.CylinderGeometry(0.078, 0.088, 0.36, 8).rotateX(Math.PI / 2);
  const flashGeo = new THREE.ConeGeometry(0.16, 0.72, 8).rotateX(-Math.PI / 2);
  const barrelGroups: THREE.Group[] = [];
  const flashMeshes: THREE.Mesh[] = [];

  for (const bx of [-0.24, 0.24]) {
    const bg = new THREE.Group();
    bg.position.set(bx, 0, 0);
    const sleeve = new THREE.Mesh(sleeveGeo, mats.darkFrame);
    sleeve.position.z = -0.26;
    const b = new THREE.Mesh(gGeo, mats.nozzle);
    b.position.z = -0.78;
    const fm = new THREE.Mesh(flashGeo, flashMat);
    fm.position.z = -1.78;
    fm.visible = false;
    bg.add(sleeve, b, fm);
    pitchPivot.add(bg);
    barrelGroups.push(bg);
    flashMeshes.push(fm);
  }

  const update = (
    deployProgress01: number,
    yawRad: number,
    pitchRad: number,
    _barrelSpinRad: number,
    muzzleFlash: boolean,
    elapsedSec: number
  ) => {
    const f = Math.max(0.25, clamp01(deployProgress01));
    yawPivot.rotation.y = yawRad * f;
    pitchPivot.rotation.x = THREE.MathUtils.clamp(pitchRad * f, -0.1, 0.85);
    for (let i = 0; i < 2; i++) {
      const kick = muzzleFlash ? Math.max(0, Math.sin(elapsedSec * 52 + i * Math.PI)) : 0;
      barrelGroups[i].position.z = kick * 0.14;
      flashMeshes[i].visible = muzzleFlash && kick > 0.2;
      if (flashMeshes[i].visible) {
        flashMeshes[i].scale.set(1, 1, 0.8 + kick * 0.45);
      }
    }
  };

  update(1, 0, 0, 0, false, 0);
  return {
    group: root,
    controller: { mountId: 'top', kind: 'bridge_turret', update },
  };
}

/**
 * Constructs a composite multi-part 3D group matching the blueprint orthographic sheet
 * for the given modular ship part. Used identically in both the Shipyard preview and live flight!
 */
export function buildModuleMeshGroup(
  part: ShipPartDef,
  mats: ModularMaterialPalette
): {
  group: THREE.Group;
  driveNozzles: DriveNozzleSpec[];
  rcsNozzles: Array<{ pos: THREE.Vector3; dir: THREE.Vector3 }>;
  pdcControllers: RetractablePdcController[];
  weaponControllers: NonPdcWeaponVisualController[];
} {
  const group = new THREE.Group();
  const driveNozzles: DriveNozzleSpec[] = [];
  const rcsNozzles: Array<{ pos: THREE.Vector3; dir: THREE.Vector3 }> = [];
  const pdcControllers: RetractablePdcController[] = [];
  const weaponControllers: NonPdcWeaponVisualController[] = [];

  const accentMat = part.accentHex === 0xb91c1c || part.accentHex === 0xc2410c ? mats.redStripe : mats.hazard;
  const hw = part.halfExtents.x;
  const hh = part.halfExtents.y;
  const hz = part.halfExtents.z;
  const arch: PartMeshArchetype = part.archetype;

  // --- BOW / PROWS / COCKPITS ---
  if (arch.startsWith('prow_')) {
    const tipW = arch === 'prow_heavy' ? hw * 0.62 : hw * 0.42;
    const tipH = arch === 'prow_heavy' ? hh * 0.45 : hh * 0.36;
    const body = new THREE.Mesh(buildLoftedHull(tipW, tipH, hw, hh, hz * 2 - 0.16), mats.armor);
    group.add(body);
    addOctagonalRingCollar(group, hz - 0.12, hw * 0.96, hh * 0.96, mats, accentMat);

    // Recessed nose aperture / torpedo bay
    const aperture = new THREE.Mesh(new THREE.BoxGeometry(tipW * 1.45, tipH * 1.1, 0.35), mats.darkFrame);
    aperture.position.set(0, -0.05, -hz + 0.15);
    group.add(aperture);

    // Stripe trim
    const band = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.65, hh * 0.16, 0.32), accentMat);
    band.position.set(0, hh * 0.68, hz * 0.15);
    group.add(band);

    if (arch === 'prow_torpedo' || arch === 'prow_patrol') {
      const barrelGeo = new THREE.CylinderGeometry(0.06, 0.08, 2.2, 8).rotateX(Math.PI / 2);
      const flashGeo = new THREE.ConeGeometry(0.22, 1.15, 8).rotateX(-Math.PI / 2);
      const cannonFlashMat = new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const cannonBarrels: THREE.Mesh[] = [];
      const cannonFlashes: THREE.Mesh[] = [];
      for (const bx of [-0.42, 0.42]) {
        const b = new THREE.Mesh(barrelGeo, mats.nozzle);
        b.position.set(bx, -0.22, -hz - 0.72);
        const fm = new THREE.Mesh(flashGeo, cannonFlashMat);
        fm.position.set(bx, -0.22, -hz - 2.35);
        fm.visible = false;
        group.add(b, fm);
        cannonBarrels.push(b);
        cannonFlashes.push(fm);
      }
      weaponControllers.push({
        kind: 'bow_cannon',
        update: (cannonFlash01) => {
          const kick = cannonFlash01 * 0.32;
          for (let i = 0; i < cannonBarrels.length; i++) {
            cannonBarrels[i].position.z = -hz - 0.72 + kick;
            cannonFlashes[i].visible = cannonFlash01 > 0.08;
            if (cannonFlashes[i].visible) {
              cannonFlashes[i].scale.set(0.8 + cannonFlash01 * 0.5, 0.8 + cannonFlash01 * 0.5, 0.6 + cannonFlash01 * 0.8);
            }
          }
        },
      });

      if (arch === 'prow_torpedo') {
        const tubeGeo = new THREE.CylinderGeometry(0.2, 0.2, 2.2, 10).rotateX(Math.PI / 2);
        const torpFlashMat = new THREE.MeshBasicMaterial({
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.82,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const torpFlashGeo = new THREE.ConeGeometry(0.32, 1.35, 8).rotateX(-Math.PI / 2);
        const torpFlashes: THREE.Mesh[] = [];
        for (const tx of [-0.48, 0.48]) {
          const t = new THREE.Mesh(tubeGeo, mats.weaponArmor);
          t.position.set(tx, -hh * 0.72, 0.35);
          const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.1, 10).rotateX(Math.PI / 2), mats.darkFrame);
          muzzle.position.set(tx, -hh * 0.72, -0.74);
          const tf = new THREE.Mesh(torpFlashGeo, torpFlashMat);
          tf.position.set(tx, -hh * 0.72, -1.35);
          tf.visible = false;
          group.add(t, muzzle, tf);
          torpFlashes.push(tf);
        }
        weaponControllers.push({
          kind: 'torpedo_bow',
          update: (_cf, rocketFlash01) => {
            for (const tf of torpFlashes) {
              tf.visible = rocketFlash01 > 0.08;
              if (tf.visible) {
                tf.scale.set(0.75 + rocketFlash01 * 0.7, 0.75 + rocketFlash01 * 0.7, 0.5 + rocketFlash01 * 1.1);
              }
            }
          },
        });
      }
    }
    if (arch === 'prow_patrol' || arch === 'prow_recon') {
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(hw * 0.95, 0.36, 1.15), mats.visor);
      canopy.position.set(0, hh * 0.68, -0.35);
      canopy.rotation.x = 0.24;
      group.add(canopy);
    }
  } else if (arch.startsWith('cabin_')) {
    const body = new THREE.Mesh(buildLoftedHull(hw * 0.62, hh * 0.56, hw, hh, hz * 2 - 0.2), mats.armor);
    group.add(body);
    addOctagonalRingCollar(group, hz - 0.12, hw * 0.95, hh * 0.95, mats, accentMat);

    // Armored viewport slits
    const visorMain = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.12, 0.46, 0.92), mats.visor);
    visorMain.position.set(0, hh * 0.54, -hz * 0.42);
    visorMain.rotation.x = 0.42;
    group.add(visorMain);

    const visorFront = new THREE.Mesh(new THREE.BoxGeometry(hw * 0.78, 0.52, 0.24), mats.visor);
    visorFront.position.set(0, -0.1, -hz + 0.12);
    group.add(visorFront);

    // Dorsal comms mast
    const mastGeo = new THREE.CylinderGeometry(0.03, 0.04, 1.35, 6);
    const mast = new THREE.Mesh(mastGeo, mats.darkFrame);
    mast.position.set(0.35, hh + 0.55, hz * 0.5);
    group.add(mast);

    // Side airlock hatches with hazard frames
    for (const sx of [-1, 1]) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.2, 1.05), accentMat);
      door.position.set(sx * (hw - 0.04), 0, hz * 0.35);
      const inner = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.95, 0.78), mats.armorLight);
      inner.position.set(sx * (hw - 0.04), 0, hz * 0.35);
      group.add(door, inner);
    }

    if (arch === 'cabin_gunship') {
      const bridgeGun = buildBridgeGunCupola(mats, accentMat, hh);
      group.add(bridgeGun.group);
      pdcControllers.push(bridgeGun.controller);
    }
  }
  // --- SPINES, HABS, REACTORS & TANKS ---
  else if (arch === 'spine_truss') {
    const coreTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, hz * 2 - 0.2, 12).rotateX(Math.PI / 2),
      mats.darkFrame
    );
    group.add(coreTube);
    const tankGeo = new THREE.CylinderGeometry(0.52, 0.52, hz * 1.55, 14).rotateX(Math.PI / 2);
    for (const [tx, ty] of [
      [-1.08, 0.85],
      [1.08, 0.85],
      [-1.08, -0.85],
      [1.08, -0.85],
    ] as const) {
      const t = new THREE.Mesh(tankGeo, mats.tankSilver);
      t.position.set(tx, ty, 0);
      group.add(t);
    }
    const barGeo = normalizeArmorUvs(new THREE.BoxGeometry(0.18, 0.18, hz * 2 - 0.15), 0.35);
    for (const [bx, by] of [
      [-hw + 0.15, hh - 0.15],
      [hw - 0.15, hh - 0.15],
      [-hw + 0.15, -hh + 0.15],
      [hw - 0.15, -hh + 0.15],
    ] as const) {
      const bar = new THREE.Mesh(barGeo, mats.armorLight);
      bar.position.set(bx, by, 0);
      group.add(bar);
    }
    addOctagonalRingCollar(group, -hz + 0.12, hw * 0.94, hh * 0.94, mats, accentMat);
    addOctagonalRingCollar(group, hz - 0.12, hw * 0.94, hh * 0.94, mats, accentMat);
  } else if (arch === 'power_tanks_quad') {
    const body = new THREE.Mesh(
      normalizeArmorUvs(
        new THREE.ExtrudeGeometry(makeOctagonShape(hw * 0.72, hh * 0.72, 0.42), {
          depth: hz * 2 - 0.25,
          bevelEnabled: false,
        }).translate(0, 0, -(hz - 0.125)),
        0.22
      ),
      mats.armor
    );
    group.add(body);
    const sphereGeo = new THREE.SphereGeometry(0.95, 16, 12);
    for (const [sx, sz] of [
      [-1.02, -1.18],
      [1.02, -1.18],
      [-1.02, 1.18],
      [1.02, 1.18],
    ] as const) {
      const sp = new THREE.Mesh(sphereGeo, mats.tankSilver);
      sp.position.set(sx, 0, sz);
      group.add(sp);
    }
    addOctagonalRingCollar(group, -hz + 0.12, hw * 0.94, hh * 0.94, mats, accentMat);
    addOctagonalRingCollar(group, hz - 0.12, hw * 0.94, hh * 0.94, mats, accentMat);
    addOctagonalRingCollar(group, 0, hw * 0.9, hh * 0.9, mats, accentMat);
  } else if (
    arch.startsWith('spine_') ||
    arch === 'power_reactor' ||
    arch === 'power_heavy_core' ||
    arch === 'power_capacitor'
  ) {
    const hull = new THREE.Mesh(
      normalizeArmorUvs(
        new THREE.ExtrudeGeometry(makeOctagonShape(hw, hh, 0.42), {
          depth: hz * 2 - 0.24,
          bevelEnabled: true,
          bevelThickness: 0.08,
          bevelSize: 0.06,
          bevelSegments: 1,
        }).translate(0, 0, -(hz - 0.12)),
        0.22
      ),
      mats.armor
    );
    group.add(hull);
    addOctagonalRingCollar(group, -hz + 0.12, hw * 0.96, hh * 0.96, mats, accentMat);
    addOctagonalRingCollar(group, hz - 0.12, hw * 0.96, hh * 0.96, mats, accentMat);

    if (arch === 'power_reactor' || arch === 'power_heavy_core') {
      const grateFrame = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.15, 0.22, hz * 1.05), mats.darkFrame);
      grateFrame.position.set(0, hh - 0.02, 0);
      group.add(grateFrame);
      const glowBarGeo = new THREE.BoxGeometry(hw * 0.95, 0.26, 0.14);
      for (let i = -3; i <= 3; i++) {
        const bar = new THREE.Mesh(glowBarGeo, mats.reactorGlow);
        bar.position.set(0, hh + 0.02, i * 0.28);
        group.add(bar);
      }
      const pipeGeo = new THREE.CylinderGeometry(0.11, 0.11, hz * 1.35, 8).rotateX(Math.PI / 2);
      for (const sx of [-1, 1]) {
        const pipe = new THREE.Mesh(pipeGeo, mats.tankSilver);
        pipe.position.set(sx * (hw * 0.72), hh * 0.76, 0);
        group.add(pipe);
      }
    } else if (arch === 'spine_vls') {
      const cellGeo = new THREE.BoxGeometry(0.56, 0.14, 1.35);
      for (const sx of [-1, 1]) {
        for (const sz of [-1.45, 1.45]) {
          const hatch = new THREE.Mesh(cellGeo, mats.hazardStripe);
          hatch.position.set(sx * 1.25, hh * 0.72, sz);
          hatch.rotation.z = sx * -0.68;
          group.add(hatch);
        }
      }
    } else if (arch === 'spine_railgun') {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.34, hz * 1.85), mats.weaponArmor);
      rail.position.set(0, hh + 0.05, 0);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.38, hz * 1.75), accentMat);
      stripe.position.set(0, hh + 0.06, 0);
      const railGlowMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const railGlow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, hz * 1.9), railGlowMat);
      railGlow.position.set(0, hh + 0.24, -0.15);
      railGlow.visible = false;
      group.add(rail, stripe, railGlow);
      weaponControllers.push({
        kind: 'spine_railgun',
        update: (cannonFlash01) => {
          railGlow.visible = cannonFlash01 > 0.08;
          if (railGlow.visible) {
            railGlowMat.opacity = Math.min(1, cannonFlash01 * 1.2);
          }
        },
      });
    } else if (arch === 'spine_awacs') {
      const mastBase = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.85, 0.9), mats.armorLight);
      mastBase.position.set(0, hh + 0.38, -0.35);
      const radome = new THREE.Mesh(new THREE.SphereGeometry(0.52, 14, 10), mats.tankSilver);
      radome.position.set(0, hh + 1.05, -0.35);
      const dish = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.14, 0.25), mats.armorLight);
      dish.position.set(0, hh + 0.65, -0.35);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(hw * 2.02, hh * 0.18, 0.42), accentMat);
      stripe.position.set(0, 0, -0.95);
      group.add(mastBase, radome, dish, stripe);
    } else if (arch === 'spine_cargo') {
      const band = new THREE.Mesh(new THREE.BoxGeometry(hw * 2.04, hh * 1.85, 0.65), mats.hazardStripe);
      band.position.z = 0.65;
      group.add(band);
    } else if (arch === 'spine_hab') {
      for (const sx of [-1, 1]) {
        const hatch = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.15, 1.05), accentMat);
        hatch.position.set(sx * hw, 0, 0);
        group.add(hatch);
      }
    }
  }
  // --- MAIN DRIVES ---
  else if (arch.startsWith('drive_')) {
    const body = new THREE.Mesh(
      normalizeArmorUvs(
        new THREE.ExtrudeGeometry(makeOctagonShape(hw * 0.92, hh * 0.92, 0.42), {
          depth: hz * 1.1,
          bevelEnabled: true,
          bevelThickness: 0.08,
          bevelSize: 0.06,
          bevelSegments: 1,
        }).translate(0, 0, -hz + 0.12),
        0.26
      ),
      mats.driveArmor
    );
    group.add(body);
    addOctagonalRingCollar(group, -hz + 0.12, hw * 0.94, hh * 0.94, mats, accentMat);

    // 4 diagonal thrust-baffle strakes matching M-05 blueprint
    const strakeGeo = normalizeArmorUvs(new THREE.BoxGeometry(0.24, 0.72, hz * 1.35), 0.35);
    for (const ang of [Math.PI * 0.25, Math.PI * 0.75, -Math.PI * 0.25, -Math.PI * 0.75]) {
      const fg = new THREE.Group();
      fg.rotation.z = ang;
      const fin = new THREE.Mesh(strakeGeo, mats.darkFrame);
      fin.position.set(0, hh * 0.98, -0.35);
      fg.add(fin);
      group.add(fg);
    }

    if (arch === 'drive_twin') {
      // Twin rectangular thrust bells with inner glowing plasma core and heat vanes
      for (const nx of [-0.78, 0.78]) {
        const bell = new THREE.Mesh(
          normalizeArmorUvs(new THREE.BoxGeometry(1.18, 1.78, 1.42), 0.36),
          mats.driveArmor
        );
        bell.position.set(nx, 0, hz * 0.42);
        const rim = new THREE.Mesh(new THREE.BoxGeometry(1.24, 1.84, 0.18), mats.darkFrame);
        rim.position.set(nx, 0, hz * 0.68);
        const innerWall = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.54, 0.9), mats.darkFrame);
        innerWall.position.set(nx, 0, hz * 0.46);
        const core = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.4, 0.16), mats.reactorGlow);
        core.position.set(nx, 0, hz * 0.26);
        group.add(bell, rim, innerWall, core);
        driveNozzles.push({
          pos: new THREE.Vector3(nx, 0, hz * 0.96),
          shape: 'square',
          width: 0.94,
          height: 1.48,
        });
      }
    } else {
      const bellPts = [
        new THREE.Vector2(0.65, 0),
        new THREE.Vector2(1.02, 0.48),
        new THREE.Vector2(1.32, 1.2),
        new THREE.Vector2(1.48, 1.85),
        new THREE.Vector2(1.26, 1.85),
        new THREE.Vector2(0.75, 0.48),
      ];
      const bellGeo = new THREE.LatheGeometry(bellPts, 20);
      bellGeo.rotateX(Math.PI / 2);
      const bell = new THREE.Mesh(bellGeo, mats.nozzle);
      bell.position.set(0, 0, hz - 1.82);
      const choke = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.75, 12).rotateX(Math.PI / 2), mats.reactorGlow);
      choke.position.set(0, 0, hz - 1.25);
      group.add(bell, choke);
      driveNozzles.push({
        pos: new THREE.Vector3(0, 0, hz),
        shape: 'round',
        width: 2.2,
        height: 2.2,
      });
    }
  }
  // --- AUX ENGINE & FUEL POD (M-06) ---
  else if (arch === 'aux_engine_pod') {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.75, 2.2), mats.darkFrame);
    pylon.position.set(0.54, 0, 0);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 2.2, 14).rotateX(Math.PI / 2), mats.tankSilver);
    tank.position.set(0, 0, -0.2);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.58, 14, 10), mats.armorLight);
    nose.scale.set(1, 1, 1.15);
    nose.position.set(0, 0, -1.3);
    const strapGeo = new THREE.TorusGeometry(0.6, 0.06, 8, 16);
    const strapA = new THREE.Mesh(strapGeo, mats.hazardStripe);
    strapA.position.z = -0.82;
    const strapB = new THREE.Mesh(strapGeo, mats.hazardStripe);
    strapB.position.z = 0.42;
    const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.48, 0.92, 14).rotateX(Math.PI / 2), mats.driveArmor);
    noz.position.z = 1.38;
    group.add(pylon, tank, nose, strapA, strapB, noz);
    driveNozzles.push({
      pos: new THREE.Vector3(0, 0, 1.85),
      shape: 'round',
      width: 0.88,
      height: 0.88,
    });
  }
  // --- WEAPONS ---
  else if (arch.startsWith('weapon_')) {
    const mountSock = part.sockets.find((s) => s.id === part.mountSocketId);
    const baseY = mountSock ? mountSock.localPos.y : -0.32;

    if (arch === 'weapon_pdc_twin') {
      const hex = buildHexBlastDoorPdcAssembly('twin', mats, accentMat, baseY);
      group.add(hex.group);
      pdcControllers.push(hex.controller);
    } else if (arch === 'weapon_pdc_rotary') {
      const hex = buildHexBlastDoorPdcAssembly('rotary', mats, accentMat, baseY);
      group.add(hex.group);
      pdcControllers.push(hex.controller);
    } else if (arch === 'weapon_flak_twin' || arch === 'weapon_rail_turret') {
      const hex = buildHexBlastDoorPdcAssembly('flak_twin', mats, accentMat, baseY);
      group.add(hex.group);
      pdcControllers.push(hex.controller);
    } else if (arch === 'weapon_pdc_dome') {
      const dome = buildGatlingDomeAssembly(mats, baseY);
      group.add(dome.group);
      pdcControllers.push(dome.controller);
    } else if (arch === 'weapon_missile_pod' || arch === 'weapon_vls_turret') {
      const isVls = arch === 'weapon_vls_turret';
      const base = new THREE.Mesh(
        normalizeArmorUvs(new THREE.BoxGeometry(1.16, 0.14, 1.16), 0.55),
        mats.weaponArmor
      );
      base.position.y = baseY + 0.07;
      group.add(base);

      const boxW = isVls ? 1.48 : 1.02;
      const boxH = isVls ? 1.02 : 0.86;
      const boxL = isVls ? 1.42 : 1.98;
      const box = new THREE.Mesh(
        normalizeArmorUvs(new THREE.BoxGeometry(boxW, boxH, boxL), 0.55),
        mats.weaponArmor
      );
      box.position.y = boxH * 0.32;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(boxW + 0.06, boxH + 0.06, 0.24), mats.hazardStripe);
      trim.position.set(0, boxH * 0.32, boxL * 0.34);
      const face = new THREE.Mesh(new THREE.BoxGeometry(boxW * 0.86, boxH * 0.8, 0.14), mats.darkFrame);
      face.position.set(0, boxH * 0.32, -boxL * 0.48);
      group.add(box, trim, face);

      // Recessed individual armored missile launch tube cells on front face
      const cols = isVls ? 4 : 3;
      const rows = isVls ? 3 : 2;
      const cellGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.12, 8).rotateX(Math.PI / 2);
      const capGeo = new THREE.CircleGeometry(0.072, 8);
      const capMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cx = ((c / (cols - 1)) - 0.5) * (boxW * 0.64);
          const cy = boxH * 0.32 + ((r / (rows - 1)) - 0.5) * (boxH * 0.52);
          const tube = new THREE.Mesh(cellGeo, mats.nozzle);
          tube.position.set(cx, cy, -boxL * 0.52);
          const tip = new THREE.Mesh(capGeo, capMat);
          tip.rotation.y = Math.PI;
          tip.position.set(cx, cy, -boxL * 0.585);
          group.add(tube, tip);
        }
      }

      // Launch exhaust puff cone on fire
      const puffMat = new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const puff = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.3, 8).rotateX(-Math.PI / 2), puffMat);
      puff.position.set(0, boxH * 0.32, -boxL * 0.52 - 0.72);
      puff.visible = false;
      group.add(puff);

      weaponControllers.push({
        kind: isVls ? 'vls_turret' : 'missile_pod',
        update: (_cf, rocketFlash01) => {
          puff.visible = rocketFlash01 > 0.08;
          if (puff.visible) {
            puff.scale.set(0.7 + rocketFlash01 * 0.8, 0.7 + rocketFlash01 * 0.8, 0.6 + rocketFlash01 * 1.1);
            puffMat.opacity = rocketFlash01 * 0.8;
          }
        },
      });
    }
  }
  // --- RCS & UTILITY ---
  else if (arch === 'utility_rcs_quad' || arch === 'utility_rcs_penta') {
    // Closely follows M-09 4-Nozzle RCS Pod blueprint sheet: 4-bolt baseplate, hazard lock latches, amber valve collars
    const base = new THREE.Mesh(
      normalizeArmorUvs(new THREE.BoxGeometry(0.92, 0.12, 0.92), 0.75),
      mats.weaponArmor
    );
    base.position.y = -0.18;
    const core = new THREE.Mesh(
      normalizeArmorUvs(new THREE.CylinderGeometry(0.28, 0.44, 0.36, 8), 0.9),
      mats.armor
    );
    core.rotation.y = Math.PI / 8;
    core.position.y = 0.06;
    // Hazard-amber lock latches on 4 edges matching M-09 blueprint
    const latchGeo = new THREE.BoxGeometry(0.16, 0.1, 0.08);
    for (const [lx, lz, ry] of [[0, -0.4, 0], [0, 0.4, 0], [-0.4, 0, Math.PI / 2], [0.4, 0, Math.PI / 2]] as const) {
      const latch = new THREE.Mesh(latchGeo, mats.hazard);
      latch.position.set(lx, -0.1, lz);
      latch.rotation.y = ry;
      group.add(latch);
    }
    const nozGeo = new THREE.CylinderGeometry(0.115, 0.165, 0.34, 10);
    for (const rv of part.rcsVectors) {
      const n = new THREE.Mesh(nozGeo, mats.driveArmor);
      n.position.set(rv.localPos.x, rv.localPos.y, rv.localPos.z);
      const dir = new THREE.Vector3(rv.exhaustDir.x, rv.exhaustDir.y, rv.exhaustDir.z).normalize();
      n.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      // Copper/amber armored valve collar right at the nozzle neck
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.028, 6, 12), mats.hazard);
      collar.position.copy(n.position).addScaledVector(dir, -0.09);
      collar.quaternion.copy(n.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)));
      group.add(n, collar);
      rcsNozzles.push({ pos: n.position.clone().addScaledVector(dir, 0.18), dir });
    }
    group.add(base, core);
  } else if (arch === 'utility_radiator') {
    const base = new THREE.Mesh(normalizeArmorUvs(new THREE.BoxGeometry(0.95, 0.12, 0.95), 0.5), mats.armorLight);
    base.position.y = -0.18;
    const finGeo = normalizeArmorUvs(new THREE.BoxGeometry(1.15, 0.06, 0.72), 0.4);
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(finGeo, mats.driveArmor);
      fin.position.set(0, 0.08 + i * 0.24, 0);
      fin.rotation.x = i % 2 === 0 ? 0.35 : -0.35;
      group.add(fin);
    }
    group.add(base);
  } else if (arch === 'utility_sensor') {
    const base = new THREE.Mesh(normalizeArmorUvs(new THREE.BoxGeometry(0.76, 0.12, 0.76), 0.55), mats.armorLight);
    base.position.y = -0.18;
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.36, 0.36), mats.weaponArmor);
    yoke.position.y = 0.06;
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.48), mats.darkFrame);
    pod.position.y = 0.36;
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.12, 12).rotateX(Math.PI / 2), mats.visor);
    lens.position.set(0, 0.38, -0.24);
    group.add(base, yoke, pod, lens);
  } else {
    const base = new THREE.Mesh(normalizeArmorUvs(new THREE.BoxGeometry(0.98, 0.12, 0.98), 0.5), mats.armorLight);
    base.position.y = -0.18;
    const bellows = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.56, 14), mats.darkFrame);
    bellows.position.y = 0.14;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.06, 8, 16).rotateX(Math.PI / 2), mats.hazardStripe);
    ring.position.y = 0.42;
    group.add(base, bellows, ring);
  }

  // Visual connector pads on openable square and green pylon sockets
  for (const s of part.sockets) {
    if (s.id === part.mountSocketId) continue;
    if (s.kind === 'square') {
      addSquareSocketPad(group, [s.localPos.x, s.localPos.y, s.localPos.z], [s.normal.x, s.normal.y, s.normal.z], mats);
    } else if (s.kind === 'pylon') {
      addPylonSocketCollar(group, [s.localPos.x, s.localPos.y, s.localPos.z], [s.normal.x, s.normal.y, s.normal.z], mats);
    }
  }

  return { group, driveNozzles, rcsNozzles, pdcControllers, weaponControllers };
}

/**
 * Builds a live playable CorvetteVisualRig from any custom modular ShipBlueprint!
 * Attaches round OR square Expanse Epstein drive plumes, dynamic supersonic RCS vapor cones,
 * retractable blast-door PDCs & Twin Flak, animated Gatling Dome, Gunship Bridge turret,
 * and exposes live world-space weapon aim points & muzzles for dynamic HUD reticules!
 */
export function createModularShipRig(
  blueprint: ShipBlueprint,
  textures: ProceduralTextureSet
): CorvetteVisualRig {
  const root = new THREE.Group();
  const mats = createModularMaterialPalette(textures);
  const disposables: Array<{ dispose: () => void }> = [];

  const outerPlumeGeo = createEpsteinPlumeGeometry(1.1, 0.22, 8.2, 20, 4);
  const innerPlumeGeo = createEpsteinPlumeGeometry(0.55, 0.05, 4.8, 16, 3);
  const sqOuterPlumeGeo = createSquareEpsteinPlumeGeometry(1.06, 1.56, 0.46, 0.68, 8.4, 5);
  const sqInnerPlumeGeo = createSquareEpsteinPlumeGeometry(0.66, 0.98, 0.14, 0.2, 5.2, 4);
  const outerPlumeMat = createEpsteinPlumeMaterial({
    coreColor: 0x7dd3fc,
    outerColor: 0x2563eb,
    overburnColor: 0xc4b5fd,
    baseAlpha: 0.62,
    diamondCount: 4.5,
    scrollSpeed: 16,
    edgePower: 1.25,
    isInnerCore: false,
  });
  const innerPlumeMat = createEpsteinPlumeMaterial({
    coreColor: 0xffffff,
    outerColor: 0x93c5fd,
    overburnColor: 0xffffff,
    baseAlpha: 0.96,
    diamondCount: 6.0,
    scrollSpeed: 22,
    edgePower: 0.9,
    isInnerCore: true,
  });
  const rcsGeo = createExpandingRcsConeGeometry(0.06, 0.36, 2.35, 10);
  const rcsMat = createRcsVaporPlumeMaterial({
    coreColor: 0xffffff,
    vaporColor: 0x7dd3fc,
    baseAlpha: 0.94,
  });
  disposables.push(
    outerPlumeGeo,
    innerPlumeGeo,
    sqOuterPlumeGeo,
    sqInnerPlumeGeo,
    outerPlumeMat,
    innerPlumeMat,
    rcsGeo,
    rcsMat
  );

  const drivePlumeGroups: THREE.Group[] = [];
  const rcsJets: Array<{
    mesh: THREE.Mesh;
    exhaustDir: { x: number; y: number; z: number };
    normTorque: PrecomputedRcsTorque;
  }> = [];
  const rcsSamples: Array<{ mesh: THREE.Mesh; sample: RcsNozzleSample }> = [];
  const pdcControllers: Array<{ ctrl: RetractablePdcController; instanceId: string }> = [];
  const weaponControllers: NonPdcWeaponVisualController[] = [];
  const assignedMountIds = new Set<'top' | 'bot' | 'port' | 'stbd'>();
  const mountIdByInstance = new Map<string, 'top' | 'bot' | 'port' | 'stbd'>();
  const solidMaterials: Array<{ mesh: THREE.Mesh; mat: THREE.Material }> = [];
  const navLightMatRed = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const navLightMatGreen = new THREE.MeshBasicMaterial({ color: 0x10b981 });
  const navLightMatAmber = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
  const navLightGeo = new THREE.SphereGeometry(0.11, 8, 6);
  disposables.push(navLightMatRed, navLightMatGreen, navLightMatAmber, navLightGeo);

  let maxZ = 0;
  let hasGatlingDome = false;
  let hasFlakCannon = false;
  let hasBridgeTurret = false;

  for (const mod of blueprint.modules) {
    const def = getShipPart(mod.partId);
    if (!def) continue;
    const built = buildModuleMeshGroup(def, mats);
    const modQuat = new THREE.Quaternion(mod.rotation.x, mod.rotation.y, mod.rotation.z, mod.rotation.w);
    const modPos = new THREE.Vector3(mod.position.x, mod.position.y, mod.position.z);
    built.group.position.copy(modPos);
    built.group.quaternion.copy(modQuat);
    root.add(built.group);

    if (modPos.z + def.halfExtents.z > maxZ) maxZ = modPos.z + def.halfExtents.z;

    built.group.traverse((child) => {
      if (child instanceof THREE.Mesh && child.material instanceof THREE.Material) {
        if (!(child.material instanceof THREE.MeshBasicMaterial && child.material.blending === THREE.AdditiveBlending)) {
          solidMaterials.push({ mesh: child, mat: child.material });
        }
      }
    });

    if (built.pdcControllers.length > 0) {
      const shipUp = new THREE.Vector3(0, 1, 0).applyQuaternion(modQuat);
      let candidateOrder: Array<'top' | 'bot' | 'port' | 'stbd'>;
      if (shipUp.y > 0.35) candidateOrder = ['top', 'stbd', 'port', 'bot'];
      else if (shipUp.y < -0.35) candidateOrder = ['bot', 'port', 'stbd', 'top'];
      else if (shipUp.x < -0.35) candidateOrder = ['port', 'top', 'bot', 'stbd'];
      else candidateOrder = ['stbd', 'top', 'bot', 'port'];

      for (const ctrl of built.pdcControllers) {
        if (ctrl.kind === 'gatling_dome') hasGatlingDome = true;
        if (ctrl.kind === 'flak_twin') hasFlakCannon = true;
        if (ctrl.kind === 'bridge_turret') hasBridgeTurret = true;
        const picked = candidateOrder.find((id) => !assignedMountIds.has(id)) ?? candidateOrder[0];
        assignedMountIds.add(picked);
        ctrl.mountId = picked;
        mountIdByInstance.set(mod.instanceId, picked);
        pdcControllers.push({ ctrl, instanceId: mod.instanceId });
      }
    }

    for (const wc of built.weaponControllers) {
      weaponControllers.push(wc);
    }

    // Attach round OR square Epstein drive plumes matching nozzle geometry
    for (const noz of built.driveNozzles) {
      const pg = new THREE.Group();
      pg.position.copy(noz.pos);
      const scaleFactor = def.archetype === 'aux_engine_pod' ? 0.42 : noz.shape === 'square' ? 0.96 : 0.95;
      pg.userData.baseScale = scaleFactor;
      pg.scale.setScalar(scaleFactor);
      if (noz.shape === 'square') {
        pg.add(new THREE.Mesh(sqOuterPlumeGeo, outerPlumeMat));
        pg.add(new THREE.Mesh(sqInnerPlumeGeo, innerPlumeMat));
      } else {
        pg.add(new THREE.Mesh(outerPlumeGeo, outerPlumeMat));
        pg.add(new THREE.Mesh(innerPlumeGeo, innerPlumeMat));
      }
      pg.visible = false;
      built.group.add(pg);
      drivePlumeGroups.push(pg);
    }

    // Attach supersonic RCS vapor cones to nozzles with exact ship-local position & exhaust direction
    for (const rn of built.rcsNozzles) {
      const m = new THREE.Mesh(rcsGeo, rcsMat);
      m.position.copy(rn.pos);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), rn.dir);
      m.visible = false;
      built.group.add(m);
      const shipPos = rn.pos.clone().applyQuaternion(modQuat).add(modPos);
      const shipDir = rn.dir.clone().applyQuaternion(modQuat).normalize();
      rcsSamples.push({
        mesh: m,
        sample: {
          pos: { x: shipPos.x, y: shipPos.y, z: shipPos.z },
          exhaustDir: { x: shipDir.x, y: shipDir.y, z: shipDir.z },
        },
      });
    }
  }

  // Hero navigation running lights anchored flush to root hull & Epstein drive point light
  const rootMod = blueprint.modules.find((m) => m.parentInstanceId === null) ?? blueprint.modules[0];
  const rootDef = rootMod ? getShipPart(rootMod.partId) : undefined;
  const rx = rootDef ? rootDef.halfExtents.x - 0.03 : 1.7;
  const ry = rootDef ? rootDef.halfExtents.y - 0.05 : 1.5;
  const rz = rootMod ? rootMod.position.z : -4.2;

  const portLight = new THREE.Mesh(navLightGeo, navLightMatRed);
  portLight.scale.setScalar(0.72);
  portLight.position.set(-rx, 0.25, rz + 0.55);
  const stbdLight = new THREE.Mesh(navLightGeo, navLightMatGreen);
  stbdLight.scale.setScalar(0.72);
  stbdLight.position.set(rx, 0.25, rz + 0.55);
  const bowLight = new THREE.Mesh(navLightGeo, navLightMatAmber);
  bowLight.scale.setScalar(0.65);
  bowLight.position.set(0, ry * 0.72, rz - (rootDef ? rootDef.halfExtents.z * 0.58 : 1.2));
  root.add(portLight, stbdLight, bowLight);

  const driveGlowLight = new THREE.PointLight(0x7dd3fc, 0, 28, 1.8);
  driveGlowLight.position.set(0, 0, maxZ + 2.2);
  root.add(driveGlowLight);

  // X-ray Center of Mass marker
  const comMarker = new THREE.Group();
  const comCoreGeo = new THREE.OctahedronGeometry(0.42, 0);
  const comCoreMat = new THREE.MeshBasicMaterial({ color: 0x10b981, wireframe: true, depthTest: false });
  const comCore = new THREE.Mesh(comCoreGeo, comCoreMat);
  comCore.renderOrder = 10;
  comMarker.add(comCore);
  comMarker.visible = false;
  root.add(comMarker);
  disposables.push(comCoreGeo, comCoreMat);

  // Precompute normalized torque vectors around ship CoM (zero GC in frame loop)
  const bpStats = evaluateShipBlueprint(blueprint);
  const precomputedTorques = computeRcsNozzleTorques(
    rcsSamples.map((s) => s.sample),
    bpStats.centerOfMass
  );
  for (let i = 0; i < rcsSamples.length; i++) {
    rcsJets.push({
      mesh: rcsSamples[i].mesh,
      exhaustDir: rcsSamples[i].sample.exhaustDir,
      normTorque: precomputedTorques[i],
    });
  }

  // Build live dynamic weapon aim states array (1:1 with mounted weapons on this blueprint!)
  const weaponHardpoints: ShipWeaponHardpoint[] = extractShipWeaponHardpoints(blueprint);
  const weaponAimStates: LiveWeaponAimState[] = weaponHardpoints.map((hp) => ({
    id: hp.id,
    code: hp.code,
    label: hp.label,
    style: hp.reticleStyle,
    aimable: hp.aimable,
    aimWorldX: 0,
    aimWorldY: 0,
    aimWorldZ: 0,
    muzzleWorldX: 0,
    muzzleWorldY: 0,
    muzzleWorldZ: 0,
    active: true,
    firing: false,
    status: 'ready',
  }));

  const _tmpQuat = new THREE.Quaternion();
  const _tmpVec = new THREE.Vector3();
  const _tmpMuzzle = new THREE.Vector3();

  let xray = false;
  let lastOverburnTint = false;
  const setXrayMode = (enabled: boolean) => {
    if (xray === enabled) return;
    xray = enabled;
    comMarker.visible = enabled;
    for (const item of solidMaterials) {
      item.mesh.material = enabled ? mats.xrayHull : item.mat;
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
    outerPlumeMat.uniforms.uTime.value = elapsedSec;
    innerPlumeMat.uniforms.uTime.value = elapsedSec;
    rcsMat.uniforms.uTime.value = elapsedSec;

    const tv = state.thrusterVisuals;
    const m = tv.mainDriveIntensity;
    const active = m > 0.04;
    const overburnFrac = Math.max(0, Math.min(1, (m - 1.0) / 0.5));
    const pulseHz = active ? Math.min(200, 10 + Math.min(1.5, m) * 126) : 0;
    const pulsePhase = elapsedSec * (pulseHz * 0.42);
    const flicker = 0.91 + 0.09 * Math.sin(pulsePhase * Math.PI * 2) + 0.05 * Math.sin(elapsedSec * 48);

    outerPlumeMat.uniforms.uOverburn.value = overburnFrac;
    innerPlumeMat.uniforms.uOverburn.value = overburnFrac;
    outerPlumeMat.uniforms.uAlpha.value = Math.min(0.84, 0.44 + m * 0.28);
    innerPlumeMat.uniforms.uAlpha.value = Math.min(1.0, 0.82 + m * 0.2);

    for (let i = 0; i < drivePlumeGroups.length; i++) {
      const pg = drivePlumeGroups[i];
      pg.visible = active;
      if (active) {
        const baseScale = typeof pg.userData.baseScale === 'number' ? pg.userData.baseScale : 0.95;
        const lenScale = (0.68 + m * 1.05 + overburnFrac * 0.35) * flicker * baseScale;
        pg.scale.set(baseScale, baseScale, lenScale);
      }
    }

    if (active) {
      driveGlowLight.intensity = (2.2 + m * 4.0 + overburnFrac * 2.8) * flicker;
      const isOverburn = m > 1.1;
      if (isOverburn !== lastOverburnTint) {
        lastOverburnTint = isOverburn;
        driveGlowLight.color.setHex(isOverburn ? 0xe0e7ff : 0x7dd3fc);
      }
    } else {
      driveGlowLight.intensity = 0;
    }

    bowLight.visible = Math.sin(elapsedSec * 5.2) > -0.2;

    for (let i = 0; i < rcsJets.length; i++) {
      const jet = rcsJets[i];
      const mag = computeRcsNozzleIntensity(jet.exhaustDir, jet.normTorque, tv);
      const fire = mag > 0;
      jet.mesh.visible = fire;
      if (fire) {
        jet.mesh.scale.set(0.8 + mag * 0.35, 0.6 + mag * 0.75, 0.8 + mag * 0.35);
      }
    }

    // Animate all retractable PDCs, Gatling Domes, Twin Flak Cannons, and Gunship Bridge Cupola
    const pdcs = state.level2.pdcs;
    for (let i = 0; i < pdcControllers.length; i++) {
      const { ctrl } = pdcControllers[i];
      const st = pdcs.find((p) => p.id === ctrl.mountId) ?? pdcs[0];
      if (!st) continue;
      const isFixedDome = ctrl.kind === 'gatling_dome' || ctrl.kind === 'bridge_turret';
      const deployVal = isFixedDome ? Math.max(0.95, st.deployProgress01) : st.deployProgress01;
      ctrl.update(
        deployVal,
        st.yawRad,
        st.pitchRad,
        st.barrelSpinAngleRad,
        st.muzzleFlashTimerSec > 0,
        elapsedSec
      );
    }

    // Animate non-PDC weapons (bow cannon recoil, missile/VLS launch puffs, spine railgun flash)
    const cannonFlash01 = Math.min(1, state.turret.cannonFlashTimerSec / 0.11);
    const rocketFlash01 = Math.min(1, state.turret.rocketFlashTimerSec / 0.18);
    for (let i = 0; i < weaponControllers.length; i++) {
      weaponControllers[i].update(cannonFlash01, rocketFlash01, elapsedSec);
    }

    // Update live world-space weapon aim points & muzzle positions for dynamic HUD reticules (zero GC)
    _tmpQuat.copy(root.quaternion);
    const origX = state.floatingOrigin.originOffset.x;
    const origY = state.floatingOrigin.originOffset.y;
    const origZ = state.floatingOrigin.originOffset.z;
    for (let i = 0; i < weaponHardpoints.length; i++) {
      const hp = weaponHardpoints[i];
      const out = weaponAimStates[i];
      const mOff = hp.localMuzzleOffsets[0] ?? hp.localMountPos;
      _tmpMuzzle.set(mOff.x, mOff.y, mOff.z).applyQuaternion(_tmpQuat).add(root.position);
      out.muzzleWorldX = _tmpMuzzle.x;
      out.muzzleWorldY = _tmpMuzzle.y;
      out.muzzleWorldZ = _tmpMuzzle.z;

      if (hp.aimable) {
        const mappedMount = mountIdByInstance.get(hp.instanceId);
        const pdcSt =
          (mappedMount ? pdcs.find((p) => p.id === mappedMount) : undefined) ??
          pdcs[i % pdcs.length];
        if (pdcSt && (pdcSt.deployProgress01 >= 0.2 || hp.weaponKind === 'gatling_dome' || hp.weaponKind === 'bridge_turret' || hp.weaponKind === 'vls_turret')) {
          out.active = true;
          out.aimWorldX = pdcSt.aimPointWorld.x - origX;
          out.aimWorldY = pdcSt.aimPointWorld.y - origY;
          out.aimWorldZ = pdcSt.aimPointWorld.z - origZ;
          out.firing = pdcSt.status === 'firing';
          out.status =
            pdcSt.status === 'reloading'
              ? 'reloading'
              : pdcSt.status === 'firing'
              ? 'firing'
              : pdcSt.targetKind !== 'none'
              ? 'tracking'
              : 'ready';
        } else {
          out.active = false;
          out.status = 'stowed';
        }
      } else {
        // Fixed boresight weapon (bow cannons, torpedo tubes, fixed missile pods, spine railgun)
        _tmpVec.set(hp.localDir.x, hp.localDir.y, hp.localDir.z).applyQuaternion(_tmpQuat);
        out.active = true;
        out.aimWorldX = _tmpMuzzle.x + _tmpVec.x * 320;
        out.aimWorldY = _tmpMuzzle.y + _tmpVec.y * 320;
        out.aimWorldZ = _tmpMuzzle.z + _tmpVec.z * 320;
        out.firing =
          hp.weaponKind === 'bow_cannon' || hp.weaponKind === 'spine_railgun'
            ? cannonFlash01 > 0.1
            : rocketFlash01 > 0.1;
        out.status = out.firing ? 'firing' : 'ready';
      }
    }

    if (xray) {
      const com = state.massProps.centerOfMassLocal;
      comMarker.position.set(com.x, com.y, com.z);
      comMarker.rotation.y = elapsedSec * 1.4;
    }
  };

  return {
    root,
    setXrayMode,
    updateVisuals,
    weaponAimStates,
    hasGatlingDome,
    hasFlakCannon,
    hasBridgeTurret,
    dispose: () => {
      const uniqueGeos = new Set<THREE.BufferGeometry>();
      const uniqueExtraMats = new Set<THREE.Material>();
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          if (
            obj.geometry !== outerPlumeGeo &&
            obj.geometry !== innerPlumeGeo &&
            obj.geometry !== sqOuterPlumeGeo &&
            obj.geometry !== sqInnerPlumeGeo &&
            obj.geometry !== rcsGeo
          ) {
            uniqueGeos.add(obj.geometry);
          }
          if (
            obj.material instanceof THREE.MeshBasicMaterial &&
            obj.material.blending === THREE.AdditiveBlending
          ) {
            uniqueExtraMats.add(obj.material);
          }
        }
      });
      uniqueGeos.forEach((g) => g.dispose());
      uniqueExtraMats.forEach((mat) => mat.dispose());
      for (const d of disposables) d.dispose();
      mats.dispose();
    },
  };
}
