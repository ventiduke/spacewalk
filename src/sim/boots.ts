// Grav boots: magnets that hold you to the station. One foot at a time, slow and clunky, and a hard yank pulls you off.
import { flatten, FORWARD, lookDir, UP, unit, type Astronaut, type Foot, type Input, type SimEvent } from "./crew";
import { add, between, cross, dist, dot, fromRotVec, len, limit, mad, mix, mul, norm, qconj, qmul, rotate, solve3, sub, toRotVec, unrotate, v3, type Vec } from "./math";
import { invInertia, posOf, pushPair, rotOf, spring, toLocal, toWorld, twistPair, velAt, type Hit, type Part, type Space, type Thing } from "./space";
import { TUNING } from "./tuning";

export const STAND = 1.18; // middle of the body to the soles
const APART = 0.14, SOLES = v3(0, -STAND, 0);
/** How far ahead to step, and how far below: the second kind goes round corners. */
const STRIDES = [[0.5, 0], [0.34, 0], [0.42, 0.35], [0.3, 0.3], [0.2, 0]];
const heavy = (t: Thing) => t.kind === "station" || t.mass > 1000;
/** Magnets only hold on to flat metal: walkway plates and bare metal boxes. Not to tubes, insulation or hulls. */
const magnetic = (t: Thing, p: Part) => !!p.steel && heavy(t);

export const footWorld = (f: Foot): Vec => toWorld(f.thing, f.local);
export const planted = (a: Astronaut): boolean => a.boots.on && !a.footing && !a.shove && a.boots.feet.some((f) => f);

const plant = (hit: Hit): Foot => ({ thing: hit.thing, local: toLocal(hit.thing, hit.point), normal: unrotate(rotOf(hit.thing), hit.normal) });
/** Is this a face wide enough for a pair of boots, and not the edge of a plate? */
function wide(hit: Hit): boolean {
  const { x, y, z } = hit.part.size, n = unrotate(hit.part.rot, unrotate(rotOf(hit.thing), hit.normal)), side = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
  const faces = [Math.min(y, z), Math.min(x, z), Math.min(x, y)], big = Math.max(...side), i = side.indexOf(big);
  return faces[i] >= 0.4 && (big > 0.95 || Math.min(x, y, z) >= 0.4);
}
/** Is there room for my body above this spot, or would I stand inside a truss? */
const roomy = (space: Space, at: Vec, up: Vec) => !space.nearest(mad(at, up, STAND - 0.1), 0.36, heavy) && !space.nearest(mad(at, up, STAND + 0.45), 0.3, heavy);
function find(space: Space, at: Vec, up: Vec, reach: number): Foot | null {
  // The foot comes down from above. If there is nothing below it, it feels around, which is how it gets round corners.
  for (const hit of [space.sweep(mad(at, up, 0.55), mul(up, -1), 0.06, 0.55 + reach * 0.5, magnetic), space.nearest(mad(at, up, 0.14), reach, magnetic)]) {
    if (hit && dot(hit.normal, up) > -0.1 && wide(hit) && roomy(space, hit.point, hit.normal)) return plant(hit);
  }
  return null;
}
/** Forward over the surface: the way I look, also when I look straight down at it. */
export function ahead(a: Astronaut, up: Vec): Vec {
  const look = lookDir(a);
  return unit(flatten(add(look, mul(rotate(a.view, UP), -dot(look, up))), up), unit(flatten(rotate(rotOf(a.thing), FORWARD), up), v3(1)));
}

export function letGo(a: Astronaut, rest: number) { a.boots.feet = [null, null]; a.boots.step = null; a.boots.pull = null; a.boots.rest = rest; }

export function moveBoots(a: Astronaut, input: Input, space: Space, dt: number, events: SimEvent[]) {
  const b = a.boots, me = a.thing, p = posOf(me), who = a.index;
  if (input.boots && !a.was.boots) {
    b.on = !b.on;
    letGo(a, 0);
    events.push({ type: "clip", who, at: p, strength: 0.4, note: b.on ? "Grav boots on" : "Grav boots off" });
  }
  a.was.boots = input.boots;
  if (!b.on) return;
  b.rest = Math.max(0, b.rest - dt);
  if (a.shove) return letGo(a, 0.8); // jumping: the magnets let go for a moment
  if (a.footing) return;

  const right = (up: Vec) => cross(ahead(a, up), up);
  if (!b.feet[0] && !b.feet[1]) {
    b.pull = b.rest > 0 ? null : space.nearest(toWorld(me, SOLES), TUNING.magnetRange, magnetic);
    if (!b.pull) return;
    if (!wide(b.pull) || !roomy(space, b.pull.point, b.pull.normal)) { b.pull = null; return; }
    const speed = len(sub(velAt(me, b.pull.point), velAt(b.pull.thing, b.pull.point)));
    if (dist(b.pull.point, toWorld(me, SOLES)) > 0.28 || speed > 4) return;
    const up = b.pull.normal, side = right(up);
    b.up = up;
    b.feet = [-1, 1].map((s) => find(space, mad(b.pull!.point, side, s * APART), up, 0.3) ?? plant(b.pull!)) as [Foot, Foot];
    b.pull = null;
    events.push({ type: "step", who, at: p, strength: Math.min(1, 0.3 + speed / 4) });
    return;
  }

  // Standing. The body follows what the feet are on, round corners too.
  const normal = b.feet.reduce((sum, f) => (f ? add(sum, rotate(rotOf(f.thing), f.normal)) : sum), v3());
  const bend = toRotVec(between(b.up, norm(normal, b.up)));
  b.up = norm(rotate(fromRotVec(limit(mul(bend, 1 - Math.exp(-dt * 5)), 1.2 * dt)), b.up), b.up);
  const off = sub(p, standing(a)!), out = dot(off, b.up), tilt = dot(rotate(rotOf(me), UP), b.up);
  if (out > 0.42 || len(flatten(off, b.up)) > 0.8 || (tilt < -0.2 && out > 0.1)) {
    letGo(a, 0.7);
    events.push({ type: "tear", who, at: p, strength: 0.3, note: "Your boots came loose" });
    return;
  }
  if (b.step) {
    b.step.t += dt / TUNING.stepTime;
    if (b.step.t < 1) return;
    b.feet[b.step.foot] = b.step.to;
    b.step = null;
    events.push({ type: "step", who, at: p, strength: 0.25 });
  }
  const side = right(b.up), way = add(mul(ahead(a, b.up), input.moveZ), mul(side, input.moveX));
  if (len(off) > 0.3 || len(bend) > 0.9) return; // first let the body catch up
  if (len(way) < 0.2 || !b.feet[0] || !b.feet[1]) return;
  const d = norm(way), at = b.feet.map((f) => footWorld(f!));
  const foot = dot(at[0], d) < dot(at[1], d) - 0.02 ? 0 : dot(at[1], d) < dot(at[0], d) - 0.02 ? 1 : dot(d, side) < 0 ? 0 : 1; // the one behind
  const other = at[1 - foot];
  for (const wide of [1, 0, -0.8]) for (const [far, down] of STRIDES) {
    const to = find(space, add(mad(mad(other, d, far), b.up, -down), mul(side, (foot ? 1 : -1) * APART * 2 * wide)), b.up, 0.5);
    if (!to || dist(footWorld(to), other) > 1 || dot(sub(footWorld(to), at[foot]), d) < 0.05) continue;
    b.step = { foot, t: 0, from: b.feet[foot]!, to };
    b.feet[foot] = null;
    b.stuck = false;
    return;
  }
  if (!b.stuck) events.push({ type: "miss", who, at: p, strength: 0, note: "No flat metal there to stand on" });
  b.stuck = true;
}

/** Where my body should be, above my feet. */
export function standing(a: Astronaut): Vec | null {
  const { feet, step, up } = a.boots, down = feet.filter((f): f is Foot => !!f).map(footWorld);
  if (!down.length) return null;
  let mid = down.length > 1 ? mix(down[0], down[1], 0.5) : down[0], high = STAND;
  if (step) {
    const t = step.t * step.t * (3 - 2 * step.t);
    mid = mix(mix(down[0], footWorld(step.from), 0.5), mix(down[0], footWorld(step.to), 0.5), t);
    high -= 0.05 * Math.sin(step.t * Math.PI);
  }
  return mad(mid, up, high);
}
/** Where a foot is drawn: on its spot, or on its way through the air. */
export function footNow(a: Astronaut, i: number): Vec | null {
  const { feet, step, up } = a.boots, f = feet[i];
  if (f) return footWorld(f);
  if (!step || step.foot !== i) return null;
  const t = step.t * step.t * (3 - 2 * step.t);
  return mad(mix(footWorld(step.from), footWorld(step.to), t), up, 0.13 * Math.sin(step.t * Math.PI));
}

export function pushBoots(a: Astronaut, h: number) {
  const b = a.boots, me = a.thing;
  if (!b.on || a.footing || a.shove) return;
  if (b.pull) { // not there yet: the magnet pulls, harder when close
    const from = toWorld(me, SOLES), to = add(toWorld(b.pull.thing, toLocal(b.pull.thing, b.pull.point)), v3()), away = sub(to, from), l = len(away);
    if (l > 0.02) pushPair(me, b.pull.thing, mul(away, (TUNING.magnetForce * Math.max(0.08, (1 - l / TUNING.magnetRange) ** 2) * h) / l), from);
    return;
  }
  const place = standing(a);
  if (!place) return;
  const under = b.feet.find((f) => f)!.thing, p = posOf(me), hold = TUNING.magnetHold * (b.step ? 0.6 : 1);
  const want = limit(mul(sub(place, p), 7), 2), v = sub(me.body.linvel(), velAt(under, p));
  const pair = 1 / (1 / me.mass + 1 / under.mass);
  const j = limit(mul(sub(want, v), pair * (1 - Math.exp(-h / 0.06))), hold * h);
  pushPair(me, under, j, p); // stiff legs: the push at the feet and the turning it causes, in one
  const k = spring(7, 1, h), turn = toRotVec(qmul(a.pose, qconj(rotOf(me))));
  const w = solve3((x) => add(invInertia(me, x), invInertia(under, x)), sub(mul(limit(turn, 1), k.pull), mul(sub(me.body.angvel(), under.body.angvel()), k.drag)));
  twistPair(me, under, limit(w, hold * 0.35 * h));
}
