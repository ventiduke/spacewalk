// The test yard: two trusses, a station module, loose things of four weights, and a coworker who is no help at all.
import { createRng } from "../rng";
import { anchor, deck, handrail, ladder, locker, post, truss, tube, wing } from "./build";
import { add, axisAngle, mad, norm, quat, rotate, v3, type Quat, type Vec } from "./math";
import { Sim } from "./sim";
import { part, type Part } from "./space";
import { addPanel } from "./bolts";
import { Job } from "./job";
import { addRobotArm } from "./robot";
import { addStation } from "./station";

/** Each weight has its own size. */
export const LOOSE = {
  duck: { name: "Rubber duck", mass: 1, parts: [
    part("sphere", v3(0.13), v3(0, 0, 0), "duck"), part("sphere", v3(0.085), v3(0, 0.15, -0.06), "duck"),
    part("box", v3(0.07, 0.03, 0.07), v3(0, 0.14, -0.16), "beak", { ghost: true })] },
  thermos: { name: "Thermos", mass: 1, parts: [part("cylinder", v3(0.06, 0.26), v3(), "thermos"), part("cylinder", v3(0.05, 0.06), v3(0, 0.16, 0), "dark")] },
  pipe: { name: "Pipe", mass: 8, parts: [part("cylinder", v3(0.05, 2.4), v3(), "truss"), part("cylinder", v3(0.075, 0.12), v3(0, 1.1, 0), "ladder"), part("cylinder", v3(0.075, 0.12), v3(0, -1.1, 0), "ladder")] },
  drum: { name: "Cable drum", mass: 45, parts: [part("cylinder", v3(0.2, 0.4), v3(), "ladder"), part("cylinder", v3(0.36, 0.05), v3(0, 0.22, 0), "dark"), part("cylinder", v3(0.36, 0.05), v3(0, -0.22, 0), "dark")] },
  toolbox: { name: "Toolbox", mass: 20, parts: [
    part("box", v3(0.55, 0.28, 0.3), v3(), "toolbox"), tube(v3(-0.16, 0.24, 0), v3(0.16, 0.24, 0), 0.025, "dark", { handhold: true }),
    tube(v3(-0.16, 0.14, 0), v3(-0.16, 0.24, 0), 0.02, "dark"), tube(v3(0.16, 0.14, 0), v3(0.16, 0.24, 0), 0.02, "dark")] },
  battery: { name: "Battery", mass: 200, parts: [
    part("box", v3(0.95, 0.95, 0.95), v3(), "battery"),
    ...[-1, 1].flatMap((s) => [tube(v3(-0.28, 0.2, s * 0.58), v3(0.28, 0.2, s * 0.58), 0.028, "rail", { handhold: true, clip: true }),
      tube(v3(-0.28, 0.2, s * 0.46), v3(-0.28, 0.2, s * 0.58), 0.024, "strut"), tube(v3(0.28, 0.2, s * 0.46), v3(0.28, 0.2, s * 0.58), 0.024, "strut")])] },
  tank: { name: "Fuel tank", mass: 5000, parts: [
    part("capsule", v3(0.95, 2.2), v3(), "tank"),
    ...[-1, 1].flatMap((s) => [tube(v3(s * 1.1, -0.9, 0), v3(s * 1.1, 0.9, 0), 0.032, "rail", { handhold: true, clip: true }),
      tube(v3(s * 0.92, -0.9, 0), v3(s * 1.1, -0.9, 0), 0.026, "strut"), tube(v3(s * 0.92, 0.9, 0), v3(s * 1.1, 0.9, 0), 0.026, "strut")])] },
};

/** An open box, 1.1 by 0.8 m, with room inside. Its open side faces +Y. */
function cabinet(at: Vec, rot: Quat = quat()): Part[] {
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) => part("box", v3(w, h, d), add(at, rotate(rot, v3(x, y, z))), "trussbox", { rot });
  return [box(1.1, 0.03, 0.8, 0, -0.165, 0), box(0.04, 0.34, 0.8, -0.53, 0, 0), box(0.04, 0.34, 0.8, 0.53, 0, 0), box(1.02, 0.34, 0.04, 0, 0, -0.38), box(1.02, 0.34, 0.04, 0, 0, 0.38)];
}

/** Where the new control unit waits (on truss B), and the frame it belongs in, beside a thruster (on truss A). Each on its own plate. */
const RACK = v3(-3.4, 0, 0.86), DOCK = v3(6.42, 0.965, 0.64);
const plate = (at: Vec, rot: Quat = quat()): Part[] => [part("box", v3(0.86, 0.04, 0.72), add(at, rotate(rot, v3(0, -0.045, 0))), "dock", { rot })];

/** The faulty thrusters, on top of truss A near both ends. */
const THRUSTERS = [v3(7.4, 1.06, 0.62), v3(-3.6, 1.06, -0.62)];

export function createYard(seed: number): Sim {
  const sim = new Sim(seed), random = createRng(seed);
  const wobble = (size: number) => v3((random() * 2 - 1) * size, (random() * 2 - 1) * size, (random() * 2 - 1) * size);

  sim.addAstronaut("You", v3(1.6, 1.62, -0.75), axisAngle(v3(1), -0.12));

  // Truss A: a module at one end. Three yellow rails with gaps between them: from the module down to the truss, where you start,
  // and beside the broken thruster. In between there are only the tubes of the truss.
  const module = handrail([v3(-13.4, 2.42, 0), v3(-8.5, 2.42, 0), v3(-7.7, 1.08, 0)]), main = handrail([v3(0, 1.08, 0), v3(3.6, 1.08, 0)]), work = handrail([v3(5.4, 1.08, 0), v3(7.9, 1.08, 0)]);
  const mast = [
    tube(v3(-11, 2.05, 1), v3(-11, 4.6, 1.8), 0.045, "truss", { handhold: true }),
    part("cylinder", v3(0.62, 0.07), v3(-11, 4.7, 1.83), "truss", { rot: axisAngle(v3(1), 0.7) }),
  ];

  const a = sim.space.add({
    name: "Truss A", kind: "station", mass: 60000, keepStation: true, bounce: 0.2, rails: [main, module, work].map((r) => r.rail),
    parts: [
      ...THRUSTERS.flatMap((p) => [part("box", v3(0.34, 0.3, 0.34), p, "casing"), part("cylinder", v3(0.12, 0.12), v3(p.x, 0.88, p.z), "dark")]),
      ...deck(v3(1.7, 0.905, 0.72), v3(8, 0.045, 1.1)), ...deck(v3(-5.9, 0.905, -0.72), v3(3.2, 0.045, 1.1)),
      ...cabinet(v3(-1.1, 0.96, -0.95)), part("box", v3(0.5, 0.42, 0.42), v3(-2.9, 1.03, 0.62), "supply"), part("cylinder", v3(0.42, 0.3), v3(6.6, 0.95, -0.75), "casing"),
      ...truss(16, 0.8, 10), ...[main, module, work].flatMap((r) => r.parts), ...ladder(1, 7.2, 1.02, 0.8), ...mast,
      // One orange bar in the widest gap, where walkway and cabinet cover the tubes: hands get across, the strap does not.
      tube(v3(-2, 1.08, 0), v3(-1, 1.08, 0), 0.03, "ladder", { handhold: true }), ...[-1.95, -1.05].map((x) => post(v3(x, 1.08, 0), v3(x, 0.9, 0.2))),
      ...anchor(v3(-3.2, 0.8, -0.87), v3(0, 0, -1)), ...anchor(v3(7.7, -0.8, -0.87), v3(0, 0, -1)), ...anchor(v3(-5.6, 0.8, 0.87), v3(0, 0, 1)), ...anchor(v3(1.6, -0.87, 0.8), v3(0, -1, 0)),
      ...plate(DOCK), tube(v3(DOCK.x + 0.4, 0.93, DOCK.z), v3(7.3, 0.93, DOCK.z), 0.03, "dark", { ghost: true }),
      ...locker(v3(-2.4, 0.15, 1.05), v3(1.1, 0.8, 0.45), v3(0, 0, 1)), ...locker(v3(-5.6, -0.2, 1.05), v3(0.8, 0.6, 0.45), v3(0, 0, 1), true),
      ...locker(v3(4, 0, -1.05), v3(1.2, 0.8, 0.45), v3(0, 0, -1)), ...locker(v3(-3.2, 0.1, -1.05), v3(0.9, 0.9, 0.45), v3(0, 0, -1)),
      ...locker(v3(2, -1.05, 0), v3(1, 0.45, 0.8), v3(0, -1, 0), true),
      ...[-7.7, 0.1, 2.4, 5.6, 7.8].flatMap((x) => [post(v3(x, 1.08, 0), v3(x, 0.8, 0.8)), post(v3(x, 1.08, 0), v3(x, 0.8, -0.8))]),
      ...[-13.4, -11, -8.8].map((x) => post(v3(x, 2.42, 0), v3(x, 2.05, 0))),
      part("cylinder", v3(2.1, 5.6), v3(-11.2, 0, 0), "module", { rot: axisAngle(v3(0, 0, 1), Math.PI / 2) }),
      part("cylinder", v3(1.4, 0.7), v3(-8.2, 0, 0), "hatch", { rot: axisAngle(v3(0, 0, 1), Math.PI / 2) }),
      part("cylinder", v3(1.2, 0.5), v3(-14.2, 0, 0), "hatch", { rot: axisAngle(v3(0, 0, 1), Math.PI / 2) }),
    ],
  });

  // Truss B: upright, 14 m away, with a solar wing.
  const pole = handrail([v3(0, 0, -1.0), v3(3, 0, -1.0)]), UPRIGHT = axisAngle(v3(1), Math.PI / 2);
  const b = sim.space.add({
    name: "Truss B", kind: "station", mass: 30000, keepStation: true, bounce: 0.2, rails: [pole.rail],
    pos: v3(0.5, 1, -15), rot: axisAngle(v3(0, 0, 1), Math.PI / 2),
    parts: [
      ...cabinet(v3(3.7, -0.62, 0.92), axisAngle(v3(1), Math.PI / 2)), part("box", v3(0.5, 0.42, 0.42), v3(0.3, 0.72, 0.85), "supply"),
      ...truss(14, 0.7, 9), ...pole.parts, ...deck(v3(-2.7, -0.805, 0), v3(5.6, 0.045, 1.1), axisAngle(v3(1), Math.PI)),
      ...locker(v3(-2, 0.95, 0), v3(1, 0.45, 0.8), v3(0, 1, 0)), ...locker(v3(1.6, -0.95, 0), v3(1.2, 0.45, 0.7), v3(0, -1, 0)), ...ladder(-0.4, 4.6, 0.92, 0.7), ...plate(RACK, UPRIGHT),
      ...anchor(v3(-5.7, 0.7, 0.77), v3(0, 0, 1)), ...anchor(v3(-1.5, -0.7, 0.77), v3(0, 0, 1)), ...anchor(v3(6, 0.7, 0.77), v3(0, 0, 1)),
      ...[0, 3].flatMap((x) => [post(v3(x, 0, -1), v3(x, 0.7, -0.7)), post(v3(x, 0, -1), v3(x, -0.7, -0.7))]),
      ...[1].flatMap((s) => [
        tube(v3(4.6, s * 0.7, 0), v3(4.6, s * 1.9, 0), 0.16, "casing"),
        ...wing(v3(4.6, s * 1.8, 0), s, 7.8, 1.5),
      ]),
    ],
  });

  addStation(sim);

  // Covers to unscrew. Someone left something in the first cabinet.
  addPanel(sim.space, a, v3(-1.1, 1.15, -0.95), quat(), 1.1, 0.8);
  addPanel(sim.space, b, v3(3.7, -0.62, 1.11), axisAngle(v3(1), Math.PI / 2), 1.1, 0.8);
  sim.space.add({ ...LOOSE.duck, pos: v3(-1.1, 0.945, -0.86), rot: axisAngle(v3(1), -Math.PI / 2) });
  sim.job = new Job(sim.space, { host: b, at: RACK, rot: UPRIGHT }, { host: a, at: DOCK, rot: quat() });
  sim.space.supplies.push({ thing: a, local: v3(-2.9, 1.03, 0.62) }, { thing: b, local: v3(0.3, 0.72, 0.85) });
  sim.fault.nozzles.push(...THRUSTERS.map((local) => ({ thing: a, local })));
  addRobotArm(sim.space, a, v3(6.6, 1.25, -0.75), v3(8.6, 4.9, -3.6));


  const loose = (kind: keyof typeof LOOSE, x: number, y: number, z: number) =>
    sim.space.add({ ...LOOSE[kind], pos: v3(x, y, z), rot: axisAngle(norm(wobble(1)), random() * 6), vel: wobble(0.04), spin: wobble(0.12) });
  loose("duck", -0.6, 2.7, -2.4);
  loose("duck", 3.4, 3.2, -5);
  loose("thermos", 3.1, 2.5, -0.7);
  loose("thermos", -3, 2.6, 1.2);
  loose("toolbox", -0.2, 2.2, 0.9);
  loose("toolbox", 4.4, 2.4, -1.6);
  loose("toolbox", -1.6, 3.6, -12.4);
  loose("pipe", -1.4, 3.6, -3.4);
  loose("pipe", 5.6, 0.4, -3.6);
  loose("drum", -5.2, 2.2, 1.7);
  loose("drum", 1.8, 4.6, -9.5);
  loose("battery", 3.9, 1.6, 4.6);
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
