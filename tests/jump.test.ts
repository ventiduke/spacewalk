// The heart of step 1: launch from one truss and catch the other.
import { expect, test } from "vitest";
import { CAMERA, idle, type Input } from "../src/sim/astronaut";
import { createYard } from "../src/sim/level";
import { add, dist, len, rotate, sub, unrotate, v3 } from "../src/sim/math";
import { posOf } from "../src/sim/space";
import { TUNING } from "../src/sim/tuning";
import { press, setup } from "./helpers";

setup();

function jump(charge: number, power = TUNING.kickSpeed) {
  const usual = TUNING.kickSpeed;
  TUNING.kickSpeed = power;
  const sim = createYard(1), a = sim.astronauts[0], ladder = v3(0.5, 3, -14.1);
  const seen: string[] = [];
  const go = (ticks: number, input: Partial<Input>, stop?: () => boolean) => {
    for (let i = 0; i < ticks && !stop?.(); i++) {
      const from = add(posOf(a.thing), rotate(a.view, v3(CAMERA.side, CAMERA.up, 0)));
      const to = unrotate(a.view, sub(ladder, from));
      const aim = { lookX: Math.atan2(to.x, -to.z) * 0.15, lookY: -Math.atan2(to.y, Math.hypot(to.x, to.z)) * 0.15 };
      sim.step([press({ ...aim, ...input })]);
      seen.push(...sim.events.filter((e) => e.who === 0).map((e) => e.type));
    }
  };
  go(50, { grip: [true, true], lookX: 0, lookY: 0 });
  go(60, { grip: [true, true] });
  go(charge, { grip: [true, true], kick: true });
  seen.length = 0;
  go(5, idle());
  go(900, {}, () => dist(posOf(a.thing), ladder) < 2.6 || a.thing.body.translation().z < -13);
  go(60, { grip: [true, true] });
  go(120, { grip: [true, true] });
  TUNING.kickSpeed = usual;
  const result = { on: a.hands.map((h) => h.thing?.name), speed: len(a.thing.body.linvel()), spin: len(a.thing.body.angvel()), seen };
  sim.free();
  return result;
}

test("a full kick from truss A can be caught on truss B", () => {
  const r = jump(70);
  expect(r.on).toContain("Truss B");
  expect(r.seen).not.toContain("tear");
  expect(r.speed).toBeLessThan(0.4);
});
test("arriving at twice that speed tears the hand off", () => {
  expect(jump(70, 7).seen).toContain("tear");
});
