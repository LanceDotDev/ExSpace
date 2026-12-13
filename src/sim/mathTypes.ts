export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

/**
 * 64-bit double-precision world coordinates (mirrors Unity DoubleVector3).
 */
export interface DoubleVector3 {
  x: number;
  y: number;
  z: number;
}

export const ZERO_VEC3: Vec3 = { x: 0, y: 0, z: 0 };
export const IDENTITY_QUAT: Quat = { x: 0, y: 0, z: 0, w: 1 };

export function vec3(x = 0, y = 0, z = 0): Vec3 {
  return { x, y, z };
}

export function addVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function subVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scaleVec3(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function dotVec3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function crossVec3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function lengthSqVec3(v: Vec3): number {
  return v.x * v.x + v.y * v.y + v.z * v.z;
}

export function lengthVec3(v: Vec3): number {
  return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
}

export function normalizeVec3(v: Vec3): Vec3 {
  const len = lengthVec3(v);
  if (len <= 1e-8) return { x: 0, y: 0, z: 0 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function normalizeQuat(q: Quat): Quat {
  const len = Math.hypot(q.x, q.y, q.z, q.w);
  if (len <= 1e-10) return { x: 0, y: 0, z: 0, w: 1 };
  return { x: q.x / len, y: q.y / len, z: q.z / len, w: q.w / len };
}

export function multiplyQuat(a: Quat, b: Quat): Quat {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}

/**
 * Rotates a ship-local vector into world space using orientation quaternion q.
 */
export function rotateVec3ByQuat(v: Vec3, q: Quat): Vec3 {
  const ux = q.x;
  const uy = q.y;
  const uz = q.z;
  const s = q.w;

  const uvx = uy * v.z - uz * v.y;
  const uvy = uz * v.x - ux * v.z;
  const uvz = ux * v.y - uy * v.x;

  const uuvx = uy * uvz - uz * uvy;
  const uuvy = uz * uvx - ux * uvz;
  const uuvz = ux * uvy - uy * uvx;

  return {
    x: v.x + 2 * (s * uvx + uuvx),
    y: v.y + 2 * (s * uvy + uuvy),
    z: v.z + 2 * (s * uvz + uuvz),
  };
}

/**
 * Rotates a world-space vector into ship-local space using conjugate(q).
 */
export function inverseRotateVec3ByQuat(v: Vec3, q: Quat): Vec3 {
  return rotateVec3ByQuat(v, { x: -q.x, y: -q.y, z: -q.z, w: q.w });
}

/**
 * Integrates orientation quaternion using ship-local angular velocity omega (rad/s).
 */
export function integrateQuatLocalOmega(q: Quat, omegaLocal: Vec3, dt: number): Quat {
  const speed = lengthVec3(omegaLocal);
  if (speed <= 1e-8) return q;
  const halfAngle = 0.5 * speed * dt;
  const sinHalf = Math.sin(halfAngle);
  const cosHalf = Math.cos(halfAngle);
  const inv = 1 / speed;
  const dq: Quat = {
    x: omegaLocal.x * inv * sinHalf,
    y: omegaLocal.y * inv * sinHalf,
    z: omegaLocal.z * inv * sinHalf,
    w: cosHalf,
  };
  return normalizeQuat(multiplyQuat(q, dq));
}

/**
 * Shortest distance from point P to line segment AB (used for swept gate detection).
 */
export function segmentToPointDistSq(a: Vec3, b: Vec3, p: Vec3): number {
  const ab = subVec3(b, a);
  const ap = subVec3(p, a);
  const abLenSq = lengthSqVec3(ab);
  if (abLenSq <= 1e-8) return lengthSqVec3(ap);
  const t = clamp(dotVec3(ap, ab) / abLenSq, 0, 1);
  const closest = addVec3(a, scaleVec3(ab, t));
  return lengthSqVec3(subVec3(p, closest));
}
