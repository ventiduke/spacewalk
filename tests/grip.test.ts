import { expect, test } from "vitest";
import { idle } from "../src/sim/astronaut";
import { axisAngle, len, sub, v3, type Vec } from "../src/sim/math";
import { createYard } from "../src/sim/level";
import { Sim } from "../src/sim/sim";
import { part, type Part } from "../src/sim/space";
import { box, held, press, ready, run, setup, speed } from "./helpers";

setup();

/** Fly past a rail with a hand out. */
function flyBy(pace: number) {
  const sim = new Sim(), a = sim.addAstronaut("a", v3(0, 0, 0));
  sim.space.add({ name: "rail", mass: 60000, pos: v3(6, 0.3, -0.75), parts: [part("box", v3(8, 0.08, 0.08), v3(), "test", { handhold: true })] });
  ready(sim);
  a.thing.body.setLinvel(v3(pace, 0, 0), true);
  let torn = false, caught = false, spin = 0;
  run(sim, Math.ceil((5 / pace) * 60), press({ grip: [false, true] }), () => {
    torn ||= sim.events.some((e) => e.type === "tear");
    caught ||= held(a);
    spin = Math.max(spin, len(a.thing.body.angvel()));
  });
  return { a, torn, caught, spin, speed: speed(a.thing) };
}

test("a slow catch holds and stops you", () => {
  const r = flyBy(1.5);
  expect(r.caught).toBe(true);
  expect(r.torn).toBe(false);
  expect(held(r.a)).toBe(true);
  expect(r.speed).toBeLessThan(0.2);
});
test("a medium catch holds, but swings you around", () => {
  const r = flyBy(4.2);
  expect(r.torn).toBe(false);
  expect(held(r.a)).toBe(true);
  expect(r.spin).toBeGreaterThan(1);
  expect(flyBy(1.5).spin).toBeLessThan(r.spin * 0.8);
});
test("a fast catch tears the hand off and leaves you spinning", () => {
  const r = flyBy(8);
  expect(r.torn).toBe(true);
  expect(held(r.a)).toBe(false);
  expect(r.spin).toBeGreaterThan(2);
  expect(r.speed).toBeGreaterThan(5);
});

test("letting go keeps your speed", () => {
  const sim = new Sim(), a = sim.addAstronaut("a", v3());
  box(sim, 60000, v3(0, 0.3, -1.45), 1);
  ready(sim);
  run(sim, 40, press({ grip: [true, true] }));
  run(sim, 16, press({ grip: [true, true], moveX: 1 }));
  const before = speed(a.thing);
  run(sim, 60, idle());
  expect(before).toBeGreaterThan(0.9);
  expect(speed(a.thing)).toBeCloseTo(before, 1);
});

test("grabbing alone draws you in to the hand and holds you there", () => {
  const sim = new Sim(), a = sim.addAstronaut("a", v3());
  box(sim, 60000, v3(0, 0.3, -1.6), 1);
  ready(sim);
  run(sim, 150, press({ grip: [true, false] }));
  expect(a.hands[0].state).toBe("gripped");
  expect(a.thing.body.translation().z).toBeLessThan(-0.2);
  expect(speed(a.thing)).toBeLessThan(0.15);
});

/** Holds a direction and swaps hands, which is all a person has to do. */
function climb(where: Vec, turnX: number, turnY: number, keys: { moveX?: number; moveZ?: number }, beat = 34, seconds = 7) {
  const sim = createYard(1), a = sim.astronauts[0];
  a.thing.body.setTranslation(where, true);
  sim.space.world.propagateModifiedBodyPositionsToColliders();
  run(sim, 50, (t) => press({ grip: [true, true], lookX: t < 25 ? turnX / 25 : 0, lookY: t < 25 ? turnY / 25 : 0 }));
  const from = { ...a.thing.body.translation() };
  let caught = 0, spin = 0;
  run(sim, seconds * 60, (t) => { const left = Math.floor(t / beat) % 2 === 0; return press({ grip: [left, !left], ...keys }); }, () => {
    caught += sim.events.filter((e) => e.type === "catch").length;
    spin = Math.max(spin, len(a.thing.body.angvel()));
  });
  const p = a.thing.body.translation(), result = { moved: sub(p, from), caught, spin, name: a.hands.map((h) => h.thing?.name) };
  sim.free();
  return result;
}
test("hand over hand sideways along the ladder", () => {
  const r = climb(v3(1.4, 0, 1.75), 0, 0, { moveX: 1 });
  expect(r.moved.x).toBeGreaterThan(4);
  expect(r.caught).toBeGreaterThan(4);
  expect(r.spin).toBeLessThan(3);
});
test("hand over hand forwards along the top of the truss", () => {
  const r = climb(v3(1.6, 1.62, 0.95), -1.5, -0.2, { moveZ: 1 });
  expect(r.moved.x).toBeLessThan(-4);
  expect(r.caught).toBeGreaterThan(6);
  expect(r.spin).toBeLessThan(3);
});

test("a body's own turning is too weak to stop a bad spin quickly", () => {
  const sim = new Sim(), a = sim.addAstronaut("a", v3());
  a.thing.body.setAngvel(v3(0, 0, 5), true);
  run(sim, 180, idle());
  const after = len(a.thing.body.angvel());
  expect(after).toBeGreaterThan(3.5);
  expect(after).toBeLessThan(5);
});

/** A wall in front of me, with something on it, both hands closed. */
function wall(extra: Part[]) {
  const sim = new Sim(), a = sim.addAstronaut("a", v3()), said: string[] = [];
  sim.space.add({ name: "wall", kind: "station", mass: 60000, pos: v3(0, 0.3, -0.75), parts: [part("box", v3(4, 4, 0.4), v3(0, 0, -0.2), "module"), ...extra] });
  ready(sim);
  run(sim, 60, press({ grip: [true, true] }), () => { said.push(...sim.events.flatMap((e) => e.note ?? [])); });
  return { a, said };
}
test("a bare wall is too smooth to hold, and it says so once for each hand", () => {
  const { a, said } = wall([]);
  expect(held(a)).toBe(false);
  expect(said.filter((s) => s.startsWith("Too smooth")).length).toBe(2);
});
test("a rail on that wall can be held, a thin brace or a box cannot", () => {
  const along = axisAngle(v3(0, 0, 1), Math.PI / 2);
  expect(held(wall([part("capsule", v3(0.035, 1.5), v3(0, 0, 0.12), "rail", { rot: along, handhold: true })]).a)).toBe(true);
  expect(held(wall([part("capsule", v3(0.05, 1.5), v3(0, 0, 0.12), "truss", { rot: along, bar: true })]).a)).toBe(true);
  expect(held(wall([part("capsule", v3(0.025, 1.5), v3(0, 0, 0.12), "strut", { rot: along })]).a)).toBe(false);
  expect(held(wall([part("box", v3(0.5, 0.4, 0.2), v3(0, 0, 0.1), "locker")]).a)).toBe(false);
});
test("hands do not reach through a wall to a rail behind it", () => {
  expect(held(wall([part("capsule", v3(0.035, 1.5), v3(0, 0, -0.46), "rail", { rot: axisAngle(v3(0, 0, 1), Math.PI / 2), handhold: true })]).a)).toBe(false);
});

test("letting go of a toolbox while pressing forward throws it, and throws you back", () => {
  const sim = new Sim(), a = sim.addAstronaut("a", v3());
  const b = box(sim, 20, v3(0, 0.3, -0.8), 0.3);
  ready(sim);
  run(sim, 60, press({ grip: [false, true] }));
  run(sim, 5, press({ moveZ: 1, grip: [false, true] }));
  run(sim, 2, press({ moveZ: 1 }));
  expect(-b.body.linvel().z).toBeGreaterThan(4);
  expect(a.thing.body.linvel().z).toBeGreaterThan(0.5);
});
