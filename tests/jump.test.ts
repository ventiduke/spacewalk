// The heart of step 1: launch from one truss and catch the other. A greedy jump must fail in a funny way.
import { expect, test } from "vitest";
import { eyeOf, idle, type Input } from "../src/sim/astronaut";
import { createYard } from "../src/sim/level";
import { len, sub, unrotate, v3 } from "../src/sim/math";
import { press, setup } from "./helpers";

setup();

function jump(charge: number, seed = 1) {
  const sim = createYard(seed), a = sim.astronauts[0], ladder = v3(0.5, 3, -14.1);
  const seen: string[] = [];
  const go = (ticks: number, input: Partial<Input>, stop?: () => boolean) => {
    for (let i = 0; i < ticks && !stop?.(); i++) {
      const to = unrotate(a.view, sub(ladder, eyeOf(a)));
      const aim = { lookX: Math.atan2(to.x, -to.z) * 0.15, lookY: -Math.atan2(to.y, Math.hypot(to.x, to.z)) * 0.15 };
      sim.step([press({ ...aim, ...input })]);
      seen.push(...sim.events.filter((e) => e.who === 0).map((e) => e.type));
    }
  };
  go(30, { grip: [true, true], lookX: 0, lookY: 0.012 });
  go(60, { grip: [true, true] });
  go(charge, { grip: [true, true], kick: true });
  seen.length = 0;
  go(5, idle());
  go(420, { grip: [true, true] }, () => seen.includes("tear"));
  const on = a.hands.map((h) => h.thing?.name);
  go(60, { grip: [true, true] });
  const result = { on, speed: len(a.thing.body.linvel()), spin: len(a.thing.body.angvel()), seen };
  sim.free();
  return result;
}

test("a measured jump from truss A ends on truss B", () => {
  const r = jump(22);
  expect(r.on).toContain("Truss B");
  expect(r.seen).not.toContain("tear");
  expect(r.speed).toBeLessThan(0.3);
});
test("a full-power jump is too fast to catch", () => {
  const r = jump(60);
  expect(r.seen).toContain("tear");
  expect(r.spin).toBeGreaterThan(1.5);
});
