import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getShipPart, SOCKET_META, type SocketKind } from '../data/shipPartCatalog';
import {
  computeChildPlacement,
  findOpenSockets,
  type OpenSocket,
  type ShipBlueprint,
  type ShipStatsSummary,
} from '../sim/shipBuilder';
import { createProceduralTextures } from '../scene/proceduralTextures';
import { buildModuleMeshGroup, createModularMaterialPalette } from '../scene/shipBuilderMeshes';

export type BuilderCameraPreset = 'iso' | 'top' | 'side' | 'front' | 'rear';

export interface BuilderOverlayFlags {
  showSockets: boolean;
  showMassThrust: boolean;
  showRcsVectors: boolean;
  showFireArcs: boolean;
}

interface ShipBuilderViewportProps {
  blueprint: ShipBlueprint;
  stats: ShipStatsSummary;
  selectedInstanceId: string | null;
  armedPartId: string | null;
  draggedPartId: string | null;
  overlays: BuilderOverlayFlags;
  cameraPresetRequest: { preset: BuilderCameraPreset; seq: number } | null;
  onSelectModule: (instanceId: string | null) => void;
  onAttachToSocket: (ownerInstanceId: string, socketId: string, partId: string) => void;
  onHoverSocketChange?: (socket: OpenSocket | null) => void;
}

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? '').toLowerCase();
    return (
      renderer.includes('swiftshader') ||
      renderer.includes('llvmpipe') ||
      renderer.includes('software')
    );
  } catch {
    return false;
  }
}

const SOCKET_COLOR: Record<SocketKind, number> = {
  octagonal: 0x38bdf8,
  square: 0xf59e0b,
  pylon: 0x10b981,
  bow: 0xa78bfa,
};

function disposeObjectSubtree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
      obj.geometry.dispose();
      if (obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    }
  });
}

function createSocketGizmoMesh(kind: SocketKind, isCompatible: boolean, isHighlighted: boolean): THREE.Group {
  const g = new THREE.Group();
  const baseColor = isHighlighted ? 0xfef08a : SOCKET_COLOR[kind];
  const opacity = isHighlighted ? 0.98 : isCompatible ? 0.85 : 0.34;
  const mat = new THREE.MeshBasicMaterial({
    color: baseColor,
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  if (kind === 'octagonal') {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 1.05, 8), mat);
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
    if (isHighlighted || isCompatible) {
      const inner = new THREE.Mesh(
        new THREE.CircleGeometry(0.32, 8),
        new THREE.MeshBasicMaterial({
          color: baseColor,
          transparent: true,
          opacity: isHighlighted ? 0.65 : 0.32,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      inner.rotation.x = Math.PI / 2;
      g.add(inner);
    }
  } else if (kind === 'square') {
    const frame = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.92), mat);
    frame.rotation.x = -Math.PI / 2;
    const hole = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.46),
      new THREE.MeshBasicMaterial({
        color: 0x05080f,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    hole.rotation.x = -Math.PI / 2;
    hole.position.y = 0.01;
    g.add(frame, hole);
  } else if (kind === 'pylon') {
    const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.44, 0), mat);
    g.add(diamond);
  } else {
    // Bow axial cone chevron pointing forward along normal (+Y in gizmo local)
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.9, 6), mat);
    cone.position.y = 0.32;
    g.add(cone);
  }

  // Generous invisible hit sphere for forgiving drag/click snapping
  const hitSphere = new THREE.Mesh(
    new THREE.SphereGeometry(kind === 'octagonal' || kind === 'bow' ? 1.45 : 0.95, 8, 8),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  g.add(hitSphere);
  return g;
}

export const ShipBuilderViewport: React.FC<ShipBuilderViewportProps> = ({
  blueprint,
  stats,
  selectedInstanceId,
  armedPartId,
  draggedPartId,
  overlays,
  cameraPresetRequest,
  onSelectModule,
  onAttachToSocket,
  onHoverSocketChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Latest props mirrored to refs so Three.js scene lives cleanly in a single mount effect
  const blueprintRef = useRef(blueprint);
  blueprintRef.current = blueprint;
  const statsRef = useRef(stats);
  statsRef.current = stats;
  const selectedRef = useRef(selectedInstanceId);
  selectedRef.current = selectedInstanceId;
  const armedRef = useRef(armedPartId);
  armedRef.current = armedPartId;
  const draggedRef = useRef(draggedPartId);
  draggedRef.current = draggedPartId;
  const overlaysRef = useRef(overlays);
  overlaysRef.current = overlays;
  const callbacksRef = useRef({ onSelectModule, onAttachToSocket, onHoverSocketChange });
  callbacksRef.current = { onSelectModule, onAttachToSocket, onHoverSocketChange };

  // Imperative rebuild hooks created by mount effect
  const sceneApiRef = useRef<{
    rebuildShip: () => void;
    rebuildSockets: () => void;
    rebuildOverlays: () => void;
    updateGhost: (socket: OpenSocket | null, partId: string | null) => void;
    applyCameraPreset: (preset: BuilderCameraPreset) => void;
    fitCameraToShip: () => void;
    requestRender: () => void;
  } | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    const isSoftwareGl = detectSoftwareGl(renderer.getContext());
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070d18);
    scene.fog = new THREE.FogExp2(0x070d18, 0.0085);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.25, 260);

    // 3-Point Drydock Hangar Lighting Rig
    const keyLight = new THREE.DirectionalLight(0xfff3d8, 2.3);
    keyLight.position.set(18, 22, 14);
    scene.add(keyLight);

    const hemiLight = new THREE.HemisphereLight(0x7dd3fc, 0x0f172a, 0.95);
    scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.35);
    rimLight.position.set(-20, -6, -24);
    scene.add(rimLight);

    const underFill = new THREE.DirectionalLight(0xfbbf24, 0.35);
    underFill.position.set(0, -16, 6);
    scene.add(underFill);

    // Subtle drydock reference deck grid below the hull
    const gridHelper = new THREE.GridHelper(56, 28, 0x1e3a5f, 0x0f1f36);
    gridHelper.position.y = -5.6;
    scene.add(gridHelper);

    // Centerline Z axis guide (bow forward = -Z marked amber, aft = +Z cyan)
    const bowAxisGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, -5.56, 0),
      new THREE.Vector3(0, -5.56, -22),
    ]);
    const bowAxisMat = new THREE.LineBasicMaterial({ color: 0xd97706, transparent: true, opacity: 0.55 });
    scene.add(new THREE.Line(bowAxisGeo, bowAxisMat));

    const aftAxisGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, -5.56, 0),
      new THREE.Vector3(0, -5.56, 22),
    ]);
    const aftAxisMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.4 });
    scene.add(new THREE.Line(aftAxisGeo, aftAxisMat));

    const textures = createProceduralTextures(isSoftwareGl ? 1 : 4);
    const mats = createModularMaterialPalette(textures);
    const ghostMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.36,
      wireframe: false,
      depthWrite: false,
    });
    const ghostEdgeMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.72,
      wireframe: true,
      depthWrite: false,
    });

    const shipGroup = new THREE.Group();
    const socketGroup = new THREE.Group();
    const overlayGroup = new THREE.Group();
    const selectionGroup = new THREE.Group();
    const ghostGroup = new THREE.Group();
    scene.add(shipGroup, selectionGroup, overlayGroup, socketGroup, ghostGroup);

    let modulePickables: THREE.Object3D[] = [];
    let socketPickables: Array<{ mesh: THREE.Object3D; socket: OpenSocket }> = [];
    let hoveredSocketKey: string | null = null;

    // Orbit camera state
    let yaw = 0.68;
    let pitch = 0.36;
    let distance = 28;
    const target = new THREE.Vector3(0, 0, 1.5);
    let dirty = true;
    let contextLost = false;

    const updateCamera = () => {
      const cp = Math.cos(pitch);
      camera.position.set(
        target.x + Math.sin(yaw) * cp * distance,
        target.y + Math.sin(pitch) * distance,
        target.z + Math.cos(yaw) * cp * distance
      );
      camera.lookAt(target);
    };

    const requestRender = () => {
      dirty = true;
    };

    const rebuildSelectionBox = () => {
      while (selectionGroup.children.length > 0) {
        const ch = selectionGroup.children[0];
        selectionGroup.remove(ch);
        disposeObjectSubtree(ch);
      }
      const selId = selectedRef.current;
      if (!selId) return;
      const targetChild = shipGroup.children.find((c) => c.userData.instanceId === selId);
      if (!targetChild) return;

      const box = new THREE.Box3().setFromObject(targetChild);
      if (box.isEmpty()) return;
      box.expandByScalar(0.18);
      const helper = new THREE.Box3Helper(box, new THREE.Color(0xfbbf24));
      selectionGroup.add(helper);
    };

    const rebuildShip = () => {
      while (shipGroup.children.length > 0) {
        const ch = shipGroup.children[0];
        shipGroup.remove(ch);
        disposeObjectSubtree(ch);
      }
      modulePickables = [];

      const bp = blueprintRef.current;
      for (const mod of bp.modules) {
        const def = getShipPart(mod.partId);
        if (!def) continue;
        const built = buildModuleMeshGroup(def, mats);
        for (const ctrl of built.pdcControllers) {
          ctrl.update(0.95, 0, 0, 0, false, 0);
        }
        built.group.userData.instanceId = mod.instanceId;
        built.group.userData.partId = mod.partId;
        built.group.position.set(mod.position.x, mod.position.y, mod.position.z);
        built.group.quaternion.set(mod.rotation.x, mod.rotation.y, mod.rotation.z, mod.rotation.w);
        built.group.traverse((child) => {
          child.userData.instanceId = mod.instanceId;
        });
        shipGroup.add(built.group);
        modulePickables.push(built.group);
      }

      rebuildSelectionBox();
      requestRender();
    };

    const rebuildSockets = () => {
      while (socketGroup.children.length > 0) {
        const ch = socketGroup.children[0];
        socketGroup.remove(ch);
        disposeObjectSubtree(ch);
      }
      socketPickables = [];

      if (!overlaysRef.current.showSockets) {
        requestRender();
        return;
      }

      const activePartId = draggedRef.current ?? armedRef.current;
      const allOpen = findOpenSockets(blueprintRef.current, null);
      const compatibleSet = new Set(
        activePartId
          ? findOpenSockets(blueprintRef.current, activePartId).map(
              (s) => `${s.ownerInstanceId}::${s.socketId}`
            )
          : allOpen.map((s) => `${s.ownerInstanceId}::${s.socketId}`)
      );

      const up = new THREE.Vector3(0, 1, 0);
      for (const sock of allOpen) {
        const key = `${sock.ownerInstanceId}::${sock.socketId}`;
        const isCompatible = compatibleSet.has(key);
        const isHighlighted = hoveredSocketKey === key && isCompatible;
        if (activePartId && !isCompatible) {
          // Still render dimmed markers so user understands socket taxonomy
        }
        const gizmo = createSocketGizmoMesh(sock.kind, activePartId ? isCompatible : true, isHighlighted);
        const n = new THREE.Vector3(sock.worldNormal.x, sock.worldNormal.y, sock.worldNormal.z).normalize();
        gizmo.position.set(
          sock.worldPos.x + n.x * 0.24,
          sock.worldPos.y + n.y * 0.24,
          sock.worldPos.z + n.z * 0.24
        );
        gizmo.quaternion.setFromUnitVectors(up, n);
        gizmo.traverse((c) => {
          c.userData.socket = sock;
        });
        socketGroup.add(gizmo);
        if (!activePartId || isCompatible) {
          socketPickables.push({ mesh: gizmo, socket: sock });
        }
      }
      requestRender();
    };

    const rebuildOverlays = () => {
      while (overlayGroup.children.length > 0) {
        const ch = overlayGroup.children[0];
        overlayGroup.remove(ch);
        disposeObjectSubtree(ch);
      }

      const ov = overlaysRef.current;
      const bp = blueprintRef.current;
      const st = statsRef.current;

      // 1. Center of Mass & Center of Thrust vector overlay
      if (ov.showMassThrust) {
        const com = st.centerOfMass;
        const comSphere = new THREE.Mesh(
          new THREE.SphereGeometry(0.46, 12, 10),
          new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.9, depthTest: false })
        );
        comSphere.position.set(com.x, com.y, com.z);
        comSphere.renderOrder = 10;
        overlayGroup.add(comSphere);

        // CoM orthogonal axes crosshair
        const crossGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(com.x - 1.5, com.y, com.z),
          new THREE.Vector3(com.x + 1.5, com.y, com.z),
          new THREE.Vector3(com.x, com.y - 1.5, com.z),
          new THREE.Vector3(com.x, com.y + 1.5, com.z),
          new THREE.Vector3(com.x, com.y, com.z - 1.5),
          new THREE.Vector3(com.x, com.y, com.z + 1.5),
        ]);
        const crossMat = new THREE.LineBasicMaterial({ color: 0x34d399, depthTest: false });
        const cross = new THREE.LineSegments(crossGeo, crossMat);
        cross.renderOrder = 10;
        overlayGroup.add(cross);

        if (st.hasMainDrive) {
          const cot = st.centerOfThrust;
          const cotSphere = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.42, 0),
            new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.95, depthTest: false })
          );
          cotSphere.position.set(cot.x, cot.y, cot.z);
          cotSphere.renderOrder = 11;
          overlayGroup.add(cotSphere);

          // Thrust force arrow pointing forward (-Z) through CoT
          const arrow = new THREE.ArrowHelper(
            new THREE.Vector3(0, 0, -1),
            new THREE.Vector3(cot.x, cot.y, cot.z),
            Math.min(18, Math.max(6, st.nominalAccelG * 4.2)),
            0xf97316,
            1.2,
            0.7
          );
          overlayGroup.add(arrow);

          if (st.thrustOffsetM > 0.15) {
            const offGeo = new THREE.BufferGeometry().setFromPoints([
              new THREE.Vector3(com.x, com.y, com.z),
              new THREE.Vector3(cot.x, cot.y, com.z),
            ]);
            const offLine = new THREE.Line(
              offGeo,
              new THREE.LineBasicMaterial({ color: 0xfef08a, depthTest: false })
            );
            offLine.renderOrder = 12;
            overlayGroup.add(offLine);
          }
        }
      }

      // 2. RCS Thruster Plume Vector Cones
      if (ov.showRcsVectors) {
        const up = new THREE.Vector3(0, 1, 0);
        for (const mod of bp.modules) {
          const def = getShipPart(mod.partId);
          if (!def || def.rcsVectors.length === 0) continue;
          const mPos = new THREE.Vector3(mod.position.x, mod.position.y, mod.position.z);
          const mQuat = new THREE.Quaternion(mod.rotation.x, mod.rotation.y, mod.rotation.z, mod.rotation.w);
          for (const rv of def.rcsVectors) {
            const wp = new THREE.Vector3(rv.localPos.x, rv.localPos.y, rv.localPos.z)
              .applyQuaternion(mQuat)
              .add(mPos);
            const wd = new THREE.Vector3(rv.exhaustDir.x, rv.exhaustDir.y, rv.exhaustDir.z)
              .applyQuaternion(mQuat)
              .normalize();
            const cone = new THREE.Mesh(
              new THREE.ConeGeometry(0.18, 1.45, 8, 1, true),
              new THREE.MeshBasicMaterial({
                color: 0x38bdf8,
                transparent: true,
                opacity: 0.45,
                side: THREE.DoubleSide,
                depthWrite: false,
              })
            );
            cone.position.copy(wp).addScaledVector(wd, 0.8);
            cone.quaternion.setFromUnitVectors(up, wd);
            overlayGroup.add(cone);
          }
        }
      }

      // 3. Weapon Firing Arc Cones
      if (ov.showFireArcs) {
        const up = new THREE.Vector3(0, 1, 0);
        for (const mod of bp.modules) {
          const def = getShipPart(mod.partId);
          if (!def || def.fireArcDeg <= 0) continue;
          const mPos = new THREE.Vector3(mod.position.x, mod.position.y, mod.position.z);
          const mQuat = new THREE.Quaternion(mod.rotation.x, mod.rotation.y, mod.rotation.z, mod.rotation.w);
          const localDir = def.fireArcDir
            ? new THREE.Vector3(def.fireArcDir.x, def.fireArcDir.y, def.fireArcDir.z).normalize()
            : new THREE.Vector3(0, 0, -1);
          const wd = localDir.applyQuaternion(mQuat).normalize();
          const len = def.weaponSlots.railguns > 0 ? 11 : def.weaponSlots.missileCells > 0 ? 8.5 : 6.2;
          const halfRad = Math.min(Math.PI * 0.44, ((def.fireArcDeg * Math.PI) / 180) * 0.5);
          const radius = Math.tan(halfRad) * len;
          const arcColor =
            def.weaponSlots.railguns > 0
              ? 0xf59e0b
              : def.weaponSlots.missileCells > 0
              ? 0xf87171
              : 0x38bdf8;
          const cone = new THREE.Mesh(
            new THREE.ConeGeometry(Math.min(7.5, radius), len, 18, 1, true),
            new THREE.MeshBasicMaterial({
              color: arcColor,
              transparent: true,
              opacity: 0.14,
              side: THREE.DoubleSide,
              depthWrite: false,
            })
          );
          cone.position.copy(mPos).addScaledVector(wd, len * 0.5);
          cone.quaternion.setFromUnitVectors(up, wd.clone().negate());
          overlayGroup.add(cone);
        }
      }

      requestRender();
    };

    const updateGhost = (socket: OpenSocket | null, partId: string | null) => {
      while (ghostGroup.children.length > 0) {
        const ch = ghostGroup.children[0];
        ghostGroup.remove(ch);
        disposeObjectSubtree(ch);
      }
      if (!socket || !partId) {
        requestRender();
        return;
      }
      const parentMod = blueprintRef.current.modules.find((m) => m.instanceId === socket.ownerInstanceId);
      const parentDef = parentMod ? getShipPart(parentMod.partId) : undefined;
      const parentSock = parentDef?.sockets.find((s) => s.id === socket.socketId);
      const childDef = getShipPart(partId);
      if (!parentMod || !parentSock || !childDef) return;

      const placed = computeChildPlacement(parentMod, parentSock, childDef, 0);
      const preview = buildModuleMeshGroup(childDef, mats);
      for (const ctrl of preview.pdcControllers) {
        ctrl.update(0.95, 0, 0, 0, false, 0);
      }
      preview.group.position.set(placed.position.x, placed.position.y, placed.position.z);
      preview.group.quaternion.set(placed.rotation.x, placed.rotation.y, placed.rotation.z, placed.rotation.w);
      preview.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.material = ghostMat;
          const wire = new THREE.Mesh(obj.geometry, ghostEdgeMat);
          obj.add(wire);
        }
      });
      ghostGroup.add(preview.group);
      requestRender();
    };

    const computeShipFit = () => {
      const box = new THREE.Box3().setFromObject(shipGroup);
      if (box.isEmpty()) {
        return { center: new THREE.Vector3(0, 0, 1.5), dist: 28 };
      }
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const span = Math.max(size.x * 1.15, size.y * 1.4, size.z * 0.92, 16);
      return { center, dist: Math.max(22, Math.min(60, span * 1.28)) };
    };

    const fitCameraToShip = () => {
      const fit = computeShipFit();
      target.copy(fit.center);
      distance = fit.dist;
      updateCamera();
      requestRender();
    };

    const applyCameraPreset = (preset: BuilderCameraPreset) => {
      const fit = computeShipFit();
      target.copy(fit.center);
      if (preset === 'iso') {
        yaw = 0.68;
        pitch = 0.36;
        distance = fit.dist;
      } else if (preset === 'top') {
        yaw = 0;
        pitch = 1.48;
        distance = fit.dist * 1.16;
      } else if (preset === 'side') {
        yaw = Math.PI * 0.5;
        pitch = 0.04;
        distance = fit.dist * 1.05;
      } else if (preset === 'front') {
        yaw = Math.PI;
        pitch = 0.14;
        distance = Math.max(18, fit.dist * 0.85);
      } else if (preset === 'rear') {
        yaw = 0;
        pitch = 0.14;
        distance = Math.max(18, fit.dist * 0.85);
      }
      updateCamera();
      requestRender();
    };

    // Raycasting helpers
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    const pickSocketAtClient = (clientX: number, clientY: number): OpenSocket | null => {
      if (!overlaysRef.current.showSockets || socketPickables.length === 0) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const targets = socketPickables.map((s) => s.mesh);
      const hits = raycaster.intersectObjects(targets, true);
      if (hits.length === 0) return null;
      const found = hits[0].object.userData.socket as OpenSocket | undefined;
      return found ?? null;
    };

    const pickModuleAtClient = (clientX: number, clientY: number): string | null => {
      if (modulePickables.length === 0) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(modulePickables, true);
      if (hits.length === 0) return null;
      const id = hits[0].object.userData.instanceId as string | undefined;
      return id ?? null;
    };

    // Pointer orbit/pan/zoom + click selection
    let pointerDown = false;
    let isPanning = false;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;
    let movedDist = 0;

    const onPointerDown = (e: PointerEvent) => {
      pointerDown = true;
      isPanning = e.button === 2 || e.button === 1 || e.shiftKey;
      startX = lastX = e.clientX;
      startY = lastY = e.clientY;
      movedDist = 0;
      renderer.domElement.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (pointerDown) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        movedDist += Math.hypot(dx, dy);

        if (isPanning) {
          const panScale = distance * 0.0016;
          const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
          const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
          target.addScaledVector(right, -dx * panScale);
          target.addScaledVector(up, dy * panScale);
        } else {
          yaw -= dx * 0.0072;
          pitch = Math.max(-1.42, Math.min(1.48, pitch + dy * 0.0068));
        }
        updateCamera();
        requestRender();
        return;
      }

      // Hover socket highlight when a part is armed
      const hitSock = pickSocketAtClient(e.clientX, e.clientY);
      const nextKey = hitSock ? `${hitSock.ownerInstanceId}::${hitSock.socketId}` : null;
      if (nextKey !== hoveredSocketKey) {
        hoveredSocketKey = nextKey;
        callbacksRef.current.onHoverSocketChange?.(hitSock);
        rebuildSockets();
        updateGhost(armedRef.current ? hitSock : null, armedRef.current);
      }
      renderer.domElement.style.cursor = hitSock
        ? 'copy'
        : armedRef.current
        ? 'crosshair'
        : 'grab';
    };

    const onPointerUp = (e: PointerEvent) => {
      const wasClick = movedDist < 6;
      pointerDown = false;
      isPanning = false;
      if (renderer.domElement.hasPointerCapture(e.pointerId)) {
        renderer.domElement.releasePointerCapture(e.pointerId);
      }
      if (!wasClick || e.button !== 0) return;

      const activePart = armedRef.current;
      if (activePart) {
        const hitSock = pickSocketAtClient(e.clientX, e.clientY);
        if (hitSock) {
          callbacksRef.current.onAttachToSocket(
            hitSock.ownerInstanceId,
            hitSock.socketId,
            activePart
          );
          hoveredSocketKey = null;
          updateGhost(null, null);
          return;
        }
      }

      const modId = pickModuleAtClient(e.clientX, e.clientY);
      callbacksRef.current.onSelectModule(modId);
      if (modId) {
        // Also allow clicking a socket even if nothing is armed to inspect
        return;
      }
      const sock = pickSocketAtClient(e.clientX, e.clientY);
      if (sock) {
        callbacksRef.current.onHoverSocketChange?.(sock);
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      distance = Math.max(9, Math.min(68, distance + e.deltaY * 0.025));
      updateCamera();
      requestRender();
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    // Drag & drop directly onto 3D sockets
    const onDragOver = (e: DragEvent) => {
      const activeDragPart = draggedRef.current;
      if (!activeDragPart) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      const hitSock = pickSocketAtClient(e.clientX, e.clientY);
      const nextKey = hitSock ? `${hitSock.ownerInstanceId}::${hitSock.socketId}` : null;
      if (nextKey !== hoveredSocketKey) {
        hoveredSocketKey = nextKey;
        callbacksRef.current.onHoverSocketChange?.(hitSock);
        rebuildSockets();
        updateGhost(hitSock, activeDragPart);
      }
    };

    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      const partId =
        e.dataTransfer?.getData('text/x-exspace-part') ||
        e.dataTransfer?.getData('text/plain') ||
        draggedRef.current;
      if (!partId) return;
      const hitSock = pickSocketAtClient(e.clientX, e.clientY);
      if (hitSock) {
        callbacksRef.current.onAttachToSocket(hitSock.ownerInstanceId, hitSock.socketId, partId);
      }
      hoveredSocketKey = null;
      callbacksRef.current.onHoverSocketChange?.(null);
      updateGhost(null, null);
      rebuildSockets();
    };

    const onDragLeave = () => {
      if (hoveredSocketKey !== null) {
        hoveredSocketKey = null;
        callbacksRef.current.onHoverSocketChange?.(null);
        updateGhost(null, null);
        rebuildSockets();
      }
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });
    dom.addEventListener('contextmenu', onContextMenu);
    dom.addEventListener('dragover', onDragOver);
    dom.addEventListener('drop', onDrop);
    dom.addEventListener('dragleave', onDragLeave);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
      requestRender();
    };
    dom.addEventListener('webglcontextlost', onContextLost);
    dom.addEventListener('webglcontextrestored', onContextRestored);

    const handleResize = () => {
      const w = Math.max(2, container.clientWidth);
      const h = Math.max(2, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      requestRender();
    };
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(container);
    handleResize();

    rebuildShip();
    rebuildSockets();
    rebuildOverlays();
    fitCameraToShip();

    let rafId = 0;
    const renderLoop = () => {
      rafId = window.requestAnimationFrame(renderLoop);
      if (contextLost || !dirty) return;
      dirty = false;
      renderer.render(scene, camera);
    };
    rafId = window.requestAnimationFrame(renderLoop);

    sceneApiRef.current = {
      rebuildShip,
      rebuildSockets,
      rebuildOverlays,
      updateGhost,
      applyCameraPreset,
      fitCameraToShip,
      requestRender,
    };

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      dom.removeEventListener('contextmenu', onContextMenu);
      dom.removeEventListener('dragover', onDragOver);
      dom.removeEventListener('drop', onDrop);
      dom.removeEventListener('dragleave', onDragLeave);
      dom.removeEventListener('webglcontextlost', onContextLost);
      dom.removeEventListener('webglcontextrestored', onContextRestored);
      disposeObjectSubtree(shipGroup);
      disposeObjectSubtree(socketGroup);
      disposeObjectSubtree(overlayGroup);
      disposeObjectSubtree(selectionGroup);
      disposeObjectSubtree(ghostGroup);
      bowAxisGeo.dispose();
      bowAxisMat.dispose();
      aftAxisGeo.dispose();
      aftAxisMat.dispose();
      ghostMat.dispose();
      ghostEdgeMat.dispose();
      mats.dispose();
      envTex.dispose();
      renderer.dispose();
      if (dom.parentNode === container) container.removeChild(dom);
      sceneApiRef.current = null;
    };
  }, []);

  // Sync changes cleanly into the mounted WebGL assembly bay
  useEffect(() => {
    sceneApiRef.current?.rebuildShip();
    sceneApiRef.current?.rebuildSockets();
    sceneApiRef.current?.rebuildOverlays();
  }, [blueprint, stats, selectedInstanceId]);

  useEffect(() => {
    sceneApiRef.current?.fitCameraToShip();
  }, [blueprint.id]);

  useEffect(() => {
    sceneApiRef.current?.rebuildSockets();
    sceneApiRef.current?.updateGhost(null, null);
  }, [armedPartId, draggedPartId]);

  useEffect(() => {
    sceneApiRef.current?.rebuildSockets();
    sceneApiRef.current?.rebuildOverlays();
  }, [overlays]);

  useEffect(() => {
    if (cameraPresetRequest) {
      sceneApiRef.current?.applyCameraPreset(cameraPresetRequest.preset);
    }
  }, [cameraPresetRequest]);

  return (
    <div
      ref={containerRef}
      data-builder-viewport="true"
      className="relative h-full w-full overflow-hidden bg-[#070d18]"
      aria-label={`Interactive 3D ship assembly bay. Socket taxonomy: ${Object.values(SOCKET_META)
        .map((m) => m.label)
        .join(', ')}`}
    />
  );
};
