// The grapple gun fires a real weight: it pushes back, spins you a little, and hits what it lands on.
import { expect, test } from "vitest";
import { idle, type Astronaut } from "../src/sim/astronaut";
import { add, axisAngle, dist, len, mul, v3 } from "../src/sim/math";
import { hookSpot } from "../src/sim/gun";
import { Sim } from "../src/sim/sim";
import { part, type Part } from "../src/sim/space";
import { TUNING } from "../src/sim/tuning";
import { box, change, linear, press, ready, run, setup, speed } from "./helpers";

setup();
const trigger = press({ grip: [false, true] });
const total = (sim: Sim, a: Astronaut) => add(linear(sim), a.gun.hook ? mul(a.gun.hook.vel, TUNING.hookMass) : v3());

function shoot(mass: number, away = 12, ticks = 12) {
  const sim = new Sim(), a = sim.addAstronaut("a", v3());
  const b = box(sim, mass, v3(0.6, 0.6, -away), 1.2);
  ready(sim);
  run(sim, 1, press({ gun: true }));
  run(sim, 30, idle());
  const p = total(sim, a);
  run(sim, 2, trigger);
  run(sim, ticks, idle());
  return { sim, a, b, p };
}

test("firing knocks you back and spins you a little", () => {
  const { sim, a, p } = shoot(5000);
  expect(a.gun.hook).not.toBeNull();
  expect(change(total(sim, a), p)).toBeLessThan(0.05);
  expect(a.thing.body.linvel().z).toBeGreaterThan(0.2);
  expect(a.thing.body.linvel().z).toBeLessThan(0.6);
  expect(len(a.thing.body.angvel())).toBeGreaterThan(0.1);
  expect(len(a.thing.body.angvel())).toBeLessThan(2);
});

for (const mass of [20, 5000]) test(`the hook makes a line to ${mass} kg, and what it hits feels it`, () => {
  const { sim, a, b, p } = shoot(mass, 12, 50);
  expect(a.tether?.b.thing).toBe(b);
  expect(speed(b)).toBeGreaterThan(0.005);
  expect(change(total(sim, a), p)).toBeLessThan(0.3);
  const me = dist(a.thing.body.translation(), v3());
  run(sim, 240, press({ reel: 0.05 }));
  if (mass > 1000) expect(dist(a.thing.body.translation(), v3())).toBeGreaterThan(me + 2);
  else expect(dist(b.body.translation(), v3(0.6, 0.6, -12))).toBeGreaterThan(4);
});

test("the trigger lets go again, and putting the gun away keeps the line", () => {
  const { sim, a } = shoot(5000, 8, 50);
  run(sim, 2, press({ gun: true }));
  run(sim, 2, idle());
  expect(a.gun.out).toBe(false);
  expect(a.tether).not.toBeNull();
  run(sim, 2, press({ gun: true }));
  run(sim, 2, idle());
  run(sim, 2, trigger);
  expect(a.tether).toBeNull();
});

test("a miss runs out of line and comes back", () => {
  const sim = new Sim(), a = sim.addAstronaut("a", v3());
  ready(sim);
  run(sim, 1, press({ gun: true }));
  run(sim, 30, idle());
  run(sim, 2, trigger);
  run(sim, 260, idle());
  expect(a.gun.hook).toBeNull();
  expect(a.tether).toBeNull();
  expect(speed(a.thing)).toBeLessThan(1);
});

/** A smooth wall 10 m away, perhaps with something on it. */
function wall(extra: Part[] = []) {
  const sim = new Sim(), a = sim.addAstronaut("a", v3());
  sim.space.add({ name: "wall", kind: "station", mass: 60000, pos: v3(0.6, 0.7, -10), parts: [part("box", v3(6, 6, 0.4), v3(0, 0, -0.2), "module"), ...extra] });
  ready(sim);
  run(sim, 1, press({ gun: true })); run(sim, 30, idle());
  return { sim, a, spot: hookSpot(a, sim.space) };
}
test("the hook bounces off a smooth wall, and holds near something yellow", () => {
  const rail = part("capsule", v3(0.035, 2), v3(0, 0.35, 0.15), "rail", { rot: axisAngle(v3(0, 0, 1), Math.PI / 2), handhold: true, clip: true });
  const bare = wall(), good = wall([rail]);
  expect(bare.spot).toBeNull(); expect(good.spot?.part).toBe(rail);
  for (const w of [bare, good]) { run(w.sim, 2, trigger); run(w.sim, 80, idle()); }
  expect(bare.a.tether).toBeNull(); expect(good.a.tether).not.toBeNull();
});
test("three charges, then nothing until a green box fills it up", () => {
  const { sim, a } = wall();
  let fired = 0; const said: string[] = [];
  for (let i = 0; i < 5; i++) { const on = () => { fired += sim.events.filter((e) => e.type === "fire").length; said.push(...sim.events.flatMap((e) => e.note ?? [])); }; run(sim, 2, trigger, on); run(sim, 120, idle(), on); }
  expect(fired).toBe(3); expect(a.gun.charges).toBe(0); expect(said.some((s) => s.startsWith("No charges left"))).toBe(true);
  sim.space.supplies.push({ thing: a.thing, local: v3(0, 0, 1) });
  run(sim, 2, idle());
  expect(a.gun.charges).toBe(3);
});
