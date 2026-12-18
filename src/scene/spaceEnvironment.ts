import * as THREE from 'three';
import type { FlightSimulationState } from '../sim/flightController';

export interface SpaceEnvironmentRig {
  update: (state: FlightSimulationState, cameraPos: THREE.Vector3, elapsedSec: number) => void;
  dispose: () => void;
}

/**
 * Builds the orbital flight sandbox environment:
 *  - Infinite sky starfield (anchored to camera position so parallax stays at infinity)
 *  - Distant planetary limb + orbital sun for spatial reference
 *  - Instanced orbital navigation buoys / asteroid debris shifted by FloatingOrigin
 *  - 6 Orbital Waypoint Gates shifted by FloatingOrigin
 */
export function createSpaceEnvironment(scene: THREE.Scene): SpaceEnvironmentRig {
  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Multi-color Starfield
  const starCount = 1600;
  const starGeo = new THREE.BufferGeometry();
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);

  // Deterministic pseudo-random stars
  let seed = 4219;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const cWarm = new THREE.Color('#fde68a');
  const cCool = new THREE.Color('#bae6fd');
  const cWhite = new THREE.Color('#f8fafc');

  for (let i = 0; i < starCount; i++) {
    const u = rand() * 2 - 1;
    const theta = rand() * Math.PI * 2;
    const r = 1800 + rand() * 800;
    const s = Math.sqrt(1 - u * u);
    starPos[i * 3] = r * s * Math.cos(theta);
    starPos[i * 3 + 1] = r * u;
    starPos[i * 3 + 2] = r * s * Math.sin(theta);

    const tint = rand();
    const chosen = tint < 0.25 ? cWarm : tint < 0.65 ? cCool : cWhite;
    const b = 0.55 + rand() * 0.45;
    starCol[i * 3] = chosen.r * b;
    starCol[i * 3 + 1] = chosen.g * b;
    starCol[i * 3 + 2] = chosen.b * b;
  }

  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
  const starMat = new THREE.PointsMaterial({
    size: 3.2,
    sizeAttenuation: true,
    vertexColors: true,
    fog: false,
  });
  disposables.push(starGeo, starMat);
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  scene.add(stars);

  // 2. Massive Orbital Planetary Limb below the flight corridor (curved horizon vista)
  const planetGroup = new THREE.Group();
  const planetGeo = new THREE.SphereGeometry(2800, 48, 32);
  const planetMat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: new THREE.Vector3(0.75, 0.52, 0.4).normalize() },
      uSurfaceDark: { value: new THREE.Color(0x0b1322) },
      uSurfaceLit: { value: new THREE.Color(0x3b4d6b) },
      uAtmoColor: { value: new THREE.Color(0x38bdf8) },
    },
    vertexShader: `
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uSurfaceDark;
      uniform vec3 uSurfaceLit;
      uniform vec3 uAtmoColor;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;
      void main() {
        vec3 n = normalize(vNormalWorld);
        vec3 v = normalize(cameraPosition - vWorldPos);
        float ndotl = smoothstep(-0.18, 0.72, dot(n, uSunDir));
        float band = 0.5 + 0.5 * sin(vLocalPos.y * 0.012 + sin(vLocalPos.x * 0.004) * 2.0);
        vec3 base = mix(uSurfaceDark, uSurfaceLit * (0.86 + 0.22 * band), ndotl);
        float rim = pow(1.0 - max(0.0, dot(v, n)), 3.2);
        vec3 col = base + uAtmoColor * rim * (0.18 + 0.55 * ndotl);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    fog: false,
  });
  const atmoRimGeo = new THREE.SphereGeometry(2855, 48, 32);
  const atmoRimMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.09,
    side: THREE.BackSide,
    fog: false,
  });
  disposables.push(planetGeo, planetMat, atmoRimGeo, atmoRimMat);
  const planetMesh = new THREE.Mesh(planetGeo, planetMat);
  const atmoMesh = new THREE.Mesh(atmoRimGeo, atmoRimMat);
  planetGroup.add(planetMesh, atmoMesh);
  planetGroup.position.set(-1400, -3280, -2400);
  scene.add(planetGroup);

  // 3. Instanced Orbital Debris / Navigation Buoys (80 objects around the flight corridor)
  const buoyCount = 80;
  const buoyGeo = new THREE.OctahedronGeometry(2.2, 0);
  const buoyMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.72,
    metalness: 0.35,
  });
  disposables.push(buoyGeo, buoyMat);
  const buoyInstanced = new THREE.InstancedMesh(buoyGeo, buoyMat, buoyCount);
  buoyInstanced.frustumCulled = false;

  const buoyBaseCoords: Array<{ x: number; y: number; z: number; scale: number; rot: number }> = [];
  const dummy = new THREE.Object3D();
  for (let i = 0; i < buoyCount; i++) {
    const z = 120 - rand() * 3800;
    const angle = rand() * Math.PI * 2;
    const dist = 55 + rand() * 240;
    const x = Math.cos(angle) * dist;
    const y = Math.sin(angle) * dist * 0.65;
    const scale = 0.65 + rand() * 1.9;
    buoyBaseCoords.push({ x, y, z, scale, rot: rand() * Math.PI });

    buoyInstanced.setColorAt(
      i,
      new THREE.Color().setHSL(0.58, 0.12, 0.32 + rand() * 0.2)
    );
  }
  if (buoyInstanced.instanceColor) buoyInstanced.instanceColor.needsUpdate = true;
  scene.add(buoyInstanced);

  // 4. 6 Orbital Waypoint Gates
  const gateGroup = new THREE.Group();
  const gateFrameGeo = new THREE.TorusGeometry(28, 0.95, 8, 8);
  const gateInnerRingGeo = new THREE.TorusGeometry(24.5, 0.32, 8, 24);
  const gateFrameMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.45,
    metalness: 0.7,
  });
  disposables.push(gateFrameGeo, gateInnerRingGeo, gateFrameMat);

  const gateEntries: Array<{
    group: THREE.Group;
    ringMat: THREE.MeshBasicMaterial;
  }> = [];

  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group();
    const frame = new THREE.Mesh(gateFrameGeo, gateFrameMat);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.65,
    });
    disposables.push(ringMat);
    const inner = new THREE.Mesh(gateInnerRingGeo, ringMat);
    g.add(frame, inner);
    gateGroup.add(g);
    gateEntries.push({ group: g, ringMat });
  }
  scene.add(gateGroup);

  const update = (state: FlightSimulationState, cameraPos: THREE.Vector3, elapsedSec: number) => {
    const origin = state.floatingOrigin.originOffset;

    // Anchor starfield & planetary horizon to camera infinity
    stars.position.copy(cameraPos);
    planetGroup.position.set(
      cameraPos.x - 1400,
      cameraPos.y - 3280,
      cameraPos.z - 2400
    );

    // Update orbital buoys relative to floating origin
    for (let i = 0; i < buoyCount; i++) {
      const b = buoyBaseCoords[i];
      dummy.position.set(b.x - origin.x, b.y - origin.y, b.z - origin.z);
      dummy.rotation.set(b.rot + elapsedSec * 0.12, b.rot * 0.7 + elapsedSec * 0.18, 0);
      dummy.scale.setScalar(b.scale);
      dummy.updateMatrix();
      buoyInstanced.setMatrixAt(i, dummy.matrix);
    }
    buoyInstanced.instanceMatrix.needsUpdate = true;

    // Show waypoint gates only in Level 1 Flight Sandbox (keep Level 2 debris field clean)
    const showGates = state.levelId === 1;
    gateGroup.visible = showGates;
    if (!showGates) return;

    // Update waypoint gates relative to floating origin
    let nextGateIdx = -1;
    for (let i = 0; i < state.gates.length; i++) {
      if (!state.gates[i].cleared) {
        nextGateIdx = i;
        break;
      }
    }
    for (let i = 0; i < state.gates.length; i++) {
      const gate = state.gates[i];
      const entry = gateEntries[i];
      if (!entry) continue;

      entry.group.position.set(
        gate.worldPosition.x - origin.x,
        gate.worldPosition.y - origin.y,
        gate.worldPosition.z - origin.z
      );

      const scaleFactor = gate.radiusMeters / 28;
      entry.group.scale.setScalar(scaleFactor);

      if (gate.cleared) {
        entry.ringMat.color.setHex(0x10b981);
        entry.ringMat.opacity = 0.25;
      } else if (i === nextGateIdx) {
        entry.ringMat.color.setHex(0xf59e0b);
        entry.ringMat.opacity = 0.65 + 0.25 * Math.sin(elapsedSec * 5);
      } else {
        entry.ringMat.color.setHex(0x38bdf8);
        entry.ringMat.opacity = 0.42;
      }
    }
  };

  return {
    update,
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
