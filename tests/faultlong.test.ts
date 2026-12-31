import { beforeEach, expect, test } from "vitest";
import { dist } from "../src/sim/math";
import { createYard } from "../src/sim/level";
import { posOf } from "../src/sim/space";
import { TUNING } from "../src/sim/tuning";
import { press, run, setup } from "./helpers";
setup();
beforeEach(() => { TUNING.stationKeeping = 1; TUNING.faultSize = 1; });
test("the parts of the station keep their distance, and it stays near its place", { timeout: 40_000 }, () => {
  const sim = createYard(1), [a, b] = ["Truss A", "Truss B"].map((n) => sim.things.find((t) => t.name === n)!), gap = dist(posOf(a), posOf(b)), from = posOf(a);
  let alarms = 0, shoves = 0, far = 0;
  run(sim, 60 * 170, press({}), () => { for (const e of sim.events) { if (e.type === "alarm") alarms++; if (e.type === "shove") shoves++; } far = Math.max(far, dist(posOf(a), from)); });
  expect(alarms).toBeGreaterThan(1); expect(shoves).toBeGreaterThan(7);
  expect(Math.abs(dist(posOf(a), posOf(b)) - gap)).toBeLessThan(0.5);
  expect(far).toBeLessThan(16);
  const arm = sim.space.arms[0]; expect(dist(posOf(arm.links[2]), posOf(a))).toBeLessThan(15);
  const near = sim.things.filter((t) => t.kind === "loose" && dist(posOf(t), posOf(a)) < 25).length, all = sim.things.filter((t) => t.kind === "loose").length;
  expect(near / all).toBeGreaterThan(0.6);
});
