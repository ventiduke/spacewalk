// The readouts: what your hands could do now, how fast you are, and what you are holding or looking at.
import { aimAt, catchSpeed, findGrip, hanging, shoulder } from "./sim/astronaut";
import { len, sub } from "./sim/math";
import type { Sim } from "./sim/sim";
import { posOf, toWorld, velAt, type Hit } from "./sim/space";
import { TUNING } from "./sim/tuning";

const el = (id: string) => document.getElementById(id)!;
const kg = (m: number) => (m >= 10000 ? `${Math.round(m / 1000)} t` : `${m.toLocaleString("en")} kg`);

export class Hud {
  private hands = [el("left"), el("right")];
  private kick = el("kick"); private bar = this.kick.querySelector("i")!; private word = this.kick.querySelector("span")!;
  private numbers = el("numbers"); private lines = el("lines"); private noteBox = el("note"); private flashBox = el("flash");
  private cells = new Map<string, HTMLElement>();
  private wait = 0; private noteLeft = 0; private flashNow = 0;

  note(text: string) { this.noteBox.textContent = text; this.noteLeft = 1.4; }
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
    this.kick.className = a.foothold ? "" : "none";
    this.bar.style.width = `${a.charge * 100}%`;
    this.word.textContent = a.foothold ? `Kick off ${a.foothold.thing.name}` : "Nothing in leg reach";

    if ((this.wait -= dt) > 0) return; // the rest is read ten times a second
    this.wait = 0.1;
    a.hands.forEach((h, i) => {
      let look = "";
      if (h.stun > 0) look = "stun";
      else if (h.state === "gripped") look = h.stretch > TUNING.tearStretch * 0.5 ? "held strain" : "held";
      else {
        const hit = findGrip(a, h, sim.space);
        if (hit) { const v = catchSpeed(a, hit.thing, hit.point); look = v < TUNING.cleanSpeed ? "clean" : v < TUNING.catchSpeed ? "swing" : "tear"; }
      }
      this.hands[i].className = look;
    });

    this.row("Speed", `${len(me.body.linvel()).toFixed(1)} m/s`);
    this.row("Spin", `${Math.round((len(me.body.angvel()) * 180) / Math.PI)}°/s`);
    const held = hanging(a) ?? a.hands.find((h) => h.thing);
    let hit: Pick<Hit, "thing" | "point"> | null = null, verb = "Looking at";
    if (held?.thing) { hit = { thing: held.thing, point: toWorld(held.thing, held.local) }; verb = "Holding"; } else hit = aimAt(a, sim.space, 40);
    this.row("Target", hit ? `${verb} ${hit.thing.name}, ${kg(hit.thing.kind === "limb" || hit.thing.kind === "astronaut" ? 120 : hit.thing.mass)}` : "Nothing");
    this.row("Distance", hit ? `${len(sub(hit.point, toWorld(me, shoulder(0)))).toFixed(1)} m` : "–");
    this.row("Its speed past you", hit ? `${len(sub(velAt(me, posOf(me)), velAt(hit.thing, hit.point))).toFixed(1)} m/s` : "–");

    const text: string[] = [];
    if (a.tether) text.push(`Tether to ${a.tether.b.thing.name}: ${a.tether.length.toFixed(1)} m${a.tether.tension > 20 ? `, pulling ${Math.round(a.tether.tension / 10) * 10} N` : ", slack"}`);
    if (a.strap) text.push(`Strap on ${a.strap.b.thing.name}`);
    const far = len(posOf(me));
    if (far > 45) text.push(`${Math.round(far)} m from the station. R starts again`);
    this.lines.innerHTML = "";
    for (const t of text) { const d = document.createElement("div"); d.textContent = t; this.lines.append(d); }
  }
}
