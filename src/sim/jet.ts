// The jet pack: cold gas in short bursts. What pushes you is the gas flying off the other way, and it pushes what it hits.
import { balance } from "./load";
import { type Astronaut, type Input, type SimEvent } from "./crew";
import { dist, len, limit, mul, norm, qconj, qmul, rotate, solve3, sub, toRotVec, v3 } from "./math";
import { invInertia, posOf, rotOf, spring, toWorld, velAt, type Space } from "./space";
import { TUNING } from "./tuning";

const PLUME = 3.5; // metres the gas still pushes

export function moveJet(a: Astronaut, input: Input, space: Space, dt: number, events: SimEvent[]) {
  const j = a.jet, p = posOf(a.thing), full = j.fuel;
  for (const s of space.supplies) if (dist(toWorld(s.thing, s.local), p) < 1.7) j.fuel = Math.min(1, j.fuel + 0.4 * dt);
  j.filling = j.fuel > full;
  j.mode = "off";
  if (!input.jet) { j.burst = 0; a.was.jet = false; return; }
  const move = v3(input.moveX, 0, -input.moveZ), pressed = !a.was.jet;
  a.was.jet = true;
  if (j.fuel <= 0) { if (pressed) events.push({ type: "miss", who: a.index, at: p, strength: 0, note: "Out of gas. Fill up at a green box" }); return; }
  if (len(move) < 0.1) { j.mode = "steady"; return; }
  if (j.burst >= TUNING.jetBurst) return; // let go before the next one
  if (j.burst === 0) events.push({ type: "jet", who: a.index, at: p, strength: 0.4 });
  j.burst += dt;
  j.mode = "burst";
  j.dir = rotate(a.view, norm(move));
}

export function pushJet(a: Astronaut, space: Space, h: number) {
  const j = a.jet, me = a.thing;
  j.push = v3();
  if (j.mode === "off" || j.fuel <= 0) return;
  let kick = mul(j.dir, TUNING.jetForce * h);
  if (j.mode === "steady") { // stop beside what I look at
    const p = posOf(me), v = a.aim.hit ? sub(me.body.linvel(), velAt(a.aim.hit.thing, p)) : { ...me.body.linvel() };
    kick = limit(mul(v, -(me.mass + (a.load?.thing.mass ?? 0)) * (1 - Math.exp(-h / 0.12))), TUNING.jetForce * h);
  }
  // Small side jets turn me to face where I look.
  const k = spring(5, 1, h), off = limit(toRotVec(qmul(a.pose, qconj(rotOf(me)))), 1);
  const turn = limit(solve3((x) => invInertia(me, x), sub(mul(off, k.pull), mul(me.body.angvel(), k.drag))), TUNING.jetForce * 0.22 * h);
  const size = len(kick);
  me.body.applyImpulseAtPoint(kick, balance(a), true);
  me.body.applyTorqueImpulse(turn, true);
  j.fuel = Math.max(0, j.fuel - (size + len(turn) * 0.6) / (me.mass * TUNING.jetFuel));
  j.gone = sub(j.gone, kick);
  j.push = mul(kick, 1 / h);
  if (size < 1e-3) return;
  const back = mul(kick, -1 / size), hit = space.sweep(posOf(me), back, 0.12, PLUME, (t) => t.owner !== a.index);
  if (!hit) return;
  const share = mul(back, size * 0.6 * (1 - dist(hit.point, posOf(me)) / PLUME));
  if (dist(hit.point, posOf(me)) >= PLUME) return;
  hit.thing.body.applyImpulseAtPoint(share, hit.point, true);
  j.gone = sub(j.gone, share);
}
