// The core rule: everything you do pushes you back.
import { expect, test } from "vitest";
import { attachTether, idle } from "../src/sim/astronaut";
import { v3 } from "../src/sim/math";
import { Sim } from "../src/sim/sim";
import { angular, box, change, held, linear, press, ready, run, setup, speed } from "./helpers";

setup();

for (const mass of [1, 20, 200, 5000]) {
  test(`grabbing, pulling, pushing and kicking ${mass} kg changes no total`, () => {
    const sim = new Sim(), a = sim.addAstronaut("a", v3());
    box(sim, mass, v3(0.1, 0.3, -1.3), mass < 50 ? 0.3 : 1);
    ready(sim);
    const p = linear(sim), l = angular(sim);
    let caught = false;
    run(sim, 240, (t) => press({ grip: [t < 180, t < 180], moveZ: t < 60 ? 1 : t < 120 ? -1 : 0, moveX: t % 40 < 20 ? 1 : -1, lookX: 0.01, kick: t > 150 && t < 200 }), () => { caught ||= held(a); });
    expect(caught).toBe(true);
    expect(change(linear(sim), p)).toBeLessThan(0.05);
    // Turning yourself in open space is the one thing allowed to change the total spin, so only the heavy ones are checked.
    if (mass > 100) expect(change(angular(sim), l)).toBeLessThan(40);
  });

  test(`a tether to ${mass} kg changes no total`, () => {
    const sim = new Sim(), a = sim.addAstronaut("a", v3());
    const b = box(sim, mass, v3(0, 0, -5), 1);
    ready(sim);
    attachTether(a, b, v3(0.3, 0.2, -4.5), sim.space);
    a.thing.body.setLinvel(v3(0, 2, 2), true);
    const p = linear(sim);
    run(sim, 300, (t) => press({ reel: t > 60 && t < 150 ? 0.05 : 0 }));
    expect(change(linear(sim), p)).toBeLessThan(0.05);
  });
}

/** Hold on, pull for a second, and see who moved. */
function pull(mass: number) {
  const sim = new Sim(), a = sim.addAstronaut("a", v3());
  const b = box(sim, mass, v3(0, 0.3, mass < 50 ? -0.95 : -1.45), mass < 50 ? 0.3 : 1);
  ready(sim);
  run(sim, 30, press({ grip: [true, true] }));
  expect(held(a), `${mass} kg was gripped`).toBe(true);
  let mine = 0, its = 0;
  run(sim, 40, press({ grip: [true, true], moveZ: mass < 50 ? -1 : 1 }), () => { mine = Math.max(mine, speed(a.thing)); its = Math.max(its, speed(b)); });
  return { mine, its };
}
test("a light thing comes to you; a heavy one brings you to it", () => {
  const light = pull(1), heavy = pull(5000);
  expect(light.its).toBeGreaterThan(light.mine * 10);
  expect(heavy.mine).toBeGreaterThan(heavy.its * 10);
});

test("a kick sends you where you look, and the surface the other way", () => {
  const sim = new Sim(), a = sim.addAstronaut("a", v3());
  const wall = box(sim, 5000, v3(0, 0, 2.4), 3);
  ready(sim);
  run(sim, 60, press({ kick: true }));
  run(sim, 2, idle());
  expect(-a.thing.body.linvel().z).toBeGreaterThan(5);
  expect(wall.body.linvel().z).toBeGreaterThan(0.05);
});

test("a kick with nothing in reach does nothing", () => {
  const sim = new Sim(), a = sim.addAstronaut("a", v3());
  box(sim, 5000, v3(0, 0, 6), 3);
  ready(sim);
  run(sim, 60, press({ kick: true }));
  run(sim, 5, idle());
  expect(speed(a.thing)).toBeLessThan(1e-3);
});
