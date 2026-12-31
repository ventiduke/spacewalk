// Building blocks for structures: tubes, lattice beams, handrails, ladders and equipment boxes.
import { add, axisAngle, between, cross, dist, fromBasis, mad, mul, norm, quat, rotate, sub, v3, type Vec } from "./math";
import { part, type Part, type Rail } from "./space";

export const Y = v3(0, 1, 0);
/** A tube from a to b. */
export function tube(a: Vec, b: Vec, radius: number, look: string, extra: Partial<Part> = {}): Part {
  return part("capsule", v3(radius, dist(a, b)), mul(v3(a.x + b.x, a.y + b.y, a.z + b.z), 0.5), look, { rot: between(Y, norm(sub(b, a))), ...extra });
}

/** A square lattice beam along X. */
export function truss(length: number, half: number, bays: number): Part[] {
  const out: Part[] = [], L = length / 2, corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
  for (const [y, z] of corners) out.push(tube(v3(-L, y * half, z * half), v3(L, y * half, z * half), 0.07, "truss", { bar: true }));
  for (let i = 0; i <= bays; i++) {
    const x = -L + (length * i) / bays;
    corners.forEach(([y, z], c) => {
      const [y2, z2] = corners[(c + 1) % 4];
      out.push(tube(v3(x, y * half, z * half), v3(x, y2 * half, z2 * half), 0.05, "truss", { bar: true }));
      if (i < bays) {
        const flip = (i + c) % 2;
        out.push(tube(v3(x + (flip ? length / bays : 0), y * half, z * half), v3(x + (flip ? 0 : length / bays), y2 * half, z2 * half), 0.04, "strut"));
      }
    });
  }
  return out;
}

export const RAIL = 0.035;
/** A yellow handrail through these points. Hands, the strap, tethers and the hook all hold on to it. */
export function handrail(points: Vec[], closed = false): { rail: Rail; parts: Part[] } {
  const parts: Part[] = [];
  for (let i = 0; i < points.length - (closed ? 0 : 1); i++) parts.push(tube(points[i], points[(i + 1) % points.length], RAIL, "rail", { handhold: true, clip: true }));
  return { rail: { points, closed }, parts };
}
export const post = (a: Vec, b: Vec) => tube(a, b, 0.025, "strut");

/** A ladder along X: two side rails and rungs, standing off the surface towards +Z. */
export function ladder(from: number, to: number, z: number, half: number): Part[] {
  const out: Part[] = [];
  for (const y of [-0.26, 0.26]) out.push(tube(v3(from, y, z), v3(to, y, z), 0.03, "ladder", { handhold: true }));
  const rungs = Math.round((to - from) / 0.42);
  for (let i = 0; i <= rungs; i++) { const x = from + ((to - from) * i) / rungs; out.push(tube(v3(x, -0.26, z), v3(x, 0.26, z), 0.025, "ladder", { handhold: true })); }
  for (const x of [from, to]) for (const y of [-0.26, 0.26]) { out.push(post(v3(x, y, z), v3(x, y * 3, half))); }
  return out;
}

/** An equipment box bolted to a structure. Only a few have a handle. `out` is the side that faces away from it. */
export function locker(at: Vec, size: Vec, out: Vec, handle = false): Part[] {
  if (!handle) return [part("box", size, at, "locker")];
  const across = Math.abs(out.y) > 0.5 || Math.abs(out.z) > 0.5 ? v3(1) : v3(0, 1, 0);
  const face = mad(at, out, (Math.abs(out.x) * size.x + Math.abs(out.y) * size.y + Math.abs(out.z) * size.z) / 2), grip = mad(face, out, 0.12);
  const a = mad(grip, across, -0.17), b = mad(grip, across, 0.17);
  return [part("box", size, at, "locker"), tube(a, b, 0.027, "ladder", { handhold: true }), post(mad(a, out, -0.12), a), post(mad(b, out, -0.12), b)];
}

/** A solar wing along Y: two blankets with a lattice mast between them. `up` is 1 or -1. `turn` tilts it towards the sun. */
export function wing(base: Vec, up: number, length: number, width: number, turn = 0): Part[] {
  const rot = axisAngle(Y, turn), c = Math.cos(turn), s = Math.sin(turn);
  const at = (x: number, y: number, z = 0) => v3(base.x + x * c + z * s, base.y + up * y, base.z - x * s + z * c), out: Part[] = [];
  out.push(part("box", v3(0.34, length, 0.34), at(0, length / 2), "lattice", { rot }));
  for (const m of [-1, 1]) {
    const x = m * (width / 2 + 0.24);
    out.push(part("box", v3(width, length - 0.5, 0.06), at(x, length / 2), "solar", { rot }));
    for (const e of [-1, 1]) out.push(part("box", v3(0.07, length - 0.5, 0.075), at(x + (e * width) / 2, length / 2), "kapton", { rot, ghost: true }));
  }
  for (const y of [0.15, length - 0.15]) out.push(part("box", v3(width * 2 + 0.7, 0.2, 0.24), at(0, y), "casing", { rot }));
  return out;
}
/** A steel walkway plate for magnetic boots, on short feet. `size.y` is its thickness, and +Y (turned by `rot`) is up. */
export function deck(at: Vec, size: Vec, rot = quat()): Part[] {
  const spot = (x: number, y: number, z: number) => add(at, rotate(rot, v3(x, y, z))), long = Math.max(1, Math.round(size.x / 1.6)), out: Part[] = [];
  out.push(part("box", size, at, "deck", { rot, steel: true }));
  for (const s of [-1, 1]) out.push(part("box", v3(size.x, size.y + 0.012, 0.05), spot(0, 0, s * (size.z / 2 - 0.025)), "dark", { rot, ghost: true }));
  for (let i = 0; i <= long; i++) out.push(part("box", v3(0.06, 0.05, size.z * 0.96), spot(-size.x / 2 + 0.08 + ((size.x - 0.16) * i) / long, -0.04, 0), "strut", { rot, ghost: true }));
  return out;
}
/** A tether point: a yellow ring on a striped plate, with small lamps. `at` is the back of the plate, `out` the way it faces. */
export function anchor(at: Vec, out: Vec): Part[] {
  const across = Math.abs(out.x) > 0.7 ? Y : v3(1), side = cross(out, across), rot = fromBasis(across, cross(out, across), out), spot = (x: number, y: number, z: number) => add(add(mul(across, x), mul(side, y)), mad(at, out, z));
  return [
    part("box", v3(0.4, 0.4, 0.035), spot(0, 0, 0.018), "anchor", { rot, clip: true }),
    part("torus", v3(0.105, 0.019), spot(0, 0, 0.09), "rail", { ghost: true, rot }),
    { ...tube(spot(-0.06, 0, 0.17), spot(0.06, 0, 0.17), 0.035, "rail", { handhold: true, clip: true }), unseen: true },
    part("box", v3(0.09, 0.07, 0.05), spot(0, 0, 0.05), "gunmetal", { rot, ghost: true }),
    ...[[-1, -1], [1, 1]].map(([x, y]) => part("sphere", v3(0.022), spot(x * 0.165, y * 0.165, 0.04), "beacon", { ghost: true })),
  ];
}
export const ALONG_X = axisAngle(v3(0, 0, 1), -Math.PI / 2), ALONG_Z = axisAngle(v3(1), Math.PI / 2);
