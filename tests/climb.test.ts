// Climbing has to work wherever it looks as if it would. Each route is climbed by holding W and swapping hands, at three paces.
import { expect, test } from "vitest";
import { v3 } from "../src/sim/math";
import { Sim } from "../src/sim/sim";
import { angular, box, change, linear, press, ready, run, setup } from "./helpers";
import { climb, ROUTES, table } from "./routes";

setup();

for (const beat of [22, 32, 44]) test(`every route can be climbed, a hand every ${beat} ticks`, { timeout: 60000 }, () => {
  const rows = ROUTES.map((r) => climb(r, beat)), average = (of: (c: (typeof rows)[0]) => number) => rows.reduce((s, c) => s + of(c), 0) / rows.length;
  expect(rows.filter((c) => !c.done), table(rows)).toEqual([]);
  expect(Math.max(...rows.map((c) => c.stuck)), table(rows)).toBeLessThan(3.5);
  expect(average((c) => c.stuck)).toBeLessThan(1.1);
  expect(average((c) => c.slow)).toBeLessThan(0.22);
});

test("legs that climb push back on what they stand on", () => {
  const sim = new Sim(), a = sim.addAstronaut("a", v3());
  box(sim, 3000, v3(0, 0, -1.5), 2); ready(sim);
  const p = linear(sim), l = angular(sim); let feet = 0;
  run(sim, 200, (t) => press({ grip: [t % 60 < 30, t % 60 >= 30], moveZ: t < 100 ? 1 : -1, moveX: 0.4 }), () => { feet = Math.max(feet, a.climb.feet.filter(Boolean).length); });
  expect(feet).toBeGreaterThan(0);
  expect(change(linear(sim), p)).toBeLessThan(0.05); expect(change(angular(sim), l)).toBeLessThan(40);
});

test("opening both hands still lets go of everything", () => {
  const sim = new Sim(), a = sim.addAstronaut("a", v3());
  box(sim, 60000, v3(0, 0, -1.5), 2); ready(sim);
  run(sim, 90, press({ grip: [true, true], moveX: 0.5 }));
  run(sim, 5, press({}));
  expect(a.climb.feet).toEqual([null, null]); expect(a.hands.every((h) => h.state === "free")).toBe(true);
});
