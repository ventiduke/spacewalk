// One astronaut: two hands, two legs, a view and a harness. The player and the limp coworker use the same code.
import {
  add, axisAngle, clamp, cross, dist, dot, fromRotVec, len, limit, mad, mul, norm, qconj, qmul, qnorm, quat, rotate,
  smoothstep, solve3, sub, toRotVec, unrotate, v3, mix, type Quat, type Vec,
} from "./math";
import { findRail, type Line } from "./lines";
import {
  invInertia, KIND_BIT, part, posOf, pushPair, rotOf, spring, toLocal, toWorld, twistPair, velAt, yieldAt, RAPIER,
  type Hit, type Part, type Space, type Thing,
} from "./space";
import { TUNING } from "./tuning";

/** What a person, a bot or another computer tells an astronaut to do for one tick. */
export interface Input {
  lookX: number; // radians to turn the view this tick: + is right
  lookY: number; // + is down
  moveX: number; // -1 to 1: + is right
  moveZ: number; // + is forward
  roll: number; // + is clockwise
  grip: [boolean, boolean]; // left and right hand held closed
  kick: boolean; // held to charge, let go to launch
  tether: boolean;
  strap: boolean;
  reel: number; // metres to wind in (+) or let out (-)
}
export const idle = (): Input => ({ lookX: 0, lookY: 0, moveX: 0, moveZ: 0, roll: 0, grip: [false, false], kick: false, tether: false, strap: false, reel: 0 });

export interface Hand {
  side: -1 | 1;
  state: "free" | "reaching" | "gripped";
  thing: Thing | null;
  local: Vec; // the grip point, on the thing
  carry: boolean; // a light thing held in the hand, not something to hang on to
  offset: Vec; // hanging on: where my body should be from the grip, seen by the thing. Carrying: where the hand should be, seen by me
  turn: Quat; // carrying: how the thing is turned, seen by me
  needsRelease: boolean; // open the hand before it can grip again
  stun: number;
  loose: number; // 1: just caught something fast, the arm is limp and you swing. Goes back to 0
  force: Vec; // for the debug view, newtons on the astronaut
  stretch: number;
  pos: Vec; // where to draw the glove
}

export interface Joint { torso: Thing; limb: Thing; rest: Quat }

export interface Astronaut {
  index: number;
  thing: Thing;
  limp: boolean;
  joints: Joint[];
  hands: [Hand, Hand];
  view: Quat; // where the eyes look, in the world
  viewPrev: Quat; // the same one tick ago, with this tick's mouse movement already in it, for smooth drawing
  viewHold: number; // 0: the view moves with my body. 1: with what I hang on to
  charge: number; // 0 to 1
  tuck: { kind: Thing["kind"]; time: number } | null; // just kicked off: slips past what was kicked
  foothold: Hit | null;
  launch: Vec | null; // where a kick would send me
  tether: Line | null;
  strap: Line | null;
  was: { tether: boolean; strap: boolean; kick: boolean };
}

export type SimEvent = { type: "catch" | "tear" | "kick" | "clip" | "unclip" | "miss" | "bonk"; who: number; at: Vec; strength: number };

export const EYE = v3(0, 0.6, -0.06);
export const HARNESS = v3(0, -0.05, -0.16);
export const shoulder = (side: number) => v3(side * 0.27, 0.34, 0);
export const RADIUS = 0.33, HEIGHT = 0.95; // the straight part of the capsule
export const BODY_MASS = 120;
const FORWARD = v3(0, 0, -1);
const CARRY_LIMIT = 60; // kg: lighter things are carried, heavier ones are hung on to

const hand = (side: -1 | 1): Hand => ({
  side, state: "free", thing: null, local: v3(), carry: false, offset: v3(), turn: quat(), needsRelease: false, stun: 0, loose: 0,
  force: v3(), stretch: 0, pos: v3(),
});

export const lookDir = (a: Astronaut): Vec => rotate(a.view, FORWARD);
export const eyeOf = (a: Astronaut): Vec => toWorld(a.thing, EYE);

/** Never collides with its own limbs, nor with things of the kind in `without`. */
const groupsFor = (index: number, without = 0) => ((1 << (index + 1)) << 16) | (0xffff & ~(1 << (index + 1)) & ~without);

export function createAstronaut(space: Space, index: number, name: string, pos: Vec, rot: Quat, limp = false): Astronaut {
  const groups = groupsFor(index);
  const mass = limp ? 78 : BODY_MASS;
  const thing = space.add({
    name, kind: "astronaut", mass, pos, rot, owner: index, groups, bounce: TUNING.bounce,
    parts: [part("capsule", v3(RADIUS, HEIGHT), v3(), "suit")],
  });
  const joints: Joint[] = [];
  if (limp) {
    for (const side of [-1, 1]) {
      limb(space, thing, joints, groups, "arm", v3(side * 0.36, 0.34, 0), v3(side * 0.55, -0.5, -0.45), 0.3, 0.1, 4, v3(side * 0.1, -0.35, -0.9), 0.3, 0.09, 3);
      limb(space, thing, joints, groups, "leg", v3(side * 0.17, -0.62, 0), v3(side * 0.22, -0.85, -0.45), 0.36, 0.13, 8, v3(side * 0.1, -0.9, 0.4), 0.38, 0.12, 6);
    }
  }
  return {
    index, thing, limp, joints, hands: [hand(-1), hand(1)], view: rot, viewPrev: rot, viewHold: 0, charge: 0, tuck: null,
    foothold: null, launch: null, tether: null, strap: null, was: { tether: false, strap: false, kick: false },
  };
}

/** Two pieces, like an upper arm and a forearm, joined to the torso. */
function limb(space: Space, torso: Thing, joints: Joint[], groups: number, name: string, root: Vec,
  dir1: Vec, len1: number, r1: number, m1: number, dir2: Vec, len2: number, r2: number, m2: number) {
  let parent = torso, from = root;
  const base = rotOf(torso), origin = posOf(torso);
  let parentRot = quat(), parentPos = v3();
  for (const [dir, length, radius, mass] of [[dir1, len1, r1, m1], [dir2, len2, r2, m2]] as const) {
    const d = norm(dir), rot = upTo(d), pos = mad(from, d, length / 2 + radius * 0.5);
    const parts: Part[] = [part("capsule", v3(radius, length), v3(), "suit")];
    if (parent !== torso) parts.push(part("sphere", v3(radius * 1.25), v3(0, length / 2 + radius * 0.4, 0), name === "arm" ? "glove" : "boot"));
    const piece = space.add({
      name: `${torso.name}'s ${name}`, kind: "limb", mass, owner: torso.owner, groups, bounce: TUNING.bounce, parts,
      pos: add(origin, rotate(base, pos)), rot: qmul(base, rot), vel: torso.body.linvel(),
    });
    const joint = space.world.createImpulseJoint(RAPIER.JointData.spherical(
      unrotate(parentRot, sub(from, parentPos)), v3(0, -(length / 2 + radius * 0.5), 0)), parent.body, piece.body, true);
    joint.setContactsEnabled(false);
    joints.push({ torso: parent, limb: piece, rest: qmul(qconj(parentRot), rot) });
    parent = piece; parentRot = rot; parentPos = pos;
    from = mad(from, d, length + radius);
  }
}
function upTo(d: Vec): Quat { // turns +Y to d
  const c = cross(v3(0, 1, 0), d);
  return qnorm(quat(c.x, c.y, c.z, 1 + d.y));
}

const holds = (h: Hand) => h.state === "gripped" && !h.carry;
export const hanging = (a: Astronaut): Hand | null => {
  const [l, r] = a.hands;
  if (holds(l) && holds(r)) return l.thing!.mass >= r.thing!.mass ? l : r;
  return holds(l) ? l : holds(r) ? r : null;
};

// --- once per tick ---

export function control(a: Astronaut, input: Input, space: Space, dt: number, events: SimEvent[]) {
  if (a.limp) return;
  const me = a.thing;
  const anchor = hanging(a);

  // Looking around is free.
  let look = qmul(axisAngle(v3(0, 1, 0), -input.lookX), axisAngle(v3(1, 0, 0), -input.lookY));
  if (anchor && input.roll) look = qmul(look, axisAngle(FORWARD, input.roll * 1.6 * dt));
  a.viewPrev = qnorm(qmul(a.view, look));
  a.view = a.viewPrev;

  // Hands.
  const move = limit(v3(input.moveX, 0, -input.moveZ), 1);
  const climb = anchor ? alongSurface(a, rotate(a.view, move), space) : v3();
  for (const h of a.hands) {
    const closed = input.grip[h.side < 0 ? 0 : 1];
    h.stun = Math.max(0, h.stun - dt);
    h.loose = Math.max(0, h.loose - dt / TUNING.swingTime);
    if (!closed) { release(h); h.needsRelease = false; continue; }
    if (h.state === "gripped") {
      if (h.carry && anchor) continue; // the free hand stays put while the other climbs
      if (h.carry) {
        h.offset = add(h.offset, mul(move, -TUNING.armSpeed * 1.8 * dt));
        h.offset.z = Math.min(h.offset.z, -0.3);
        if (len(h.offset) < 0.5) h.offset = mul(norm(h.offset, FORWARD), 0.5);
        h.offset = limit(h.offset, TUNING.armReach * 0.95);
      } else {
        const r = rotOf(h.thing!), g = toWorld(h.thing!, h.local);
        const here = sub(posOf(me), g);
        let want = add(rotate(r, h.offset), mul(climb, TUNING.armSpeed * dt));
        want = add(here, limit(sub(want, here), 0.3)); // never get far ahead of the body
        const s = add(want, rotate(rotOf(me), shoulder(h.side))), l = len(s), reach = TUNING.armReach * 0.97;
        if (l > reach) want = sub(want, mul(s, (l - reach) / l));
        h.offset = unrotate(r, want);
      }
    } else if (!h.needsRelease && h.stun <= 0) {
      h.state = "reaching";
      const hit = findGrip(a, h, space);
      if (hit) tryGrip(a, h, hit, events);
    } else h.state = "free";
  }

  if (a.tuck) {
    // Tucked for a third of a second, and a little longer if that would end inside something.
    a.tuck.time += dt;
    const { kind, time } = a.tuck, p = posOf(me);
    const inside = time > 0.33 && time < 0.8 && [0, 1, -1].some((y) => space.nearest(add(p, rotate(rotOf(me), v3(0, (y * HEIGHT) / 2, 0))), RADIUS, (t) => t.kind === kind));
    if (time > 0.33 && !inside) { a.tuck = null; me.body.collider(0).setCollisionGroups(groupsFor(a.index)); }
  }
  legs(a, input, space, dt, events);
  clips(a, input, space, events);
}

/** Climbing towards a surface slides me along it instead of pressing me into it. */
function alongSurface(a: Astronaut, dir: Vec, space: Space): Vec {
  const p = posOf(a.thing), near = space.nearest(p, 0.75, (t) => t.owner !== a.index);
  if (!near) return dir;
  const into = -dot(dir, near.normal);
  if (into <= 0) return dir;
  const room = clamp((dist(p, near.point) - 0.45) / 0.3, 0, 1), size = len(dir);
  const slid = mad(dir, near.normal, into * (1 - room));
  return len(slid) > size * 0.3 ? mul(norm(slid), size) : slid;
}

export function release(h: Hand) {
  h.state = "free"; h.thing = null; h.force = v3(); h.stretch = 0;
}

/** What this hand would take hold of now, helped a little towards rails and small things. */
export function findGrip(a: Astronaut, h: Hand, space: Space): Hit | null {
  const dir = lookDir(a), from = add(eyeOf(a), rotate(a.view, v3(h.side * 0.12, -0.06, 0)));
  const s = toWorld(a.thing, shoulder(h.side)), reach = TUNING.armReach + TUNING.grabRange;
  const other = a.hands[h.side < 0 ? 1 : 0];
  const free = (t: Thing, p: Part) => t.owner !== a.index && !p.smooth && !(other.carry && other.thing === t && t.mass < 5);
  const easy = (t: Thing, p: Part) => free(t, p) && (!!p.handhold || t.mass < CARRY_LIMIT);
  const ok = (hit: Hit | null) => (hit && dist(hit.point, s) <= reach ? hit : null);
  return ok(space.sweep(from, dir, 0.18, reach + 0.3, easy))
    ?? ok(space.sweep(from, dir, 0.06, reach + 0.3, free))
    ?? ok(space.nearest(mad(s, dir, reach * 0.62), reach * 0.5, easy));
}

/** How fast the thing goes by, made smaller for light things, which are easier to catch. */
export function catchSpeed(a: Astronaut, thing: Thing, at: Vec): number {
  const pair = 1 / (1 / a.thing.mass + 1 / thing.mass);
  return len(sub(velAt(a.thing, at), velAt(thing, at))) / clamp(Math.sqrt(a.thing.mass / pair), 1, 2.5);
}

function tryGrip(a: Astronaut, h: Hand, hit: Hit, events: SimEvent[]) {
  const speed = catchSpeed(a, hit.thing, hit.point);
  if (speed > TUNING.catchSpeed) return tear(a, h, hit.thing, hit.point, events);
  h.state = "gripped";
  h.loose = smoothstep(TUNING.cleanSpeed * 0.9, (TUNING.cleanSpeed + TUNING.catchSpeed) / 2, speed);
  h.thing = hit.thing;
  h.local = toLocal(hit.thing, hit.point);
  h.carry = hit.thing.mass < CARRY_LIMIT;
  if (h.carry) {
    h.offset = unrotate(a.view, sub(hit.point, toWorld(a.thing, shoulder(h.side))));
    h.offset.z = Math.min(h.offset.z, -0.45);
    h.turn = qmul(qconj(a.view), rotOf(hit.thing));
  } else h.offset = unrotate(rotOf(hit.thing), sub(posOf(a.thing), hit.point));
  events.push({ type: "catch", who: a.index, at: hit.point, strength: clamp(speed / TUNING.catchSpeed, 0, 1) });
}

/** The hand is ripped off: a jolt, a spin, and a useless hand for a moment. */
function tear(a: Astronaut, h: Hand, thing: Thing, at: Vec, events: SimEvent[]) {
  release(h);
  h.needsRelease = true;
  h.stun = TUNING.stunTime;
  const me = a.thing, v = sub(velAt(me, at), velAt(thing, at)), speed = len(v);
  const pair = 1 / (1 / me.mass + 1 / thing.mass);
  const j = mul(norm(v), -pair * Math.min(speed * 0.2, 1.2));
  me.body.applyImpulse(j, true);
  thing.body.applyImpulseAtPoint(mul(j, -1), at, true);
  const arm = sub(at, posOf(me));
  thing.body.applyTorqueImpulse(cross(arm, j), true); // both pushes act on one line, so no spin appears from nowhere
  const axis = norm(cross(arm, j), rotate(rotOf(me), v3(0, 0, 1)));
  const share = thing.mass / (thing.mass + me.mass);
  twistPair(me, thing, mul(axis, (TUNING.tearSpin * share) / Math.max(1e-6, dot(axis, invInertia(me, axis)))));
  events.push({ type: "tear", who: a.index, at, strength: clamp(speed / 10, 0.3, 1) });
}

// --- legs ---

const PROBES: Vec[] = [];
for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) PROBES.push(norm(v3(x, y, z)));

/** Finds the best surface to push off from: close, and behind where I am looking. */
export function findFoothold(a: Astronaut, space: Space): { hit: Hit; launch: Vec } | null {
  const centre = posOf(a.thing), look = lookDir(a);
  const carried = a.hands.filter((h) => h.carry && h.thing).map((h) => h.thing);
  const accept = (t: Thing) => t.owner !== a.index && !carried.includes(t);
  let best: { hit: Hit; launch: Vec } | null = null, score = -Infinity;
  for (const d of PROBES) {
    const hit = space.nearest(mad(centre, d, TUNING.legReach * 0.6), TUNING.legReach * 0.6, accept);
    if (!hit) continue;
    const away = sub(centre, hit.point), far = len(away);
    if (far > TUNING.legReach || far < 0.05) continue;
    const up = mul(away, 1 / far), angle = Math.acos(clamp(dot(up, look), -1, 1));
    const s = Math.cos(angle) - far * 0.35 + Math.min(1, hit.thing.mass / 200) * 0.6;
    if (s <= score) continue;
    score = s;
    // Up to 80 degrees from straight away I go exactly where I look. Facing the surface, I go straight back.
    const most = 1.4, heavy = clamp(hit.thing.mass / 300, 0, 1);
    const tilt = (angle <= most ? angle : most * (1 - smoothstep(1.6, 2.6, angle))) * heavy;
    const axis = cross(up, look);
    best = { hit, launch: len(axis) < 1e-4 ? up : rotate(axisAngle(axis, tilt), up) };
  }
  return best;
}

function legs(a: Astronaut, input: Input, space: Space, dt: number, events: SimEvent[]) {
  const found = input.kick || a.was.kick ? findFoothold(a, space) : null;
  a.foothold = found?.hit ?? null;
  a.launch = found?.launch ?? null;
  if (input.kick) a.charge = Math.min(1, a.charge + dt / TUNING.kickCharge);
  else if (a.was.kick) {
    if (found) kick(a, found.hit, found.launch, 0.25 + 0.75 * a.charge, events);
    else events.push({ type: "miss", who: a.index, at: posOf(a.thing), strength: a.charge });
    a.charge = 0;
  }
  a.was.kick = input.kick;
}

function kick(a: Astronaut, hit: Hit, launch: Vec, power: number, events: SimEvent[]) {
  for (const h of a.hands) if (holds(h)) { release(h); h.needsRelease = true; }
  const me = a.thing;
  const give = 1 / me.mass + dot(launch, yieldAt(hit.thing, hit.point, launch));
  const already = dot(sub(velAt(me, posOf(me)), velAt(hit.thing, hit.point)), launch);
  const j = mul(launch, Math.max(0, TUNING.kickSpeed * power - Math.max(0, already) * 0.5) / give);
  me.body.applyImpulse(j, true);
  hit.thing.body.applyImpulseAtPoint(mul(j, -1), hit.point, true);
  hit.thing.body.applyTorqueImpulse(cross(sub(hit.point, posOf(me)), j), true); // the feet twist against the surface instead of me spinning
  a.tuck = { kind: hit.thing.kind, time: 0 };
  me.body.collider(0).setCollisionGroups(groupsFor(a.index, KIND_BIT[hit.thing.kind]));
  events.push({ type: "kick", who: a.index, at: hit.point, strength: power });
}

// --- clips ---

function clips(a: Astronaut, input: Input, space: Space, events: SimEvent[]) {
  const at = toWorld(a.thing, HARNESS);
  if (input.tether && !a.was.tether) {
    if (a.tether) { a.tether = null; events.push({ type: "unclip", who: a.index, at, strength: 0.3 }); }
    else {
      const hit = aimAt(a, space, TUNING.tetherRange) ?? aimAt(a, space, TUNING.tetherRange, 0.45); // a near miss still counts
      if (hit) {
        attachTether(a, hit.thing, mad(hit.point, hit.normal, 0.03), space);
        events.push({ type: "clip", who: a.index, at: hit.point, strength: 0.5 });
      } else events.push({ type: "miss", who: a.index, at, strength: 0 });
    }
  }
  if (a.tether && input.reel) {
    const t = a.tether;
    if (Math.sign(input.reel) !== Math.sign(t.toReel)) t.toReel = 0;
    t.toReel = clamp(t.toReel + input.reel, -4, 4);
  }
  if (input.strap && !a.was.strap) {
    if (a.strap) { a.strap = null; events.push({ type: "unclip", who: a.index, at, strength: 0.3 }); }
    else {
      const r = findRail(space, at, TUNING.strapRange);
      if (r) {
        a.strap = {
          kind: "strap", a: { thing: a.thing, local: HARNESS }, b: { thing: r.thing, local: r.point }, wraps: [],
          length: TUNING.strapLength, rail: r.rail, along: r.along, toReel: 0, tension: 0,
        };
        events.push({ type: "clip", who: a.index, at: toWorld(r.thing, r.point), strength: 0.5 });
      } else events.push({ type: "miss", who: a.index, at, strength: 0 });
    }
  }
  a.was.tether = input.tether;
  a.was.strap = input.strap;
}

export const aimAt = (a: Astronaut, space: Space, reach: number, width = 0.1): Hit | null =>
  space.sweep(eyeOf(a), lookDir(a), width, reach, (t) => t.owner !== a.index);

export function attachTether(a: Astronaut, thing: Thing, at: Vec, space: Space, length?: number) {
  let b = { thing, local: toLocal(thing, at) };
  if (thing.kind === "limb") b = { thing: space.things.find((t) => t.kind === "astronaut" && t.owner === thing.owner)!, local: HARNESS };
  const from = toWorld(a.thing, HARNESS), to = toWorld(b.thing, b.local);
  a.tether = {
    kind: "tether", a: { thing: a.thing, local: HARNESS }, b, wraps: [], length: length ?? dist(from, to) + 0.25,
    rail: null, along: 0, toReel: 0, tension: 0,
  };
}

// --- several times per tick: the actual pushing ---

export function push(a: Astronaut, input: Input, h: number, events: SimEvent[]) {
  if (a.limp) {
    // A suit under pressure slowly returns to its own shape.
    const k = spring(2.2, 0.35, h);
    for (const { torso, limb: l, rest } of a.joints) {
      const off = toRotVec(qmul(qmul(rotOf(torso), rest), qconj(rotOf(l))));
      const want = add(mul(off, k.pull), mul(sub(torso.body.angvel(), l.body.angvel()), k.drag));
      twistPair(l, torso, solve3((v) => add(invInertia(l, v), invInertia(torso, v)), want));
    }
    return;
  }
  const me = a.thing, anchored = !!hanging(a);
  for (const hd of a.hands) {
    if (hd.state !== "gripped") { hd.pos = restPose(a, hd); continue; }
    const thing = hd.thing!, g = toWorld(thing, hd.local);
    const total = hd.carry ? carry(a, hd, thing, g, h) : hang(a, hd, thing, g, h);

    // The arm itself, once straight, holds much more than it can pull.
    const s = toWorld(me, shoulder(hd.side)), out = sub(g, s), far = len(out);
    hd.stretch = Math.max(0, far - TUNING.armReach);
    let force = total;
    if (hd.stretch > 0) {
      const n = mul(out, 1 / far), k = spring(14, 0.6, h);
      const apart = dot(sub(velAt(thing, g), velAt(me, g)), n);
      const give = dot(n, add(yieldAt(me, g, n), yieldAt(thing, g, n)));
      const j = clamp((k.pull * hd.stretch + k.drag * apart) / give, 0, TUNING.gripForce * h);
      pushPair(me, thing, mul(n, j), g);
      force = mad(force, n, j);
    }
    hd.force = mul(force, 1 / h);
    hd.pos = g;
    if (hd.stretch > TUNING.tearStretch) tear(a, hd, thing, g, events);
  }
  if (!anchored) turnFreely(a, input, h);
}

/** Hanging on: move my body to where it should be from the grip, and turn it to face where I look. */
function hang(a: Astronaut, hd: Hand, thing: Thing, g: Vec, h: number): Vec {
  const me = a.thing, p = posOf(me);
  const k = spring(TUNING.armStiffness, 1, h);
  const off = sub(add(g, rotate(rotOf(thing), hd.offset)), p);
  const v = sub(me.body.linvel(), velAt(thing, p));
  const want = sub(mul(off, k.pull), mul(v, k.drag));
  const firm = 1 - 0.93 * smoothstep(0, 0.6, hd.loose);
  const j = limit(solve3((x) => mad(yieldAt(thing, g, x), x, 1 / me.mass), want), TUNING.armForce * firm * h);
  // My arm stays stiff, so a pull moves me without turning me. What I hold takes the twist instead.
  me.body.applyImpulse(j, true);
  thing.body.applyImpulseAtPoint(mul(j, -1), g, true);
  thing.body.applyTorqueImpulse(cross(sub(g, p), j), true);

  const kt = spring(9, 1, h);
  const turn = toRotVec(qmul(a.view, qconj(rotOf(me))));
  const spin = sub(me.body.angvel(), thing.body.angvel());
  const twist = solve3((x) => add(invInertia(me, x), invInertia(thing, x)), sub(mul(turn, kt.pull), mul(spin, kt.drag)));
  twistPair(me, thing, limit(twist, TUNING.wristTorque * firm * h));
  return j;
}

/** Carrying: keep the thing where my hand is. It pushes back on me. */
function carry(a: Astronaut, hd: Hand, thing: Thing, g: Vec, h: number): Vec {
  const me = a.thing;
  const k = spring(TUNING.armStiffness * 1.3, 1, h);
  const off = sub(add(toWorld(me, shoulder(hd.side)), rotate(a.view, hd.offset)), g);
  const v = sub(velAt(thing, g), velAt(me, g));
  const want = sub(mul(off, k.pull), mul(v, k.drag));
  const j = limit(solve3((x) => add(yieldAt(thing, g, x), yieldAt(me, g, x)), want), TUNING.armForce * h);
  pushPair(thing, me, j, g);

  const kt = spring(10, 1, h);
  const turn = toRotVec(qmul(qmul(a.view, hd.turn), qconj(rotOf(thing))));
  const twist = solve3((x) => add(invInertia(me, x), invInertia(thing, x)),
    sub(mul(turn, kt.pull), mul(sub(thing.body.angvel(), me.body.angvel()), kt.drag)));
  twistPair(thing, me, limit(twist, TUNING.wristTorque * 0.4 * h));
  return mul(j, -1);
}

/** In open space: weak and slow. This is the one force from nowhere, so that nobody is stuck facing the wrong way. */
function turnFreely(a: Astronaut, input: Input, h: number) {
  const me = a.thing, w = me.body.angvel(), speed = len(w);
  const holding = a.hands.some((x) => x.state === "gripped");
  const fast = speed > TUNING.turnSpeed * 1.4;
  const keys = turnKeys(input, holding);
  let dw: Vec;
  if (len(keys) > 0) {
    const axis = rotate(a.view, norm(keys));
    const room = TUNING.turnSpeed - dot(w, axis);
    dw = mul(axis, clamp(room, 0, TUNING.turnAccel * (fast ? 0.4 : 1) * h));
  } else {
    const e = toRotVec(qmul(a.view, qconj(rotOf(me)))), angle = len(e);
    const pace = Math.min(TUNING.turnSpeed, 0.7 * Math.sqrt(2 * TUNING.turnAccel * angle), angle * 3);
    const want = fast ? v3() : mul(norm(e), angle > 0.01 ? pace : 0);
    dw = limit(sub(want, w), (fast ? TUNING.steady : TUNING.turnAccel) * h);
  }
  me.body.setAngvel(add(w, dw), true);
}
const turnKeys = (input: Input, holding: boolean): Vec =>
  v3(holding ? 0 : -input.moveZ, holding ? 0 : -input.moveX, -input.roll);

function restPose(a: Astronaut, h: Hand): Vec {
  return add(toWorld(a.thing, shoulder(h.side)), rotate(a.view, restOffset(h)));
}
/** Where an empty hand floats, from the shoulder, as I see it. */
export function restOffset(h: Hand): Vec {
  return h.state === "reaching" ? v3(h.side * -0.06, 0.02, -0.85) : h.stun > 0 ? v3(h.side * 0.45, 0.25, -0.35) : v3(h.side * 0.03, -0.1, -0.6);
}

// --- after the physics ---

/** Slow turning does not move your view. Fast spinning drags it along, and so does what you hang on to. */
export function moveView(a: Astronaut, input: Input, before: Map<Thing, Quat>, dt: number) {
  if (a.limp) { a.view = rotOf(a.thing); a.viewPrev = before.get(a.thing) ?? a.view; return; }
  const moved = (t: Thing) => toRotVec(qmul(rotOf(t), qconj(before.get(t)!)));
  const mine = moved(a.thing), rate = len(mine) / dt;
  const anchor = hanging(a);
  const keys = len(turnKeys(input, a.hands.some((h) => h.state === "gripped"))) > 0;
  const dragged = keys && !anchor ? mine : mul(mine, rate > 1e-6 ? Math.max(0, rate - TUNING.neckSpeed) / rate : 0);
  a.viewHold = clamp(a.viewHold + (anchor ? dt : -dt) / 0.2, 0, 1);
  const by = anchor ? mix(dragged, moved(anchor.thing!), a.viewHold * (1 - 0.7 * smoothstep(0, 0.6, anchor.loose))) : dragged;
  a.view = qnorm(qmul(fromRotVec(by), a.view));

  const body = rotOf(a.thing), away = toRotVec(qmul(a.view, qconj(body))), angle = len(away);
  if (angle > TUNING.neckAngle) a.view = qnorm(qmul(fromRotVec(mul(away, TUNING.neckAngle / angle)), body));
}

