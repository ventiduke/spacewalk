// What you carry hangs on your back: both hands are free, and it still has its weight.
import { expect, test } from "vitest";
import { idle } from "../src/sim/astronaut";
import { createYard } from "../src/sim/level";
import { len, sub, v3, type Vec } from "../src/sim/math";
import { Sim } from "../src/sim/sim";
import { part, posOf, toLocal } from "../src/sim/space";
import { box, change, held, linear, press, ready, run, setup, speed } from "./helpers";
setup();

/** Something in front of me, taken with the right hand. */
function take(mass = 20, size = 0.3, vel: Vec = v3()) {
  const sim = new Sim(), a = sim.addAstronaut("a", v3()), b = box(sim, mass, v3(0, 0.3, -0.8), size, vel);
  ready(sim);
  const p = linear(sim);
  run(sim, 60, press({ grip: [false, true] }));
  return { sim, a, b, p };
}
test("a small thing goes on your back and leaves both hands free", () => {
  const { sim, a, b, p } = take();
  expect(a.load?.thing).toBe(b); expect(held(a)).toBe(false);
  run(sim, 60, idle());
  const at = toLocal(a.thing, posOf(b));
  expect(at.z).toBeGreaterThan(0.4); expect(Math.abs(at.x)).toBeLessThan(0.05);
  expect(change(linear(sim), p)).toBeLessThan(0.05);
});
test("with something on your back, both hands hold a wall, and pull you and the load", () => {
  const { sim, a, b } = take(40, 0.4);
  a.thing.body.setLinvel(v3(), true); b.body.setLinvel(v3(), true);
  const p = posOf(a.thing);
  sim.space.add({ name: "wall", kind: "station", mass: 60000, pos: v3(p.x, p.y, p.z - 1.3), parts: [part("box", v3(8, 6, 1), v3(), "test", { bar: true })] }); ready(sim);
  run(sim, 5, idle()); run(sim, 60, press({ grip: [true, true] }));
  expect(a.hands.every((h) => h.state === "gripped" && !h.carry)).toBe(true);
  let fast = 0, too = 0; run(sim, 40, press({ grip: [true, true], moveX: 1 }), () => { fast = Math.max(fast, a.thing.body.linvel().x); too = Math.max(too, b.body.linvel().x); });
  expect(fast).toBeGreaterThan(0.6); expect(too).toBeGreaterThan(0.5); // until the arms are straight
  expect(a.load?.thing).toBe(b);
});
test("C lets go, softly and in front of you", () => {
  const { sim, a, b, p } = take();
  run(sim, 30, idle()); run(sim, 1, press({ drop: true })); run(sim, 60, idle());
  expect(a.load).toBeNull(); expect(b.owner).toBe(-1);
  expect(toLocal(a.thing, posOf(b)).z).toBeLessThan(-0.4);
  expect(len(sub(b.body.linvel(), a.thing.body.linvel()))).toBeLessThan(0.6);
  expect(change(linear(sim), p)).toBeLessThan(0.05);
});
test("W and C throw it, and that throws you back", () => {
  const { sim, a, b, p } = take();
  run(sim, 30, idle()); run(sim, 1, press({ drop: true, moveZ: 1 })); run(sim, 30, idle());
  expect(-b.body.linvel().z).toBeGreaterThan(4); expect(a.thing.body.linvel().z).toBeGreaterThan(0.5);
  expect(change(linear(sim), p)).toBeLessThan(0.05);
});
test("a jump with 40 kg on your back is slower, but does not make you tumble", () => {
  const jump = (load: boolean) => {
    const sim = createYard(1), a = sim.astronauts[0], grip: [boolean, boolean] = [true, true];
    if (load) { const b = box(sim, 40, v3(1.6, 1.9, -1.55), 0.4); ready(sim); run(sim, 40, press({ grip: [false, true] })); expect(a.load?.thing).toBe(b); run(sim, 5, idle()); }
    run(sim, 90, press({ grip })); run(sim, 100, press({ grip, kick: true })); expect(a.footing).not.toBeNull(); run(sim, 60, idle());
    return { speed: speed(a.thing), spin: len(a.thing.body.angvel()) };
  };
  const free = jump(false), loaded = jump(true);
  expect(loaded.speed).toBeGreaterThan(free.speed * 0.55); expect(loaded.speed).toBeLessThan(free.speed * 1.02);
  expect(loaded.spin).toBeLessThan(1.6);
});
test("a jet burst with a load pushes straight", () => {
  const { sim, a } = take(40, 0.4); run(sim, 60, idle()); const w = len(a.thing.body.angvel());
  run(sim, 40, press({ jet: true, moveX: 1 }));
  expect(len(a.thing.body.angvel())).toBeLessThan(w + 0.6); expect(a.thing.body.linvel().x).toBeGreaterThan(0.7);

});
test("beside its place, a cover goes back onto it", () => {
  const sim = createYard(1), a = sim.astronauts[0], p = sim.space.panels[0];
  sim.space.world.removeImpulseJoint(p.joint!, true); p.joint = null; p.thing.boltedTo = null; p.seated = false; for (const b of p.bolts) b.angle = 0;
  p.thing.body.setTranslation(v3(1.6, 1.95, -1.6), true); ready(sim);
  run(sim, 50, press({ grip: [false, true] })); expect(a.load?.thing).toBe(p.thing);
  a.thing.body.setTranslation(v3(-1.1, 2.3, -0.9), true); a.thing.body.setLinvel(v3(), true);
  run(sim, 1, press({ drop: true })); run(sim, 150, idle());
  expect(p.seated).toBe(true); expect(p.joint).toBeNull(); expect(p.caught).toBe(false);
});
