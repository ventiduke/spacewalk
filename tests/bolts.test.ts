import { expect, test } from "vitest";
import { addPanel, TURNS } from "../src/sim/bolts";
import { len, quat, v3 } from "../src/sim/math";
import { Sim } from "../src/sim/sim";
import { part } from "../src/sim/space";
import { DEFAULTS, TUNING } from "../src/sim/tuning";
import { angular, change, linear, press, ready, run, setup } from "./helpers";
setup();
/** A wall with a covered panel at arm's length, and something to hold on to at the left. */
function wall() {
  const sim = new Sim(), a = sim.addAstronaut("a", v3());
  const w = sim.space.add({ name: "wall", kind: "station", mass: 60000, pos: v3(0, 0.3, -1.3), parts: [part("box", v3(5, 5, 1), v3(), "test", { bar: true })] });
  const p = addPanel(sim.space, w, v3(0.35, 0, 0.52), { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 }, 0.7, 0.6);
  ready(sim);
  return { sim, a, p, w };
}
const total = (p: ReturnType<typeof wall>["p"]) => p.bolts.reduce((s, b) => s + b.angle, 0);

test("holding on with the left hand, the bolt turns", () => {
  const { sim, a, p } = wall(), before = linear(sim);
  run(sim, 50, press({ grip: [true, false] }));
  run(sim, 1, press({ grip: [true, false], wrench: true }));
  run(sim, 200, press({ grip: [true, true], moveX: -1 }));
  expect(TURNS * 4 - total(p)).toBeGreaterThan(8);
  expect(len(a.thing.body.angvel())).toBeLessThan(1.2);
  expect(change(linear(sim), before)).toBeLessThan(0.1);
});
test("floating free, it turns you instead", () => {
  TUNING.turnAccel = TUNING.steady = 0; // no turning yourself from nowhere
  const { sim, a, p } = wall(), spin = angular(sim);
  run(sim, 1, press({ wrench: true }));
  let fastest = 0;
  run(sim, 130, press({ grip: [false, true], moveX: -1 }), () => { fastest = Math.max(fastest, len(a.thing.body.angvel())); });
  expect(fastest).toBeGreaterThan(1.5);
  expect(TURNS * 4 - total(p)).toBeLessThan(14);
  expect(change(angular(sim), spin)).toBeLessThan(2);
  Object.assign(TUNING, { turnAccel: DEFAULTS.turnAccel, steady: DEFAULTS.steady });
});
test("without its bolts the cover comes off, and it can be put back and tightened", () => {
  const { sim, p, w } = wall();
  for (const b of p.bolts) b.angle = 0.3;
  run(sim, 40, press({ grip: [true, false] }));
  run(sim, 1, press({ grip: [true, false], wrench: true }));
  for (let i = 0; i < 4; i++) { // one after the other
    const b = p.bolts.find((b) => b.angle > 0)!, a = sim.astronauts[0];
    run(sim, 60, () => { a.wrench.bolt = b; return press({ grip: [true, true], moveX: -1 }); });
  }
  expect(p.joint).toBeNull();
  p.thing.body.setTranslation(v3(0.38, 0.34, -0.76), true); p.thing.body.setLinvel(v3(), true); p.thing.body.setAngvel(v3(), true);
  run(sim, 120, press({ grip: [true, false] }));
  expect(p.seated).toBe(true);
  const b = p.bolts[0], a = sim.astronauts[0];
  run(sim, 120, () => { a.wrench.bolt = b; return press({ grip: [true, true], moveX: 1 }); });
  expect(p.joint).not.toBeNull();
  void w; void quat;
});
