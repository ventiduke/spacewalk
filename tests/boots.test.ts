import { expect, test } from "vitest";
import { idle } from "../src/sim/astronaut";
import { planted } from "../src/sim/boots";
import { axisAngle, dot, rotate, v3 } from "../src/sim/math";
import { Sim } from "../src/sim/sim";
import { part, rotOf } from "../src/sim/space";
import { createYard } from "../src/sim/level";
import { change, linear, press, ready, run, setup, speed } from "./helpers";
setup();
/** A big flat deck with its top at 0, and someone floating above it. */
function deck(high = 1.7, size = 8) {
  const sim = new Sim(), a = sim.addAstronaut("a", v3(0, high, 0));
  const d = sim.space.add({ name: "deck", kind: "station", mass: 60000, pos: v3(0, -1, 0), parts: [part("box", v3(size, 2, size), v3(), "test", { steel: true })] });
  ready(sim);
  return { sim, a, d };
}
const on = (sim: Sim) => { run(sim, 1, press({ boots: true })); run(sim, 150, idle()); };

test("the magnets pull you down and hold you, and the deck feels it", () => {
  const { sim, a } = deck(), p = linear(sim);
  on(sim);
  expect(planted(a)).toBe(true);
  expect(speed(a.thing)).toBeLessThan(0.05);
  expect(change(linear(sim), p)).toBeLessThan(0.05);
});
test("walking is slow, one foot at a time", () => {
  const { sim, a } = deck(); on(sim);
  const z = a.thing.body.translation().z; let steps = 0;
  run(sim, 240, press({ moveZ: 1 }), () => { steps += sim.events.filter((e) => e.type === "step").length; });
  const far = z - a.thing.body.translation().z;
  expect(far).toBeGreaterThan(1.5); expect(far).toBeLessThan(5);
  expect(steps).toBeGreaterThan(5);
  expect(planted(a)).toBe(true);
});
test("you can walk over the edge and down the side", () => {
  const { sim, a } = deck(1.7, 4); on(sim);
  let side = false;
  run(sim, 60 * 6, () => press({ moveZ: 1 }), () => { // keep looking along the surface, as a person would
    const up = a.boots.up;
    a.view = axisAngle(v3(1), -Math.atan2(-up.z, up.y));
    side ||= planted(a) && up.z < -0.95 && a.thing.body.translation().y < -0.5;
  });
  expect(planted(a)).toBe(true);
  expect(side).toBe(true);
});
test("a hard yank pulls you off, a weak one does not", () => {
  for (const [force, stays] of [[300, true], [1500, false]] as const) {
    const { sim, a } = deck(); on(sim);
    let held = true;
    run(sim, 60, idle(), () => { a.thing.body.applyImpulse(v3(0, force / 60, 0), true); held &&= planted(a); });
    expect(held).toBe(stays);
  }
});
test("jumping lets go of the deck", () => {
  const { sim, a } = deck(); on(sim);
  a.view = axisAngle(v3(1), Math.PI / 2); // look up
  run(sim, 80, press({ kick: true })); run(sim, 50, idle());
  expect(a.thing.body.linvel().y).toBeGreaterThan(2);
  expect(planted(a)).toBe(false);
});
test("they hold on the tread plates of the truss, and stop where those end", () => {
  const sim = createYard(1), a = sim.astronauts[0];
  a.view = axisAngle(v3(0, 1, 0), -Math.PI / 2); // along the truss
  a.thing.body.setTranslation(v3(0, 2.5, 0.72), true); a.thing.body.setRotation(a.view, true); a.thing.body.setLinvel(v3(), true);
  on(sim);
  expect(planted(a)).toBe(true);
  run(sim, 240, press({ moveZ: 1 }));
  expect(a.thing.body.translation().x).toBeGreaterThan(1.5);
  expect(dot(rotate(rotOf(a.thing), v3(0, 1, 0)), a.boots.up)).toBeGreaterThan(0.9);
  run(sim, 900, press({ moveZ: 1 }));
  expect(planted(a)).toBe(true);
  expect(a.thing.body.translation().x).toBeLessThan(6);
});
test("they do not hold on to tubes, round hulls or insulation", () => {
  const along = axisAngle(v3(0, 0, 1), Math.PI / 2);
  for (const p of [part("capsule", v3(0.07, 6), v3(), "truss", { rot: along }), part("cylinder", v3(2, 6), v3(0, -2, 0), "module", { rot: along }), part("box", v3(4, 1, 4), v3(0, -0.5, 0), "locker")]) {
    const sim = new Sim(), a = sim.addAstronaut("a", v3(0, 1.4, 0));
    sim.space.add({ name: "wall", kind: "station", mass: 60000, parts: [p] }); ready(sim);
    let stood = false;
    run(sim, 1, press({ boots: true })); run(sim, 120, idle(), () => { stood ||= planted(a); });
    expect(stood).toBe(false);
    expect(speed(a.thing)).toBeLessThan(0.01); // not even pulled
  }
});
