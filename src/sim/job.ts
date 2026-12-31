// The first job: fetch the new control unit from its rack on truss B, carry it to the faulty thruster on truss A, and bolt it down.
// Then the thruster stops shoving the station.
import { CARRY_LIMIT, type SimEvent } from "./crew";
import { addSeat, drawIn, TURNS, type Panel } from "./bolts";
import { release } from "./hands";
import { unclip } from "./load";
import { dist, len, qmul, sub, v3, type Quat, type Vec } from "./math";
import { part, posOf, RAPIER, rotOf, toWorld, velAt, type Space, type Thing } from "./space";
import type { Sim } from "./sim";
import { STEP } from "./sim";
import { tube } from "./build";

export type Stage = "fetch" | "carry" | "bolt" | "done";
const CATCH = 0.9; // this close, the frame draws the unit in
const REACH = 1.7; // or this close to someone who carries it
const LOST = 60; // this far from its rack, a new one is put there
export interface Place { host: Thing; at: Vec; rot: Quat }

export class Job {
  stage: Stage = "fetch";
  /** Seconds of play. Stops when the job is done. */
  time = 0;
  unit: Thing;
  seat: Panel;
  private clamp: RAPIER.ImpulseJoint | null = null;
  private rest = 0; // the frame leaves it alone for a moment after it came off

  constructor(private space: Space, private rack: Place, dock: Place) {
    this.unit = space.add({
      name: "Control unit", mass: 40, pos: toWorld(rack.host, rack.at), rot: qmul(rotOf(rack.host), rack.rot),
      parts: [
        part("box", v3(0.62, 0.04, 0.5), v3(), "strut"), part("box", v3(0.34, 0.26, 0.4), v3(0, 0.15, 0), "unit"),
        tube(v3(-0.12, 0.37, 0), v3(0.12, 0.37, 0), 0.026, "rail", { handhold: true, clip: true }),
        ...[-0.12, 0.12].map((x) => tube(v3(x, 0.27, 0), v3(x, 0.37, 0), 0.02, "strut")),
      ],
    });
    if (this.unit.mass >= CARRY_LIMIT) throw new Error("the control unit must be light enough to carry");
    this.seat = addSeat(space, this.unit, dock.host, dock.at, dock.rot, 0.62, 0.5);
    this.seat.snaps = true;
    this.stow();
  }

  get tight() { return this.seat.bolts.filter((b) => b.angle >= TURNS).length; }
  /** Where to go now. */
  get target(): Vec { return this.stage === "fetch" ? posOf(this.unit) : toWorld(this.seat.host, this.seat.at); }

  /** Clamped into the rack. The first hand on it opens the clamp. */
  private stow() {
    const { host, at, rot } = this.rack, u = this.unit.body;
    u.setTranslation(toWorld(host, at), true); u.setRotation(qmul(rotOf(host), rot), true);
    u.setLinvel(velAt(host, posOf(this.unit)), true); u.setAngvel({ ...host.body.angvel() }, true);
    this.clamp = this.space.world.createImpulseJoint(RAPIER.JointData.fixed(at, rot, v3(), { x: 0, y: 0, z: 0, w: 1 }), host.body, u, true);
    this.clamp.setContactsEnabled(false);
  }

  /** Once per tick. */
  tick(sim: Sim, events: SimEvent[]) {
    if (this.stage === "done") return;
    const { unit, seat, space } = this, say = (note: string, strength = 0.5) => events.push({ type: "job", who: -1, at: posOf(unit), strength, note });
    this.time += STEP;
    this.rest -= STEP;
    const hands = sim.astronauts.flatMap((a) => a.hands).filter((h) => h.state === "gripped" && h.thing === unit), claws = space.arms.filter((r) => r.held?.thing === unit), lines = sim.astronauts.filter((a) => a.tether?.b.thing === unit), loads = sim.astronauts.filter((a) => a.load?.thing === unit), taken = hands.length + claws.length + loads.length;

    if (this.clamp && taken) {
      space.world.removeImpulseJoint(this.clamp, true);
      this.clamp = null;
      say(loads.length ? "The control unit is on your back. Take it to the thruster" : "You have the control unit. Take it to the thruster");
    }
    if (seat.joint) {
      if (this.stage !== "bolt") say("It clicks into the frame. Now the wrench: tighten its 4 bolts");
      this.stage = this.tight === seat.bolts.length ? "done" : "bolt";
      if (this.stage === "done") { sim.fault.repair(); say("Job done! The thruster is repaired", 1); }
      return;
    }
    const goal = toWorld(seat.host, seat.at), near = loads.length ? Math.min(...loads.map((a) => dist(posOf(a.thing), goal))) - (REACH - CATCH) : dist(posOf(unit), goal);
    if (!seat.caught && this.rest <= 0 && !this.clamp && near < CATCH && len(sub(unit.body.linvel(), velAt(seat.host, goal))) < 3) { // the frame takes over from whoever has it
      for (const h of hands) { release(h); h.needsRelease = true; }
      for (const r of claws) { r.held = null; r.closed = false; }
      for (const a of lines) a.tether = null;
      for (const a of loads) unclip(a, space);
      drawIn(space, seat);
    }
    if (this.stage === "bolt") this.rest = 2; // it was taken out again
    this.stage = this.clamp || !(taken || lines.length || seat.caught) ? "fetch" : "carry";
    if (!taken && !lines.length && dist(posOf(unit), posOf(this.rack.host)) > LOST) { this.stow(); say("The control unit is lost in space. There is a new one in the rack"); }
  }
}
export const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
