// The big station behind the yard, after the reference picture: a long truss with solar wings, modules, a ring and docked ships.
// It is one solid body. You can fly over, hook onto it and climb all of it.
import { ALONG_X, ALONG_Z, anchor, handrail, ladder, locker, post, tube, truss, wing } from "./build";
import { add, axisAngle, qmul, rotate, v3, type Quat, type Vec } from "./math";
import type { Sim } from "./sim";
import { part, type Part, type Rail } from "./space";

/** The spaceplane is drawn as one smooth shape. The simulation uses a few simple ones. Its nose points along -Z here. */
export const PLANE = { pos: v3(5, -11.6, 11), rot: qmul(axisAngle(v3(0, 1, 0), Math.PI + 0.5), axisAngle(v3(1), 0)) };
const RING = { at: v3(5, -3.2, 5.2), radius: 9.4, tube: 1.35, pieces: 28 };

const moved = (parts: Part[], by: Vec, rot?: Quat): Part[] => parts.map((p) => ({ ...p, pos: add(rot ? rotate(rot, p.pos) : p.pos, by), rot: rot ? qmul(rot, p.rot) : p.rot }));

/** A round module along Z (or X) with narrower ends and metal bands. */
function module(at: Vec, length: number, radius: number, look: string, along: Quat = ALONG_Z): Part[] {
  const one = (y: number) => add(at, rotate(along, v3(0, y, 0))), flip = qmul(along, axisAngle(v3(1), Math.PI)), body = length / 2 - 0.45;
  return [
    part("cylinder", v3(radius, body * 2), at, look, { rot: along }),
    part("frustum", v3(radius, 0.45, radius * 0.62), one(body + 0.225), "alu", { rot: along }), part("frustum", v3(radius, 0.45, radius * 0.62), one(-body - 0.225), "alu", { rot: flip }),
    ...[-body, -body * 0.36, body * 0.36, body].map((y) => part("cylinder", v3(radius + 0.045, 0.1), one(y), "band", { rot: along, ghost: true })),
    ...[-1, 1].map((s) => part("cylinder", v3(radius * 0.55, 0.3), one(s * (length / 2 + 0.05)), "hatch", { rot: along })),
  ];
}
/** Handrails along a module that runs along Z. */
function sideRails(at: Vec, length: number, radius: number, turns: number[], rails: Rail[]): Part[] {
  return turns.flatMap((t) => {
    const a = t * Math.PI * 2, p = (r: number, z: number) => v3(at.x + Math.cos(a) * r, at.y + Math.sin(a) * r, at.z + z), h = length / 2 - 0.7, r = handrail([p(radius + 0.16, -h), p(radius + 0.16, h)]);
    rails.push(r.rail);
    return [...r.parts, ...[-h, 0, h].map((z) => post(p(radius + 0.16, z), p(radius - 0.05, z)))];
  });
}

export function addStation(sim: Sim) {
  const parts: Part[] = [], rails: Rail[] = [], put = (...p: Part[]) => parts.push(...p);

  // The long truss: closed boxes with equipment, joined by open lattice.
  for (const [from, to] of [[-6, 6], [9, 17], [-17, -9], [19.5, 28], [-28, -19.5]]) {
    const l = to - from, x = (from + to) / 2;
    put(part("box", v3(l, 1.5, 1.4), v3(x, 0, 0), "trussbox", { steel: true }));
    for (const [y, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) put(tube(v3(from, y * 0.95, z * 0.9), v3(to, y * 0.95, z * 0.9), 0.07, "truss", { bar: true }));
    for (let i = 0, n = Math.round(l / 2); i <= n; i++) for (const z of [-0.9, 0.9]) put(post(v3(from + (l * i) / n, -0.95, z), v3(from + (l * i) / n, 0.95, z)));
    for (let i = 0, n = Math.floor(l / 2.6); i < n; i++) {
      const at = from + 1.3 + (l - 2.6) * (n > 1 ? i / (n - 1) : 0.5), k = Math.abs(Math.round(at * 7)) % 5;
      put(...locker(v3(at, 0.05, 0.98), v3(0.9 + k * 0.12, 0.7 + (k % 3) * 0.12, 0.4), v3(0, 0, 1)));
      if (k !== 2) put(...locker(v3(at + 0.4, 0.96, -0.1), v3(0.8 + (k % 2) * 0.5, 0.36, 0.8), v3(0, 1, 0)));
      if (k !== 3) put(...locker(v3(at - 0.3, -0.98, 0.1), v3(1.1, 0.4, 0.7 + k * 0.07), v3(0, -1, 0)));
    }
    if (Math.abs(x) > 18) continue;
    const top = handrail([v3(x - 2.5, 1.2, 0.72), v3(x + 2.5, 1.2, 0.72)]);
    rails.push(top.rail);
    put(...top.parts, ...[x - 2.4, x, x + 2.4].map((q) => post(v3(q, 1.2, 0.72), v3(q, 0.9, 0.85))));
  }
  for (const [x, l] of [[7.5, 3], [-7.5, 3], [18.25, 2.5], [-18.25, 2.5]]) {
    put(...moved(truss(l, 0.8, 2), v3(x, 0, 0)), part("cylinder", v3(0.62, l + 0.2), v3(x, 0, 0), "casing", { rot: ALONG_X }));
    for (const s of [-1, 1]) put(part("cylinder", v3(1.02, 0.16), v3(x + (s * l) / 2, 0, 0), "band", { rot: ALONG_X }));
  }

  // Solar wings, each on its own joint, and white radiators folded like paper.
  for (const s of [-1, 1]) for (const x of [21.6, 27]) for (const up of [-1, 1]) {
    put(part("cylinder", v3(0.42, 1.3), v3(s * x, up * 1.4, 0), "casing"), part("cylinder", v3(0.55, 0.18), v3(s * x, up * 1.95, 0), "band"));
    put(...wing(v3(s * x, up * 2.1, 0), up, 17, 2.1, 0.42));
  }
  for (const x of [-5.2, 12.6]) for (let k = -1; k <= 1; k++) {
    put(tube(v3(x + k * 2.1, 0.1, -0.7), v3(x + k * 2.1, 0.1, -1.6), 0.07, "truss"));
    for (let i = 0; i < 6; i++) put(part("box", v3(1.86, 0.05, 1.72), v3(x + k * 2.1, 0.1 + (i % 2 ? 0.16 : -0.16) * 0.6, -2.4 - i * 1.66), "radiator", { rot: axisAngle(v3(1), i % 2 ? 0.17 : -0.17) }));
  }

  // The modules hang under the truss, one behind the other along Z.
  const line = (z: number) => v3(5, -3.2, z), one = module(line(0), 4.6, 2, "alu"), lab = module(line(5.2), 5.4, 1.95, "module"), node = module(line(10.4), 4.6, 2, "alu"), rear = module(line(-4.9), 4.8, 1.85, "module");
  put(...one, ...lab, ...node, ...rear, part("cylinder", v3(0.75, 1), v3(5, -1.2, 0), "casing"), tube(v3(4, -0.9, 0.9), v3(3.8, -2, 1.4), 0.06, "strut"), tube(v3(6, -0.9, 0.9), v3(6.2, -2, 1.4), 0.06, "strut"));
  put(...sideRails(line(5.2), 5.4, 1.95, [0.12, 0.62], rails), ...sideRails(line(10.4), 4.6, 2, [0.37], rails), ...sideRails(line(-4.9), 4.8, 1.85, [0.1], rails));
  put(...module(v3(9.6, -3.2, 10.4), 4.6, 1.75, "module", ALONG_X), ...module(v3(9.4, -3.2, 0), 4.2, 1.7, "alu", ALONG_X));
  // A soft, inflated module on the other side.
  put(part("cylinder", v3(1.05, 0.7), v3(2.7, -3.2, 10.4), "hatch", { rot: ALONG_X }), part("sphere", v3(2.05), v3(-0.1, -3.2, 10.4), "quilt"), part("sphere", v3(1.95), v3(0.95, -3.2, 10.4), "quilt"), part("sphere", v3(1.95), v3(-1.1, -3.2, 10.4), "quilt"), part("cylinder", v3(0.8, 0.3), v3(-3.1, -3.2, 10.4), "hatch", { rot: ALONG_X }));
  // A lookout with windows on top of the front node.
  put(part("frustum", v3(1.25, 0.7, 0.8), v3(5, -0.95, 10.4), "alu"), part("cylinder", v3(0.6, 0.06), v3(5, -0.6, 10.4), "glass", { ghost: true }));
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; put(part("box", v3(0.62, 0.42, 0.05), v3(5 + Math.sin(a) * 0.98, -0.96, 10.4 + Math.cos(a) * 0.98), "glass", { ghost: true, rot: qmul(axisAngle(v3(0, 1, 0), a), axisAngle(v3(1), -0.57)) })); }

  // The ring, with rooms in it, held by two walkable spokes and two open ones.
  const { at, radius, pieces } = RING;
  put(part("torus", v3(radius, RING.tube), at, "ring", { ghost: true, rot: ALONG_Z }));
  for (let i = 0; i < pieces; i++) {
    const a = (i / pieces) * Math.PI * 2, out = v3(Math.cos(a), Math.sin(a), 0), rot = axisAngle(v3(0, 0, 1), a), p = (r: number, z: number) => v3(at.x + out.x * r, at.y + out.y * r, at.z + z);
    put(part("cylinder", v3(RING.tube, (2 * Math.PI * radius) / pieces + 0.12), p(radius, 0), "ring", { rot, unseen: true }));
    if (i % 2 === 0) put(part("cylinder", v3(RING.tube + 0.06, 0.16), p(radius, 0), "band", { rot, ghost: true }));
    else {
      const k = (i * 5) % 7;
      for (const w of [-0.34, 0.34]) if ((k + (w > 0 ? 1 : 0)) % 4) { const b = a + w / radius * 1.5; put(part("box", v3(0.34, 0.24, 0.06), v3(at.x + Math.cos(b) * (radius + 0.12), at.y + Math.sin(b) * (radius + 0.12), at.z + RING.tube - 0.005), k % 3 ? "window" : "glass", { rot: axisAngle(v3(0, 0, 1), b), ghost: true })); }
      put(part("box", v3(0.3, 1.1, 1.2), p(radius + RING.tube, 0), k % 2 ? "locker" : "trussbox", { rot }));
      if (i % 4 !== 1) continue;
      const h = handrail([-0.8, 0, 0.8].map((w) => { const b = a + w / radius; return v3(at.x + Math.cos(b) * (radius - 0.9), at.y + Math.sin(b) * (radius - 0.9), at.z + RING.tube * 0.86 + 0.14); }));
      rails.push(h.rail);
      put(...h.parts, ...[0, 2].map((q) => { const v = h.rail.points[q]; return post(v, v3(v.x, v.y, v.z - 0.3)); }));
    }
  }
  for (const s of [-1, 1]) {
    const rim = radius - RING.tube + 0.1, mid = (rim + 1.9) / 2, l = rim - 1.9;
    put(part("cylinder", v3(0.55, l), v3(at.x + s * mid, at.y, at.z), "casing", { rot: ALONG_X }), ...[0.25, 0.5, 0.75].map((t) => part("cylinder", v3(0.62, 0.12), v3(at.x + s * (1.9 + l * t), at.y, at.z), "band", { rot: ALONG_X, ghost: true })));
    // The upright spokes pass in front of the truss.
    put(...moved(truss(l, 0.4, 7), v3(at.x, at.y + s * mid, at.z), axisAngle(v3(0, 0, 1), Math.PI / 2)), part("cylinder", v3(0.3, l), v3(at.x, at.y + s * mid, at.z), "casing"));
    for (const t of [-1, 1]) put(tube(v3(at.x + s * 1.3, at.y + t * 1.3, at.z + 0.6), v3(at.x + s * 5.75, at.y + t * 5.75, at.z), 0.045, "truss"));
  }

  // Tether points: on the bands of the long truss, and on the ring.
  put(...[-19.5, -9, 6, 19.5].flatMap((x) => anchor(v3(x, 0, 1.02), v3(0, 0, 1))), ...[-1, 1].flatMap((s) => anchor(v3(at.x, at.y + s * radius, at.z + RING.tube), v3(0, 0, 1))));

  // Ships: a capsule at the back, a cargo craft on top of it, and a spaceplane below.
  put(part("frustum", v3(1.75, 2.6, 0.9), v3(5, -3.2, -9), "shell", { rot: axisAngle(v3(1), Math.PI / 2) }), part("cylinder", v3(1.78, 2.2), v3(5, -3.2, -11.4), "darkpanel", { rot: ALONG_Z }), part("cylinder", v3(1.82, 0.14), v3(5, -3.2, -10.3), "band", { rot: ALONG_Z, ghost: true }));
  put(part("cylinder", v3(0.7, 1), v3(5, -5.3, -4.9), "hatch"), part("cylinder", v3(1.3, 3.4), v3(5, -7.5, -4.9), "shell"), part("frustum", v3(1.3, 0.8, 0.7), v3(5, -5.5, -4.9), "alu"), part("frustum", v3(1.3, 0.8, 0.8), v3(5, -9.6, -4.9), "darkpanel", { rot: axisAngle(v3(1), Math.PI) }));
  for (const s of [-1, 1]) put(part("box", v3(4.2, 1.5, 0.06), v3(5 + s * 3.6, -8, -4.9), "bluesolar"), part("box", v3(4.2, 0.08, 0.1), v3(5 + s * 3.6, -8, -4.9), "truss", { ghost: true }));
  put(part("cylinder", v3(1, 1.3), v3(5, -5.7, 11), "casing"), part("cylinder", v3(1.35, 2.2), v3(5, -7.4, 11), "module"), part("cylinder", v3(1.4, 0.2), v3(5, -6.4, 11), "foil", { ghost: true }), part("cylinder", v3(0.8, 1.7), v3(5, -9.3, 11), "hatch"));
  put(...moved([
    part("capsule", v3(1.15, 4.2), v3(0, 0, 0.3), "unseen", { rot: ALONG_Z, unseen: true }), part("box", v3(5.4, 0.3, 2.6), v3(0, -0.5, 2), "unseen", { unseen: true }),
    ...[-1, 1].map((s) => part("box", v3(0.2, 1.9, 1.3), v3(s * 2.9, 0.45, 2.9), "unseen", { unseen: true, rot: axisAngle(v3(0, 0, 1), -s * 0.45) })),
  ], PLANE.pos, PLANE.rot));

  // A robot arm on the truss, dishes, antennas, a ladder.
  const joints = [v3(-3.4, 0.9, 0.3), v3(-3.4, 2, 0.3), v3(-0.4, 5.6, 1.6), v3(2.2, 3.4, 5.6), v3(2.2, 2.6, 6)];
  for (let i = 0; i < 4; i++) put(tube(joints[i], joints[i + 1], i === 1 || i === 2 ? 0.17 : 0.2, "shell"));
  for (const j of joints.slice(1)) put(part("sphere", v3(0.3), j, "casing"));
  put(part("cylinder", v3(0.24, 0.5), v3(2.2, 2.3, 6), "hatch"));
  for (const [x, z, h] of [[-10.5, 0.4, 2.6], [15, -0.3, 2.2]]) put(tube(v3(x, 0.8, z), v3(x, h, z), 0.05, "truss"), part("frustum", v3(0.15, 0.3, 0.75), v3(x, h + 0.2, z + 0.1), "shell", { rot: axisAngle(v3(1), 0.7) }), tube(v3(x, h + 0.2, z + 0.1), v3(x, h + 0.75, z + 0.6), 0.02, "strut"));
  for (const [x, y, z] of [[7.2, -4.4, 12.4], [2.9, -2, 12.5], [6.4, -1.2, -7]]) put(tube(v3(x, y, z), v3(x + (x - 5) * 0.6, y + (y + 3.2) * 0.8, z + 0.4), 0.02, "strut"));
  put(...moved(ladder(-5, 5, 1.05, 0.75), v3(-13, 0, 0)).filter((p) => Math.abs(p.pos.x + 13) < 4));

  sim.space.add({ name: "Station", kind: "station", mass: 300000, keepStation: true, bounce: 0.2, rails, parts, pos: v3(12, 11, -46), rot: qmul(axisAngle(v3(0, 1, 0), 0.12), axisAngle(v3(1), 0.12)) });
}
