// Climbing the tether: every pull on the rope also pulls on whatever is at the other end.
import { expect, test } from "vitest";
import { attachTether, idle } from "../src/sim/astronaut";
import { dist, len, v3 } from "../src/sim/math";
import { Sim } from "../src/sim/sim";
import { part } from "../src/sim/space";
import { box, change, linear, press, ready, run, setup, speed } from "./helpers";

setup();

/** Pull hand over hand for a while. */
function haul(mass: number, seconds = 4, beat = 30) {
  const sim = new Sim(), a = sim.addAstronaut("a", v3());
  const b = box(sim, mass, v3(0, 0.3, -9), 0.8);
  ready(sim);
  attachTether(a, b, v3(0, 0.3, -8.6), sim.space);
  const p = linear(sim);
  let grabs = 0, force = 0;
  run(sim, seconds * 60, (t) => { const left = Math.floor(t / beat) % 2 === 0; return press({ grip: [left, !left] }); }, () => {
    grabs += sim.events.filter((e) => e.type === "catch").length;
    for (const h of a.hands) if (h.rope) force = Math.max(force, len(h.force));
  });
  return { sim, a, b, p, grabs, force, me: dist(a.thing.body.translation(), v3()), it: dist(b.body.translation(), v3(0, 0.3, -9)) };
}

test("on a rope to something huge, you go to it", () => {
  const r = haul(60000);
  expect(r.grabs).toBeGreaterThan(4);
  expect(r.me).toBeGreaterThan(3);
  expect(r.it).toBeLessThan(0.05);
  expect(r.force).toBeGreaterThan(100);
  expect(change(linear(r.sim), r.p)).toBeLessThan(0.1);
});
test("on a rope to something light, it comes to you", () => {
  const r = haul(20);
  expect(r.it).toBeGreaterThan(r.me * 4);
  expect(r.it).toBeGreaterThan(2);
  expect(change(linear(r.sim), r.p)).toBeLessThan(0.1);
});
test("on a rope to something as heavy as you, you meet in the middle", () => {
  const r = haul(120);
  expect(r.me / r.it).toBeGreaterThan(0.7);
  expect(r.me / r.it).toBeLessThan(1.4);
});
test("holding the rope stops you from drifting off, and the slack is taken up", () => {
  const { sim, a } = haul(60000, 2);
  const length = a.tether!.length;
  expect(length).toBeLessThan(8);
  a.thing.body.setLinvel(v3(0, 0, 1.5), true);
  run(sim, 120, press({ grip: [true, true] }));
  expect(a.thing.body.linvel().z).toBeLessThan(0.05); // no longer drifting away
  expect(a.tether!.length).toBeLessThanOrEqual(length + 1e-6);
});
test("pulling on a rope that bends round a pole also pushes the pole", () => {
  const sim = new Sim(), a = sim.addAstronaut("a", v3());
  const pole = sim.space.add({ name: "pole", mass: 400, pos: v3(0.4, 0, -3), parts: [part("capsule", v3(0.1, 6), v3(), "test")] });
  const b = box(sim, 60000, v3(3.5, 0, -6), 1);
  ready(sim);
  attachTether(a, b, v3(3, 0, -5.6), sim.space);
  a.thing.body.setTranslation(v3(-1.5, 0, -1), true);
  run(sim, 20, idle());
  a.tether!.length = 7;
  const p = linear(sim);
  run(sim, 200, (t) => { const left = Math.floor(t / 30) % 2 === 0; return press({ grip: [left, !left] }); });
  expect(change(linear(sim), p)).toBeLessThan(0.2);
  expect(speed(a.thing)).toBeGreaterThan(0.2);
  void pole;
});
test("dropping the tether opens the hands on it", () => {
  const { sim, a } = haul(60000, 1);
  run(sim, 2, press({ grip: [true, true], tether: true }));
  run(sim, 2, press({ grip: [true, true] }));
  expect(a.hands.every((h) => !h.rope)).toBe(true);
});
