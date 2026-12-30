// Everything at once: pushing, kicking, bumping and tethers in the real yard may not create or lose momentum.
import { expect, test } from "vitest";
import { createRng } from "../src/rng";
import { createYard } from "../src/sim/level";
import { change, linear, monkey, setup } from "./helpers";

setup();

for (let seed = 1; seed <= 4; seed++) test(`ten seconds of random input changes no total, seed ${seed}`, { timeout: 20_000 }, () => {
  const sim = createYard(seed), play = monkey(createRng(seed));
  const p = linear(sim);
  for (let t = 0; t < 600; t++) sim.step([{ ...play(), gun: false }]); // the hook in flight carries some, and has its own checks
  expect(change(linear(sim), p)).toBeLessThan(2); // out of 95,000 kg of station
  sim.free();
});
