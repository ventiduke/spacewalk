import { expect, test } from "vitest";
import { attachTether, HARNESS, idle } from "../src/sim/astronaut";
import { linePoints, pathLength } from "../src/sim/lines";
import { add, axisAngle, dist, len, v3 } from "../src/sim/math";
import { createYard } from "../src/sim/level";
import { Sim } from "../src/sim/sim";
import { part, toWorld } from "../src/sim/space";
import { box, change, linear, press, ready, run, setup, speed } from "./helpers";

setup();

for (const mass of [1, 20, 200, 5000, 60000]) {
  test(`a tether to ${mass} kg never stretches far, even when yanked`, () => {
    const sim = new Sim(), a = sim.addAstronaut("a", v3());
    const b = box(sim, mass, v3(0, 0, -4), 1);
    ready(sim);
    attachTether(a, b, v3(0, 0, -3.5), sim.space, 5);
    a.thing.body.setLinvel(v3(0, 0, 5), true);
    let worst = 0, pulled = 0;
    run(sim, 900, idle(), () => { const over = pathLength(linePoints(a.tether!)) - a.tether!.length; worst = Math.max(worst, over); pulled = Math.max(pulled, a.tether!.tension); });
    expect(pulled).toBeGreaterThan(10);
    expect(worst).toBeLessThan(0.35);
  });
}

test("reeling in brings you to a heavy thing, and a light thing to you", () => {
  const reel = (mass: number) => {
    const sim = new Sim(), a = sim.addAstronaut("a", v3());
    const b = box(sim, mass, v3(0, 0, -6), 0.6);
    ready(sim);
    attachTether(a, b, v3(0, 0, -5.7), sim.space);
    run(sim, 150, press({ reel: 0.05 }));
    return { me: dist(a.thing.body.translation(), v3()), it: dist(b.body.translation(), v3(0, 0, -6)) };
  };
  const heavy = reel(5000), light = reel(20);
  expect(heavy.me).toBeGreaterThan(2);
  expect(heavy.it).toBeLessThan(0.3);
  expect(light.it).toBeGreaterThan(light.me * 3);
});

test("a tether bends around a pole, pushes on it, and comes off again", () => {
  const sim = new Sim(), a = sim.addAstronaut("a", v3(0, 0, 0));
  const pole = sim.space.add({ name: "pole", mass: 2000, pos: v3(0.35, 0, -3), parts: [part("capsule", v3(0.1, 6), v3(), "test")] });
  const b = box(sim, 60000, v3(0, 0, -7), 1);
  ready(sim);
  attachTether(a, b, v3(0, 0, -6.5), sim.space, 6.3);
  const p0 = linear(sim);
  a.thing.body.setLinvel(v3(4, 0, 0), true);
  const p = linear(sim);
  let most = 0;
  run(sim, 240, idle(), () => { most = Math.max(most, a.tether!.wraps.length); });
  expect(p.x - p0.x).toBeGreaterThan(400);
  expect(most).toBeGreaterThan(0);
  expect(len(pole.body.linvel())).toBeGreaterThan(0.02);
  expect(change(linear(sim), p)).toBeLessThan(0.1);

  // Swinging back the way you came takes the bends out again.
  a.tether = null;
  a.thing.body.setTranslation(v3(0, 0, 0), true);
  a.thing.body.setLinvel(v3(), true);
  pole.body.setTranslation(v3(0.35, 0, -3), true);
  pole.body.setLinvel(v3(), true);
  attachTether(a, b, toWorld(b, v3(0, 0, 0.5)), sim.space, 7.5);
  a.thing.body.setLinvel(v3(2, 0, 0), true);
  run(sim, 60, idle());
  expect(a.tether!.wraps.length).toBeGreaterThan(0);
  a.thing.body.setLinvel(v3(-2, 0, 0), true);
  run(sim, 90, idle());
  expect(a.tether!.wraps.length).toBe(0);
});

test("the strap slides along the rail, round its bend, and never lets you far away", () => {
  const sim = createYard(1), a = sim.astronauts[0];
  a.thing.body.setTranslation(v3(-13, 3.3, 0), true); // above the module, whose rail bends down to the truss
  sim.space.world.propagateModifiedBodyPositionsToColliders();
  run(sim, 1, press({ strap: true }));
  expect(a.strap).not.toBeNull();
  a.thing.body.setLinvel(v3(3, 0.4, 0), true);
  let far = 0;
  const from = a.strap!.along;
  run(sim, 360, idle(), () => { far = Math.max(far, dist(toWorld(a.thing, HARNESS), toWorld(a.strap!.b.thing, a.strap!.b.local))); });
  expect(a.strap!.along - from).toBeGreaterThan(4.5); expect(a.strap!.along).toBeGreaterThan(4.95); // past the bend
  expect(far).toBeLessThan(1.6);
});

test("the limp coworker can be towed without coming apart", () => {
  const sim = new Sim(), a = sim.addAstronaut("a", v3());
  const dave = sim.addAstronaut("Dave", v3(0, 0, -4), axisAngle(v3(0, 1, 0), 1), true);
  ready(sim);
  attachTether(a, dave.thing, toWorld(dave.thing, HARNESS), sim.space);
  a.thing.body.setLinvel(v3(1, 0, 5), true);
  const p = linear(sim);
  let worst = 0;
  run(sim, 900, (t) => press({ reel: t % 200 < 20 ? 0.1 : 0 }), () => {
    for (const j of dave.joints) worst = Math.max(worst, dist(j.limb.body.translation(), j.torso.body.translation()));
  });
  expect(speed(dave.thing)).toBeGreaterThan(0.5);
  expect(worst).toBeLessThan(0.95);
  expect(change(linear(sim), p)).toBeLessThan(0.5);
  expect(len(add(dave.thing.body.angvel(), v3()))).toBeLessThan(15);
});
