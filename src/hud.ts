// The readouts: what your hands could do now, how fast you are, and what you are holding or looking at.
import { catchSpeed, findGrip, hanging, shoulder, type Hand } from "./sim/astronaut";
import { findBolt, TURNS } from "./sim/bolts";
import { planted } from "./sim/boots";
import { dist, len, sub, type Vec } from "./sim/math";
import type { Sim } from "./sim/sim";
import { posOf, toLocal, toWorld, velAt, type Hit, type Thing } from "./sim/space";
import { clawOf } from "./sim/robot";
import { hookSpot } from "./sim/gun";
import { clock, type Stage } from "./sim/job";
import { TUNING } from "./sim/tuning";

const el = (id: string) => document.getElementById(id)!;
const kg = (m: number) => (m >= 10000 ? `${Math.round(m / 1000)} t` : `${m.toLocaleString("en")} kg`);

export class Hud {
  private hands = [el("left"), el("right")];
  private kick = el("kick"); private bar = this.kick.querySelector("i")!; private word = this.kick.querySelector("span")!;
  private numbers = el("numbers"); private lines = el("lines"); private noteBox = el("note"); private flashBox = el("flash");
  private cells = new Map<string, HTMLElement>();
  /** What each open hand would grab now, for the markers in the scene. */
  reach: (Hand["goal"])[] = [null, null];
  private job = el("job"); private steps = [...this.job.querySelectorAll("li")]; private jobTime = el("time");
  private wait = 0; private noteLeft = 0; private flashNow = 0;

  note(text: string, alarm = false) {
    if (!alarm && this.noteBox.className === "alarm" && this.noteLeft > 0) return; // nothing talks over an alarm
    this.noteBox.textContent = text; this.noteBox.className = alarm ? "alarm" : ""; this.noteLeft = alarm ? 2.8 : Math.max(1.4, text.length * 0.055);
  }
  flash(strength: number) { this.flashNow = Math.max(this.flashNow, strength); }

  private row(name: string, value: string) {
    let cell = this.cells.get(name);
    if (!cell) {
      const head = document.createElement("span");
      head.textContent = name;
      cell = document.createElement("span");
      this.numbers.append(head, cell);
      this.cells.set(name, cell);
    }
    if (cell.textContent !== value) cell.textContent = value;
  }

  update(sim: Sim, dt: number) {
    const a = sim.astronauts[0], me = a.thing;
    this.noteLeft -= dt;
    this.noteBox.style.opacity = this.noteLeft > 0 ? "1" : "0";
    this.flashNow *= Math.exp(-5 * dt);
    this.flashBox.style.opacity = this.flashNow.toFixed(3);
    this.kick.hidden = a.charge <= 0;
    this.kick.className = a.footing ? "" : "none";
    this.bar.style.width = `${a.charge * 100}%`;
    this.word.textContent = a.footing ? `Feet on ${a.footing.thing.name}` : a.launch ? "Swinging your feet round" : "Your feet are not on anything";

    if ((this.wait -= dt) > 0) return; // the rest is read ten times a second
    this.wait = 0.1;
    a.hands.forEach((h, i) => {
      let look = "";
      this.reach[i] = null;
      if (a.arm) {
        const claw = i === 1 && !a.arm.closed ? sim.space.nearest(clawOf(a.arm), 0.5, (t, p) => t !== a.arm!.base && !a.arm!.links.includes(t) && !p.ghost) : null;
        if (claw) this.reach[i] = { thing: claw.thing, local: toLocal(claw.thing, claw.point) };
        look = i === 1 ? (a.arm.held ? "held" : claw ? "clean" : "") : a.latch[0] ? "held" : "";
      } else if (i === 1 && a.wrench.out) {
        const bolt = a.wrench.bolt ?? findBolt(a, sim.space);
        if (bolt) this.reach[i] = { thing: bolt.panel.thing, local: bolt.local };
        look = a.wrench.bolt ? "held" : bolt ? "clean" : "";
      } else if (i === 1 && a.gun.out) {
        const spot = !a.tether && !a.gun.hook && a.gun.charges > 0 ? hookSpot(a, sim.space) : null;
        if (spot) this.reach[i] = { thing: spot.thing, local: toLocal(spot.thing, spot.point) };
        look = a.tether ? "held" : a.gun.hook || a.gun.charges < 1 ? "stun" : spot ? "clean" : "gun";
      }
      else if (h.stun > 0) look = "stun";
      else if (h.state === "gripped") look = h.stretch > TUNING.tearStretch * 0.5 ? "held strain" : "held";
      else {
        const hit = findGrip(a, h, sim.space);
        if (hit) this.reach[i] = { thing: hit.thing, local: toLocal(hit.thing, hit.point) };
        if (hit) { const v = catchSpeed(a, hit.thing, hit.point); look = v < TUNING.cleanSpeed ? "clean" : v < TUNING.catchSpeed ? "swing" : "tear"; }
      }
      this.hands[i].className = look;
    });

    this.row("Speed", `${len(me.body.linvel()).toFixed(1)} m/s`);
    this.row("Spin", `${Math.round((len(me.body.angvel()) * 180) / Math.PI)}°/s`);
    const held = hanging(a) ?? a.hands.find((h) => h.thing);
    let hit: { thing: Thing; point: Vec } | Hit | null = null, verb = "Looking at";
    if (held?.thing) { hit = { thing: held.thing, point: toWorld(held.thing, held.local) }; verb = "Holding"; } else hit = a.aim.hit;
    this.row("Target", hit ? `${verb} ${hit.thing.name}, ${kg(hit.thing.kind === "limb" || hit.thing.kind === "astronaut" ? 120 : hit.thing.mass)}` : "Nothing");
    this.row("Distance", hit ? `${dist(hit.point, toWorld(me, shoulder(0))).toFixed(1)} m` : "–");
    this.row("Its speed past you", hit ? `${len(sub(velAt(me, posOf(me)), velAt(hit.thing, hit.point))).toFixed(1)} m/s` : "–");

    this.row("Jet gas", `${Math.round(a.jet.fuel * 100)}%${a.jet.filling ? ", filling" : ""}`);

    this.row("Gun charges", `${a.gun.charges} of ${Math.round(TUNING.hookCharges)}`);

    if (sim.job) {
      const order: Stage[] = ["fetch", "carry", "bolt", "done"], now = order.indexOf(sim.job.stage);
      this.steps.forEach((s, i) => { s.className = i < now ? "past" : i === now ? "now" : ""; });
      this.steps[2].textContent = `Tighten its 4 bolts with the wrench (2, right button, D): ${sim.job.tight} of 4`;
      this.job.className = now === 3 ? "done" : "";
      this.jobTime.textContent = now === 3 ? `Done in ${clock(sim.job.time)}. The thruster is quiet` : clock(sim.job.time);
    }

    const text: string[] = [];
    if (a.arm) text.push("Robot arm: W A S D, Q and E move the hand, the mouse points it", `Right button ${a.arm.closed ? "opens" : "closes"} the claw, wheel turns it, V changes the view, 4 leaves`, `Motors ${Math.round(Math.min(1, a.arm.load) * 100)}%${a.arm.held ? `, holding ${a.arm.held.thing.name}, ${kg(a.arm.held.thing.mass)}` : ""}`);
    if (a.wrench.out) { const b = a.wrench.bolt; text.push(b ? `Wrench: A loosens, D tightens. Bolt ${Math.round((b.angle / TURNS) * 100)}% tight` : "Wrench: hold the right button at a bolt"); }
    if (a.boots.on) text.push(planted(a) ? "Grav boots: W A S D walks, Space jumps off" : "Grav boots: on, but no flat metal under them. Look for tread plates");
    if (a.gun.out) text.push(a.tether ? "Grapple gun: right button lets go of the line" : a.gun.hook ? "Grapple gun: hook on its way" : a.gun.charges < 1 ? "Grapple gun: empty. A green box reloads it" : `Grapple gun: right button fires, ${a.gun.charges} left. The hook holds on yellow and on small things`);
    if (a.tether) text.push(`Tether to ${a.tether.b.thing.name}: ${a.tether.length.toFixed(1)} m${a.tether.tension > 20 ? `, pulling ${Math.round(a.tether.tension / 10) * 10} N` : ", slack"}`);
    if (a.load) text.push(`On your back: ${a.load.thing.name}, ${kg(a.load.thing.mass)}. C lets go, W and C throws`);
    if (a.strap) text.push(`Strap on ${a.strap.b.thing.name}`);
    const far = len(posOf(me));
    if (far > 45) text.push(`${Math.round(far)} m from the station. R starts again`);
    this.lines.innerHTML = "";
    for (const t of text) { const d = document.createElement("div"); d.textContent = t; this.lines.append(d); }
  }
}
