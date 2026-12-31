// The whole job from start to end with nothing but the player's own inputs, to prove that it can be done.
import { expect, test } from "vitest";
import { CAMERA, type Input } from "../src/sim/astronaut";
import { boltAt, TURNS } from "../src/sim/bolts";
import { createYard } from "../src/sim/level";
import { add, dist, dot, len, norm, rotate, sub, unrotate, v3, type Vec } from "../src/sim/math";
import { posOf, toWorld, velAt } from "../src/sim/space";
import { TUNING } from "../src/sim/tuning";
import { press, setup } from "./helpers";
setup();

export function play(fault: boolean, seed = 1) {
  TUNING.stationKeeping = 1; TUNING.faultSize = fault ? 1 : 0;
  const sim = createYard(seed), a = sim.astronauts[0], job = sim.job!, log: string[] = [];
  let tick = 0;
  const note = (s: string) => log.push(`${(tick / 60).toFixed(1)} s: ${s}`);
  /** One tick, looking at a point. */
  const go = (look: Vec, input: Partial<Input>) => {
    const from = add(posOf(a.thing), rotate(a.view, v3(CAMERA.side, CAMERA.up, 0))), to = unrotate(a.view, sub(look, from));
    sim.step([press({ lookX: Math.atan2(to.x, -to.z) * 0.15, lookY: -Math.atan2(to.y, Math.hypot(to.x, to.z)) * 0.15, ...input })]);
    tick++;
    for (const e of sim.events) if (e.note && e.who <= 0 && !log.at(-1)?.endsWith(e.note)) note(e.note);
  };
  /** Flies with the jet pack: short bursts towards `spot()`, slower as it comes near. */
  const fly = (spot: () => Vec, look: () => Vec, base: typeof a.thing, near: number, grip: [boolean, boolean], most: number) => {
    for (let t = 0; t < most; t++) {
      const p = posOf(a.thing), to = sub(spot(), p), far = len(to);
      if (far < near) return true;
      const want = sub(add(velAt(base, p), v3()), a.thing.body.linvel()), pace = Math.min(2.2, 0.35 + far * 0.35);
      const need = add(want, v3(norm(to).x * pace, norm(to).y * pace, norm(to).z * pace)), l = unrotate(a.view, need), size = len(need);
      // The jets only push level with the view, so look up or down to climb or sink.
      const flat = norm(need), aim = Math.abs(dot(flat, rotate(a.view, v3(0, 1, 0)))) > 0.5 && far > 2 ? add(p, v3(flat.x * 9, flat.y * 9, flat.z * 9)) : look();
      const jet = size > 0.35 && t % 45 < 35;
      go(aim, { grip, jet, moveX: jet ? l.x / size : 0, moveZ: jet ? -l.z / size : 0 });
    }
    return false;
  };
  const rack = sim.things.find((t) => t.name === "Truss B")!, truss = job.seat.host, unit = () => posOf(job.unit);
  for (let i = 0; i < 30; i++) go(unit(), {});
  // Up and over to the rack.
  note(`off: ${fly(() => toWorld(rack, v3(-2.9, 0.1, 2.15)), unit, rack, 0.7, [false, false], 2400)}`);
  for (let i = 0; i < 400 && job.stage === "fetch"; i++) { const reach = dist(unit(), posOf(a.thing)) < 1.15; go(unit(), { grip: [false, i > 20], jet: !reach && i % 45 < 30, moveZ: reach ? 0 : i % 45 < 12 ? 0.5 : 0 }); }
  note(`stage ${job.stage}`);
  if (job.stage === "fetch") return { sim, job, log, tick };
  const frame = () => toWorld(job.seat.host, job.seat.at);
  note(`over: ${fly(() => toWorld(truss, v3(4.7, 2.7, -1.4)), frame, truss, 0.9, [false, true], 3000)}`);
  // Take the rail with the left hand, then lean over with the unit in the right one. The frame takes it.
  const rail = () => toWorld(truss, v3(5.8, 1.08, 0));
  const onRail = () => a.hands[0].state === "gripped" && a.hands[0].thing === truss;
  const take = (right: boolean, i: number) => { const far = dist(posOf(a.thing), rail()) > 1.1; go(rail(), { grip: [i % 90 > 5, right], jet: far && i % 45 < 30, moveZ: far && i % 45 < 14 ? 0.6 : 0 }); };
  for (let i = 0; i < 500 && !onRail(); i++) take(true, i);
  note(`left hand on ${a.hands[0].thing?.name}, unit ${dist(unit(), frame()).toFixed(2)} m from the frame`);
  for (let i = 0; i < 900 && job.stage === "carry"; i++) { if (!onRail()) take(true, i); else go(frame(), { grip: [true, true], moveZ: i % 240 > 60 ? 1 : 0 }); }
  for (let i = 0; i < 90; i++) go(frame(), { grip: [true, false] });
  note(`stage ${job.stage}, unit ${dist(unit(), frame()).toFixed(2)} m from the frame, me ${JSON.stringify(sub(posOf(a.thing), posOf(truss)))}, gas ${a.jet.fuel.toFixed(2)}`);
  // Still holding the rail, tighten.
  for (let i = 0; i < 500 && !onRail(); i++) take(false, i);
  go(frame(), { grip: [true, false], wrench: true });
  for (let i = 0; i < 60 * 90 && job.stage === "bolt"; i++) {
    const b = [...job.seat.bolts].sort((p, q) => dist(boltAt(p), posOf(a.thing)) - dist(boltAt(q), posOf(a.thing))).find((x) => x.angle < TURNS) ?? job.seat.bolts[0];
    if (!onRail()) { take(false, i); continue; } // shaken off: take hold again
    const wrong = a.wrench.bolt && a.wrench.bolt !== b;
    go(boltAt(b), { grip: [true, !wrong && i % 200 > 15], moveX: 1 });
  }
  note(`stage ${job.stage}, ${job.tight} of 4`);
  return { sim, job, log, tick };
}

test("the job can be done from start to end", { timeout: 40_000 }, () => {
  const r = play(false);
  if (r.job.stage !== "done") throw new Error("\n" + r.log.join("\n"));
  expect(r.job.time).toBeLessThan(180);
});
test("and with the thruster shoving the station all the time", { timeout: 40_000 }, () => {
  const r = play(true);
  if (r.job.stage !== "done") throw new Error("\n" + r.log.join("\n"));
  expect(r.sim.fault.repaired).toBe(true);
});
