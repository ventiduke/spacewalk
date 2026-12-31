import { expect, test } from "vitest";
import { createYard } from "../src/sim/level";
import { axisAngle, len } from "../src/sim/math";
import { posOf, rotOf } from "../src/sim/space";
import { TUNING } from "../src/sim/tuning";
import { createRng } from "../src/rng";
import { curious } from "./helpers";

/** Minutes of nonsense, with a second astronaut at it too. Nothing may break or fly off at silly speeds. */
export const soak = (seed: number, fault = false) => test(`three minutes of random input, seed ${seed}${fault ? ", with the faulty thruster" : ""}`, { timeout: 60_000 }, () => {
  if (fault) TUNING.stationKeeping = TUNING.faultSize = 1;
  const sim = createYard(seed), one = curious(sim, 0, createRng(seed)), two = curious(sim, 2, createRng(seed + 1));
  sim.addAstronaut("Second", { x: 1, y: 2.4, z: -1.4 });
  const random = createRng(seed + 2), lonely = [0, 0, 0];
  let fastest = 0, spin = 0, held = 0, tied = 0;
  for (let t = 0; t < 3 * 3600; t++) {
    sim.step([one(), undefined!, two()]);
    if (sim.astronauts[0].hands.some((h) => h.state === "gripped")) held++;
    if (sim.lines.length) tied++;
    // Drifting off is allowed, but then there is nothing left to test: bring them back to a rail, facing it.
    for (const i of [0, 2]) {
      const a = sim.astronauts[i], p = posOf(a.thing);
      lonely[i] = sim.space.nearest(p, 2.5, (o) => o.owner !== i) ? 0 : lonely[i] + 1;
      if (lonely[i] > 240) {
        lonely[i] = 0;
        a.tether = a.strap = null;
        a.boots.feet = [null, null]; a.boots.step = null; a.jet.fuel = 1;
        a.hands.forEach((h) => { h.state = "free"; h.thing = null; h.goal = null; h.rope = null; });
        a.thing.body.setTranslation({ x: random() * 12 - 6, y: 0.2, z: random() < 0.5 ? 2 : -2 }, true);
        a.thing.body.setLinvel({ x: random() - 0.5, y: 0, z: 0 }, true);
        a.thing.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        a.thing.body.setRotation(axisAngle({ x: 0, y: 1, z: 0 }, posOf(a.thing).z > 0 ? 0 : Math.PI), true);
        a.view = a.viewPrev = rotOf(a.thing);
      }
    }
    for (const thing of sim.things) {
      const p = posOf(thing), q = rotOf(thing), v = len(thing.body.linvel()), w = len(thing.body.angvel());
      if (![p.x, p.y, p.z, q.x, q.y, q.z, q.w, v, w].every(Number.isFinite)) throw new Error(`${thing.name} broke at tick ${t}`);
      if (thing.mass > 50 && v > fastest) fastest = v;
      if (thing.mass > 50 && w > spin) spin = w;
      if (v > 60) throw new Error(`${thing.name} reached ${v.toFixed(0)} m/s at tick ${t}`);
    }
  }
  console.log(`seed ${seed}: fastest ${fastest.toFixed(1)} m/s, most spin ${spin.toFixed(1)} rad/s, holding ${(held / 108).toFixed(0)}%, tied ${(tied / 108).toFixed(0)}% of the time`);
  expect(fastest).toBeLessThan(25);
  expect(held).toBeGreaterThan(500);
  sim.free();
});
