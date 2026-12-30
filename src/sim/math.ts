// Small vector and rotation helpers, so the simulation never needs Three.js.
export interface Vec { x: number; y: number; z: number }
export interface Quat { x: number; y: number; z: number; w: number }

export const v3 = (x = 0, y = 0, z = 0): Vec => ({ x, y, z });
export const add = (a: Vec, b: Vec): Vec => v3(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub = (a: Vec, b: Vec): Vec => v3(a.x - b.x, a.y - b.y, a.z - b.z);
export const mul = (a: Vec, s: number): Vec => v3(a.x * s, a.y * s, a.z * s);
/** a + b * s */
export const mad = (a: Vec, b: Vec, s: number): Vec => v3(a.x + b.x * s, a.y + b.y * s, a.z + b.z * s);
export const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: Vec, b: Vec): Vec => v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const len = (a: Vec): number => Math.hypot(a.x, a.y, a.z);
export const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const copy = (a: Vec): Vec => v3(a.x, a.y, a.z);
export const mix = (a: Vec, b: Vec, t: number): Vec => v3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
export const norm = (a: Vec, fallback: Vec = v3(0, 1, 0)): Vec => { const l = len(a); return l > 1e-9 ? mul(a, 1 / l) : fallback; };
export const limit = (a: Vec, max: number): Vec => { const l = len(a); return l > max ? mul(a, max / l) : a; };
export const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
export const smoothstep = (lo: number, hi: number, x: number): number => { const t = clamp((x - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };

export const quat = (x = 0, y = 0, z = 0, w = 1): Quat => ({ x, y, z, w });
export const qcopy = (q: Quat): Quat => quat(q.x, q.y, q.z, q.w);
export const qconj = (q: Quat): Quat => quat(-q.x, -q.y, -q.z, q.w);
export const qmul = (a: Quat, b: Quat): Quat => quat(
  a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
);
export const qnorm = (q: Quat): Quat => { const l = Math.hypot(q.x, q.y, q.z, q.w) || 1; return quat(q.x / l, q.y / l, q.z / l, q.w / l); };
export function rotate(q: Quat, a: Vec): Vec {
  const tx = 2 * (q.y * a.z - q.z * a.y), ty = 2 * (q.z * a.x - q.x * a.z), tz = 2 * (q.x * a.y - q.y * a.x);
  return v3(a.x + q.w * tx + q.y * tz - q.z * ty, a.y + q.w * ty + q.z * tx - q.x * tz, a.z + q.w * tz + q.x * ty - q.y * tx);
}
export const unrotate = (q: Quat, a: Vec): Vec => rotate(qconj(q), a);
export function axisAngle(axis: Vec, angle: number): Quat {
  const n = norm(axis), s = Math.sin(angle / 2);
  return quat(n.x * s, n.y * s, n.z * s, Math.cos(angle / 2));
}
/** The rotation as one vector: its direction is the axis, its length the angle (always the short way round). */
export function toRotVec(q: Quat): Vec {
  const sign = q.w < 0 ? -1 : 1;
  const s = Math.hypot(q.x, q.y, q.z);
  if (s < 1e-9) return v3();
  return mul(v3(q.x, q.y, q.z), (sign * 2 * Math.atan2(s, Math.abs(q.w))) / s);
}
export const fromRotVec = (r: Vec): Quat => { const a = len(r); return a < 1e-9 ? quat() : axisAngle(r, a); };
/** The rotation that turns direction a into direction b. */
export function between(a: Vec, b: Vec): Quat {
  const d = dot(a, b);
  if (d < -0.99999) return axisAngle(Math.abs(a.x) < 0.9 ? cross(a, v3(1)) : cross(a, v3(0, 1)), Math.PI);
  const c = cross(a, b);
  return qnorm(quat(c.x, c.y, c.z, 1 + d));
}

/** The rotation whose X, Y and Z axes are these three. */
export function fromBasis(x: Vec, y: Vec, z: Vec): Quat {
  const t = x.x + y.y + z.z;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; return qnorm(quat((y.z - z.y) / s, (z.x - x.z) / s, (x.y - y.x) / s, s / 4)); }
  if (x.x > y.y && x.x > z.z) { const s = Math.sqrt(1 + x.x - y.y - z.z) * 2; return qnorm(quat(s / 4, (y.x + x.y) / s, (z.x + x.z) / s, (y.z - z.y) / s)); }
  if (y.y > z.z) { const s = Math.sqrt(1 + y.y - x.x - z.z) * 2; return qnorm(quat((y.x + x.y) / s, s / 4, (z.y + y.z) / s, (z.x - x.z) / s)); }
  const s = Math.sqrt(1 + z.z - x.x - y.y) * 2;
  return qnorm(quat((z.x + x.z) / s, (z.y + y.z) / s, s / 4, (x.y - y.x) / s));
}

/** Solves M x = b, where M is given as a function that multiplies a vector. */
export function solve3(m: (a: Vec) => Vec, b: Vec): Vec {
  const c0 = m(v3(1, 0, 0)), c1 = m(v3(0, 1, 0)), c2 = m(v3(0, 0, 1));
  const det = dot(c0, cross(c1, c2));
  if (Math.abs(det) < 1e-24) return v3();
  return v3(dot(b, cross(c1, c2)) / det, dot(c0, cross(b, c2)) / det, dot(c0, cross(c1, b)) / det);
}
