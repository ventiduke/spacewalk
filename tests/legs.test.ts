// A kick comes from the feet: no feet on anything, no kick, and it goes from the feet through the body.
import { expect, test } from "vitest";
import { idle } from "../src/sim/astronaut";
import { createYard } from "../src/sim/level";
import { axisAngle, dot, len, norm, sub, v3 } from "../src/sim/math";
import { Sim } from "../src/sim/sim";
import { posOf } from "../src/sim/space";
import { TUNING } from "../src/sim/tuning";
import { box, change, linear, press, ready, run, setup, speed } from "./helpers";

setup();
const floor = (sim: Sim, y = -2.6) => box(sim, 60000, v3(0, y, 0), 3); // its top is 1.5 higher

test("standing on something, a kick sends you off it, and it the other way", () => {
  const sim = new Sim(), a = sim.addAstronaut("a", v3(0, -0.45, 0)), ground = floor(sim);
  ready(sim);
  const p = linear(sim);
  run(sim, 70, press({ kick: true }));
  run(sim, 60, idle());
  expect(speed(a.thing)).toBeGreaterThan(TUNING.kickSpeed * 0.8);
  expect(speed(a.thing)).toBeLessThan(TUNING.kickSpeed * 1.1);
  expect(a.thing.body.linvel().y).toBeGreaterThan(1.5);
  expect(ground.body.linvel().y).toBeLessThan(0);
  expect(change(linear(sim), p)).toBeLessThan(0.05);
});

test("something beside you or above you is no use to your feet", () => {
  for (const at of [v3(0, 0, -2.2), v3(2.2, 0, 0), v3(0, 2.7, 0)]) {
    const sim = new Sim(), a = sim.addAstronaut("a", v3());
    box(sim, 60000, at, 3);
    ready(sim);
    run(sim, 20, press({ kick: true }));
    run(sim, 30, idle());
    expect(speed(a.thing), JSON.stringify(at)).toBeLessThan(0.02);
  }
});

test("the push takes time, and a short charge is a weak one", () => {
  const kick = (charge: number) => {
    const sim = new Sim(), a = sim.addAstronaut("a", v3(0, -0.45, 0));
    floor(sim);
    ready(sim);
    run(sim, charge, press({ kick: true }));
    const by: number[] = [];
    run(sim, 60, idle(), () => by.push(speed(a.thing)));
    return by;
  };
  const strong = kick(70), weak = kick(10);
  expect(strong[3]).toBeLessThan(strong[59] * 0.6);
  expect(weak[59]).toBeLessThan(strong[59] * 0.6);
});

test("a kick off centre from flat hull makes you tumble", () => {
  // Lean far over: the line from the feet through the body is flatter than a boot can hold.
  const lean = axisAngle(v3(0, 0, 1), -1.15);
  const sim = new Sim(), a = sim.addAstronaut("a", v3(0.9, -0.62, 0), lean);
  floor(sim);
  ready(sim);
  run(sim, 3, press({ kick: true }));
  run(sim, 40, idle());
  expect(speed(a.thing)).toBeGreaterThan(0.4);
  expect(len(a.thing.body.angvel())).toBeGreaterThan(0.5);
});

test("holding the rail, you get your feet under you and leave towards where you look, without tripping", () => {
  for (const up of [0, 0.4]) for (const side of [-0.7, 0, 0.7]) {
    const sim = createYard(1), a = sim.astronauts[0], grip: [boolean, boolean] = [true, true], where = `up ${up}, side ${side}`;
    run(sim, 60, press({ grip }));
    run(sim, 40, press({ grip, lookY: -up / 40, lookX: side / 40 }));
    run(sim, 90, press({ grip, kick: true }));
    expect(a.footing, where).not.toBeNull();
    const want = norm(sub(a.aim.point, posOf(a.thing))), launch = a.launch!;
    let bumps = 0;
    run(sim, 60, idle(), () => { bumps += sim.events.filter((e) => e.type === "bonk").length; });
    const v = a.thing.body.linvel();
    expect(len(v), where).toBeGreaterThan(TUNING.kickSpeed * 0.75);
    expect(len(a.thing.body.angvel()), where).toBeLessThan(1.6);
    expect(dot(v, launch) / len(v), where).toBeGreaterThan(0.95); // the body was behind the push
    if (up > 0) expect(dot(v, want) / len(v), where).toBeGreaterThan(0.95); // lower than that, the truss itself is in the way
    expect(bumps, where).toBe(0);
    sim.free();
  }
});
