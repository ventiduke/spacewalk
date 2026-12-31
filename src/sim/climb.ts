// Climbing with the legs. While a hand holds on or reaches, the feet look for something to stand on: they hook around bars and push
// off anything flat. So the body can go on past a stretched arm, and it stays on while the hands change places.
import { CARRY_LIMIT, FORWARD, hanging, isBar, UP, type Astronaut, type Input } from "./crew";
import { add, clamp, cross, dist, dot, len, limit, mad, mul, norm, qconj, qmul, rotate, solve3, sub, toRotVec, unrotate, v3, type Vec } from "./math";
import { planted } from "./boots";
import { invInertia, posOf, rotOf, spring, toLocal, toWorld, twistPair, velAt, type Part, type Space, type Thing } from "./space";
import { TUNING } from "./tuning";

export interface Toe { thing: Thing; local: Vec; normal: Vec; bar: boolean }
export interface Climb {
  feet: [Toe | null, Toe | null];
  wait: number; // until the next step
  next: 0 | 1;
  rest: number; // shaken off: no feet for a moment
  over: number; // 0 to 1: something is in the way, so climb over it
}
export const noClimb = (): Climb => ({ feet: [null, null], wait: 0, next: 0, rest: 0, over: 0 });

const HIP = -0.3, LEG = 1.02; // from the middle of the body, and how far a foot gets from the hip
/** Legs can hook around a bar, clamp a box between the knees, or hook a heel over the edge of a plate. A big wall gives them nothing. */
const hookable = (t: Thing, p: Part) => isBar(t, p) || (p.shape === "box" && !p.ghost && (Math.max(p.size.x, p.size.y, p.size.z) < 1.6 || Math.min(p.size.x, p.size.y, p.size.z) < 0.12));
const toeAt = (t: Toe) => toWorld(t.thing, t.local);
/** Feet that hook around a bar hold me on their own. */
export const hooked = (a: Astronaut): boolean => a.climb.feet.some((f) => f?.bar);

export function shakeOff(a: Astronaut, time: number) { a.climb.feet = [null, null]; a.climb.rest = Math.max(a.climb.rest, time); }

export function moveClimb(a: Astronaut, input: Input, space: Space, dt: number) {
  const c = a.climb, p = posOf(a.thing), turn = rotOf(a.thing);
  c.rest = Math.max(0, c.rest - dt); c.wait -= dt;
  const busy = a.hands.some((h) => h.state !== "free" && !h.carry && !h.rope);
  if (!a.off || c.rest > 0 || !busy || input.kick || a.footing || a.shove || planted(a) || !(hanging(a) || hooked(a)) || len(space.shove) > 2.5 && !hanging(a)) { c.feet = [null, null]; c.over = 0; return; }

  // Something in the way? Then rise over it.
  const go = len(a.intent) > 0.1 ? norm(a.intent) : null;
  const wall = go && space.sweep(p, go, 0.28, 0.75, (t, q) => t.owner !== a.index && t.mass >= CARRY_LIMIT && !isBar(t, q));
  c.over += ((wall && dot(wall.normal, go!) < -0.35 ? 1 : 0) - c.over) * Math.min(1, dt * 8);

  const up = rotate(turn, UP), side = rotate(turn, v3(1)), front = rotate(turn, FORWARD), hip = mad(p, up, HIP);
  const ideal = (i: number) => add(add(hip, mul(up, -0.62)), add(add(mul(side, (i ? 1 : -1) * 0.2), mul(front, 0.42)), mul(go ?? v3(), 0.3)));
  for (const i of [0, 1] as const) { const f = c.feet[i]; if (f && (dist(toeAt(f), hip) > LEG + 0.12 || (!f.bar && !hanging(a)))) c.feet[i] = null; }
  if (c.wait > 0) return;
  // One foot at a time, the one that is furthest from where it would like to be.
  const off2 = ([0, 1] as const).map((i) => (c.feet[i] ? dist(toeAt(c.feet[i]!), ideal(i)) : 9)), i = off2[0] === off2[1] ? c.next : off2[0] > off2[1] ? 0 : 1;
  if (off2[i] < 0.42) return;
  const solid = (t: Thing) => t.owner !== a.index && t.mass >= CARRY_LIMIT, other = c.feet[1 - i];
  const at = ideal(i), free = (q: Vec) => dist(q, hip) < LEG && dist(q, hip) > 0.3 && !(other && dist(q, toeAt(other)) < 0.14);
  const hit = [space.nearest(at, 0.5, (t, q) => solid(t) && isBar(t, q)), space.nearest(mad(at, up, 0.3), 0.5, (t, q) => solid(t) && isBar(t, q)), space.nearest(at, 0.4, (t, q) => solid(t) && !q.ghost)].find((h) => h && free(h.point));
  c.wait = TUNING.climbStep; c.next = (1 - i) as 0 | 1;
  if (hit) c.feet[i] = { thing: hit.thing, local: toLocal(hit.thing, hit.point), normal: unrotate(rotOf(hit.thing), hit.normal), bar: hookable(hit.thing, hit.part) };
}

/** The speed the climber is after: along the surface, at a comfortable distance, and up over what is in the way. */
export function climbSpeed(a: Astronaut, from: Vec): Vec {
  let want = mul(a.intent, TUNING.armSpeed * (hanging(a) ? 1 : 0.7)); // with the knees alone it goes slower
  if (a.off) want = mad(want, a.off, clamp((0.52 + a.climb.over * 0.35 - dot(sub(posOf(a.thing), from), a.off)) * 1.5, -0.4, 0.4) + a.climb.over * 0.9);
  return want;
}

export function pushClimb(a: Astronaut, h: number) {
  const feet = a.climb.feet.filter((f): f is Toe => !!f);
  if (!feet.length) return;
  const me = a.thing, p = posOf(me), alone = !hanging(a);
  for (const f of feet) {
    const at = toeAt(f), n = rotate(rotOf(f.thing), f.normal), out = sub(p, at), far = len(out);
    let want = len(a.intent) > 0.05 ? climbSpeed(a, at) : alone ? v3() : null;
    if (!want) continue; // nothing to do: the arms draw me in
    if (dot(out, want) > 0) want = mul(want, 1 - clamp((far - (LEG - 0.02)) / 0.25, 0, 1)); // a straight leg cannot push further
    const v = sub(me.body.linvel(), velAt(f.thing, p)), pair = 1 / (1 / me.mass + 1 / f.thing.mass);
    let j = limit(mul(sub(want, v), (pair * (1 - Math.exp(-h / 0.1))) / feet.length), (TUNING.climbForce * h) / feet.length);
    if (!f.bar) { // a flat place can only be pushed, and a boot slips on it
      const press = Math.max(0, dot(j, n)), along = mad(j, n, -dot(j, n));
      j = mad(limit(along, press * 0.8 + 90 * h), n, press);
    }
    me.body.applyImpulse(j, true);
    f.thing.body.applyImpulseAtPoint(mul(j, -1), at, true);
    f.thing.body.applyTorqueImpulse(cross(sub(at, p), j), true);
  }
  if (!alone) return;
  // No hand on anything: the knees keep me turned the right way.
  const under = (feet.find((f) => f.bar) ?? feet[0]).thing, k = spring(4, 0.9, h), turn = toRotVec(qmul(a.pose, qconj(rotOf(me))));
  const w = solve3((x) => add(invInertia(me, x), invInertia(under, x)), sub(mul(turn, k.pull), mul(sub(me.body.angvel(), under.body.angvel()), k.drag)));
  twistPair(me, under, limit(w, TUNING.climbForce * 0.35 * h));
}
export const toeNow = (a: Astronaut, i: number): Vec | null => { const f = a.climb.feet[i]; return f ? toeAt(f) : null; };
