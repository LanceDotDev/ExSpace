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

/**
 * Normalizes a quaternion to unit length, returning the identity quaternion
 * if its magnitude is degenerate.
 */
export function normalizeQuat(q: Quat): Quat {
  const len = Math.sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w);
  if (len <= 1e-10) return { x: 0, y: 0, z: 0, w: 1 };
  const invLen = 1 / len;
  return { x: q.x * invLen, y: q.y * invLen, z: q.z * invLen, w: q.w * invLen };
}

/**
 * Multiplies two quaternions (Hamilton product `a * b`).
 */
export function multiplyQuat(a: Quat, b: Quat): Quat {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}

/**
 * Rotates a ship-local vector into world space using orientation quaternion `q`.
 * Uses the Rodrigues-style vector expansion `v + 2*w*(u x v) + 2*(u x (u x v))`
 * without converting `q` to a 3x3 matrix.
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
 * Rotates a world-space vector into ship-local space using `conjugate(q)`
 * computed inline to avoid allocating a temporary quaternion on hot paths.
 */
export function inverseRotateVec3ByQuat(v: Vec3, q: Quat): Vec3 {
  const ux = -q.x;
  const uy = -q.y;
  const uz = -q.z;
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
 * Integrates orientation quaternion using ship-local angular velocity `omegaLocal` (rad/s)
 * over timestep `dt` via right-multiplication `q * dq`.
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
 * Computes squared shortest distance from point `p` to line segment `ab`.
 * Written with scalar arithmetic (zero heap allocations) for hot swept-hit loops.
 */
export function segmentToPointDistSq(a: Vec3, b: Vec3, p: Vec3): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const apx = p.x - a.x;
  const apy = p.y - a.y;
  const apz = p.z - a.z;

  const abLenSq = abx * abx + aby * aby + abz * abz;
  if (abLenSq <= 1e-8) {
    return apx * apx + apy * apy + apz * apz;
  }

  let t = (apx * abx + apy * aby + apz * abz) / abLenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;

  const dx = p.x - (a.x + abx * t);
  const dy = p.y - (a.y + aby * t);
  const dz = p.z - (a.z + abz * t);
  return dx * dx + dy * dy + dz * dz;
}
