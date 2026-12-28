import * as THREE from 'three';

/**
 * Shared GLSL shader materials modeled after The Expanse's iconic propulsion visuals:
 *  - Epstein magnetic-pinch fusion drive plumes (white-hot Mach shock diamonds,
 *    high-velocity scrolling plasma striations, magnetic waist pinch, soft Fresnel fade).
 *  - Supersonic "teakettle" RCS vapor jets (blinding compressed throat flaring into
 *    feathery superheated steam/cold-gas cone with soft edges and Mach pulsing).
 */

export interface EpsteinPlumeOptions {
  coreColor: number;
  outerColor: number;
  overburnColor?: number;
  baseAlpha?: number;
  diamondCount?: number;
  scrollSpeed?: number;
  edgePower?: number;
  /** True for inner Mach diamond core cone, false for outer ionization halo */
  isInnerCore?: boolean;
}

export function createEpsteinPlumeMaterial(options: EpsteinPlumeOptions): THREE.ShaderMaterial {
  const {
    coreColor,
    outerColor,
    overburnColor = 0xe0f2fe,
    baseAlpha = 0.85,
    diamondCount = 5.5,
    scrollSpeed = 14.0,
    edgePower = 1.35,
    isInnerCore = false,
  } = options;

  return new THREE.ShaderMaterial({
    uniforms: {
      uCoreColor: { value: new THREE.Color(coreColor) },
      uOuterColor: { value: new THREE.Color(outerColor) },
      uOverburnColor: { value: new THREE.Color(overburnColor) },
      uTime: { value: 0 },
      uAlpha: { value: baseAlpha },
      uOverburn: { value: 0 },
      uDiamondCount: { value: diamondCount },
      uScrollSpeed: { value: scrollSpeed },
      uEdgePower: { value: edgePower },
      uInnerCore: { value: isInnerCore ? 1.0 : 0.0 },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uScrollSpeed;
      uniform float uInnerCore;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying float vAxial;

      void main() {
        // ConeGeometry rotated +X(PI/2) and translated +Z: uv.y = 1 at base (nozzle throat), 0 at tip
        vUv = uv;
        float axial = clamp(1.0 - uv.y, 0.0, 1.0);
        vAxial = axial;

        vec3 pos = position;
        // Subtle magnetic-bottle pinch right behind the bell + supersonic ripple downstream
        float pinch = 1.0 - 0.16 * exp(-pow((axial - 0.12) / 0.09, 2.0));
        float flutter = 1.0 + 0.045 * sin(axial * 24.0 - uTime * (uScrollSpeed * 2.1)) * axial;
        float radialScale = pinch * flutter;
        pos.x *= radialScale;
        pos.y *= radialScale;

        vNormalView = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uCoreColor;
      uniform vec3 uOuterColor;
      uniform vec3 uOverburnColor;
      uniform float uTime;
      uniform float uAlpha;
      uniform float uOverburn;
      uniform float uDiamondCount;
      uniform float uScrollSpeed;
      uniform float uEdgePower;
      uniform float uInnerCore;

      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying float vAxial;

      void main() {
        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewPos);
        float ndotv = abs(dot(n, v));

        // Soft silhouette falloff so cone edges never look polygonal or plastic
        float edgeFade = pow(ndotv, uEdgePower);

        // Smooth throat bloom near nozzle exit (vAxial = 0) fading organically to tip (vAxial = 1)
        float throatIn = smoothstep(0.0, 0.06, vAxial);
        float tailOut = pow(1.0 - vAxial, uInnerCore > 0.5 ? 1.15 : 1.55);

        // Standing Mach shock diamonds pulsing slightly downstream
        float diamondWave = 0.5 + 0.5 * cos((vAxial * uDiamondCount * 6.2831853) - uTime * 3.8);
        float diamondFade = smoothstep(0.0, 0.10, vAxial) * pow(1.0 - vAxial, 0.85);
        float machDiamonds = pow(diamondWave, uInnerCore > 0.5 ? 2.4 : 3.2) * diamondFade;

        // High-speed plasma streaks scrolling aft along the cone circumference
        float streakA = 0.5 + 0.5 * sin(vUv.x * 37.699 + sin(vAxial * 9.0 - uTime * uScrollSpeed) * 1.4);
        float streakB = 0.5 + 0.5 * sin(vUv.x * 18.849 - vAxial * 22.0 + uTime * (uScrollSpeed * 1.45));
        float streaks = 0.72 + 0.28 * (streakA * 0.6 + streakB * 0.4);

        // Hot throat pinch glow strongest right inside the drive exit
        float throatHeat = exp(-vAxial * (uInnerCore > 0.5 ? 4.2 : 5.8));

        // Blend outer ionization color -> hot core -> overburn white-blue flash
        float heatMix = clamp(0.14 + throatHeat * 1.15 + machDiamonds * (uInnerCore > 0.5 ? 0.96 : 0.54) + ndotv * 0.28, 0.0, 1.0);
        vec3 baseCol = mix(uOuterColor, uCoreColor, heatMix);
        vec3 finalCol = mix(baseCol, uOverburnColor, clamp(uOverburn * (0.42 + throatHeat * 0.48 + machDiamonds * 0.3), 0.0, 0.9));

        // Slight high-frequency plasma shimmer
        float flicker = 0.92 + 0.08 * sin(uTime * 57.0 + vAxial * 17.0);

        float bodyIntensity = (uInnerCore > 0.5 ? 0.80 : 0.54) + machDiamonds * (uInnerCore > 0.5 ? 0.90 : 0.52) + throatHeat * 0.78;
        float alpha = throatIn * tailOut * edgeFade * streaks * bodyIntensity * flicker * uAlpha;
        alpha = clamp(alpha, 0.0, 1.0);

        // Brighten emissive additive contribution without hard clipping
        vec3 outRgb = finalCol * (1.28 + throatHeat * 0.95 + machDiamonds * (uInnerCore > 0.5 ? 1.05 : 0.52) + uOverburn * 0.35);
        gl_FragColor = vec4(outRgb, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export interface RcsVaporPlumeOptions {
  coreColor?: number;
  vaporColor?: number;
  baseAlpha?: number;
}

export function createRcsVaporPlumeMaterial(options: RcsVaporPlumeOptions = {}): THREE.ShaderMaterial {
  const {
    coreColor = 0xffffff,
    vaporColor = 0xbae6fd,
    baseAlpha = 0.78,
  } = options;

  return new THREE.ShaderMaterial({
    uniforms: {
      uCoreColor: { value: new THREE.Color(coreColor) },
      uVaporColor: { value: new THREE.Color(vaporColor) },
      uTime: { value: 0 },
      uAlpha: { value: baseAlpha },
    },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying float vAxial;

      void main() {
        // RCS cone points along +Y from throat (uv.y = 1 tip? Wait: Three.js ConeGeometry has uv.y=1 at apex (top), uv.y=0 at base (circle)!)
        // Wait: we invert cone orientation in geometry so narrow throat is at origin (y=0) and wide vapor flares toward +Y!
        vUv = uv;
        // Local y >= 0; normalize relative to expected cone height via uv.y
        float axial = clamp(1.0 - uv.y, 0.0, 1.0);
        vAxial = axial;

        vec3 pos = position;
        float puffWave = 1.0 + 0.08 * sin(axial * 18.0 - uTime * 52.0) * axial;
        pos.x *= puffWave;
        pos.z *= puffWave;

        vNormalView = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uCoreColor;
      uniform vec3 uVaporColor;
      uniform float uTime;
      uniform float uAlpha;

      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying float vAxial;

      void main() {
        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewPos);
        float ndotv = abs(dot(n, v));

        // Soft misty vacuum expansion silhouette
        float edgeFade = pow(ndotv, 1.45);
        float throatIn = smoothstep(0.0, 0.08, vAxial);
        float vaporFade = pow(1.0 - vAxial, 1.65);

        // Supersonic vapor pressure nodes + wispy steam turbulence
        float nodes = 0.78 + 0.22 * cos(vAxial * 26.0 - uTime * 48.0);
        float wisp = 0.76 + 0.24 * sin(vUv.x * 25.13 + vAxial * 12.0 - uTime * 34.0);

        // White-hot compressed gas right at the nozzle exit, cooling rapidly into translucent cyan-white steam
        float coreMix = exp(-vAxial * 4.8);
        vec3 col = mix(uVaporColor, uCoreColor, clamp(coreMix * 1.1 + ndotv * 0.18, 0.0, 1.0));

        float alpha = throatIn * vaporFade * edgeFade * nodes * wisp * uAlpha;
        gl_FragColor = vec4(col * (0.9 + coreMix * 0.9), clamp(alpha, 0.0, 1.0));
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Builds an outward-flaring supersonic RCS nozzle cone geometry:
 * narrow throat near y = 0.02 flaring outward toward y = height so vapor expands realistically in vacuum.
 */
export function createExpandingRcsConeGeometry(
  throatRadius: number,
  exitRadius: number,
  height: number,
  radialSegments = 10
): THREE.BufferGeometry {
  // CylinderGeometry with top radius = exitRadius, bottom radius = throatRadius
  // uv.y = 1 at top (+height/2), uv.y = 0 at bottom (-height/2)
  // Flip uv.y via flipping cylinder order: we want vAxial = 0 at throat (y = 0) and vAxial = 1 at exit (y = height)
  // Shader computes vAxial = 1.0 - uv.y, so throat should have uv.y = 1 and exit should have uv.y = 0!
  // Thus put throat at +height/2 then rotateX(PI) OR swap uv.y directly. Swapping uv.y is cleanest:
  const geo = new THREE.CylinderGeometry(exitRadius, throatRadius, height, radialSegments, 1, true);
  geo.translate(0, height * 0.5, 0);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    uv.setY(i, 1 - uv.getY(i));
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Builds a sleek outward-tapered Epstein fusion plume geometry with uv.y = 1 at nozzle throat (z = 0)
 * and uv.y = 0 at downstream tail (z = +length).
 */
export function createEpsteinPlumeGeometry(
  throatRadius: number,
  tailRadius: number,
  length: number,
  radialSegments = 20,
  heightSegments = 4
): THREE.BufferGeometry {
  // Cylinder along Y: top (+length/2, uv.y=1) is throat, bottom (-length/2, uv.y=0) is tail.
  // Rotate so top (+Y) sits at z = 0 and bottom (-Y) stretches along +Z!
  const geo = new THREE.CylinderGeometry(
    throatRadius,
    tailRadius,
    length,
    radialSegments,
    heightSegments,
    true
  );
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, length * 0.5);
  return geo;
}

/**
 * Builds a sleek rectangular/square-cross-section Epstein fusion plume geometry matching
 * the Dual Drive's twin rectangular thrust bells. Uses uv.y = 1 at throat (z=0), 0 at tail (z=length),
 * and wraps uv.x cleanly around all 4 facets for scrolling plasma striations and Mach diamonds.
 */
export function createSquareEpsteinPlumeGeometry(
  throatW: number,
  throatH: number,
  tailW: number,
  tailH: number,
  length: number,
  heightSegments = 5
): THREE.BufferGeometry {
  const hw0 = throatW * 0.5;
  const hh0 = throatH * 0.5;
  const hw1 = tailW * 0.5;
  const hh1 = tailH * 0.5;

  // Rounded-corner chamfered rectangle ring (12 verts) so faces blend smoothly like real vectoring nozzles
  const makeRing = (hw: number, hh: number, z: number): Array<[number, number, number]> => {
    const ch = 0.14;
    const ix = hw * (1 - ch);
    const iy = hh * (1 - ch);
    return [
      [-ix, -hh, z], [ix, -hh, z], [hw, -iy, z],
      [hw, iy, z], [ix, hh, z], [-ix, hh, z],
      [-hw, iy, z], [-hw, -iy, z],
    ];
  };

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const segPerRing = 8;

  for (let s = 0; s <= heightSegments; s++) {
    const t = s / heightSegments;
    const z = t * length;
    const w = hw0 + (hw1 - hw0) * t;
    const h = hh0 + (hh1 - hh0) * t;
    const ring = makeRing(w, h, z);
    for (let i = 0; i <= segPerRing; i++) {
      const pt = ring[i % segPerRing];
      positions.push(pt[0], pt[1], pt[2]);
      uvs.push(i / segPerRing, 1 - t);
    }
  }

  const stride = segPerRing + 1;
  for (let s = 0; s < heightSegments; s++) {
    for (let i = 0; i < segPerRing; i++) {
      const a = s * stride + i;
      const b = a + 1;
      const c = (s + 1) * stride + i;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
