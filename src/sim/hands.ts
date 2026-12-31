// Hands: an open hand travels to something, takes hold, and from then on the arm pulls and pushes with limited force.
// Nothing here sets a speed or a place directly. The arm only pushes, on both ends equally.
import {
  CARRY_LIMIT, graspable, isHanging, lookDir, shoulder, unit,
  type Astronaut, type Hand, type Input, type SimEvent,
} from "./crew";
import {
  add, clamp, cross, dist, dot, len, limit, mad, mix, mul, norm, qconj, qmul, rotate, smoothstep, solve3, sub, toRotVec, unrotate, v3, type Vec,
} from "./math";
import { wrenchHand } from "./bolts";
import { climbSpeed, hooked, shakeOff } from "./climb";
import { canClip, clipOn } from "./load";
import { planted } from "./boots";
import { upFor } from "./look";
import { linePoints, pathLength, pointOnLine, solveLine, type Line } from "./lines";
import { comOf, invInertia, posOf, pushPair, rotOf, spring, toLocal, toWorld, twistPair, velAt, yieldAt, type Hit, type Part, type RAPIER, type Space, type Thing } from "./space";
import { TUNING } from "./tuning";

const HAND_SPEED = 9; // metres a second, how fast an open hand travels
const COMFY = v3(0.1, -0.12, -0.55); // where a carried thing is held, from the shoulder

export function moveHands(a: Astronaut, input: Input, space: Space, dt: number, events: SimEvent[]) {
  const me = a.thing, p = posOf(me);
  const move = limit(v3(input.moveX, 0, -input.moveZ), 1);

  // Which way is off the nearest heavy surface? Smoothed, because a truss is made of many small ones.
  const near = space.nearest(p, 1.7, (t) => t.owner !== a.index && t.mass >= CARRY_LIMIT);
  if (near) a.off = a.off ? norm(mix(a.off, near.normal, 1 - Math.exp(-dt / 0.18)), near.normal) : near.normal;
  else a.off = null;
  a.intent = along(rotate(a.view, move), near, p);
  if (a.off && len(move) > 0.1) a.intent = onWall(a, move, a.off, a.intent);

  for (const h of a.hands) {
    h.relPrev = h.rel;
    h.stun = Math.max(0, h.stun - dt);
    h.loose = Math.max(0, h.loose - dt / TUNING.swingTime);
    const armed = h.side > 0 && (a.gun.out || a.wrench.out);
    const pressed = input.grip[h.side < 0 ? 0 : 1] && !armed, other = a.hands[h.side < 0 ? 1 : 0];
    // Changing hands: hold on until the other one has got hold of something. Let go of both, and I am off.
    const wait = !pressed && isHanging(h) && input.grip[h.side < 0 ? 1 : 0] && !(h.side < 0 && (a.gun.out || a.wrench.out)) && other.state !== "gripped" && !other.needsRelease && h.linger < (hooked(a) ? 0.12 : TUNING.linger); // the knees can take over
    h.linger = wait ? h.linger + dt : 0;
    const closed = pressed || wait;
    if (!closed) {
      if (h.state === "gripped" && h.carry && input.moveZ > 0) toss(a, h, events);
      release(h);
      h.needsRelease = h.told = false;
    } else if (h.rope) {
      if (h.rope.line !== a.tether) { release(h); h.needsRelease = true; } else { h.rel = sub(ropeHand(a, h), p); continue; }
    } else if (h.state === "gripped") {
      if (h.carry) h.offset = mix(h.offset, v3(h.side * COMFY.x, COMFY.y, COMFY.z), 1 - Math.exp(-3 * dt));
      h.rel = sub(toWorld(h.thing!, h.local), p);
      continue;
    } else if (!h.needsRelease && h.stun <= 0) {
      h.state = "reaching";
      const s = toWorld(me, shoulder(h.side));
      if (!h.goal && ropeFirst(a, h)) { if (reachRope(a, h, dt)) events.push({ type: "catch", who: a.index, at: add(p, h.rel), strength: 0.1 }); continue; }
      if (h.goal && dist(toWorld(h.goal.thing, h.goal.local), s) > reachOf()) h.goal = null;
      if (!h.goal) { const hit = findGrip(a, h, space); if (hit) h.goal = { thing: hit.thing, local: toLocal(hit.thing, hit.point) }; }
      if (!h.goal && ropeSpot(a, h)) { if (reachRope(a, h, dt)) events.push({ type: "catch", who: a.index, at: add(p, h.rel), strength: 0.1 }); continue; }
      const wall = a.aim.hit;
      if (!h.goal && !h.told && wall && dist(wall.point, s) < reachOf() && !graspable(wall.thing, wall.part)) {
        h.told = true;
        events.push({ type: "miss", who: a.index, at: wall.point, strength: 0, note: "Too smooth to hold. Look for a rail, a rung or a tube" });
      }
    } else h.state = "free";

    // The open hand travels. It needs a moment to get there, so grabbing has a rhythm.
    const target = h.goal ? sub(toWorld(h.goal.thing, h.goal.local), p) : armed && a.wrench.bolt ? sub(wrenchHand(a.wrench.bolt, a).grip, p) : restingPlace(a, h, armed);
    const step = sub(target, h.rel);
    h.rel = add(h.rel, limit(step, (h.goal ? HAND_SPEED : 5) * dt));
    if (h.goal && dist(target, h.rel) < 0.06) tryGrip(a, h, h.goal.thing, toWorld(h.goal.thing, h.goal.local), space, events);
  }
}

// --- holding my own tether ---

/** Where this hand would take the rope: at the far side of its reach, so that every pull is a long one. */
function ropeSpot(a: Astronaut, h: Hand): { at: Vec; far: number; ahead: Vec } | null {
  if (!a.tether) return null;
  const points = linePoints(a.tether), path = pathLength(points), s = toWorld(a.thing, shoulder(h.side));
  for (let along = Math.min(path, 1.1); along > 0.25; along -= 0.1) {
    const at = pointOnLine(points, path - along);
    if (path - along > 0.35 && dist(at, s) < TUNING.armReach) return { at, far: path - along, ahead: norm(sub(points[1], points[0])) };
  }
  return null;
}
/** The rope comes first when I look or steer along it, unless the crosshair is on something in reach. */
function ropeFirst(a: Astronaut, h: Hand): boolean {
  const spot = ropeSpot(a, h);
  if (!spot) return false;
  const other = a.hands[h.side < 0 ? 1 : 0];
  if (other.rope) return true;
  if (a.aim.hit && dist(a.aim.hit.point, toWorld(a.thing, shoulder(h.side))) < reachOf()) return false;
  return dot(len(a.intent) > 0.1 ? norm(a.intent) : wish(a, h), spot.ahead) > 0.85;
}
function reachRope(a: Astronaut, h: Hand, dt: number): boolean {
  const spot = ropeSpot(a, h)!, p = posOf(a.thing), target = sub(spot.at, p);
  h.rel = add(h.rel, limit(sub(target, h.rel), HAND_SPEED * dt));
  if (dist(target, h.rel) > 0.06) return false;
  const line = a.tether!;
  // The pull goes through a point near the middle of the chest, then along the rope with all its bends.
  const pull: Line = { ...line, a: { thing: a.thing, local: v3(h.side * 0.1, 0.3, -0.12) }, wraps: line.wraps, toReel: 0, tension: 0 };
  const arm = Math.max(0.15, pathLength(linePoints(pull)) - spot.far);
  h.state = "gripped"; h.thing = null; h.carry = false; h.goal = null; h.loose = 0;
  h.rope = { line, far: spot.far, arm, pull };
  return true;
}
function ropeHand(a: Astronaut, h: Hand): Vec {
  const r = h.rope!, points = linePoints(r.pull), out = clamp(pathLength(points) - r.far, 0.12, TUNING.armReach);
  return mad(points[0], norm(sub(points[1], points[0])), out);
}

/**
 * Bent arms can lead the rope past the body a little to one side or the other. The pull then turns the body the way
 * it wants to face, instead of tipping it over. It is still one pull along the rope, equal at both ends.
 */
function steer(a: Astronaut, pull: Line) {
  const me = a.thing, com = comOf(me), points = linePoints(pull), along = norm(sub(points[1], points[0]));
  const off = toRotVec(qmul(a.pose, qconj(rotOf(me)))), turn = sub(mul(limit(off, 1.2), 16), mul(me.body.angvel(), 7)); // the turning I want
  const force = Math.max(150, pull.tension), side = limit(mul(cross(along, turn), 21 / force), 0.28);
  const forward = dot(sub(toWorld(me, v3(0, 0.3, -0.1)), com), along);
  const want = toLocal(me, add(com, add(mul(along, forward), side)));
  pull.a.local = add(pull.a.local, mul(sub(want, pull.a.local), 0.12));
}

/** The arm bends with limited force. The rope carries that force to the other end, whatever is there: it comes, or I go. */
export function haulRope(a: Astronaut, space: Space, h: number, events: SimEvent[]) {
  for (const hd of a.hands) {
    const r = hd.rope;
    if (!r) continue;
    r.arm = Math.max(0.14, r.arm - h * TUNING.armSpeed * clamp(1 - r.pull.tension / TUNING.armForce, 0, 1));
    r.pull.length = r.far + r.arm;
    steer(a, r.pull);
    solveLine(r.pull, space, h, false);
    hd.force = mul(norm(sub(linePoints(r.pull)[1], linePoints(r.pull)[0])), r.pull.tension);
    if (r.pull.tension > TUNING.gripForce) {
      release(hd); hd.needsRelease = true; hd.stun = TUNING.stunTime;
      events.push({ type: "tear", who: a.index, at: posOf(a.thing), strength: 0.4, note: "The rope slipped" });
      continue;
    }
    // The harness takes up the slack behind the hands, so that letting go does not lose what was gained.
    if (a.tether) a.tether.length = Math.max(0.6, Math.min(a.tether.length, pathLength(linePoints(a.tether)) + 0.3));
  }
}

const reachOf = () => TUNING.armReach + TUNING.grabRange;

/** Holding on and looking at the surface, forward is up it, as on a climbing frame. Looking along it, forward is along. */
function onWall(a: Astronaut, move: Vec, off: Vec, plain: Vec): Vec {
  if (!a.hands.some(isHanging) && !a.climb.feet.some(Boolean)) return plain;
  const look = lookDir(a), into = -dot(look, off);
  if (into < 0.15) return plain;
  const flat = (v: Vec) => mad(v, off, -dot(v, off)), under = dot(off, upFor(a)) < -0.6 ? -1 : 1; // below something, "up it" is the way I face
  const front = norm(flat(mad(look, rotate(a.view, v3(0, 1, 0)), into * under))), side = norm(flat(rotate(a.view, v3(1))));
  return limit(add(mul(front, -move.z), mul(side, move.x)), 1);
}

/** Going into a surface becomes sliding along it. */
function along(dir: Vec, near: Hit | null, p: Vec): Vec {
  if (!near) return dir;
  const into = -dot(dir, near.normal);
  if (into <= 0) return dir;
  const room = clamp((dist(p, near.point) - 0.48) / 0.3, 0, 1), size = len(dir);
  const slid = mad(dir, near.normal, into * (1 - room));
  return len(slid) > size * 0.3 ? mul(norm(slid), size) : slid;
}

function restingPlace(a: Astronaut, h: Hand, armed: boolean): Vec {
  const me = a.thing, s = rotate(rotOf(me), shoulder(h.side));
  if (armed) return add(s, mul(unit(sub(a.aim.point, add(posOf(me), s)), lookDir(a)), 0.62));
  if (h.state === "reaching") return add(s, mul(wish(a, h), TUNING.armReach * 0.85));
  const at = h.stun > 0 ? v3(h.side * 0.45, 0.25, -0.2) : a.first ? v3(h.side * 0.03, -0.1, -0.6) : v3(h.side * 0.14, -0.34, -0.36);
  return add(s, rotate(a.first ? a.view : rotOf(me), at));
}

/** Where this hand would like to go: the way the keys point, or else what the crosshair is on. */
function wish(a: Astronaut, h: Hand): Vec {
  if (len(a.intent) > 0.1) return norm(add(norm(a.intent), a.off ? mul(a.off, -0.6) : v3()), norm(a.intent));
  return unit(sub(a.aim.point, toWorld(a.thing, shoulder(h.side))), lookDir(a));
}

/** What this hand would take hold of now. The crosshair decides if it is on something close, then the direction. */
export function findGrip(a: Astronaut, h: Hand, space: Space): Hit | null {
  const s = toWorld(a.thing, shoulder(h.side)), reach = reachOf();
  const other = a.hands[h.side < 0 ? 1 : 0];
  const taken = other.state === "gripped" && other.thing ? toWorld(other.thing, other.local) : null;
  const free = (t: Thing, p: Part) => t.owner !== a.index && !(other.carry && other.thing === t) && graspable(t, p);
  const easy = (t: Thing, p: Part) => free(t, p) && (!!p.handhold || t.mass < CARRY_LIMIT);
  // Small loose things are only picked up when you look at them, or when there is nothing solid to hold.
  const solid = (t: Thing, p: Part) => free(t, p) && t.mass >= CARRY_LIMIT, rail = (t: Thing, p: Part) => solid(t, p) && !!p.handhold;
  // Not through a wall, a box or a walkway either.
  const covered = (at: Vec) => {
    const to = sub(at, s), far = len(to);
    return far > 0.15 && !!space.world.castRay({ origin: s, dir: mul(to, 1 / far) } as RAPIER.Ray, far - 0.08, true, undefined, undefined, undefined, undefined,
      (c) => { const o = space.ownerOf(c); return o.part.shape === "box" && o.thing.mass >= CARRY_LIMIT; });
  };
  const ok = (hit: Hit | null) => (hit && dist(hit.point, s) <= reach && !(taken && dist(hit.point, taken) < 0.12) && !covered(hit.point) ? hit : null);

  const steering = len(a.intent) > 0.1;
  if (!steering && !a.aim.hit) { // a near miss with the crosshair still counts for small things
    const dir = lookDir(a), along = dot(sub(s, a.aim.point), dir);
    const small = ok(space.nearest(mad(a.aim.point, dir, along + reach * 0.6), 0.45, (t, p) => free(t, p) && t.mass < CARRY_LIMIT));
    if (small) return small;
  }
  if (!steering && ok(a.aim.hit) && free(a.aim.hit!.thing, a.aim.hit!.part)) return ok(space.nearest(a.aim.hit!.point, 0.16, easy)) ?? a.aim.hit;
  const dir = wish(a, h);
  if (steering && a.off) { // climbing: of all the bars in reach, the one that gets me furthest
    const go = norm(a.intent), across = norm(cross(go, a.off), rotate(a.view, v3(1))), seen = new Set<string>();
    let best: Hit | null = null, most = -0.15; // never much behind my shoulder
    for (const far of [1, 0.72, 0.42]) for (const [turn, deep] of [[0, 0.5], [0, 0.05], [0.55 * h.side, 0.45], [-0.55 * h.side, 0.45], [0, 1.1]]) {
      const at = mad(s, norm(add(add(go, mul(across, turn)), mul(a.off, -deep))), reach * far);
      const raw = space.nearest(at, 0.32, solid);
      if (!raw) continue;
      const key = `${raw.thing.id} ${Math.round(raw.point.x * 12)} ${Math.round(raw.point.y * 12)} ${Math.round(raw.point.z * 12)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const to = sub(raw.point, s), on = dot(to, go), beyond = taken ? dot(sub(raw.point, taken), go) : 1;
      const score = on + (raw.part.handhold ? 0.2 : 0) - 0.25 * len(mad(to, go, -on)) + Math.min(0, beyond - 0.1);
      if (score > most && ok(raw)) { best = raw; most = score; }
    }
    if (best) return best;
  }
  for (const far of [0.95, 0.75, 0.55, 0.35]) {
    const at = mad(s, dir, reach * far);
    const hit = ok(space.nearest(at, 0.32, rail)) ?? ok(space.nearest(at, 0.26, solid));
    if (hit) return hit;
  }
  // Otherwise whatever is closest on that side, and if nothing else holds me, on any side.
  const ahead = mad(s, dir, reach * 0.45);
  return ok(space.nearest(ahead, reach, rail)) ?? ok(space.nearest(ahead, reach, solid)) ?? (steering && a.off && isHanging(other) ? null : ok(space.nearest(s, reach, solid)) ?? ok(space.nearest(s, reach, easy)));
}

export function release(h: Hand) {
  h.state = "free"; h.thing = null; h.goal = null; h.rope = null; h.carry = false; h.force = v3(); h.stretch = 0;
}

/** How fast the thing goes by, made smaller for light things, which are easier to catch. */
export function catchSpeed(a: Astronaut, thing: Thing, at: Vec): number {
  const pair = 1 / (1 / a.thing.mass + 1 / thing.mass);
  return len(sub(velAt(a.thing, at), velAt(thing, at))) / clamp(Math.sqrt(a.thing.mass / pair), 1, 2.5);
}

function tryGrip(a: Astronaut, h: Hand, thing: Thing, at: Vec, space: Space, events: SimEvent[]) {
  thing = thing.boltedTo ?? thing; // a cover that is screwed on holds like the station itself
  h.goal = null;
  const speed = catchSpeed(a, thing, at);
  if (speed > TUNING.catchSpeed) return tear(a, h, thing, at, events);
  if (canClip(a, thing, space)) { release(h); h.needsRelease = true; return clipOn(a, thing, space, events); } // small things go on my back
  h.state = "gripped";
  h.loose = smoothstep(TUNING.cleanSpeed * 0.9, (TUNING.cleanSpeed + TUNING.catchSpeed) / 2, speed);
  h.thing = thing;
  h.local = toLocal(thing, at);
  h.carry = thing.mass < CARRY_LIMIT;
  h.rel = sub(at, posOf(a.thing));
  if (h.carry) {
    h.offset = unrotate(a.view, sub(at, toWorld(a.thing, shoulder(h.side))));
    h.turn = qmul(qconj(a.view), rotOf(thing));
  }
  events.push({ type: "catch", who: a.index, at, strength: clamp(speed / TUNING.catchSpeed, 0, 1) });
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

/** Letting go of a carried thing while pressing forward throws it. It throws you back just as hard. */
function toss(a: Astronaut, h: Hand, events: SimEvent[]) {
  const thing = h.thing!, me = a.thing, at = toWorld(thing, h.local);
  const dir = unit(sub(a.aim.point, at), lookDir(a));
  const pair = 1 / (1 / me.mass + 1 / thing.mass);
  const j = Math.min(pair * TUNING.throwSpeed, TUNING.armForce * 0.3);
  // Through the middle of the thing, so that it flies instead of whirling. My hand feels it at the grip.
  const middle = thing.body.worldCom();
  thing.body.applyImpulse(mul(dir, j), true);
  me.body.applyImpulseAtPoint(mul(dir, -j), middle, true);
  events.push({ type: "throw", who: a.index, at, strength: clamp(j / 100, 0.1, 1) });
}

// --- several times per tick: the actual pushing ---

/** `hold` is where the legs want my body while I crouch, if they do. */
export function pushHands(a: Astronaut, space: Space, h: number, hold: Vec | null, events: SimEvent[]) {
  const me = a.thing, onIt = (hd: Hand) => isHanging(hd) && hd.thing!.kind === "station";
  // The station jerks away under me: everything that holds me to it shares my weight.
  const holds = a.hands.filter(onIt).length + (planted(a) ? 2 : 0) + (a.footing ? 1 : 0), load = ((me.mass + (a.load?.thing.mass ?? 0)) * len(space.shove)) / Math.max(1, holds);
  for (const hd of a.hands) {
    hd.slip = onIt(hd) && load > TUNING.gloveHold ? hd.slip + h / 0.2 : Math.max(0, hd.slip - h);
    if (hd.slip >= 1) {
      hd.slip = 0;
      events.push({ type: "tear", who: a.index, at: toWorld(hd.thing!, hd.local), strength: 0.5, note: "One hand was not enough" });
      release(hd); hd.needsRelease = true; hd.stun = TUNING.stunTime; shakeOff(a, 1);
    }
    if (hd.state !== "gripped" || hd.rope) continue;
    const thing = hd.thing!, g = toWorld(thing, hd.local);
    let force = isHanging(hd) ? hang(a, hd, thing, g, h, hold) : carry(a, hd, thing, g, h);

    // The arm itself, once straight, holds much more than it can pull.
    const s = toWorld(me, shoulder(hd.side)), out = sub(g, s), far = len(out);
    hd.stretch = Math.max(0, far - TUNING.armReach);
    if (hd.stretch > 0) {
      const n = mul(out, 1 / far), k = spring(13, 0.6, h);
      const apart = dot(sub(velAt(thing, g), velAt(me, g)), n);
      const give = dot(n, add(yieldAt(me, g, n), yieldAt(thing, g, n)));
      const j = clamp((k.pull * Math.min(hd.stretch, 0.25) + k.drag * apart) / give, 0, TUNING.gripForce * h);
      pushPair(me, thing, mul(n, j), g);
      force = mad(force, n, j);
    }
    hd.force = mul(force, 1 / h);
    if (hold && isHanging(hd) && hd.stretch > 0.03) { release(hd); hd.needsRelease = true; continue; } // the boots have me now
    if (hd.stretch > TUNING.grabRange + TUNING.tearStretch) tear(a, hd, thing, g, events);
  }
}

/** Hanging on: the arm hauls my body along, or draws me in to the hand, or steadies me. */
function hang(a: Astronaut, hd: Hand, thing: Thing, g: Vec, h: number, hold: Vec | null): Vec {
  const me = a.thing, p = posOf(me), firm = 1 - 0.93 * smoothstep(0, 0.6, hd.loose);
  let want: Vec; // the speed I am after
  if (hold) want = limit(mul(sub(hold, p), 4), TUNING.armSpeed);
  else if (len(a.intent) > 0.05) {
    want = climbSpeed(a, g);
    // An arm that is nearly straight cannot push me any further away.
    const s = sub(toWorld(me, shoulder(hd.side)), g), far = len(s);
    if (dot(s, want) > 0) want = mul(want, 1 - smoothstep(0.7, 1, far / TUNING.armReach));
  } else {
    // Nothing pressed: draw in to a bent arm, a little off the surface, and stay there.
    const side = unit(sub(p, g), a.off ?? v3(0, 0, 1));
    const rest = mad(g, norm(add(side, a.off ? mul(a.off, 1.2) : v3()), side), 0.62);
    want = limit(mul(sub(rest, p), 3), TUNING.armSpeed * 0.85);
  }
  const v = sub(me.body.linvel(), velAt(thing, p));
  const change = mul(sub(want, v), 1 - Math.exp(-h / 0.11));
  const j = limit(solve3((x) => mad(yieldAt(thing, g, x), x, 1 / me.mass), change), TUNING.armForce * firm * h);
  // The arm is not a crane: part of every pull also turns me around my hand. The wrist takes the rest.
  const twist = cross(sub(g, p), j);
  me.body.applyImpulse(j, true);
  me.body.applyTorqueImpulse(mul(twist, TUNING.bodySwing), true);
  thing.body.applyImpulseAtPoint(mul(j, -1), g, true);
  thing.body.applyTorqueImpulse(mul(twist, 1 - TUNING.bodySwing), true);

  // The wrist slowly turns me to face the surface.
  const k = spring(hold ? 6 : 4, 0.9, h);
  const turn = toRotVec(qmul(a.pose, qconj(rotOf(me))));
  const spin = sub(me.body.angvel(), thing.body.angvel());
  const w = solve3((x) => add(invInertia(me, x), invInertia(thing, x)), sub(mul(turn, k.pull), mul(spin, k.drag)));
  twistPair(me, thing, limit(w, TUNING.wristTorque * firm * h));
  return j;
}

/** Carrying: keep the thing where my hand is. It pushes back on me. */
function carry(a: Astronaut, hd: Hand, thing: Thing, g: Vec, h: number): Vec {
  const me = a.thing;
  const k = spring(9, 1, h);
  const off = sub(add(toWorld(me, shoulder(hd.side)), rotate(a.view, hd.offset)), g);
  const v = sub(velAt(thing, g), velAt(me, g));
  const want = sub(mul(limit(off, 0.5), k.pull), mul(v, k.drag));
  const j = limit(solve3((x) => add(yieldAt(thing, g, x), yieldAt(me, g, x)), want), TUNING.armForce * h);
  pushPair(thing, me, j, g);

  const kt = spring(8, 1, h);
  const turn = toRotVec(qmul(qmul(a.view, hd.turn), qconj(rotOf(thing))));
  const twist = solve3((x) => add(invInertia(me, x), invInertia(thing, x)),
    sub(mul(turn, kt.pull), mul(sub(thing.body.angvel(), me.body.angvel()), kt.drag)));
  twistPair(thing, me, limit(twist, TUNING.wristTorque * 0.4 * h));
  return mul(j, -1);
}
