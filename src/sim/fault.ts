// The station's faulty thruster. Now and then it fires by itself and shoves the whole station a few metres.
// Nobody is pushed: whoever is not holding on simply stays where they were, while the station leaves.
import { createRng } from "../rng";
import { add, len, mad, mul, norm, sub, v3, type Vec } from "./math";
import type { SimEvent } from "./crew";
import type { Space, Thing } from "./space";
import { TUNING } from "./tuning";

/** Jolts come without warning, and one hand is enough. Before a surge the lamps flash, and it takes two. */
const JOLT = { warn: 0, push: 0.45, speed: 0.65, coast: 2.2, brake: 1.4 };
const SURGE = { warn: 2.6, push: 0.5, speed: 1.9, coast: 1.4, brake: 1.6 };

export class Fault {
  phase: "rest" | "warn" | "push" | "coast" | "brake" = "rest";
  big = false;
  dir: Vec = v3(1);
  /** How fast the station's place moves, and how far it has come. */
  vel: Vec = v3();
  gone: Vec = v3();
  /** Where the thrusters are, for drawing. */
  nozzles: { thing: Thing; local: Vec }[] = [];
  private left = 14; // some peace at the start
  private spin: Vec = v3();
  private count = 0;
  private random: () => number;
  repaired = false;
  /** For good, until the yard starts again. */
  repair() { this.repaired = true; if (this.phase === "warn") this.phase = "rest"; }
  constructor(seed = 1) { this.random = createRng(seed + 77); }

  start(big: boolean, dir?: Vec) {
    const any = () => v3(this.random() * 2 - 1, this.random() * 2 - 1, this.random() * 2 - 1);
    this.big = big;
    this.dir = dir ?? norm(mad(norm(any(), v3(1)), this.gone, -0.3), v3(1)); // on the whole it stays around the same place
    this.spin = mul(norm(any(), v3(1)), big ? 0.05 : 0.02);
    this.phase = "warn";
    this.left = (big ? SURGE : JOLT).warn;
  }

  /** Once per tick. */
  tick(dt: number, events: SimEvent[]) {
    if ((TUNING.faultSize <= 0 || this.repaired) && this.phase === "rest") return;
    this.left -= dt;
    if (this.left > 0) return;
    const now = this.big ? SURGE : JOLT, say = (type: "alarm" | "shove", strength: number, note?: string) => events.push({ type, who: -1, at: this.gone, strength, note });
    if (this.phase === "rest") {
      this.start(++this.count % 3 === 0);
      if (this.big) say("alarm", 1, "Thruster fault! Hold on with both hands");
    } else if (this.phase === "warn") { this.phase = "push"; this.left += now.push; say("shove", this.big ? 1 : 0.4); }
    else if (this.phase === "push") { this.phase = "coast"; this.left += now.coast; }
    else if (this.phase === "coast") { this.phase = "brake"; this.left += now.brake; }
    else { this.phase = "rest"; this.vel = v3(); this.left = TUNING.faultEvery * (0.7 + 0.6 * this.random()); }
  }

  /** Several times per tick: shoves every part of the station alike, so the gaps between them stay. */
  push(space: Space, h: number) {
    const now = this.big ? SURGE : JOLT, top = now.speed * Math.max(0, TUNING.faultSize);
    space.shove = this.phase === "push" ? mul(this.dir, top / now.push) : this.phase === "brake" ? mul(this.dir, -top / now.brake) : v3();
    if (this.phase === "rest" || this.phase === "warn") return;
    // Ends at exactly the right speed, however the steps fall.
    const next = this.phase === "push" ? limitTo(add(this.vel, mul(space.shove, h)), top) : this.phase === "brake" ? (len(this.vel) > (top / now.brake) * h ? add(this.vel, mul(space.shove, h)) : v3()) : mul(this.dir, top);
    const more = sub(next, this.vel), step = mul(next, h), turn = this.phase === "push" ? mul(this.spin, (h / now.push) * TUNING.faultSize) : v3();
    this.vel = next;
    this.gone = add(this.gone, step);
    for (const t of space.things) {
      if (!t.home) continue;
      t.home.pos = add(t.home.pos, step);
      t.body.setLinvel(add(t.body.linvel(), more), true);
      if (t.mass < 100000) t.body.setAngvel(add(t.body.angvel(), turn), true);
    }
  }
}
const limitTo = (v: Vec, most: number) => (len(v) > most ? mul(norm(v), most) : v);
