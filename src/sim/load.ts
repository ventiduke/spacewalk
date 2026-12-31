// Carrying: what you pick up is clipped to your back, so both hands stay free. It keeps its weight, and you feel it.
import { CARRY_LIMIT, lookDir, unit, type Astronaut, type Input, type SimEvent } from "./crew";
import { drawIn } from "./bolts";
import { add, clamp, dist, fromBasis, fromRotVec, len, limit, mix, mul, qconj, qmul, rotate, smoothstep, solve3, sub, toRotVec, v3, type Quat, type Vec } from "./math";
import { comOf, invInertia, posOf, pushPair, rotOf, spring, toLocal, toWorld, twistPair, velAt, yieldAt, type Space, type Thing } from "./space";
import { TUNING } from "./tuning";

const BACK = v3(0, -0.4, 0.4); // where the inner side of a load rests: under the jet pack
const FRONT = v3(0.3, 0.2, -0.85); // where it is let go, in front of the right shoulder
const TIME = { on: 0.45, off: 0.3 };
const NEAR_SEAT = 1.6; // let go this close to the place it belongs, it goes there

interface Pose { at: Vec; rot: Quat }
export interface Load {
  thing: Thing;
  from: Pose; // where it was when I took it, as my body sees it
  rest: Pose; // clipped on
  t: number; // 0 to 1: on its way to my back
  off: number | null; // 0 to 1: on its way to the front, to be let go
  toss: boolean;
}

/** Lies flat against my back: its thinnest side to me, a long thing along my spine. */
function restingPose(thing: Thing): Pose {
  let lo = v3(Infinity, Infinity, Infinity), hi = v3(-Infinity, -Infinity, -Infinity);
  for (const p of thing.parts) if (!p.ghost) {
    const { x, y, z } = p.size, half = p.shape === "box" ? v3(x / 2, y / 2, z / 2) : v3(x, p.shape === "sphere" ? x : y / 2 + (p.shape === "capsule" ? x : 0), x);
    const [i, j, k] = [rotate(p.rot, v3(half.x)), rotate(p.rot, v3(0, half.y)), rotate(p.rot, v3(0, 0, half.z))];
    const r = v3(Math.abs(i.x) + Math.abs(j.x) + Math.abs(k.x), Math.abs(i.y) + Math.abs(j.y) + Math.abs(k.y), Math.abs(i.z) + Math.abs(j.z) + Math.abs(k.z));
    lo = v3(Math.min(lo.x, p.pos.x - r.x), Math.min(lo.y, p.pos.y - r.y), Math.min(lo.z, p.pos.z - r.z));
    hi = v3(Math.max(hi.x, p.pos.x + r.x), Math.max(hi.y, p.pos.y + r.y), Math.max(hi.z, p.pos.z + r.z));
  }
  const size = [hi.x - lo.x, hi.y - lo.y, hi.z - lo.z], order = [0, 1, 2].sort((p, q) => size[p] - size[q]), [thin, , long] = order;
  // Its thinnest side points away from me, the longest one across my back, or up my spine if it is longer than I am wide.
  const axes = [v3(), v3(), v3()], spine = size[long] > 1;
  axes[thin] = v3(0, 0, 1); axes[long] = spine ? v3(0, 1, 0) : v3(1);
  const rest = 3 - thin - long, [n, m] = [(rest + 1) % 3, (rest + 2) % 3];
  axes[rest] = v3(axes[n].y * axes[m].z - axes[n].z * axes[m].y, axes[n].z * axes[m].x - axes[n].x * axes[m].z, axes[n].x * axes[m].y - axes[n].y * axes[m].x);
  const rot = fromBasis(axes[0], axes[1], axes[2]), middle = mul(add(lo, hi), 0.5);
  return { rot, at: sub(add(BACK, v3(0, spine ? 0.4 : 0, size[thin] / 2)), rotate(rot, middle)) };
}

export const canClip = (a: Astronaut, thing: Thing, space: Space) =>
  !a.load && thing.kind === "loose" && thing.owner < 0 && thing.mass < CARRY_LIMIT && !space.arms.some((r) => r.held?.thing === thing);

export function clipOn(a: Astronaut, thing: Thing, space: Space, events: SimEvent[]) {
  a.load = { thing, from: { at: toLocal(a.thing, posOf(thing)), rot: qmul(qconj(rotOf(a.thing)), rotOf(thing)) }, rest: restingPose(thing), t: 0, off: null, toss: false };
  thing.owner = a.index; // part of me now: my hands, feet and eyes pass it by
  space.soften(thing); // and it does not catch on things behind my back
  if (a.tether?.b.thing === thing) a.tether = null;
  events.push({ type: "clip", who: a.index, at: posOf(thing), strength: 0.4, note: `${thing.name} clipped to your back. C lets go` });
}

/** It is free again. */
export function unclip(a: Astronaut, space: Space): Thing | null {
  const l = a.load;
  if (!l) return null;
  a.load = null;
  l.thing.owner = -1;
  space.harden(l.thing);
  return l.thing;
}

export function moveLoad(a: Astronaut, input: Input, space: Space, dt: number, events: SimEvent[]) {
  const l = a.load, pressed = input.drop && !a.was.drop, who = a.index;
  a.was.drop = input.drop;
  if (!l) { if (pressed) events.push({ type: "miss", who, at: posOf(a.thing), strength: 0, note: "Nothing is clipped to you" }); return; }
  l.t = Math.min(1, l.t + dt / TIME.on);
  if (pressed && l.off === null) { l.off = 0; l.toss = input.moveZ > 0.3; }
  if (dist(posOf(l.thing), posOf(a.thing)) > 4) { unclip(a, space); return; } // something stronger has it
  if (l.off === null) return;
  l.off += dt / TIME.off;
  if (l.off < 1) return;
  const g = comOf(l.thing);
  if (!l.toss && l.off < 4 && len(sub(velAt(l.thing, g), velAt(a.thing, g))) > 0.4) return; // first let it come to rest
  const thing = unclip(a, space)!, seat = space.panels.find((p) => p.thing === thing && !p.joint && dist(posOf(a.thing), toWorld(p.host, p.at)) < NEAR_SEAT);
  if (seat) return drawIn(space, seat);
  if (!l.toss) { events.push({ type: "unclip", who, at: posOf(thing), strength: 0.3 }); return; }
  // Thrown through the middle of both, it pushes me back just as hard.
  const me = a.thing, at = comOf(thing), dir = unit(sub(a.aim.point, at), lookDir(a)), j = Math.min(TUNING.throwSpeed / (1 / me.mass + 1 / thing.mass), TUNING.armForce * 0.3);
  thing.body.applyImpulse(mul(dir, j), true);
  me.body.applyImpulseAtPoint(mul(dir, -j), at, true);
  events.push({ type: "throw", who, at, strength: clamp(j / 100, 0.1, 1) });
}

const between = (p: Pose, q: Pose, side: Vec, t: number): Pose => { // round my right side, not through me
  const k = smoothstep(0, 1, t);
  return { at: mix(mix(p.at, side, k), mix(side, q.at, k), k), rot: qmul(fromRotVec(mul(toRotVec(qmul(q.rot, qconj(p.rot))), k)), p.rot) };
};

/** Several times per tick: a stiff clip. It pushes on both of us, equal and opposite. */
export function pushLoad(a: Astronaut, h: number) {
  const l = a.load;
  if (!l) return;
  const me = a.thing, thing = l.thing, side = v3(0.95, 0, 0), pose = l.off === null ? between(l.from, l.rest, side, l.t) : between(l.rest, { at: FRONT, rot: l.rest.rot }, side, Math.min(1, l.off));
  const c = thing.body.localCom(), goal = toWorld(me, add(pose.at, rotate(pose.rot, c))), g = comOf(thing), k = spring(l.t < 1 || l.off !== null ? 22 : 45, 1, h);
  const want = sub(mul(limit(sub(goal, g), 0.6), k.pull), mul(sub(velAt(thing, g), velAt(me, g)), k.drag));
  pushPair(thing, me, limit(solve3((x) => add(yieldAt(thing, g, x), yieldAt(me, g, x)), want), 4000 * h), g);
  const turn = toRotVec(qmul(qmul(rotOf(me), pose.rot), qconj(rotOf(thing))));
  twistPair(thing, me, limit(solve3((x) => add(invInertia(thing, x), invInertia(me, x)), sub(mul(turn, k.pull), mul(sub(thing.body.angvel(), me.body.angvel()), k.drag))), 900 * h));
}

/** The middle of me together with what I carry. Legs and jets push through this point, or I would tumble. */
export function balance(a: Astronaut): Vec {
  const me = posOf(a.thing), l = a.load;
  return l ? mix(me, comOf(l.thing), l.thing.mass / (l.thing.mass + a.thing.mass)) : me;
}
