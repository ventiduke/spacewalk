// The mouse must always do the same thing: sideways turns, forward and back tilts, and the horizon stays level.
import { expect, test } from "vitest";
import { idle, lookDir } from "../src/sim/astronaut";
import { createYard } from "../src/sim/level";
import { lookAround } from "../src/sim/look";
import { axisAngle, dist, qmul, rotate, v3, type Quat } from "../src/sim/math";
import { press, run, setup } from "./helpers";
setup();
const UP = v3(0, 1, 0), tilt = (q: Quat) => Math.abs(Math.asin(rotate(q, v3(1)).y)), start = { x: 0, y: 0, z: 0, w: 1 };

test("looking in circles never tips the horizon", () => {
  const sim = createYard(1), a = sim.astronauts[0]; let worst = 0;
  run(sim, 20, idle());
  run(sim, 600, (t) => press({ lookX: Math.cos(t / 19) * 0.04, lookY: Math.sin(t / 19) * 0.03 }), () => { worst = Math.max(worst, tilt(a.view)); });
  expect(worst).toBeLessThan(0.01);
});
test("the same mouse movement turns the same way and as far, however steep the view is", () => {
  for (const down of [-1.3, -0.5, 0, 0.7, 1.3]) {
    const q = lookAround(start, UP, 0, down), turned = lookAround(q, UP, 0.5, 0), way = rotate(q, v3(0, 0, -1)), then = rotate(turned, v3(0, 0, -1));
    expect(then.y).toBeCloseTo(way.y, 5);
    expect(Math.atan2(then.x, -then.z) - Math.atan2(way.x, -way.z)).toBeCloseTo(0.5, 4);
  }
});
test("it stops before straight up and down, and comes back at once", () => {
  let q = start as Quat;
  for (let i = 0; i < 100; i++) q = lookAround(q, UP, 0, 0.1);
  const y = rotate(q, v3(0, 0, -1)).y; expect(y).toBeLessThan(-0.95); expect(y).toBeGreaterThan(-0.99);
  expect(rotate(lookAround(q, UP, 0, -0.5), v3(0, 0, -1)).y).toBeGreaterThan(y + 0.1);
  expect(rotate(lookAround(q, UP, 0, 0), v3(0, 0, -1)).y).toBeCloseTo(y, 5);
});
test("Q and E lean the view, and it levels itself after that", () => {
  const sim = createYard(1), a = sim.astronauts[0];
  run(sim, 40, press({ roll: 1 })); expect(tilt(a.view)).toBeGreaterThan(0.6);
  const way = lookDir(a); run(sim, 150, idle());
  expect(tilt(a.view)).toBeLessThan(0.02); expect(dist(lookDir(a), way)).toBeLessThan(0.01);
});
test("a crooked view levels smoothly, without a jump", () => {
  const sim = createYard(1), a = sim.astronauts[0]; a.view = qmul(a.view, axisAngle(v3(0, 0, 1), 2.5));
  let last = a.view, most = 0;
  run(sim, 240, idle(), () => { most = Math.max(most, dist(rotate(a.view, v3(1)), rotate(last, v3(1)))); last = a.view; });
  expect(most).toBeLessThan(0.2); expect(tilt(a.view)).toBeLessThan(0.02);
});
