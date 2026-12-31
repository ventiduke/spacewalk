import { expect, test } from "vitest";
import { idle } from "../src/sim/astronaut";
import { len, v3 } from "../src/sim/math";
import { Sim } from "../src/sim/sim";
import { part } from "../src/sim/space";
import { box, change, linear, press, ready, run, setup, speed } from "./helpers";
setup();
const alone = () => { const sim = new Sim(), a = sim.addAstronaut("a", v3()); ready(sim); return { sim, a }; };

test("a burst is short, and pushes you the way the keys point", () => {
  const { sim, a } = alone(), p = linear(sim);
  run(sim, 180, press({ jet: true, moveZ: 1 }));
  expect(a.thing.body.linvel().z).toBeLessThan(-1.5);
  expect(speed(a.thing)).toBeLessThan(2.5); // held for three seconds, but it cut out after 0.7
  expect(change(linear(sim), p)).toBeLessThan(0.01); // the gas took the rest
});
test("the tank runs dry, and a green box fills it", () => {
  const { sim, a } = alone();
  run(sim, 1500, (t) => press({ jet: t % 50 < 45, moveZ: t % 100 < 50 ? 1 : -1 }));
  expect(a.jet.fuel).toBe(0);
  const v = { ...a.thing.body.linvel() };
  run(sim, 60, press({ jet: true, moveX: 1 }));
  expect(change(a.thing.body.linvel(), v)).toBeLessThan(1e-6);
  const b = box(sim, 60000, v3());
  b.body.setTranslation(v3(a.thing.body.translation().x + 1.3, a.thing.body.translation().y, a.thing.body.translation().z), true);
  a.thing.body.setLinvel(v3(), true);
  sim.space.supplies.push({ thing: b, local: v3() });
  run(sim, 180, idle());
  expect(a.jet.fuel).toBe(1);
});
test("steadying stops both a drift and a spin, and costs gas", () => {
  const { sim, a } = alone();
  a.thing.body.setLinvel(v3(1.5, 0.5, 0), true); a.thing.body.setAngvel(v3(1, 2, 0.5), true);
  run(sim, 150, press({ jet: true }));
  expect(speed(a.thing)).toBeLessThan(0.05);
  expect(len(a.thing.body.angvel())).toBeLessThan(0.1);
  expect(a.jet.fuel).toBeLessThan(0.95);
});
test("the gas pushes what is behind you", () => {
  const { sim } = alone();
  const b = sim.space.add({ name: "box", mass: 20, pos: v3(0, 0, 1.6), parts: [part("box", v3(1, 1, 1), v3(), "test")] });
  ready(sim);
  const p = linear(sim);
  run(sim, 60, press({ jet: true, moveZ: 1 }));
  expect(b.body.linvel().z).toBeGreaterThan(0.3);
  expect(change(linear(sim), p)).toBeLessThan(0.01);
});
