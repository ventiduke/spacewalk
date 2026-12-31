import { expect, test } from "vitest";
import { createYard } from "../src/sim/level";
import { axisAngle, dist, len, v3 } from "../src/sim/math";
import { addRobotArm, clawOf, wristOf } from "../src/sim/robot";
import { Sim } from "../src/sim/sim";
import { part, posOf } from "../src/sim/space";
import { angular, box, change, linear, press, ready, run, setup, speed } from "./helpers";
setup();
function rig(payload = 0, base = 60000) {
  const sim = new Sim(), a = sim.addAstronaut("a", v3(-6, 3, 4));
  const b = sim.space.add({ name: "base", kind: "station", mass: base, parts: [part("box", v3(10, 1, 3), v3(0, -0.5, 0), "test")] });
  const arm = addRobotArm(sim.space, b, v3(0, 0.3, 0), v3(0, 3, -4));
  const load = payload ? box(sim, payload, v3(0, 3, -5.75), 1) : null;
  ready(sim);
  run(sim, 1, press({ arm: true })); run(sim, 1, press({}));
  return { sim, a, b, arm, load };
}
test("the hand goes where you steer it, and stays there", () => {
  const { sim, arm } = rig(), from = wristOf(arm), p = linear(sim), w = angular(sim);
  run(sim, 120, press({ moveX: 1 }));
  const at = wristOf(arm);
  expect(at.x - from.x).toBeGreaterThan(1.8);
  run(sim, 240, press({}));
  expect(dist(wristOf(arm), at)).toBeLessThan(1);
  const rest = wristOf(arm); run(sim, 60, press({}));
  expect(dist(wristOf(arm), rest)).toBeLessThan(0.08);
  expect(change(linear(sim), p)).toBeLessThan(2);
  expect(change(angular(sim), w)).toBeLessThan(60);
});
test("it stays in one piece at full stretch and against its own base", () => {
  const { sim, arm } = rig();
  run(sim, 900, (t) => press({ moveX: Math.sin(t / 50), moveZ: Math.sin(t / 77) * 2, roll: Math.cos(t / 120), lookX: 0.02 }));
  for (const [i, l] of [3.6, 3.4].entries()) {
    const link = arm.links[i], next = i ? wristOf(arm) : null, q = link.body.rotation();
    if (next) { const end = { x: posOf(link).x, y: posOf(link).y, z: posOf(link).z }; expect(Math.abs(dist(end, next) - l / 2)).toBeLessThan(0.1); }
    expect(Number.isFinite(q.w)).toBe(true);
  }
  expect(len(arm.links[2].body.linvel())).toBeLessThan(6);
});
for (const mass of [20, 200, 5000]) test(`it takes hold of ${mass} kg and moves it, the heavy ones slowly`, () => {
  const { sim, arm, load, b } = rig(mass, 60000), p = linear(sim);
  run(sim, 2, press({ grip: [false, true] })); run(sim, 5, press({}));
  expect(arm.held?.thing).toBe(load);
  const from = posOf(load!);
  run(sim, 240, press({ moveX: 1 }));
  const far = posOf(load!).x - from.x;
  expect(far).toBeGreaterThan(mass > 1000 ? 0.3 : 3);
  if (mass > 1000) expect(far).toBeLessThan(5);
  expect(arm.held).not.toBeNull();
  expect(change(linear(sim), p)).toBeLessThan(5);
  expect(speed(b)).toBeGreaterThan(0);
  run(sim, 2, press({ grip: [false, true] }));
  expect(arm.held).toBeNull();
});
test("on a light base, the base swings instead", () => {
  const { sim, b } = rig(0, 400);
  run(sim, 120, press({ moveX: 1 }));
  expect(len(b.body.angvel()) + speed(b)).toBeGreaterThan(0.15);
});
test("it can carry you, while you drive", () => {
  const sim = createYard(1), a = sim.astronauts[0], arm = sim.space.arms[0], hand = arm.links[2];
  const at = clawOf(arm);
  a.thing.body.setTranslation(v3(at.x, at.y - 0.2, at.z + 1.3), true); a.view = axisAngle(v3(1), 0);
  run(sim, 60, press({ grip: [true, false] }));
  expect(a.hands[0].thing === hand || arm.links.includes(a.hands[0].thing!)).toBe(true);
  run(sim, 1, press({ grip: [true, false], arm: true }));
  const from = posOf(a.thing);
  run(sim, 180, press({ moveX: -1 }));
  expect(a.hands[0].state).toBe("gripped");
  expect(dist(posOf(a.thing), from)).toBeGreaterThan(1.5);
});
test("it can rip a cover off its bolts", () => {
  const sim = createYard(1), arm = sim.space.arms[0], p = sim.space.panels[0];
  arm.held = { thing: p.thing, local: v3(0, 0.08, 0), grip: v3(0, 0.78, 0), turn: { x: 0, y: 0, z: 0, w: 1 } }; arm.closed = true;
  let ripped = false;
  run(sim, 120, press({}), () => { ripped ||= sim.events.some((e) => e.note === "You ripped the panel off"); });
  expect(ripped).toBe(true);
  expect(p.joint).toBeNull();
});
