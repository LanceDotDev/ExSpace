import * as THREE from 'three';
import type { ActiveThrusterVisuals, FlightSimulationState } from '../sim/flightController';
import type { ProceduralTextureSet } from './proceduralTextures';

export interface CorvetteVisualRig {
  root: THREE.Group;
  setXrayMode: (enabled: boolean) => void;
  updateVisuals: (state: FlightSimulationState, elapsedSec: number) => void;
  dispose: () => void;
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

/**
 * Builds the Level 1 MCRN-Class Light Corvette as a composite 10+ part THREE.Group:
 *  - Outer Armor Hull + Strakes + Radiator Wings + Canopy + PDC Turret + Main Drive Bell
 *  - Internal Hitbox / Cutaway Modules (Nose Pilot Seat, Reactor, Propellant Tanks, CoM Marker)
 *  - Dynamic Main Drive Plume + 6-Axis RCS Jet Cones
 */
export function createCorvetteRig(textures: ProceduralTextureSet): CorvetteVisualRig {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // Materials
  const armorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.hullAlbedo,
    bumpMap: textures.hullBump,
    bumpScale: 0.035,
    roughness: 0.62,
    metalness: 0.45,
  });
  const darkFrameMat = new THREE.MeshStandardMaterial({
    color: 0x1e2633,
    roughness: 0.35,
    metalness: 0.72,
  });
  const trimAccentMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.42,
    metalness: 0.25,
  });
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.1,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0.85,
  });
  const nozzleMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.22,
    metalness: 0.9,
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
    trimAccentMat,
    canopyMat,
    nozzleMat,
    xrayHullMat,
    edgeWireMat
  );

  // Track outer shell meshes so X-ray mode swaps them seamlessly
  const outerShellEntries: Array<{ mesh: THREE.Mesh; solidMat: THREE.Material }> = [];
  const wireframeOverlays: THREE.LineSegments[] = [];

  const registerOuterPart = (mesh: THREE.Mesh, solidMat: THREE.Material, addWireframe = true) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    outerShellEntries.push({ mesh, solidMat });
    if (addWireframe) {
      const edges = new THREE.EdgesGeometry(mesh.geometry, 22);
      const wire = new THREE.LineSegments(edges, edgeWireMat);
      wire.visible = false;
      mesh.add(wire);
      wireframeOverlays.push(wire);
      disposables.push(edges);
    }
  };

  // --- 1. PRIMARY SILHOUETTE: Extruded Octagonal Armored Spine ---
  const spineShape = new THREE.Shape();
  spineShape.moveTo(-1.15, -1.35);
  spineShape.lineTo(1.15, -1.35);
  spineShape.lineTo(1.85, -0.55);
  spineShape.lineTo(1.85, 0.75);
  spineShape.lineTo(1.05, 1.45);
  spineShape.lineTo(-1.05, 1.45);
  spineShape.lineTo(-1.85, 0.75);
  spineShape.lineTo(-1.85, -0.55);
  spineShape.closePath();

  const spineGeo = new THREE.ExtrudeGeometry(spineShape, {
    depth: 10.4,
    bevelEnabled: true,
    bevelThickness: 0.28,
    bevelSize: 0.22,
    bevelSegments: 2,
  });
  spineGeo.translate(0, 0, -4.6); // spans roughly z = -4.6 to +5.8
  disposables.push(spineGeo);
  const spineMesh = new THREE.Mesh(spineGeo, armorMat);
  registerOuterPart(spineMesh, armorMat);
  root.add(spineMesh);

  // --- 2. FORWARD NOSE CONE / CIC BOW ---
  const noseGeo = new THREE.CylinderGeometry(0.72, 1.82, 4.2, 8);
  noseGeo.rotateX(Math.PI / 2);
  noseGeo.rotateZ(Math.PI / 8);
  disposables.push(noseGeo);
  const noseMesh = new THREE.Mesh(noseGeo, armorMat);
  noseMesh.position.set(0, 0.05, -6.7);
  registerOuterPart(noseMesh, armorMat);
  root.add(noseMesh);

  // Nose Canopy Glass
  const canopyGeo = new THREE.BoxGeometry(1.18, 0.62, 1.85);
  disposables.push(canopyGeo);
  const canopyMesh = new THREE.Mesh(canopyGeo, canopyMat);
  canopyMesh.position.set(0, 0.78, -6.4);
  canopyMesh.rotation.x = 0.22;
  registerOuterPart(canopyMesh, canopyMat, false);
  root.add(canopyMesh);

  // --- 3. SECONDARY SILHOUETTE: Aft Engine Cowling & Side Armor Strakes ---
  const strakeGeo = new THREE.BoxGeometry(0.55, 1.2, 8.8);
  disposables.push(strakeGeo);
  const portStrake = new THREE.Mesh(strakeGeo, darkFrameMat);
  portStrake.position.set(-2.05, 0.05, 0.6);
  registerOuterPart(portStrake, darkFrameMat);
  root.add(portStrake);

  const stbdStrake = new THREE.Mesh(strakeGeo, darkFrameMat);
  stbdStrake.position.set(2.05, 0.05, 0.6);
  registerOuterPart(stbdStrake, darkFrameMat);
  root.add(stbdStrake);

  // Dorsal & Ventral Radiator / Stabilizer Fins
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(3.4, 0);
  finShape.lineTo(4.2, 1.45);
  finShape.lineTo(1.2, 1.45);
  finShape.closePath();

  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 1,
  });
  finGeo.center();
  disposables.push(finGeo);

  const portWing = new THREE.Mesh(finGeo, trimAccentMat);
  portWing.rotation.x = Math.PI / 2;
  portWing.rotation.z = Math.PI / 2;
  portWing.position.set(-2.65, 0.1, 3.3);
  registerOuterPart(portWing, trimAccentMat, false);
  root.add(portWing);

  const stbdWing = new THREE.Mesh(finGeo, trimAccentMat);
  stbdWing.rotation.x = Math.PI / 2;
  stbdWing.rotation.z = -Math.PI / 2;
  stbdWing.position.set(2.65, 0.1, 3.3);
  registerOuterPart(stbdWing, trimAccentMat, false);
  root.add(stbdWing);

  // --- 4. DORSAL 40mm PDC TURRET (Articulated Yaw + Pitch + Muzzle Flash) ---
  const turretYawGroup = new THREE.Group();
  turretYawGroup.position.set(0, 1.62, -2.4);
  const turretPitchGroup = new THREE.Group();
  turretPitchGroup.position.set(0, 0.22, 0);

  const turretBaseGeo = new THREE.CylinderGeometry(0.55, 0.72, 0.42, 8);
  const turretHousingGeo = new THREE.BoxGeometry(0.78, 0.36, 0.82);
  const barrelGeo = new THREE.CylinderGeometry(0.06, 0.075, 1.65, 8);
  barrelGeo.rotateX(Math.PI / 2);
  const muzzleFlashGeo = new THREE.ConeGeometry(0.22, 0.95, 8);
  muzzleFlashGeo.rotateX(-Math.PI / 2);
  const muzzleFlashMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(turretBaseGeo, turretHousingGeo, barrelGeo, muzzleFlashGeo, muzzleFlashMat);

  const turretBase = new THREE.Mesh(turretBaseGeo, darkFrameMat);
  const turretHousing = new THREE.Mesh(turretHousingGeo, armorMat);
  const barrelLeft = new THREE.Mesh(barrelGeo, nozzleMat);
  barrelLeft.position.set(-0.2, 0.04, -0.82);
  const barrelRight = new THREE.Mesh(barrelGeo, nozzleMat);
  barrelRight.position.set(0.2, 0.04, -0.82);

  const muzzleFlashGroup = new THREE.Group();
  const flashLeft = new THREE.Mesh(muzzleFlashGeo, muzzleFlashMat);
  flashLeft.position.set(-0.2, 0.04, -1.95);
  const flashRight = new THREE.Mesh(muzzleFlashGeo, muzzleFlashMat);
  flashRight.position.set(0.2, 0.04, -1.95);
  muzzleFlashGroup.add(flashLeft, flashRight);
  muzzleFlashGroup.visible = false;

  turretPitchGroup.add(turretHousing, barrelLeft, barrelRight, muzzleFlashGroup);
  turretYawGroup.add(turretBase, turretPitchGroup);
  root.add(turretYawGroup);

  // --- 5. MAIN DRIVE MAGNETIC BELL (LatheGeometry) ---
  const bellPoints = [
    new THREE.Vector2(0.55, 0),
    new THREE.Vector2(0.85, 0.45),
    new THREE.Vector2(1.25, 1.25),
    new THREE.Vector2(1.38, 1.85),
    new THREE.Vector2(1.24, 1.85),
    new THREE.Vector2(0.72, 0.45),
  ];
  const bellGeo = new THREE.LatheGeometry(bellPoints, 24);
  bellGeo.rotateX(Math.PI / 2);
  disposables.push(bellGeo);
  const mainBellMesh = new THREE.Mesh(bellGeo, nozzleMat);
  mainBellMesh.position.set(0, 0, 5.95);
  root.add(mainBellMesh);

  // --- 6. MAIN FUSION EXHAUST PLUME (Feathered axial gradient shader) ---
  const plumeGroup = new THREE.Group();
  plumeGroup.position.set(0, 0, 7.65);
  const outerPlumeGeo = new THREE.ConeGeometry(0.86, 6.4, 24, 1, true);
  outerPlumeGeo.rotateX(Math.PI / 2);
  outerPlumeGeo.translate(0, 0, 3.2);

  const innerCoreGeo = new THREE.ConeGeometry(0.42, 3.6, 20, 1, true);
  innerCoreGeo.rotateX(Math.PI / 2);
  innerCoreGeo.translate(0, 0, 1.8);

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
          // vUv.y = 1 at cone tip (nozzle exit), 0 at far tail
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

  // --- 7. RCS THRUSTER QUADS & PLASMA JETS ---
  const rcsPodGeo = new THREE.BoxGeometry(0.45, 0.35, 0.65);
  const rcsConeGeo = new THREE.ConeGeometry(0.19, 1.25, 10, 1, true);
  rcsConeGeo.translate(0, 0.62, 0);
  const rcsJetMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  disposables.push(rcsPodGeo, rcsConeGeo, rcsJetMat);

  const rcsPodCoords: Array<[number, number, number]> = [
    [-2.1, 0.85, -4.2],
    [2.1, 0.85, -4.2],
    [-2.1, -0.85, 4.4],
    [2.1, -0.85, 4.4],
  ];
  for (const [px, py, pz] of rcsPodCoords) {
    const pod = new THREE.Mesh(rcsPodGeo, darkFrameMat);
    pod.position.set(px, py, pz);
    root.add(pod);
  }

  const createJet = (pos: [number, number, number], rotEuler: [number, number, number]) => {
    const m = new THREE.Mesh(rcsConeGeo, rcsJetMat);
    m.position.set(...pos);
    m.rotation.set(...rotEuler);
    m.visible = false;
    root.add(m);
    return m;
  };

  const rcsJets = {
    forward: [
      createJet([-2.1, 0.85, -4.55], [-Math.PI / 2, 0, 0]),
      createJet([2.1, 0.85, -4.55], [-Math.PI / 2, 0, 0]),
    ],
    aft: [
      createJet([-2.1, -0.85, 4.75], [Math.PI / 2, 0, 0]),
      createJet([2.1, -0.85, 4.75], [Math.PI / 2, 0, 0]),
    ],
    left: [
      createJet([-2.32, 0.85, -4.2], [0, 0, Math.PI / 2]),
      createJet([-2.32, -0.85, 4.4], [0, 0, Math.PI / 2]),
    ],
    right: [
      createJet([2.32, 0.85, -4.2], [0, 0, -Math.PI / 2]),
      createJet([2.32, -0.85, 4.4], [0, 0, -Math.PI / 2]),
    ],
    up: [
      createJet([-2.1, 1.05, -4.2], [0, 0, 0]),
      createJet([2.1, 1.05, -4.2], [0, 0, 0]),
    ],
    down: [
      createJet([-2.1, -1.05, 4.4], [Math.PI, 0, 0]),
      createJet([2.1, -1.05, 4.4], [Math.PI, 0, 0]),
    ],
  };

  // --- 8. INTERNAL SUBSYSTEMS (Revealed in X-Ray Cutaway Mode) ---
  const internalGroup = new THREE.Group();
  internalGroup.visible = false;
  root.add(internalGroup);

  // Nose Pilot Seat (r = 0, 0.35, -6.8)
  const seatGeo = new THREE.BoxGeometry(0.85, 0.95, 1.05);
  const seatMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.7,
    roughness: 0.3,
    metalness: 0.2,
  });
  disposables.push(seatGeo, seatMat);
  const pilotSeatMesh = new THREE.Mesh(seatGeo, seatMat);
  pilotSeatMesh.position.set(0, 0.35, -6.8);
  internalGroup.add(pilotSeatMesh);

  // Magnetic Fusion Reactor Core (0, -0.1, 0.4)
  const reactorTorusGeo = new THREE.TorusGeometry(0.95, 0.28, 12, 28);
  const reactorCoreGeo = new THREE.SphereGeometry(0.55, 16, 16);
  const reactorMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.85,
    roughness: 0.25,
    metalness: 0.5,
  });
  disposables.push(reactorTorusGeo, reactorCoreGeo, reactorMat);
  const reactorTorus = new THREE.Mesh(reactorTorusGeo, reactorMat);
  reactorTorus.position.set(0, -0.1, 0.4);
  const reactorSphere = new THREE.Mesh(reactorCoreGeo, reactorMat);
  reactorSphere.position.set(0, -0.1, 0.4);
  internalGroup.add(reactorTorus, reactorSphere);

  // Aft Reaction Mass Propellant Tanks (0, 0, 2.8) — scales with remaining propellant m(t)!
  const tankShellGeo = new THREE.CylinderGeometry(0.52, 0.52, 3.6, 16);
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
    cage.position.set(xOffset, 0, 2.8);
    const fluid = new THREE.Mesh(tankShellGeo, tankFluidMat);
    fluid.scale.set(0.84, 0.84, 0.94);
    fluid.position.set(xOffset, 0, 2.8);
    internalGroup.add(cage, fluid);
    tankFluidMeshes.push(fluid);
  }

  // Live Center of Mass (CoM) Reticle (high-visibility outer ring + crossbars)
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
    const active = intensity > 0.06;
    for (const j of jets) {
      j.visible = active;
      if (active) {
        const s = (0.55 + intensity * 0.85) * flicker;
        j.scale.set(0.85 + intensity * 0.35, s, 0.85 + intensity * 0.35);
      }
    }
  };

  const updateVisuals = (state: FlightSimulationState, elapsedSec: number) => {
    // Sync orientation quaternion
    root.quaternion.set(
      state.orientation.x,
      state.orientation.y,
      state.orientation.z,
      state.orientation.w
    );

    const tv: ActiveThrusterVisuals = state.thrusterVisuals;
    const flicker = 0.92 + 0.16 * Math.sin(elapsedSec * 42);

    // Main Drive Plume
    if (tv.mainDriveIntensity > 0.04) {
      plumeGroup.visible = true;
      const lenScale = (0.45 + tv.mainDriveIntensity * 0.78) * flicker;
      const radScale = 0.78 + tv.mainDriveIntensity * 0.25;
      plumeGroup.scale.set(radScale, radScale, lenScale);
      outerPlumeMat.uniforms.uAlpha.value = Math.min(0.75, 0.35 + tv.mainDriveIntensity * 0.3);
      outerPlumeMat.uniforms.uColor.value.setHex(
        tv.mainDriveIntensity > 1.1 ? 0x93c5fd : 0x38bdf8
      );
    } else {
      plumeGroup.visible = false;
    }

    // RCS jets
    const angBoost = tv.rcsAngularIntensity * 0.45;
    applyJetGroup(rcsJets.forward, tv.rcsForward + angBoost * 0.5, flicker);
    applyJetGroup(rcsJets.aft, tv.rcsAft + angBoost * 0.5, flicker);
    applyJetGroup(rcsJets.left, tv.rcsLeft + angBoost * 0.4, flicker);
    applyJetGroup(rcsJets.right, tv.rcsRight + angBoost * 0.4, flicker);
    applyJetGroup(rcsJets.up, tv.rcsUp + angBoost * 0.4, flicker);
    applyJetGroup(rcsJets.down, tv.rcsDown + angBoost * 0.4, flicker);

    // Articulated Dorsal 40mm PDC Turret tracking + muzzle flash
    turretYawGroup.rotation.y = state.turret.yawRad;
    turretPitchGroup.rotation.x = state.turret.pitchRad;
    if (state.turret.muzzleFlashTimerSec > 0) {
      muzzleFlashGroup.visible = true;
      const flashScale = 0.85 + 0.35 * Math.sin(elapsedSec * 90);
      muzzleFlashGroup.scale.set(1, 1, flashScale);
    } else {
      muzzleFlashGroup.visible = false;
    }

    // Internal X-Ray Module updates
    if (isXray) {
      const propRatio =
        state.propellantKg / Math.max(1, state.config.propellantTank.maxPropellantKg);
      for (const fluid of tankFluidMeshes) {
        fluid.scale.set(0.84, 0.84, Math.max(0.05, propRatio * 0.94));
      }

      const com = state.massProps.centerOfMassLocal;
      comGroup.position.set(com.x, com.y, com.z);
      comGroup.rotation.y = elapsedSec * 1.4;

      // Pilot seat color reflects real-time G-strain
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
