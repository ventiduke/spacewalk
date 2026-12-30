// The test yard: two trusses, a station module, loose things of four weights, and a coworker who is no help at all.
import { createRng } from "../rng";
import { axisAngle, between, dist, mad, mul, norm, sub, v3, type Vec } from "./math";
import { Sim } from "./sim";
import { part, type Part, type Rail } from "./space";

const Y = v3(0, 1, 0);
/** A tube from a to b. */
function tube(a: Vec, b: Vec, radius: number, look: string, extra: Partial<Part> = {}): Part {
  return part("capsule", v3(radius, dist(a, b)), mul(v3(a.x + b.x, a.y + b.y, a.z + b.z), 0.5), look, { rot: between(Y, norm(sub(b, a))), ...extra });
}

/** A square lattice beam along X. */
function truss(length: number, half: number, bays: number): Part[] {
  const out: Part[] = [], L = length / 2, corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
  for (const [y, z] of corners) out.push(tube(v3(-L, y * half, z * half), v3(L, y * half, z * half), 0.07, "truss"));
  for (let i = 0; i <= bays; i++) {
    const x = -L + (length * i) / bays;
    corners.forEach(([y, z], c) => {
      const [y2, z2] = corners[(c + 1) % 4];
      out.push(tube(v3(x, y * half, z * half), v3(x, y2 * half, z2 * half), 0.05, "truss"));
      if (i < bays) {
        const flip = (i + c) % 2;
        out.push(tube(v3(x + (flip ? length / bays : 0), y * half, z * half), v3(x + (flip ? 0 : length / bays), y2 * half, z2 * half), 0.04, "strut"));
      }
    });
  }
  return out;
}

const RAIL = 0.035;
/** A handrail through these points, with a post to the structure at each `posts` entry. */
function handrail(points: Vec[], closed = false): { rail: Rail; parts: Part[] } {
  const parts: Part[] = [];
  for (let i = 0; i < points.length - (closed ? 0 : 1); i++) parts.push(tube(points[i], points[(i + 1) % points.length], RAIL, "rail", { handhold: true }));
  return { rail: { points, closed }, parts };
}
const post = (a: Vec, b: Vec) => tube(a, b, 0.025, "strut");

/** A ladder along X: two side rails and rungs, standing off the surface towards +Z. */
function ladder(from: number, to: number, z: number, half: number): Part[] {
  const out: Part[] = [];
  for (const y of [-0.26, 0.26]) out.push(tube(v3(from, y, z), v3(to, y, z), 0.03, "ladder", { handhold: true }));
  const rungs = Math.round((to - from) / 0.42);
  for (let i = 0; i <= rungs; i++) { const x = from + ((to - from) * i) / rungs; out.push(tube(v3(x, -0.26, z), v3(x, 0.26, z), 0.025, "ladder", { handhold: true })); }
  for (const x of [from, to]) for (const y of [-0.26, 0.26]) { out.push(post(v3(x, y, z), v3(x, y * 3, half))); }
  return out;
}

/** The four weights, each with its own size. */
export const LOOSE = {
  duck: { name: "Rubber duck", mass: 1, parts: [
    part("sphere", v3(0.13), v3(0, 0, 0), "duck"), part("sphere", v3(0.085), v3(0, 0.15, -0.06), "duck"),
    part("box", v3(0.07, 0.03, 0.07), v3(0, 0.14, -0.16), "beak", { ghost: true })] },
  thermos: { name: "Thermos", mass: 1, parts: [part("cylinder", v3(0.06, 0.26), v3(), "thermos"), part("cylinder", v3(0.05, 0.06), v3(0, 0.16, 0), "dark")] },
  toolbox: { name: "Toolbox", mass: 20, parts: [
    part("box", v3(0.55, 0.28, 0.3), v3(), "toolbox"), tube(v3(-0.16, 0.24, 0), v3(0.16, 0.24, 0), 0.025, "dark", { handhold: true }),
    tube(v3(-0.16, 0.14, 0), v3(-0.16, 0.24, 0), 0.02, "dark"), tube(v3(0.16, 0.14, 0), v3(0.16, 0.24, 0), 0.02, "dark")] },
  battery: { name: "Battery", mass: 200, parts: [
    part("box", v3(0.95, 0.95, 0.95), v3(), "battery"),
    ...[-1, 1].flatMap((s) => [tube(v3(-0.28, 0.2, s * 0.58), v3(0.28, 0.2, s * 0.58), 0.028, "rail", { handhold: true }),
      tube(v3(-0.28, 0.2, s * 0.46), v3(-0.28, 0.2, s * 0.58), 0.024, "strut"), tube(v3(0.28, 0.2, s * 0.46), v3(0.28, 0.2, s * 0.58), 0.024, "strut")])] },
  tank: { name: "Fuel tank", mass: 5000, parts: [
    part("capsule", v3(0.95, 2.2), v3(), "tank"),
    ...[-1, 1].flatMap((s) => [tube(v3(s * 1.1, -0.9, 0), v3(s * 1.1, 0.9, 0), 0.032, "rail", { handhold: true }),
      tube(v3(s * 0.92, -0.9, 0), v3(s * 1.1, -0.9, 0), 0.026, "strut"), tube(v3(s * 0.92, 0.9, 0), v3(s * 1.1, 0.9, 0), 0.026, "strut")])] },
};

export function createYard(seed: number): Sim {
  const sim = new Sim(), random = createRng(seed);
  const wobble = (size: number) => v3((random() * 2 - 1) * size, (random() * 2 - 1) * size, (random() * 2 - 1) * size);

  sim.addAstronaut("You", v3(1.6, 1.55, 1.06), axisAngle(v3(1), -0.42));

  // Truss A: a module at one end, and one long handrail from the module, along the top, and round the far end.
  const main = handrail([v3(-13.6, 2.42, 0), v3(-8.5, 2.42, 0), v3(-7.6, 1.08, 0), v3(7.9, 1.08, 0), v3(8.45, 0.6, 0), v3(8.45, -0.9, 0)]);
  const ring = handrail(Array.from({ length: 28 }, (_, i) => { const a = (i / 28) * Math.PI * 2; return v3(-12.4, Math.cos(a) * 2.42, Math.sin(a) * 2.42); }), true);
  sim.space.add({
    name: "Truss A", kind: "station", mass: 60000, keepStation: true, bounce: 0.2, rails: [main.rail, ring.rail],
    parts: [
      ...truss(16, 0.8, 10), ...main.parts, ...ring.parts, ...ladder(1, 7.2, 1.02, 0.8),
      ...[-7.2, -4, -0.8, 2.4, 5.6].flatMap((x) => [post(v3(x, 1.08, 0), v3(x, 0.8, 0.8)), post(v3(x, 1.08, 0), v3(x, 0.8, -0.8))]),
      post(v3(8.45, 0.6, 0), v3(8, 0.8, 0.8)), post(v3(8.45, -0.9, 0), v3(8, -0.8, -0.8)),
      ...[-13.4, -11, -8.8].map((x) => post(v3(x, 2.42, 0), v3(x, 2.05, 0))),
      ...[1, 3, 5, 7].map((i) => { const a = (i / 8) * Math.PI * 2; return post(v3(-12.4, Math.cos(a) * 2.42, Math.sin(a) * 2.42), v3(-12.4, Math.cos(a) * 2.05, Math.sin(a) * 2.05)); }),
      part("cylinder", v3(2.1, 5.6), v3(-11.2, 0, 0), "module", { rot: axisAngle(v3(0, 0, 1), Math.PI / 2), smooth: true }),
      part("cylinder", v3(1.4, 0.7), v3(-8.2, 0, 0), "hatch", { rot: axisAngle(v3(0, 0, 1), Math.PI / 2) }),
      part("cylinder", v3(1.2, 0.5), v3(-14.2, 0, 0), "hatch", { rot: axisAngle(v3(0, 0, 1), Math.PI / 2) }),
    ],
  });

  // Truss B: upright, 14 m away, with solar wings that are smooth.
  const mast = handrail([v3(-6.6, 0, -1.0), v3(6.6, 0, -1.0)]);
  sim.space.add({
    name: "Truss B", kind: "station", mass: 30000, keepStation: true, bounce: 0.2, rails: [mast.rail],
    pos: v3(0.5, 1, -15), rot: axisAngle(v3(0, 0, 1), Math.PI / 2),
    parts: [
      ...truss(14, 0.7, 9), ...mast.parts, ...ladder(-6, 6, 0.92, 0.7),
      ...[-6, -3, 0, 3, 6].flatMap((x) => [post(v3(x, 0, -1), v3(x, 0.7, -0.7)), post(v3(x, 0, -1), v3(x, -0.7, -0.7))]),
      ...[-1, 1].flatMap((s) => [
        tube(v3(4.6, s * 0.7, 0), v3(4.6, s * 9.6, 0), 0.07, "truss"),
        part("box", v3(3.4, 7.6, 0.06), v3(4.6, s * 5.6, 0), "solar", { smooth: true }),
      ]),
    ],
  });

  const loose = (kind: keyof typeof LOOSE, x: number, y: number, z: number) =>
    sim.space.add({ ...LOOSE[kind], pos: v3(x, y, z), rot: axisAngle(norm(wobble(1)), random() * 6), vel: wobble(0.04), spin: wobble(0.12) });
  loose("duck", 0.7, 2.1, -0.9);
  loose("duck", 3.4, 3.2, -5);
  loose("thermos", 3.1, 2.5, -0.7);
  loose("thermos", -3, 2.6, 1.2);
  loose("toolbox", -0.2, 2.2, 0.9);
  loose("toolbox", 4.4, 2.4, -1.6);
  loose("toolbox", -1.6, 3.6, -12.4);
  loose("battery", 3.9, 2.5, 1.9);
  loose("battery", -4.4, 2.6, -1.8);
  loose("battery", 3, -1.5, -13);
  loose("tank", 6.8, 1.5, -7);

  const dave = sim.addAstronaut("Dave", v3(-2.4, 3.1, -4.6), axisAngle(v3(0.4, 1, 0.3), 2.4), true);
  const spin = v3(0.12, 0.2, -0.08), middle = dave.thing.body.translation();
  for (const t of sim.things) if (t.owner === dave.index) {
    const p = t.body.translation(), r = v3(p.x - middle.x, p.y - middle.y, p.z - middle.z);
    t.body.setAngvel(spin, true);
    t.body.setLinvel(mad(v3(spin.y * r.z - spin.z * r.y, spin.z * r.x - spin.x * r.z, spin.x * r.y - spin.y * r.x), v3(0.02, -0.01, 0.03), 1), true);
  }
  // Settle the physics engine's lookup tables, so the very first tick can already find handholds.
  sim.space.world.propagateModifiedBodyPositionsToColliders();
  return sim;
}
