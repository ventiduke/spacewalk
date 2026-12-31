// The faulty thruster: keeping a hand on something must be the good way to play, and two hands when the alarm goes.
import { beforeEach, expect, test } from "vitest";
import { planted } from "../src/sim/boots";
import { axisAngle, dist, len, sub, v3, type Vec } from "../src/sim/math";
import { createYard } from "../src/sim/level";
import { posOf, toLocal, toWorld, velAt } from "../src/sim/space";
import type { Input } from "../src/sim/astronaut";
import { TUNING } from "../src/sim/tuning";
import { held, press, run, setup } from "./helpers";
setup();
beforeEach(() => { TUNING.stationKeeping = 1; TUNING.faultSize = 1; });

const WAYS: Vec[] = [v3(1), v3(-1), v3(0, 1, 0), v3(0, -1, 0), v3(0, 0, 1), v3(0, 0, -1)];
/** Take hold of the top rail (or not), wait, then shove the station `way`. How far did I slide along or away from it? */
function shove(big: boolean, way: Vec, input: Partial<Input>, boots = false) {
  const sim = createYard(1), a = sim.astronauts[0], truss = sim.things.find((t) => t.name === "Truss A")!;
  if (boots) { a.thing.body.setTranslation(v3(3, 2.4, 0.72), true); a.view = axisAngle(v3(0, 1, 0), -Math.PI / 2); a.thing.body.setRotation(a.view, true); run(sim, 1, press({ boots: true })); }
  run(sim, 150, press(input));
  const before = toLocal(truss, posOf(a.thing)), pushed = len(sub(a.thing.body.linvel(), velAt(truss, posOf(a.thing))));
  expect(pushed).toBeLessThan(0.15);
  sim.fault.start(big, way);
  let slipped = 0;
  run(sim, big ? 380 : 280, press(input), () => { slipped += sim.events.filter((e) => e.type === "tear" && e.who === 0).length; });
  const out = { moved: dist(toWorld(truss, before), posOf(a.thing)), holding: held(a), boots: planted(a), slipped };
  sim.free();
  return out;
}

test("a jolt leaves you behind when you hold nothing, and not when one hand holds", { timeout: 30_000 }, () => {
  for (const way of WAYS) {
    if (way.y !== 1) expect(shove(false, way, {}).moved).toBeGreaterThan(0.9); // upwards the truss catches you
    const one = shove(false, way, { grip: [true, false] });
    expect(one.holding).toBe(true); expect(one.slipped).toBe(0); expect(one.moved).toBeLessThan(0.8);
  }
});
test("a surge takes one hand off, and two hands hold", { timeout: 30_000 }, () => {
  for (const way of WAYS) {
    const one = shove(true, way, { grip: [true, false] });
    expect(one.slipped).toBeGreaterThan(0); expect(one.holding).toBe(false);
    const two = shove(true, way, { grip: [true, true] });
    expect(two.slipped).toBe(0); expect(two.holding).toBe(true); expect(two.moved).toBeLessThan(0.9);
  }
});
test("planted boots hold through a surge", { timeout: 30_000 }, () => {
  for (const way of WAYS) { const b = shove(true, way, {}, true); expect(b.boots).toBe(true); expect(b.moved).toBeLessThan(0.6); }
});
test("repaired, it never fires", () => {
  TUNING.faultSize = 0;
  const sim = createYard(1); let any = 0;
  run(sim, 60 * 40, press({}), () => { any += sim.events.filter((e) => e.type === "shove").length; });
  expect(any).toBe(0);
});
