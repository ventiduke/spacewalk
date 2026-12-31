// The whole simulation. Nothing in this folder may import Three.js or touch the page,
// so tests can run it without a browser and another computer could run it later.
import { control, createAstronaut, idle, moveView, push, type Astronaut, type Input, type SimEvent } from "./astronaut";
import { pushPanels } from "./bolts";
import { operate, pushArms } from "./robot";
import { Fault } from "./fault";
import type { Job } from "./job";
import { solveLine, type Line } from "./lines";
import { len, mul, qconj, qmul, quat, sub, toRotVec, type Quat, type Vec } from "./math";
import { posOf, rotOf, Space, type Thing } from "./space";
import { TUNING } from "./tuning";

export const STEP = 1 / 60; // seconds per tick
export const SUBSTEPS = 2; // physics steps per tick: more is steadier when light meets heavy

export class Sim {
  space = new Space();
  fault: Fault;
  job: Job | null = null;
  constructor(seed = 1) { this.fault = new Fault(seed); }
  astronauts: Astronaut[] = [];
  tick = 0;
  /** What happened in the last tick, for sounds and effects. */
  events: SimEvent[] = [];

  get things(): Thing[] { return this.space.things; }
  get lines(): Line[] { return this.astronauts.flatMap((a) => [a.tether, a.strap].filter((l): l is Line => !!l)); }

  addAstronaut(name: string, pos: Vec, rot: Quat = quat(), limp = false): Astronaut {
    const a = createAstronaut(this.space, this.astronauts.length, name, pos, rot, limp);
    this.astronauts.push(a);
    return a;
  }

  /** Moves everything forward by one tick. inputs[i] drives astronauts[i]; a missing one does nothing. */
  step(inputs: Input[]) {
    this.events = [];
    const before = new Map<Thing, Quat>();
    for (const t of this.things) {
      t.prev = { pos: posOf(t), rot: rotOf(t) };
      before.set(t, t.prev.rot);
    }
    const input = this.astronauts.map((a, i) => operate(a, inputs[i] ?? idle(), this.space, STEP, this.events));
    this.astronauts.forEach((a, i) => control(a, input[i], this.space, STEP, this.events));
    this.space.settle();
    this.fault.tick(STEP, this.events);
    this.job?.tick(this, this.events);
    const h = STEP / SUBSTEPS;
    for (let s = 0; s < SUBSTEPS; s++) {
      this.fault.push(this.space, h);
      this.keepStation(h);
      this.astronauts.forEach((a, i) => push(a, input[i], this.space, h, this.events));
      pushArms(this.space, h, this.events);
      pushPanels(this.space, h);
      const lines = this.lines;
      for (const line of lines) solveLine(line, this.space, h, s === 0);
      const speeds = this.astronauts.map((a) => ({ ...a.thing.body.linvel() }));
      this.space.step(h);
      this.astronauts.forEach((a, i) => {
        const hit = len(sub(a.thing.body.linvel(), speeds[i])); // only a collision changes speed here
        if (hit > 0.8 && !a.limp) this.events.push({ type: "bonk", who: a.index, at: posOf(a.thing), strength: Math.min(1, hit / 6) });
      });
    }
    this.astronauts.forEach((a, i) => moveView(a, input[i], before, STEP));
    this.tick++;
  }

  /** The station's own thrusters: a very soft pull back to where it was. */
  private keepStation(h: number) {
    if (!TUNING.stationKeeping) return;
    const w = 0.25 * TUNING.stationKeeping;
    for (const t of this.things) {
      if (!t.home) continue;
      const u = this.fault.vel, v = t.body.linvel(), r = t.body.angvel();
      const off = sub(t.home.pos, posOf(t)), turn = toRotVec(qmul(t.home.rot, qconj(rotOf(t))));
      t.body.setLinvel({ x: v.x + (off.x * w * w - (v.x - u.x) * 2 * w) * h, y: v.y + (off.y * w * w - (v.y - u.y) * 2 * w) * h, z: v.z + (off.z * w * w - (v.z - u.z) * 2 * w) * h }, true);
      const a = mul(turn, w * w * h);
      const keep = 1 - 2 * w * h;
      t.body.setAngvel({ x: r.x * keep + a.x, y: r.y * keep + a.y, z: r.z * keep + a.z }, true);
    }
  }

  free() { this.space.free(); }
}
