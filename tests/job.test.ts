// The job: fetch the control unit, bring it to the frame, bolt it down. Then the thruster is quiet.
import { expect, test } from "vitest";
import { TURNS } from "../src/sim/bolts";
import { graspable, takesLine } from "../src/sim/crew";
import { createYard } from "../src/sim/level";
import { unclip } from "../src/sim/load";
import { axisAngle, dist, len, qmul, sub, v3 } from "../src/sim/math";
import type { Sim } from "../src/sim/sim";
import { posOf, rotOf, toWorld, velAt } from "../src/sim/space";
import { TUNING } from "../src/sim/tuning";
import { change, held, linear, press, run, setup, speed } from "./helpers";
setup();

const yard = () => { const sim = createYard(1); return { sim, a: sim.astronauts[0], job: sim.job!, unit: sim.job!.unit }; };
/** Puts me in front of the rack, looking at it, and takes the unit out. */
function fetch(sim: Sim) {
  const a = sim.astronauts[0], unit = sim.job!.unit, p = posOf(unit);
  a.thing.body.setTranslation(v3(p.x, p.y - 0.2, p.z + 1.25), true); a.view = a.viewPrev = axisAngle(v3(0, 1, 0), 0); a.thing.body.setRotation(a.view, true);
  sim.space.world.propagateModifiedBodyPositionsToColliders();
  run(sim, 60, press({ grip: [false, true] }));
}
/** Lets the unit go near the frame, turned a good way off. */
function bring(sim: Sim, turn = 0.9, off = v3(0.2, 0.3, 0.1)) {
  const { unit, seat } = sim.job!, a = sim.astronauts[0], at = toWorld(seat.host, seat.at);
  if (a.load) unclip(a, sim.space);
  unit.body.setTranslation(v3(at.x + off.x, at.y + off.y, at.z + off.z), true); unit.body.setRotation(qmul(rotOf(seat.host), axisAngle(v3(0.3, 1, 0.2), turn)), true);
  unit.body.setLinvel(velAt(seat.host, at), true); unit.body.setAngvel(v3(), true);
}

test("the rack holds the unit through a surge, and a hand takes it out", () => {
  TUNING.stationKeeping = TUNING.faultSize = 1;
  const { sim, job, unit } = yard(), rack = sim.things.find((t) => t.name === "Truss B")!, before = sub(posOf(unit), posOf(rack));
  sim.fault.start(true, v3(0, 0.6, 0.8));
  run(sim, 400, press({}));
  expect(change(sub(posOf(unit), posOf(rack)), before)).toBeLessThan(0.3);
  TUNING.stationKeeping = TUNING.faultSize = 0;
  expect(job.stage).toBe("fetch");
  fetch(sim);
  expect(sim.astronauts[0].load?.thing).toBe(unit); expect(held(sim.astronauts[0])).toBe(false);
  expect(job.stage).toBe("carry");
});
test("the frame takes it from your back when you come close, whichever way you are turned, and keeps it through a surge", { timeout: 20_000 }, () => {
  for (const turn of [0, 0.9, 2.2, 3.1]) {
    const { sim, a, job, unit } = yard(); fetch(sim);
    const at = toWorld(job.seat.host, job.seat.at);
    a.view = a.viewPrev = axisAngle(v3(0, 1, 0), turn); a.thing.body.setRotation(a.view, true);
    a.thing.body.setTranslation(v3(at.x + 0.2, at.y + 0.9, at.z + 0.9), true); a.thing.body.setLinvel(v3(), true); a.thing.body.setAngvel(v3(), true);
    a.load!.thing.body.setTranslation(toWorld(a.thing, v3(0, -0.4, 0.6)), true); a.load!.thing.body.setLinvel(v3(), true);
    run(sim, 150, press({}));
    expect(job.stage, `turned ${turn}`).toBe("bolt"); expect(job.seat.joint).not.toBeNull();
    expect(a.load).toBeNull(); expect(speed(a.thing)).toBeLessThan(1); // and it does not throw me off
    expect(dist(posOf(unit), toWorld(job.seat.host, job.seat.at))).toBeLessThan(0.03);
    TUNING.stationKeeping = TUNING.faultSize = 1; sim.fault.start(true, v3(0, 0.6, 0.8)); run(sim, 380, press({})); TUNING.stationKeeping = TUNING.faultSize = 0;
    expect(dist(posOf(unit), toWorld(job.seat.host, job.seat.at))).toBeLessThan(0.05);
    sim.free();
  }
});
test("drawing it in pushes the truss back just as hard", () => {
  const { sim } = yard(), p = (fetch(sim), bring(sim), linear(sim));
  run(sim, 150, press({}));
  expect(sim.job!.stage).toBe("bolt"); expect(change(linear(sim), p)).toBeLessThan(0.5);
});
test("four tight bolts, turned by hand from the rail beside it, finish the job and quiet the thruster", { timeout: 20_000 }, () => {
  const { sim, a, job } = yard(); fetch(sim); bring(sim); run(sim, 120, press({}));
  a.thing.body.setTranslation(v3(6.3, 1.75, -0.45), true); a.thing.body.setLinvel(v3(), true); a.thing.body.setAngvel(v3(), true);
  a.view = a.viewPrev = qmul(axisAngle(v3(0, 1, 0), Math.PI), axisAngle(v3(1), -0.75)); a.thing.body.setRotation(a.view, true);
  sim.space.world.propagateModifiedBodyPositionsToColliders();
  run(sim, 60, press({ grip: [true, false] }));
  expect(a.hands[0].thing?.name).toBe("Truss A");
  run(sim, 1, press({ grip: [true, false], wrench: true }));
  for (const b of job.seat.bolts) { a.wrench.slipped = false; run(sim, 330, () => { if (b.angle < TURNS) a.wrench.bolt = b; return press({ grip: [true, b.angle < TURNS], moveX: 1 }); }); }
  expect(job.tight).toBe(4); expect(job.stage).toBe("done");
  const t = job.time; TUNING.faultSize = 1; let shoves = 0;
  run(sim, 60 * 40, press({ grip: [true, false] }), () => { shoves += sim.events.filter((e) => e.type === "shove").length; }); TUNING.faultSize = 0;
  expect(shoves).toBe(0); expect(job.time).toBe(t);
});
test("lost in space, there is a new one in the rack", () => {
  const { sim, job, unit } = yard(); fetch(sim); unclip(sim.astronauts[0], sim.space); run(sim, 2, press({}));
  const from = toWorld(sim.things.find((t) => t.name === "Truss B")!, v3(-3.4, 0, 0.86));
  unit.body.setTranslation(v3(0, 90, 0), true); run(sim, 5, press({}));
  expect(dist(posOf(unit), from)).toBeLessThan(0.2); expect(job.stage).toBe("fetch"); expect(len(unit.body.linvel())).toBeLessThan(0.1);
});
test("few places take a line, and all of them are yellow", () => {
  const { sim } = yard();
  for (const t of sim.things.filter((t) => t.kind === "station")) for (const p of t.parts) {
    if (takesLine(t, p)) expect(["rail", "anchor"]).toContain(p.look);
    if (graspable(t, p)) expect(["rail", "ladder", "truss", "strut"]).toContain(p.look);
    if (["rail", "anchor"].includes(p.look) && !p.ghost) expect(takesLine(t, p)).toBe(true); // and nothing yellow is a lie
  }
});
