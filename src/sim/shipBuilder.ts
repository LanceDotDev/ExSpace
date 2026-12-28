import {
  SHIP_PART_CATALOG,
  SHIP_PART_MAP,
  type PartSocketDef,
  type ShipPartDef,
  type SocketKind,
} from '../data/shipPartCatalog';
import {
  EPSTEIN_DRIVE_SPEC,
  RCS_THRUSTER_NEWTONS_PER_NOZZLE,
  calculateShipMassProperties,
  type CorvetteConfig,
  type ModuleMassElement,
} from './shipModules';
import type { Vec3 } from './mathTypes';

const G_MPS2 = 9.80665;
export const CUSTOM_SHIPS_STORAGE_KEY = 'exspace_custom_ships_v1';

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface PlacedModule {
  /** Unique instance ID in this blueprint */
  instanceId: string;
  /** References ShipPartDef.id */
  partId: string;
  /** Ship-local center position in meters (-Z forward, +Y dorsal, +X starboard) */
  position: Vec3;
  /** Orientation quaternion in ship-local frame */
  rotation: Quat;
  /** Discrete roll/spin steps around the socket normal (0..3 -> 0/90/180/270 deg) */
  spinSteps: number;
  /** Parent connection link (null only for root module) */
  parentInstanceId: string | null;
  parentSocketId: string | null;
  /** Socket on this part that is mated to parent */
  childMountSocketId: string | null;
}

export interface ShipBlueprint {
  id: string;
  name: string;
  role: string;
  description: string;
  isPreset?: boolean;
  /** If true, FlightSceneCanvas can use the detailed legacy Corvette hull mesh */
  useLegacyCorvetteMesh?: boolean;
  modules: PlacedModule[];
  updatedAtIso: string;
}

export interface OpenSocket {
  ownerInstanceId: string;
  ownerPartId: string;
  socketId: string;
  label: string;
  kind: SocketKind;
  worldPos: Vec3;
  worldNormal: Vec3;
}

export interface ShipValidationIssue {
  id: string;
  severity: 'error' | 'warning';
  label: string;
  detail: string;
}

export interface ShipStatsSummary {
  moduleCount: number;
  dryMassKg: number;
  propellantKg: number;
  totalMassKg: number;
  centerOfMass: Vec3;
  centerOfThrust: Vec3;
  /** Perpendicular distance between CoT thrust line and CoM (creates unwanted pitch/yaw torque) */
  thrustOffsetM: number;
  nominalThrustN: number;
  overburnThrustN: number;
  nominalAccelG: number;
  overburnAccelG: number;
  rcsThrustN: number;
  rcsNozzleCount: number;
  rcsPerNozzleN: number;
  rcsTotalInstalledN: number;
  epsteinDryTwr: number;
  powerOutputKw: number;
  powerDrawKw: number;
  heatGenKw: number;
  heatDissipateKw: number;
  pdcTurrets: number;
  railguns: number;
  missileCells: number;
  chaffDispensers: number;
  rcsPods: number;
  openSocketCount: number;
  combatValue: number;
  dimensionsM: Vec3;
  hasCockpit: boolean;
  hasMainDrive: boolean;
  issues: ShipValidationIssue[];
  flightReady: boolean;
}

// ---------- Quaternion / Vector Pure Math ----------

function normalizeVec(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-6) return { x: 0, y: 1, z: 0 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function dotVec(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function crossVec(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function quatIdentity(): Quat {
  return { x: 0, y: 0, z: 0, w: 1 };
}

export function quatNormalize(q: Quat): Quat {
  const len = Math.hypot(q.x, q.y, q.z, q.w);
  if (len < 1e-8) return quatIdentity();
  return { x: q.x / len, y: q.y / len, z: q.z / len, w: q.w / len };
}

export function quatMultiply(a: Quat, b: Quat): Quat {
  return quatNormalize({
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  });
}

export function quatFromAxisAngle(axis: Vec3, rad: number): Quat {
  const u = normalizeVec(axis);
  const half = rad * 0.5;
  const s = Math.sin(half);
  return quatNormalize({ x: u.x * s, y: u.y * s, z: u.z * s, w: Math.cos(half) });
}

export function quatFromUnitVectors(from: Vec3, to: Vec3): Quat {
  const f = normalizeVec(from);
  const t = normalizeVec(to);
  const d = dotVec(f, t);
  if (d >= 0.99999) return quatIdentity();
  if (d <= -0.99999) {
    // 180-degree flip: prefer rolling about the ship's longitudinal Z-axis so forward (-Z) stays forward!
    if (Math.abs(f.z) < 0.9) {
      return quatFromAxisAngle({ x: 0, y: 0, z: 1 }, Math.PI);
    }
    return quatFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI);
  }
  const c = crossVec(f, t);
  return quatNormalize({ x: c.x, y: c.y, z: c.z, w: 1 + d });
}

export function rotateVec(v: Vec3, q: Quat): Vec3 {
  const ux = q.x;
  const uy = q.y;
  const uz = q.z;
  const s = q.w;
  const dotUV = ux * v.x + uy * v.y + uz * v.z;
  const dotUU = ux * ux + uy * uy + uz * uz;
  const cx = uy * v.z - uz * v.y;
  const cy = uz * v.x - ux * v.z;
  const cz = ux * v.y - uy * v.x;
  return {
    x: 2 * dotUV * ux + (s * s - dotUU) * v.x + 2 * s * cx,
    y: 2 * dotUV * uy + (s * s - dotUU) * v.y + 2 * s * cy,
    z: 2 * dotUV * uz + (s * s - dotUU) * v.z + 2 * s * cz,
  };
}

export function socketWorldPos(mod: PlacedModule, socket: PartSocketDef): Vec3 {
  const off = rotateVec(socket.localPos, mod.rotation);
  return {
    x: mod.position.x + off.x,
    y: mod.position.y + off.y,
    z: mod.position.z + off.z,
  };
}

export function socketWorldNormal(mod: PlacedModule, socket: PartSocketDef): Vec3 {
  return normalizeVec(rotateVec(socket.normal, mod.rotation));
}

// ---------- Snap & Connectivity Graph ----------

export function canAttachPartToSocket(part: ShipPartDef, socketKind: SocketKind): boolean {
  if (part.mountKind === 'root') {
    // Root CIC modules can also be chained onto axial octagonal sockets if desired
    return socketKind === 'octagonal';
  }
  if (part.category === 'utility' && socketKind === 'pylon') {
    return true;
  }
  return part.mountKind === socketKind;
}

export function getOccupiedSocketKeys(blueprint: ShipBlueprint): Set<string> {
  const set = new Set<string>();
  for (const mod of blueprint.modules) {
    if (mod.parentInstanceId && mod.parentSocketId) {
      set.add(`${mod.parentInstanceId}::${mod.parentSocketId}`);
    }
    if (mod.childMountSocketId) {
      set.add(`${mod.instanceId}::${mod.childMountSocketId}`);
    }
  }
  return set;
}

export function findOpenSockets(
  blueprint: ShipBlueprint,
  filterForPartId?: string | null
): OpenSocket[] {
  const occupied = getOccupiedSocketKeys(blueprint);
  const filterPart = filterForPartId ? SHIP_PART_MAP[filterForPartId] : null;
  const open: OpenSocket[] = [];

  for (const mod of blueprint.modules) {
    const def = SHIP_PART_MAP[mod.partId];
    if (!def) continue;
    for (const sock of def.sockets) {
      const key = `${mod.instanceId}::${sock.id}`;
      if (occupied.has(key)) continue;
      if (filterPart && !canAttachPartToSocket(filterPart, sock.kind)) continue;
      open.push({
        ownerInstanceId: mod.instanceId,
        ownerPartId: mod.partId,
        socketId: sock.id,
        label: sock.label,
        kind: sock.kind,
        worldPos: socketWorldPos(mod, sock),
        worldNormal: socketWorldNormal(mod, sock),
      });
    }
  }

  return open;
}

let _nextInstanceSeq = 1;
export function createModuleInstanceId(prefix: string): string {
  _nextInstanceSeq += 1;
  return `${prefix}_${Date.now().toString(36)}_${_nextInstanceSeq}`;
}

export function computeChildPlacement(
  parentMod: PlacedModule,
  parentSocket: PartSocketDef,
  childDef: ShipPartDef,
  spinSteps = 0
): { position: Vec3; rotation: Quat; mountSocketId: string } {
  const mountSocketId = childDef.mountSocketId ?? childDef.sockets[0]?.id ?? '';
  const childSocket = childDef.sockets.find((s) => s.id === mountSocketId) ?? childDef.sockets[0];

  const targetPos = socketWorldPos(parentMod, parentSocket);
  const parentNormal = socketWorldNormal(parentMod, parentSocket);

  // Child's mating socket outward normal must point opposite the parent's socket normal (-parentNormal)
  const desiredChildNormal = { x: -parentNormal.x, y: -parentNormal.y, z: -parentNormal.z };
  const baseAlign = quatFromUnitVectors(childSocket.normal, desiredChildNormal);

  // Optional 90-degree incremental spin around the socket normal (e.g., rotate turret or pod facing)
  const normalizedSpin = ((spinSteps % 4) + 4) % 4;
  const spinQuat =
    normalizedSpin === 0
      ? quatIdentity()
      : quatFromAxisAngle(parentNormal, normalizedSpin * (Math.PI * 0.5));
  const rotation = quatMultiply(spinQuat, baseAlign);

  const childLocalOffsetRotated = rotateVec(childSocket.localPos, rotation);
  const position: Vec3 = {
    x: targetPos.x - childLocalOffsetRotated.x,
    y: targetPos.y - childLocalOffsetRotated.y,
    z: targetPos.z - childLocalOffsetRotated.z,
  };

  return { position, rotation, mountSocketId };
}

export function attachPartToSocket(
  blueprint: ShipBlueprint,
  parentInstanceId: string,
  parentSocketId: string,
  partId: string,
  spinSteps = 0,
  explicitInstanceId?: string
): { blueprint: ShipBlueprint; added: PlacedModule | null } {
  const parentMod = blueprint.modules.find((m) => m.instanceId === parentInstanceId);
  const parentDef = parentMod ? SHIP_PART_MAP[parentMod.partId] : undefined;
  const parentSocket = parentDef?.sockets.find((s) => s.id === parentSocketId);
  const childDef = SHIP_PART_MAP[partId];

  if (!parentMod || !parentDef || !parentSocket || !childDef) {
    return { blueprint, added: null };
  }
  if (!canAttachPartToSocket(childDef, parentSocket.kind)) {
    return { blueprint, added: null };
  }
  const occupied = getOccupiedSocketKeys(blueprint);
  if (occupied.has(`${parentInstanceId}::${parentSocketId}`)) {
    return { blueprint, added: null };
  }

  const placed = computeChildPlacement(parentMod, parentSocket, childDef, spinSteps);
  const added: PlacedModule = {
    instanceId: explicitInstanceId ?? createModuleInstanceId(childDef.code.toLowerCase()),
    partId: childDef.id,
    position: placed.position,
    rotation: placed.rotation,
    spinSteps: ((spinSteps % 4) + 4) % 4,
    parentInstanceId,
    parentSocketId,
    childMountSocketId: placed.mountSocketId,
  };

  return {
    blueprint: {
      ...blueprint,
      updatedAtIso: new Date().toISOString(),
      modules: [...blueprint.modules, added],
    },
    added,
  };
}

/**
 * Places a starting hull module into an empty assembly bay as the initial anchor.
 * Any catalog part can serve as the initial anchor — nothing is permanently bound to a Flight Deck.
 */
export function addAnchorPart(
  blueprint: ShipBlueprint,
  partId: string,
  explicitInstanceId?: string
): { blueprint: ShipBlueprint; added: PlacedModule | null } {
  const def = SHIP_PART_MAP[partId];
  if (!def) return { blueprint, added: null };

  const added: PlacedModule = {
    instanceId: explicitInstanceId ?? createModuleInstanceId(def.code.toLowerCase()),
    partId: def.id,
    position: { x: 0, y: 0, z: -4.2 },
    rotation: quatIdentity(),
    spinSteps: 0,
    parentInstanceId: null,
    parentSocketId: null,
    childMountSocketId: null,
  };

  return {
    blueprint: {
      ...blueprint,
      updatedAtIso: new Date().toISOString(),
      modules: [added],
    },
    added,
  };
}

interface UndirectedEdge {
  neighborId: string;
  mySocketId: string;
  neighborSocketId: string;
}

function buildUndirectedAdjacency(modules: PlacedModule[]): Map<string, UndirectedEdge[]> {
  const adj = new Map<string, UndirectedEdge[]>();
  for (const m of modules) {
    adj.set(m.instanceId, []);
  }
  for (const m of modules) {
    if (!m.parentInstanceId || !m.parentSocketId || !m.childMountSocketId) continue;
    const pList = adj.get(m.parentInstanceId);
    const cList = adj.get(m.instanceId);
    if (!pList || !cList) continue;
    pList.push({
      neighborId: m.instanceId,
      mySocketId: m.parentSocketId,
      neighborSocketId: m.childMountSocketId,
    });
    cList.push({
      neighborId: m.parentInstanceId,
      mySocketId: m.childMountSocketId,
      neighborSocketId: m.parentSocketId,
    });
  }
  return adj;
}

/**
 * Detaches any module — including the current anchor / Flight Deck!
 * - For non-root modules, cascades downstream to detach everything mounted onto it.
 * - For the current root anchor (parentInstanceId === null), keeps the largest connected
 *   surviving component intact in place and re-roots it so its newly freed socket opens up
 *   for any compatible replacement part. If no modules remain, the bay becomes empty.
 */
export function detachModuleCascade(
  blueprint: ShipBlueprint,
  instanceId: string
): ShipBlueprint {
  const target = blueprint.modules.find((m) => m.instanceId === instanceId);
  if (!target) {
    return blueprint;
  }

  // Non-root module: cascade-remove downstream attachments
  if (target.parentInstanceId !== null) {
    const toRemove = new Set<string>([instanceId]);
    let expanded = true;
    while (expanded) {
      expanded = false;
      for (const m of blueprint.modules) {
        if (m.parentInstanceId && toRemove.has(m.parentInstanceId) && !toRemove.has(m.instanceId)) {
          toRemove.add(m.instanceId);
          expanded = true;
        }
      }
    }

    return {
      ...blueprint,
      updatedAtIso: new Date().toISOString(),
      modules: blueprint.modules.filter((m) => !toRemove.has(m.instanceId)),
    };
  }

  // Root anchor removal: split remaining modules into connected components and keep the main hull
  const remaining = blueprint.modules.filter((m) => m.instanceId !== instanceId);
  if (remaining.length === 0) {
    return {
      ...blueprint,
      updatedAtIso: new Date().toISOString(),
      modules: [],
    };
  }

  const adj = buildUndirectedAdjacency(remaining);
  const byId = new Map(remaining.map((m) => [m.instanceId, m]));
  const visited = new Set<string>();
  const components: PlacedModule[][] = [];

  for (const m of remaining) {
    if (visited.has(m.instanceId)) continue;
    const comp: PlacedModule[] = [];
    const queue = [m.instanceId];
    visited.add(m.instanceId);
    while (queue.length > 0) {
      const curId = queue.shift()!;
      const cur = byId.get(curId);
      if (cur) comp.push(cur);
      for (const edge of adj.get(curId) ?? []) {
        if (!visited.has(edge.neighborId)) {
          visited.add(edge.neighborId);
          queue.push(edge.neighborId);
        }
      }
    }
    components.push(comp);
  }

  const scoreComponent = (comp: PlacedModule[]): number => {
    let score = comp.length * 100;
    for (const m of comp) {
      const def = SHIP_PART_MAP[m.partId];
      if (!def) continue;
      if (def.isCockpit) score += 25;
      if (def.mountKind === 'octagonal' || def.mountKind === 'root') score += 8;
      if (def.mainThrustN > 0) score += 12;
    }
    return score;
  };

  components.sort((a, b) => scoreComponent(b) - scoreComponent(a));
  const keepComp = components[0];
  const keepIds = new Set(keepComp.map((m) => m.instanceId));

  // Choose the surviving module that was directly connected to the removed root as the new anchor
  // (preferring a cockpit/octagonal hull if multiple direct children belong to the surviving component).
  const directChildren = keepComp.filter((m) => m.parentInstanceId === instanceId);
  const newRoot =
    (directChildren.length > 0 ? directChildren : keepComp).sort((a, b) => {
      const da = SHIP_PART_MAP[a.partId];
      const db = SHIP_PART_MAP[b.partId];
      const sa = (da?.isCockpit ? 40 : 0) + (da?.sockets.length ?? 0);
      const sb = (db?.isCockpit ? 40 : 0) + (db?.sockets.length ?? 0);
      return sb - sa;
    })[0];

  // Re-orient parent->child edges outward from newRoot via BFS without moving any module in space
  const rerootedMap = new Map<string, PlacedModule>();
  const bfsQueue = [newRoot.instanceId];
  const seen = new Set<string>([newRoot.instanceId]);
  rerootedMap.set(newRoot.instanceId, {
    ...newRoot,
    parentInstanceId: null,
    parentSocketId: null,
    childMountSocketId: null,
  });

  while (bfsQueue.length > 0) {
    const parentId = bfsQueue.shift()!;
    for (const edge of adj.get(parentId) ?? []) {
      if (!keepIds.has(edge.neighborId) || seen.has(edge.neighborId)) continue;
      seen.add(edge.neighborId);
      const child = byId.get(edge.neighborId)!;
      rerootedMap.set(edge.neighborId, {
        ...child,
        parentInstanceId: parentId,
        parentSocketId: edge.mySocketId,
        childMountSocketId: edge.neighborSocketId,
      });
      bfsQueue.push(edge.neighborId);
    }
  }

  return {
    ...blueprint,
    updatedAtIso: new Date().toISOString(),
    modules: keepComp.map((m) => rerootedMap.get(m.instanceId) ?? m),
  };
}

function getEffectiveMountKind(part: ShipPartDef): SocketKind {
  return part.mountKind === 'root' ? 'octagonal' : part.mountKind;
}

/**
 * Returns every catalog part compatible with replacing the given mounted module.
 * Purely data-driven from mountKind and socket compatibility so any future parts added
 * to SHIP_PART_CATALOG automatically appear here.
 */
export function findCompatibleReplacementParts(
  blueprint: ShipBlueprint,
  instanceId: string
): ShipPartDef[] {
  const target = blueprint.modules.find((m) => m.instanceId === instanceId);
  const oldDef = target ? SHIP_PART_MAP[target.partId] : undefined;
  if (!target || !oldDef) return [];

  let requiredSocketKind: SocketKind = getEffectiveMountKind(oldDef);
  if (target.parentInstanceId && target.parentSocketId) {
    const parentMod = blueprint.modules.find((m) => m.instanceId === target.parentInstanceId);
    const parentDef = parentMod ? SHIP_PART_MAP[parentMod.partId] : undefined;
    const parentSock = parentDef?.sockets.find((s) => s.id === target.parentSocketId);
    if (parentSock) {
      requiredSocketKind = parentSock.kind;
    }
  }

  return SHIP_PART_CATALOG.filter((cand) => {
    if (cand.id === oldDef.id) return false;
    return canAttachPartToSocket(cand, requiredSocketKind);
  }).sort((a, b) => {
    const aSameCat = a.category === oldDef.category ? 0 : 1;
    const bSameCat = b.category === oldDef.category ? 0 : 1;
    if (aSameCat !== bSameCat) return aSameCat - bSameCat;
    const aSameMount = a.mountKind === oldDef.mountKind ? 0 : 1;
    const bSameMount = b.mountKind === oldDef.mountKind ? 0 : 1;
    if (aSameMount !== bSameMount) return aSameMount - bSameMount;
    return a.code.localeCompare(b.code);
  });
}

/**
 * Replaces a mounted module in-place with a compatible part from the catalog, keeping any
 * compatible attached children snapped cleanly to matching sockets on the new part and
 * shifting their descendants so hull seams stay flush. Incompatible child subtrees are dropped.
 */
export function replaceModuleInPlace(
  blueprint: ShipBlueprint,
  instanceId: string,
  newPartId: string
): { blueprint: ShipBlueprint; replaced: PlacedModule | null; droppedCount: number } {
  const target = blueprint.modules.find((m) => m.instanceId === instanceId);
  const oldDef = target ? SHIP_PART_MAP[target.partId] : undefined;
  const newDef = SHIP_PART_MAP[newPartId];
  if (!target || !oldDef || !newDef || oldDef.id === newDef.id) {
    return { blueprint, replaced: null, droppedCount: 0 };
  }

  const compatible = findCompatibleReplacementParts(blueprint, instanceId);
  if (!compatible.some((p) => p.id === newPartId)) {
    return { blueprint, replaced: null, droppedCount: 0 };
  }

  let newPos: Vec3 = { ...target.position };
  let newRot: Quat = { ...target.rotation };
  let newChildMountSocketId: string | null = null;

  if (target.parentInstanceId && target.parentSocketId) {
    const parentMod = blueprint.modules.find((m) => m.instanceId === target.parentInstanceId);
    const parentDef = parentMod ? SHIP_PART_MAP[parentMod.partId] : undefined;
    const parentSock = parentDef?.sockets.find((s) => s.id === target.parentSocketId);
    if (!parentMod || !parentSock) {
      return { blueprint, replaced: null, droppedCount: 0 };
    }
    const placed = computeChildPlacement(parentMod, parentSock, newDef, target.spinSteps);
    newPos = placed.position;
    newRot = placed.rotation;
    newChildMountSocketId = placed.mountSocketId;
  }

  const replaced: PlacedModule = {
    ...target,
    partId: newDef.id,
    position: newPos,
    rotation: newRot,
    childMountSocketId: newChildMountSocketId,
  };

  // Clone modules into map so we can re-snap direct children and translate their subtrees
  const modMap = new Map<string, PlacedModule>(blueprint.modules.map((m) => [m.instanceId, { ...m }]));
  modMap.set(instanceId, replaced);

  const usedNewSockets = new Set<string>();
  if (newChildMountSocketId) usedNewSockets.add(newChildMountSocketId);

  const childrenOf = (id: string): PlacedModule[] =>
    Array.from(modMap.values()).filter((m) => m.parentInstanceId === id);

  const translateSubtree = (rootId: string, dx: number, dy: number, dz: number) => {
    const queue = [rootId];
    while (queue.length > 0) {
      const curId = queue.shift()!;
      for (const ch of childrenOf(curId)) {
        ch.position = {
          x: ch.position.x + dx,
          y: ch.position.y + dy,
          z: ch.position.z + dz,
        };
        queue.push(ch.instanceId);
      }
    }
  };

  const droppedIds = new Set<string>();
  const dropSubtree = (rootId: string) => {
    const queue = [rootId];
    while (queue.length > 0) {
      const curId = queue.shift()!;
      if (droppedIds.has(curId)) continue;
      droppedIds.add(curId);
      for (const ch of childrenOf(curId)) {
        queue.push(ch.instanceId);
      }
    }
  };

  const directChildren = childrenOf(instanceId);
  for (const ch of directChildren) {
    const oldSock = oldDef.sockets.find((s) => s.id === ch.parentSocketId);
    const chDef = SHIP_PART_MAP[ch.partId];
    if (!oldSock || !chDef) {
      dropSubtree(ch.instanceId);
      continue;
    }

    // Prefer exact socket ID match, else match closest normal direction with same socket kind
    let matchSock = newDef.sockets.find(
      (ns) => !usedNewSockets.has(ns.id) && ns.id === oldSock.id && ns.kind === oldSock.kind
    );
    if (!matchSock) {
      let bestDot = 0.78;
      for (const ns of newDef.sockets) {
        if (usedNewSockets.has(ns.id) || ns.kind !== oldSock.kind) continue;
        const d =
          ns.normal.x * oldSock.normal.x +
          ns.normal.y * oldSock.normal.y +
          ns.normal.z * oldSock.normal.z;
        if (d > bestDot) {
          bestDot = d;
          matchSock = ns;
        }
      }
    }

    if (!matchSock || !canAttachPartToSocket(chDef, matchSock.kind)) {
      dropSubtree(ch.instanceId);
      continue;
    }

    usedNewSockets.add(matchSock.id);
    const snapped = computeChildPlacement(replaced, matchSock, chDef, ch.spinSteps);
    const dx = snapped.position.x - ch.position.x;
    const dy = snapped.position.y - ch.position.y;
    const dz = snapped.position.z - ch.position.z;
    ch.parentSocketId = matchSock.id;
    ch.childMountSocketId = snapped.mountSocketId;
    ch.position = snapped.position;
    ch.rotation = snapped.rotation;
    translateSubtree(ch.instanceId, dx, dy, dz);
  }

  const nextModules = Array.from(modMap.values()).filter((m) => !droppedIds.has(m.instanceId));
  return {
    blueprint: {
      ...blueprint,
      updatedAtIso: new Date().toISOString(),
      modules: nextModules,
    },
    replaced,
    droppedCount: droppedIds.size,
  };
}

/**
 * Rotates a surface-mounted module by +90 deg around its parent socket normal.
 */
export function rotateModuleSpin(
  blueprint: ShipBlueprint,
  instanceId: string
): ShipBlueprint {
  const target = blueprint.modules.find((m) => m.instanceId === instanceId);
  if (!target || !target.parentInstanceId || !target.parentSocketId) return blueprint;

  const parentMod = blueprint.modules.find((m) => m.instanceId === target.parentInstanceId);
  const parentDef = parentMod ? SHIP_PART_MAP[parentMod.partId] : undefined;
  const parentSocket = parentDef?.sockets.find((s) => s.id === target.parentSocketId);
  const childDef = SHIP_PART_MAP[target.partId];
  if (!parentMod || !parentSocket || !childDef) return blueprint;

  const nextSpin = (target.spinSteps + 1) % 4;
  const placed = computeChildPlacement(parentMod, parentSocket, childDef, nextSpin);

  return {
    ...blueprint,
    updatedAtIso: new Date().toISOString(),
    modules: blueprint.modules.map((m) =>
      m.instanceId === instanceId
        ? { ...m, spinSteps: nextSpin, position: placed.position, rotation: placed.rotation }
        : m
    ),
  };
}

/**
 * Mirrors a lateral module (attached to a port_* or stbd_* socket) across the X=0 centerline
 * onto the opposite compatible open socket on the same parent module.
 */
export function mirrorModuleAcrossX(
  blueprint: ShipBlueprint,
  instanceId: string
): { blueprint: ShipBlueprint; mirrored: PlacedModule | null } {
  const target = blueprint.modules.find((m) => m.instanceId === instanceId);
  if (!target || !target.parentInstanceId || !target.parentSocketId) {
    return { blueprint, mirrored: null };
  }
  const parentMod = blueprint.modules.find((m) => m.instanceId === target.parentInstanceId);
  const parentDef = parentMod ? SHIP_PART_MAP[parentMod.partId] : undefined;
  const srcSocket = parentDef?.sockets.find((s) => s.id === target.parentSocketId);
  if (!parentMod || !parentDef || !srcSocket) {
    return { blueprint, mirrored: null };
  }
  if (Math.abs(srcSocket.localPos.x) < 0.2) {
    return { blueprint, mirrored: null };
  }

  // Find opposite socket on same parent with mirrored X position and matching kind
  const mirrorSock = parentDef.sockets.find(
    (s) =>
      s.id !== srcSocket.id &&
      s.kind === srcSocket.kind &&
      Math.abs(s.localPos.x + srcSocket.localPos.x) < 0.25 &&
      Math.abs(s.localPos.y - srcSocket.localPos.y) < 0.25 &&
      Math.abs(s.localPos.z - srcSocket.localPos.z) < 0.25
  );
  if (!mirrorSock) {
    return { blueprint, mirrored: null };
  }

  const res = attachPartToSocket(
    blueprint,
    parentMod.instanceId,
    mirrorSock.id,
    target.partId,
    target.spinSteps
  );
  return { blueprint: res.blueprint, mirrored: res.added };
}

// ---------- Newtonian RCS Nozzle Firing Solver ----------

export interface RcsNozzleSample {
  /** Nozzle exit position in ship-local meters */
  pos: Vec3;
  /** Unit exhaust direction in ship-local frame (direction gas shoots OUT) */
  exhaustDir: Vec3;
}

export interface RcsDemandVector {
  /** Positive = push ship RIGHT (+X) -> exhaust shoots LEFT (-X) */
  rcsLeft: number;
  /** Positive = push ship LEFT (-X) -> exhaust shoots RIGHT (+X) */
  rcsRight: number;
  /** Positive = push ship DOWN (-Y) -> exhaust shoots UP (+Y) */
  rcsUp: number;
  /** Positive = push ship UP (+Y) -> exhaust shoots DOWN (-Y) */
  rcsDown: number;
  /** Positive = push ship AFT / brake (+Z) -> exhaust shoots FORWARD (-Z) */
  rcsForward: number;
  /** Positive = push ship FORWARD (-Z) -> exhaust shoots AFT (+Z) */
  rcsAft: number;
  /** Torque around +X: +1 = nose UP, -1 = nose DOWN */
  rcsPitch: number;
  /** Torque around +Y: +1 = yaw LEFT, -1 = yaw RIGHT */
  rcsYaw: number;
  /** Torque around +Z: +1 = roll LEFT, -1 = roll RIGHT */
  rcsRoll: number;
}

export interface PrecomputedRcsTorque {
  /** Normalized torque contribution per axis (r x (-exhaustDir)) / maxAxisTorque */
  x: number;
  y: number;
  z: number;
}

/**
 * Precomputes each nozzle's unit reaction torque around the ship's center of mass:
 *   force    = -exhaustDir  (Newton's 3rd Law: thrust pushes opposite the exhaust jet)
 *   torque   = (pos - com) × force
 * Per-axis normalization keeps roll jets balanced against longer-arm pitch/yaw jets.
 */
export function computeRcsNozzleTorques(
  nozzles: readonly RcsNozzleSample[],
  centerOfMass: Vec3
): PrecomputedRcsTorque[] {
  const raw: Vec3[] = nozzles.map((n) => {
    const r: Vec3 = {
      x: n.pos.x - centerOfMass.x,
      y: n.pos.y - centerOfMass.y,
      z: n.pos.z - centerOfMass.z,
    };
    const force: Vec3 = { x: -n.exhaustDir.x, y: -n.exhaustDir.y, z: -n.exhaustDir.z };
    return crossVec(r, force);
  });

  let maxX = 0.5;
  let maxY = 0.5;
  let maxZ = 0.5;
  for (const t of raw) {
    if (Math.abs(t.x) > maxX) maxX = Math.abs(t.x);
    if (Math.abs(t.y) > maxY) maxY = Math.abs(t.y);
    if (Math.abs(t.z) > maxZ) maxZ = Math.abs(t.z);
  }

  return raw.map((t) => ({
    x: t.x / maxX,
    y: t.y / maxY,
    z: t.z / maxZ,
  }));
}

/**
 * Returns the visual plume intensity (0..1.3) for a single RCS nozzle under the given
 * translation & rotation demand. Strictly fires nozzles whose exhaust pushes the ship
 * in the requested direction / produces the requested torque.
 */
export function computeRcsNozzleIntensity(
  exhaustDir: Vec3,
  normTorque: PrecomputedRcsTorque,
  demand: RcsDemandVector
): number {
  // Desired exhaust direction (opposite the desired force on the ship):
  //   rcsRight > 0 (push ship LEFT, -X)  -> exhaust shoots RIGHT (+X)
  //   rcsLeft  > 0 (push ship RIGHT, +X) -> exhaust shoots LEFT  (-X)
  //   rcsUp    > 0 (push ship DOWN, -Y)  -> exhaust shoots UP    (+Y)
  //   rcsDown  > 0 (push ship UP, +Y)    -> exhaust shoots DOWN  (-Y)
  //   rcsAft   > 0 (push ship FWD, -Z)   -> exhaust shoots AFT   (+Z)
  //   rcsForward > 0 (push ship AFT, +Z) -> exhaust shoots FWD   (-Z)
  const exX = demand.rcsRight - demand.rcsLeft;
  const exY = demand.rcsUp - demand.rcsDown;
  const exZ = demand.rcsAft - demand.rcsForward;

  const transScore = exhaustDir.x * exX + exhaustDir.y * exY + exhaustDir.z * exZ;
  const rotScore =
    normTorque.x * demand.rcsPitch +
    normTorque.y * demand.rcsYaw +
    normTorque.z * demand.rcsRoll;

  const total = Math.max(0, transScore) + Math.max(0, rotScore);
  return total > 0.24 ? Math.min(1.3, total) : 0;
}

// ---------- Physics Compiler & Live Validation ----------

export function compileShipBlueprintToConfig(blueprint: ShipBlueprint): CorvetteConfig {
  let hullDryMassKg = 0;
  let totalPropellantKg = 0;
  let totalMainThrustN = 0;
  let totalOverburnThrustN = 0;
  let totalRcsThrustN = 0;
  let driveWeightedZ = 0;
  let driveWeightSum = 0;
  let cockpitPos: Vec3 = { x: 0, y: 0.15, z: -6.4 };
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;

  const moduleElements: ModuleMassElement[] = [];

  for (const mod of blueprint.modules) {
    const def = SHIP_PART_MAP[mod.partId];
    if (!def) continue;

    if (def.isCockpit) {
      cockpitPos = { ...mod.position };
    }

    const category: ModuleMassElement['category'] =
      def.category === 'bow'
        ? def.isCockpit
          ? 'crew'
          : 'hull'
        : def.category === 'drive'
        ? 'propulsion'
        : def.category === 'power'
        ? def.powerOutputKw > 0
          ? 'reactor'
          : 'propellant'
        : def.category === 'weapon'
        ? 'weapon'
        : def.category === 'utility' && def.rcsThrustN > 0
        ? 'propulsion'
        : 'hull';

    moduleElements.push({
      id: mod.instanceId,
      name: def.name,
      category,
      dryMassKg: def.dryMassKg,
      localOffset: { ...mod.position },
      halfExtents: { ...def.halfExtents },
      combatValue: def.combatValue,
      heatGeneration: def.heatGenKw,
      thermalCapacity: Math.max(120, def.heatDissipateKw * 2.5),
      radarSignature: def.radarSignature,
      isExplosiveAmmo: def.weaponSlots.missileCells > 0,
      requiresExteriorMount: def.mountKind === 'square' || def.mountKind === 'pylon',
    });

    hullDryMassKg += def.dryMassKg;
    totalPropellantKg += def.propellantKg;
    totalMainThrustN += def.mainThrustN;
    totalOverburnThrustN += def.overburnThrustN;
    totalRcsThrustN += def.rcsThrustN;
    if (def.mainThrustN > 0) {
      driveWeightedZ += mod.position.z * def.mainThrustN;
      driveWeightSum += def.mainThrustN;
    }

    minX = Math.min(minX, mod.position.x - def.halfExtents.x);
    maxX = Math.max(maxX, mod.position.x + def.halfExtents.x);
    minY = Math.min(minY, mod.position.y - def.halfExtents.y);
    maxY = Math.max(maxY, mod.position.y + def.halfExtents.y);
    minZ = Math.min(minZ, mod.position.z - def.halfExtents.z);
    maxZ = Math.max(maxZ, mod.position.z + def.halfExtents.z);
  }

  // Keep propellant mass centered on aggregate propellant-bearing modules
  let propWeightedX = 0;
  let propWeightedY = 0;
  let propWeightedZ = 0;
  for (const mod of blueprint.modules) {
    const def = SHIP_PART_MAP[mod.partId];
    if (!def || def.propellantKg <= 0) continue;
    propWeightedX += mod.position.x * def.propellantKg;
    propWeightedY += mod.position.y * def.propellantKg;
    propWeightedZ += mod.position.z * def.propellantKg;
  }
  const safePropCap = Math.max(1000, totalPropellantKg);
  const tankOffset: Vec3 =
    totalPropellantKg > 0
      ? {
          x: propWeightedX / totalPropellantKg,
          y: propWeightedY / totalPropellantKg,
          z: propWeightedZ / totalPropellantKg,
        }
      : { x: 0, y: 0, z: 2.0 };

  const tankId = 'modular_aggregate_propellant';
  // Inject a virtual zero-dry-mass propellant volume element so calculateShipMassProperties shifts CoM accurately
  moduleElements.push({
    id: tankId,
    name: 'Aggregate Reaction Mass Pool',
    category: 'propellant',
    dryMassKg: 0,
    localOffset: tankOffset,
    halfExtents: { x: 1.4, y: 1.2, z: 2.0 },
    combatValue: 0,
  });

  const dims: Vec3 =
    blueprint.modules.length > 0
      ? {
          x: Math.max(2, maxX - minX),
          y: Math.max(2, maxY - minY),
          z: Math.max(4, maxZ - minZ),
        }
      : { x: 6, y: 4, z: 16 };

  const effectiveMainThrust = Math.max(200000, totalMainThrustN);
  const effectiveOverburn = Math.max(effectiveMainThrust, totalOverburnThrustN);
  // Real per-axis translation authority from mounted 5,000 N RCS nozzles (~1/4 firing together per axis)
  let totalRcsNozzles = 0;
  for (const mod of blueprint.modules) {
    const def = SHIP_PART_MAP[mod.partId];
    if (def) totalRcsNozzles += def.rcsVectors.length;
  }
  const perAxisNozzles = Math.max(1, Math.round(totalRcsNozzles * 0.25));
  const rcsAuthority = Math.max(
    RCS_THRUSTER_NEWTONS_PER_NOZZLE,
    Math.min(Math.max(RCS_THRUSTER_NEWTONS_PER_NOZZLE, totalRcsThrustN), perAxisNozzles * RCS_THRUSTER_NEWTONS_PER_NOZZLE)
  );
  const nominalBurnRate = Math.max(0.25, (effectiveMainThrust / EPSTEIN_DRIVE_SPEC.ratedThrustN) * 0.88);
  const overburnRate = Math.max(
    0.5,
    (effectiveOverburn / EPSTEIN_DRIVE_SPEC.ratedThrustN) * EPSTEIN_DRIVE_SPEC.massFlowRateKgPerSec
  );

  return {
    hull: {
      id: blueprint.id,
      displayName: blueprint.name,
      hullDryMassKg: Math.max(4000, hullDryMassKg),
      dimensionsMeters: dims,
      structuralGLimit: 14.0,
    },
    mainDrive: {
      id: 'modular_drive_stack',
      displayName: 'Modular Epstein D-He3 Drive Array',
      dryMassKg: 0,
      nominalThrustN: effectiveMainThrust,
      overburnThrustN: effectiveOverburn,
      nominalStartG: 0.5,
      nominalPeakG: Math.min(2.0, Math.max(0.8, effectiveMainThrust / ((hullDryMassKg + safePropCap) * G_MPS2))),
      nominalRampSeconds: 4.0,
      overburnG: Math.min(5.0, Math.max(1.8, effectiveOverburn / ((hullDryMassKg + safePropCap) * G_MPS2))),
      nominalBurnRateKgPerSec: nominalBurnRate,
      overburnRateKgPerSec: overburnRate,
      localOffset: { x: 0, y: 0, z: driveWeightSum > 0 ? driveWeightedZ / driveWeightSum : 6.0 },
    },
    rcs: {
      id: 'modular_rcs_array',
      displayName: 'Modular Attitude RCS Network',
      dryMassKg: 0,
      translationThrustN: rcsAuthority,
      angularTorqueNm: {
        x: Math.max(1_200_000, Math.round(rcsAuthority * 65)),
        y: Math.max(1_200_000, Math.round(rcsAuthority * 65)),
        z: Math.max(520_000, Math.round(rcsAuthority * 28)),
      },
      burnRateKgPerSec: Math.max(0.4, (rcsAuthority / 20_000) * 1.4),
    },
    propellantTank: {
      id: tankId,
      displayName: 'Distributed Cryo Propellant Tanks',
      dryMassKg: 0,
      maxPropellantKg: safePropCap,
      localOffset: tankOffset,
      halfExtents: { x: 1.4, y: 1.2, z: 2.0 },
    },
    pilotSeat: {
      id: 'modular_cic_seat',
      displayName: 'Command Flight Deck Couch',
      dryMassKg: 0,
      localOffset: cockpitPos,
      sustainedSafeG: 3.8,
      criticalG: 6.5,
      gLocThresholdG: 9.8,
    },
    modules: moduleElements,
  };
}

export function evaluateShipBlueprint(blueprint: ShipBlueprint): ShipStatsSummary {
  const config = compileShipBlueprintToConfig(blueprint);
  const massProps = calculateShipMassProperties(config, config.propellantTank.maxPropellantKg);

  let powerOutputKw = 0;
  let powerDrawKw = 0;
  let heatGenKw = 0;
  let heatDissipateKw = 0;
  let pdcTurrets = 0;
  let railguns = 0;
  let missileCells = 0;
  let chaffDispensers = 0;
  let rcsPods = 0;
  let rcsNozzleCount = 0;
  let rcsThrustN = 0;
  let mainThrustN = 0;
  let overburnThrustN = 0;
  let hasCockpit = false;
  let hasMainDrive = false;

  let cotX = 0;
  let cotY = 0;
  let cotZ = 0;
  let thrustWeight = 0;

  for (const mod of blueprint.modules) {
    const def = SHIP_PART_MAP[mod.partId];
    if (!def) continue;
    powerOutputKw += def.powerOutputKw;
    powerDrawKw += def.powerDrawKw;
    heatGenKw += def.heatGenKw;
    heatDissipateKw += def.heatDissipateKw;
    pdcTurrets += def.weaponSlots.pdcTurrets;
    railguns += def.weaponSlots.railguns;
    missileCells += def.weaponSlots.missileCells;
    chaffDispensers += def.weaponSlots.chaffDispensers;
    if (def.category === 'utility' && def.rcsThrustN > 0) rcsPods += 1;
    rcsNozzleCount += def.rcsVectors.length;
    rcsThrustN += def.rcsThrustN;
    if (def.isCockpit) hasCockpit = true;
    if (def.mainThrustN > 0) {
      hasMainDrive = true;
      mainThrustN += def.mainThrustN;
      overburnThrustN += def.overburnThrustN;
      cotX += mod.position.x * def.mainThrustN;
      cotY += mod.position.y * def.mainThrustN;
      cotZ += mod.position.z * def.mainThrustN;
      thrustWeight += def.mainThrustN;
    }
  }

  const centerOfThrust: Vec3 =
    thrustWeight > 0
      ? { x: cotX / thrustWeight, y: cotY / thrustWeight, z: cotZ / thrustWeight }
      : { x: 0, y: 0, z: 0 };

  // Lateral offset from forward thrust axis (-Z) relative to CoM
  const thrustOffsetM =
    thrustWeight > 0
      ? Math.hypot(
          centerOfThrust.x - massProps.centerOfMassLocal.x,
          centerOfThrust.y - massProps.centerOfMassLocal.y
        )
      : 0;

  const nominalAccelG =
    massProps.totalMassKg > 0 ? mainThrustN / (massProps.totalMassKg * G_MPS2) : 0;
  const overburnAccelG =
    massProps.totalMassKg > 0 ? overburnThrustN / (massProps.totalMassKg * G_MPS2) : 0;
  const epsteinDryTwr =
    massProps.dryMassKg > 0 ? mainThrustN / (massProps.dryMassKg * G_MPS2) : 0;
  const rcsTotalInstalledN = rcsNozzleCount * RCS_THRUSTER_NEWTONS_PER_NOZZLE;

  const issues: ShipValidationIssue[] = [];
  if (!hasCockpit) {
    issues.push({
      id: 'no_cockpit',
      severity: 'error',
      label: 'Missing Cockpit / CIC',
      detail: 'Mount a Cabin & CIC Flight Deck or Recon/Gunship Bridge.',
    });
  }
  if (!hasMainDrive) {
    issues.push({
      id: 'no_drive',
      severity: 'error',
      label: 'Missing Main Drive',
      detail: 'Attach an Epstein Fusion Drive to an aft octagonal bulkhead.',
    });
  }
  if (massProps.propellantMassKg < 2000) {
    issues.push({
      id: 'low_prop',
      severity: 'warning',
      label: 'Low Propellant Reserve',
      detail: 'Add a Quad Cryo Tank or Truss Fuel Bay for combat endurance.',
    });
  }
  if (powerDrawKw > powerOutputKw) {
    issues.push({
      id: 'power_deficit',
      severity: 'warning',
      label: 'Reactor Power Deficit',
      detail: `Draw ${powerDrawKw} kW exceeds output ${powerOutputKw} kW.`,
    });
  }
  if (heatGenKw > heatDissipateKw) {
    issues.push({
      id: 'thermal_deficit',
      severity: 'warning',
      label: 'Insufficient Radiators',
      detail: `Heat load ${heatGenKw} kW exceeds cooling ${heatDissipateKw} kW.`,
    });
  }
  if (thrustOffsetM > 0.25) {
    issues.push({
      id: 'cot_offset',
      severity: 'warning',
      label: 'Asymmetric Thrust Vector',
      detail: `CoT offset ${thrustOffsetM.toFixed(2)} m from CoM will induce rotational torque under burn.`,
    });
  }
  if (rcsTotalInstalledN < 20_000) {
    issues.push({
      id: 'low_rcs',
      severity: 'warning',
      label: 'Low RCS Authority',
      detail: 'Add 4-Nozzle or 5-Nozzle RCS pods (5,000 N/nozzle) on bow and stern sockets.',
    });
  }

  const openSockets = findOpenSockets(blueprint);
  const flightReady = !issues.some((i) => i.severity === 'error');

  return {
    moduleCount: blueprint.modules.length,
    dryMassKg: massProps.dryMassKg,
    propellantKg: massProps.propellantMassKg,
    totalMassKg: massProps.totalMassKg,
    centerOfMass: massProps.centerOfMassLocal,
    centerOfThrust,
    thrustOffsetM,
    nominalThrustN: mainThrustN,
    overburnThrustN,
    nominalAccelG,
    overburnAccelG,
    rcsThrustN: config.rcs.translationThrustN,
    rcsNozzleCount,
    rcsPerNozzleN: RCS_THRUSTER_NEWTONS_PER_NOZZLE,
    rcsTotalInstalledN,
    epsteinDryTwr,
    powerOutputKw,
    powerDrawKw,
    heatGenKw,
    heatDissipateKw,
    pdcTurrets,
    railguns,
    missileCells,
    chaffDispensers,
    rcsPods,
    openSocketCount: openSockets.length,
    combatValue: massProps.totalCombatValue,
    dimensionsM: config.hull.dimensionsMeters,
    hasCockpit,
    hasMainDrive,
    issues,
    flightReady,
  };
}

// ---------- Starter Ship Presets (1:1 with user's Master Assembly Blueprint) ----------

function makeRootBlueprint(id: string, name: string, role: string, description: string, rootPartId: string, useLegacyCorvetteMesh = false): ShipBlueprint {
  return {
    id,
    name,
    role,
    description,
    isPreset: true,
    useLegacyCorvetteMesh,
    updatedAtIso: '2026-12-26T00:00:00.000Z',
    modules: [
      {
        instanceId: 'root_cic',
        partId: rootPartId,
        position: { x: 0, y: 0, z: -4.2 },
        rotation: quatIdentity(),
        spinSteps: 0,
        parentInstanceId: null,
        parentSocketId: null,
        childMountSocketId: null,
      },
    ],
  };
}

function buildAegisCorvettePreset(): ShipBlueprint {
  let bp = makeRootBlueprint(
    'preset_aegis_corvette',
    'Aegis Modular Corvette',
    'Balanced Escort',
    'Master assembly blueprint combining M-01 through M-09: torpedo prow, CIC deck, hardpoint ammo spine, reactor bay, Epstein drive, twin aux pods, PDCs, missile pod, and quad RCS.',
    'm02_cabin_cic',
    false
  );

  // Chain axial hull spine
  bp = attachPartToSocket(bp, 'root_cic', 'fwd_bow', 'm01_prow_torpedo', 0, 'm01_bow').blueprint;
  bp = attachPartToSocket(bp, 'root_cic', 'aft_oct', 'm03_spine_hardpoint', 0, 'm03_mid').blueprint;
  bp = attachPartToSocket(bp, 'm03_mid', 'aft_oct', 'm04_reactor_bay', 0, 'm04_rx').blueprint;
  bp = attachPartToSocket(bp, 'm04_rx', 'aft_oct', 'm05_main_drive', 0, 'm05_eng').blueprint;

  // Aux engine & fuel pods on lateral pylon collars
  bp = attachPartToSocket(bp, 'm04_rx', 'port_pylon', 'm06_aux_engine_pod', 0, 'm06_port').blueprint;
  bp = attachPartToSocket(bp, 'm04_rx', 'stbd_pylon', 'm06_aux_engine_pod', 0, 'm06_stbd').blueprint;

  // Dorsal twin PDC turrets (CIC + Midship spine)
  bp = attachPartToSocket(bp, 'root_cic', 'dorsal_sq', 'm07_pdc_twin', 0, 'm07_cic_top').blueprint;
  bp = attachPartToSocket(bp, 'm03_mid', 'dorsal_sq', 'm07_pdc_twin', 0, 'm07_mid_top').blueprint;

  // Ventral missile & chaff pod + ventral PDC
  bp = attachPartToSocket(bp, 'm03_mid', 'ventral_sq', 'm08_missile_pod', 0, 'm08_mid_bot').blueprint;
  bp = attachPartToSocket(bp, 'root_cic', 'ventral_sq', 'w01_pdc_rotary', 0, 'w01_cic_bot').blueprint;

  // Port & Starboard 4-nozzle RCS pods on CIC cheeks & midship spine
  bp = attachPartToSocket(bp, 'root_cic', 'port_sq', 'm09_rcs_quad', 0, 'm09_cic_port').blueprint;
  bp = attachPartToSocket(bp, 'root_cic', 'stbd_sq', 'm09_rcs_quad', 0, 'm09_cic_stbd').blueprint;
  bp = attachPartToSocket(bp, 'm03_mid', 'port_sq', 'm09_rcs_quad', 0, 'm09_mid_port').blueprint;
  bp = attachPartToSocket(bp, 'm03_mid', 'stbd_sq', 'm09_rcs_quad', 0, 'm09_mid_stbd').blueprint;

  return bp;
}

function buildKestrelReconPreset(): ShipBlueprint {
  let bp = makeRootBlueprint(
    'preset_kestrel_recon',
    'Kestrel Recon Frigate',
    'High-G Scout',
    'Stripped lightweight patrol frame pairing an AWACS sensor spine with a high-thrust compact drive bell and extended truss fuel bay.',
    'm02_cabin_cic',
    false
  );

  bp = attachPartToSocket(bp, 'root_cic', 'fwd_bow', 'p04_prow_patrol', 0, 'k_bow').blueprint;
  bp = attachPartToSocket(bp, 'root_cic', 'aft_oct', 's05_spine_awacs', 0, 'k_awacs').blueprint;
  bp = attachPartToSocket(bp, 'k_awacs', 'aft_oct', 'm04_reactor_bay', 0, 'k_rx').blueprint;
  bp = attachPartToSocket(bp, 'k_rx', 'aft_oct', 'd02_drive_vernier', 0, 'k_eng').blueprint;

  bp = attachPartToSocket(bp, 'root_cic', 'dorsal_sq', 'u03_sensor_turret', 0, 'k_sens').blueprint;
  bp = attachPartToSocket(bp, 'root_cic', 'ventral_sq', 'w01_pdc_rotary', 0, 'k_pdc_bot').blueprint;
  bp = attachPartToSocket(bp, 'root_cic', 'port_sq', 'u01_rcs_penta', 0, 'k_rcs_p').blueprint;
  bp = attachPartToSocket(bp, 'root_cic', 'stbd_sq', 'u01_rcs_penta', 0, 'k_rcs_s').blueprint;
  bp = attachPartToSocket(bp, 'k_awacs', 'port_sq', 'm08_missile_pod', 0, 'k_msl_p').blueprint;
  bp = attachPartToSocket(bp, 'k_awacs', 'stbd_sq', 'm08_missile_pod', 0, 'k_msl_s').blueprint;

  return bp;
}

function buildBastionCruiserPreset(): ShipBlueprint {
  let bp = makeRootBlueprint(
    'preset_bastion_cruiser',
    'Bastion Missile Cruiser',
    'Heavy Gunship',
    'Broadside combat frame anchored by a 16-cell VLS spine, quad cryo tanks, heavy reactor core, twin-nozzle drive block, and twin aux nacelles.',
    'p03_cabin_gunship',
    false
  );

  bp = attachPartToSocket(bp, 'root_cic', 'fwd_bow', 'p02_prow_heavy', 0, 'b_bow').blueprint;
  bp = attachPartToSocket(bp, 'root_cic', 'aft_oct', 's01_spine_vls', 0, 'b_vls').blueprint;
  bp = attachPartToSocket(bp, 'b_vls', 'aft_oct', 'pw01_quad_tanks', 0, 'b_tanks').blueprint;
  bp = attachPartToSocket(bp, 'b_tanks', 'aft_oct', 'pw02_heavy_core', 0, 'b_rx').blueprint;
  bp = attachPartToSocket(bp, 'b_rx', 'aft_oct', 'd01_drive_twin', 0, 'b_eng').blueprint;

  // Aux engines flanking both VLS spine and reactor
  bp = attachPartToSocket(bp, 'b_rx', 'port_pylon', 'm06_aux_engine_pod', 0, 'b_aux_rp').blueprint;
  bp = attachPartToSocket(bp, 'b_rx', 'stbd_pylon', 'm06_aux_engine_pod', 0, 'b_aux_rs').blueprint;

  // Heavy defense & missile turrets
  bp = attachPartToSocket(bp, 'b_vls', 'dorsal_sq', 'w03_vls_turret', 0, 'b_vls_top').blueprint;
  bp = attachPartToSocket(bp, 'b_vls', 'ventral_sq', 'w02_pdc_dome', 0, 'b_dome_bot').blueprint;
  bp = attachPartToSocket(bp, 'root_cic', 'ventral_sq', 'w04_rail_turret', 0, 'b_rail_bot').blueprint;
  bp = attachPartToSocket(bp, 'b_rx', 'dorsal_sq', 'u02_radiator_array', 0, 'b_rad_top').blueprint;
  bp = attachPartToSocket(bp, 'b_tanks', 'dorsal_sq', 'w02_pdc_dome', 0, 'b_dome_aft').blueprint;

  // Heavy RCS coverage
  bp = attachPartToSocket(bp, 'root_cic', 'port_sq', 'u01_rcs_penta', 0, 'b_rcs_p').blueprint;
  bp = attachPartToSocket(bp, 'root_cic', 'stbd_sq', 'u01_rcs_penta', 0, 'b_rcs_s').blueprint;
  bp = attachPartToSocket(bp, 'b_bow', 'port_sq', 'm09_rcs_quad', 0, 'b_brp').blueprint;
  bp = attachPartToSocket(bp, 'b_bow', 'stbd_sq', 'm09_rcs_quad', 0, 'b_brs').blueprint;

  return bp;
}

export const STARTER_SHIP_PRESETS: ShipBlueprint[] = [
  buildAegisCorvettePreset(),
  buildKestrelReconPreset(),
  buildBastionCruiserPreset(),
];

export function cloneBlueprint(bp: ShipBlueprint): ShipBlueprint {
  return {
    ...bp,
    modules: bp.modules.map((m) => ({
      ...m,
      position: { ...m.position },
      rotation: { ...m.rotation },
    })),
  };
}

// ---------- LocalStorage Persistence ----------

export function loadCustomBlueprints(): ShipBlueprint[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_SHIPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ShipBlueprint =>
        Boolean(item) && typeof item.id === 'string' && typeof item.name === 'string' && Array.isArray(item.modules)
    );
  } catch {
    return [];
  }
}

export function saveCustomBlueprint(bp: ShipBlueprint): ShipBlueprint[] {
  const existing = loadCustomBlueprints().filter((item) => item.id !== bp.id);
  const saved: ShipBlueprint = {
    ...cloneBlueprint(bp),
    isPreset: false,
    useLegacyCorvetteMesh: false,
    updatedAtIso: new Date().toISOString(),
  };
  const next = [saved, ...existing].slice(0, 16);
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(CUSTOM_SHIPS_STORAGE_KEY, JSON.stringify(next));
  }
  return next;
}

// ---------- Dynamic Mounted Weapon Hardpoint Extraction ----------

export type ShipWeaponKind =
  | 'pdc_twin'
  | 'pdc_rotary'
  | 'gatling_dome'
  | 'flak_twin'
  | 'bridge_turret'
  | 'bow_cannon'
  | 'torpedo_tube'
  | 'missile_pod'
  | 'vls_turret'
  | 'spine_railgun';

export type WeaponReticleStyle =
  | 'crosshair'
  | 'dual_small'
  | 'flak'
  | 'diamond'
  | 'bracket'
  | 'rail';

export interface ShipWeaponHardpoint {
  id: string;
  instanceId: string;
  partId: string;
  code: string;
  label: string;
  weaponKind: ShipWeaponKind;
  reticleStyle: WeaponReticleStyle;
  aimable: boolean;
  /** Module mount position in ship-local meters */
  localMountPos: Vec3;
  /** Exact muzzle spawn offsets in ship-local meters */
  localMuzzleOffsets: Vec3[];
  /** Default boresight direction unit vector in ship-local space */
  localDir: Vec3;
  /** Outward mount normal unit vector in ship-local space */
  outwardNormalLocal: Vec3;
}

/**
 * Extracts every actual mounted weapon emitter from a blueprint so HUD reticules,
 * animations, and projectile/missile spawns match the player's real ship layout 1:1.
 */
export function extractShipWeaponHardpoints(blueprint: ShipBlueprint): ShipWeaponHardpoint[] {
  const result: ShipWeaponHardpoint[] = [];
  const toShipPos = (mod: PlacedModule, local: Vec3): Vec3 => {
    const r = rotateVec(local, mod.rotation);
    return { x: mod.position.x + r.x, y: mod.position.y + r.y, z: mod.position.z + r.z };
  };
  const toShipDir = (mod: PlacedModule, local: Vec3): Vec3 => normalizeVec(rotateVec(local, mod.rotation));

  for (const mod of blueprint.modules) {
    const def = SHIP_PART_MAP[mod.partId];
    if (!def) continue;
    const arch = def.archetype;
    const hh = def.halfExtents.y;
    const hz = def.halfExtents.z;

    if (arch === 'weapon_pdc_twin') {
      result.push({
        id: mod.instanceId,
        instanceId: mod.instanceId,
        partId: mod.partId,
        code: 'PDC',
        label: def.shortName,
        weaponKind: 'pdc_twin',
        reticleStyle: 'crosshair',
        aimable: true,
        localMountPos: toShipPos(mod, { x: 0, y: 0.28, z: 0 }),
        localMuzzleOffsets: [
          toShipPos(mod, { x: -0.2, y: 0.34, z: -1.4 }),
          toShipPos(mod, { x: 0.2, y: 0.34, z: -1.4 }),
        ],
        localDir: toShipDir(mod, { x: 0, y: 0.14, z: -1 }),
        outwardNormalLocal: toShipDir(mod, { x: 0, y: 1, z: 0 }),
      });
    } else if (arch === 'weapon_pdc_rotary') {
      result.push({
        id: mod.instanceId,
        instanceId: mod.instanceId,
        partId: mod.partId,
        code: 'ROT',
        label: def.shortName,
        weaponKind: 'pdc_rotary',
        reticleStyle: 'crosshair',
        aimable: true,
        localMountPos: toShipPos(mod, { x: 0, y: 0.34, z: 0 }),
        localMuzzleOffsets: [toShipPos(mod, { x: 0, y: 0.42, z: -1.55 })],
        localDir: toShipDir(mod, { x: 0, y: 0.14, z: -1 }),
        outwardNormalLocal: toShipDir(mod, { x: 0, y: 1, z: 0 }),
      });
    } else if (arch === 'weapon_pdc_dome') {
      result.push({
        id: mod.instanceId,
        instanceId: mod.instanceId,
        partId: mod.partId,
        code: 'GAT',
        label: def.shortName,
        weaponKind: 'gatling_dome',
        reticleStyle: 'dual_small',
        aimable: true,
        localMountPos: toShipPos(mod, { x: 0, y: 0.24, z: 0 }),
        localMuzzleOffsets: [
          toShipPos(mod, { x: -0.34, y: 0.16, z: -1.42 }),
          toShipPos(mod, { x: 0.34, y: 0.16, z: -1.42 }),
        ],
        localDir: toShipDir(mod, { x: 0, y: 0.14, z: -1 }),
        outwardNormalLocal: toShipDir(mod, { x: 0, y: 1, z: 0 }),
      });
    } else if (arch === 'weapon_flak_twin' || arch === 'weapon_rail_turret') {
      result.push({
        id: mod.instanceId,
        instanceId: mod.instanceId,
        partId: mod.partId,
        code: 'FLAK',
        label: def.shortName,
        weaponKind: 'flak_twin',
        reticleStyle: 'flak',
        aimable: true,
        localMountPos: toShipPos(mod, { x: 0, y: 0.32, z: 0 }),
        localMuzzleOffsets: [
          toShipPos(mod, { x: -0.24, y: 0.34, z: -1.68 }),
          toShipPos(mod, { x: 0.24, y: 0.34, z: -1.68 }),
        ],
        localDir: toShipDir(mod, { x: 0, y: 0.12, z: -1 }),
        outwardNormalLocal: toShipDir(mod, { x: 0, y: 1, z: 0 }),
      });
    } else if (arch === 'cabin_gunship') {
      result.push({
        id: `${mod.instanceId}_cupola`,
        instanceId: mod.instanceId,
        partId: mod.partId,
        code: 'BRG',
        label: 'Bridge Twin Gun',
        weaponKind: 'bridge_turret',
        reticleStyle: 'crosshair',
        aimable: true,
        localMountPos: toShipPos(mod, { x: 0, y: hh + 0.34, z: -0.1 }),
        localMuzzleOffsets: [
          toShipPos(mod, { x: -0.24, y: hh + 0.36, z: -1.56 }),
          toShipPos(mod, { x: 0.24, y: hh + 0.36, z: -1.56 }),
        ],
        localDir: toShipDir(mod, { x: 0, y: 0.08, z: -1 }),
        outwardNormalLocal: toShipDir(mod, { x: 0, y: 1, z: 0 }),
      });
    } else if (arch === 'prow_torpedo') {
      result.push({
        id: `${mod.instanceId}_cannons`,
        instanceId: mod.instanceId,
        partId: mod.partId,
        code: 'CAN',
        label: 'Bow Twin Cannons',
        weaponKind: 'bow_cannon',
        reticleStyle: 'bracket',
        aimable: false,
        localMountPos: toShipPos(mod, { x: 0, y: -0.22, z: -hz }),
        localMuzzleOffsets: [
          toShipPos(mod, { x: -0.42, y: -0.22, z: -hz - 1.82 }),
          toShipPos(mod, { x: 0.42, y: -0.22, z: -hz - 1.82 }),
        ],
        localDir: toShipDir(mod, { x: 0, y: 0, z: -1 }),
        outwardNormalLocal: toShipDir(mod, { x: 0, y: 0, z: -1 }),
      });
      result.push({
        id: `${mod.instanceId}_torp`,
        instanceId: mod.instanceId,
        partId: mod.partId,
        code: 'TORP',
        label: 'Torpedo Tubes',
        weaponKind: 'torpedo_tube',
        reticleStyle: 'diamond',
        aimable: false,
        localMountPos: toShipPos(mod, { x: 0, y: -hh * 0.72, z: -0.75 }),
        localMuzzleOffsets: [
          toShipPos(mod, { x: -0.48, y: -hh * 0.72, z: -0.92 }),
          toShipPos(mod, { x: 0.48, y: -hh * 0.72, z: -0.92 }),
        ],
        localDir: toShipDir(mod, { x: 0, y: 0, z: -1 }),
        outwardNormalLocal: toShipDir(mod, { x: 0, y: -0.15, z: -1 }),
      });
    } else if (arch === 'prow_patrol') {
      result.push({
        id: `${mod.instanceId}_cannons`,
        instanceId: mod.instanceId,
        partId: mod.partId,
        code: 'CAN',
        label: 'Patrol Bow Cannons',
        weaponKind: 'bow_cannon',
        reticleStyle: 'bracket',
        aimable: false,
        localMountPos: toShipPos(mod, { x: 0, y: -0.22, z: -hz }),
        localMuzzleOffsets: [
          toShipPos(mod, { x: -0.42, y: -0.22, z: -hz - 1.82 }),
          toShipPos(mod, { x: 0.42, y: -0.22, z: -hz - 1.82 }),
        ],
        localDir: toShipDir(mod, { x: 0, y: 0, z: -1 }),
        outwardNormalLocal: toShipDir(mod, { x: 0, y: 0, z: -1 }),
      });
    } else if (arch === 'weapon_missile_pod') {
      result.push({
        id: mod.instanceId,
        instanceId: mod.instanceId,
        partId: mod.partId,
        code: 'MSL',
        label: def.shortName,
        weaponKind: 'missile_pod',
        reticleStyle: 'diamond',
        aimable: false,
        localMountPos: toShipPos(mod, { x: 0, y: 0.28, z: -0.99 }),
        localMuzzleOffsets: [
          toShipPos(mod, { x: -0.22, y: 0.42, z: -1.06 }),
          toShipPos(mod, { x: 0.22, y: 0.42, z: -1.06 }),
          toShipPos(mod, { x: -0.22, y: 0.14, z: -1.06 }),
          toShipPos(mod, { x: 0.22, y: 0.14, z: -1.06 }),
        ],
        localDir: toShipDir(mod, { x: 0, y: 0, z: -1 }),
        outwardNormalLocal: toShipDir(mod, { x: 0, y: 0.2, z: -1 }),
      });
    } else if (arch === 'weapon_vls_turret') {
      result.push({
        id: mod.instanceId,
        instanceId: mod.instanceId,
        partId: mod.partId,
        code: 'VLS',
        label: def.shortName,
        weaponKind: 'vls_turret',
        reticleStyle: 'diamond',
        aimable: true,
        localMountPos: toShipPos(mod, { x: 0, y: 0.42, z: -0.71 }),
        localMuzzleOffsets: [
          toShipPos(mod, { x: -0.35, y: 0.56, z: -0.82 }),
          toShipPos(mod, { x: 0.35, y: 0.56, z: -0.82 }),
          toShipPos(mod, { x: -0.35, y: 0.28, z: -0.82 }),
          toShipPos(mod, { x: 0.35, y: 0.28, z: -0.82 }),
        ],
        localDir: toShipDir(mod, { x: 0, y: 0.18, z: -1 }),
        outwardNormalLocal: toShipDir(mod, { x: 0, y: 1, z: 0 }),
      });
    } else if (arch === 'spine_railgun') {
      result.push({
        id: `${mod.instanceId}_rail`,
        instanceId: mod.instanceId,
        partId: mod.partId,
        code: 'RAIL',
        label: 'Spine Railgun',
        weaponKind: 'spine_railgun',
        reticleStyle: 'rail',
        aimable: false,
        localMountPos: toShipPos(mod, { x: 0, y: hh + 0.08, z: -hz }),
        localMuzzleOffsets: [toShipPos(mod, { x: 0, y: hh + 0.08, z: -hz - 0.1 })],
        localDir: toShipDir(mod, { x: 0, y: 0, z: -1 }),
        outwardNormalLocal: toShipDir(mod, { x: 0, y: 0, z: -1 }),
      });
    }
  }

  return result;
}

export function deleteCustomBlueprint(id: string): ShipBlueprint[] {
  const next = loadCustomBlueprints().filter((item) => item.id !== id);
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(CUSTOM_SHIPS_STORAGE_KEY, JSON.stringify(next));
  }
  return next;
}
