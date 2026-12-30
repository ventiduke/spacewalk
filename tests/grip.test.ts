import { expect, test } from "vitest";
import { idle, lookDir } from "../src/sim/astronaut";
import { dot, len, v3 } from "../src/sim/math";
import { createYard } from "../src/sim/level";
import { Sim } from "../src/sim/sim";
import { part } from "../src/sim/space";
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
  expect(flyBy(1.5).spin).toBeLessThan(0.6);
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
  run(sim, 30, press({ grip: [true, true] }));
  run(sim, 14, press({ grip: [true, true], moveZ: 1 }));
  const before = speed(a.thing);
  run(sim, 6, idle()); // still on the way to the wall
  expect(before).toBeGreaterThan(1.2);
  expect(speed(a.thing)).toBeCloseTo(before, 1);
});

test("hand over hand, you can climb the ladder of the yard", () => {
  const sim = createYard(1), a = sim.astronauts[0];
  a.thing.body.setTranslation(v3(1.2, 0, 1.75), true);
  sim.space.world.propagateModifiedBodyPositionsToColliders();
  const from = a.thing.body.translation().x;
  // Face along the ladder and a little towards it, then swap hands every 0.6 seconds.
  let turned = 0;
  run(sim, 420, (t) => {
    const left = Math.floor(t / 36) % 2 === 0;
    const look = turned < 1 ? 0.05 : 0;
    turned += look;
    return press({ lookX: look, grip: t < 40 ? [true, true] : [left, !left], moveZ: t < 40 ? 0 : 1 });
  });
  expect(a.thing.body.translation().x - from).toBeGreaterThan(3.5);
  expect(len(a.thing.body.angvel())).toBeLessThan(2);
});

test("a body's own turning is too weak to stop a bad spin quickly", () => {
  const sim = new Sim(), a = sim.addAstronaut("a", v3());
  a.thing.body.setAngvel(v3(0, 0, 5), true);
  run(sim, 180, idle());
  const after = len(a.thing.body.angvel());
  expect(after).toBeGreaterThan(3.5);
  expect(after).toBeLessThan(5);
});

test("kicking off the rail does not trip you over the truss you leave", () => {
  for (const up of [0.4, 0.8]) for (const side of [-0.8, 0, 0.8]) {
    const sim = createYard(1), a = sim.astronauts[0], grip: [boolean, boolean] = [true, true];
    run(sim, 40, press({ grip }));
    run(sim, 40, press({ grip, lookY: -up / 40, lookX: side / 40 }));
    run(sim, 55, press({ grip, kick: true }));
    const want = lookDir(a);
    run(sim, 24, idle());
    const v = a.thing.body.linvel(), where = `up ${up}, side ${side}`;
    expect(len(v), where).toBeGreaterThan(5.5);
    expect(len(a.thing.body.angvel()), where).toBeLessThan(1);
    expect(dot(v, want) / len(v), where).toBeGreaterThan(0.93); // within about 20 degrees
    sim.free();
  }
});

test("smooth hull cannot be gripped", () => {
  const sim = new Sim(), a = sim.addAstronaut("a", v3());
  sim.space.add({ name: "hull", mass: 5000, pos: v3(0, 0, -2), parts: [part("box", v3(3, 3, 3), v3(), "test", { smooth: true })] });
  ready(sim);
  run(sim, 30, press({ grip: [true, true] }));
  expect(held(a)).toBe(false);
});
