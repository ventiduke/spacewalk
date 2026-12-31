// Legs: they push only from where the feet are, along the line from the feet to the middle of the body.
// Holding the key gets the feet onto something and crouches. Letting go stretches the legs, with real force over a real distance.
import { CARRY_LIMIT, hanging, isHanging, lookDir, RADIUS, TORSO, UP, unit, type Astronaut, type Input, type SimEvent } from "./crew";
import { release } from "./hands";
import { balance } from "./load";
import { add, axisAngle, clamp, cross, dist, dot, len, limit, mad, mul, norm, qconj, qmul, rotate, solve3, sub, toRotVec, unrotate, v3, type Vec } from "./math";
import { invInertia, KIND_BIT, posOf, rotOf, spring, toLocal, toWorld, twistPair, velAt, yieldAt, type Hit, type Space, type Thing } from "./space";
import { TUNING } from "./tuning";

export const CROUCH = 0.6; // middle of the body to the feet, crouched
const GRIP = 0.96; // 55 degrees: a boot pushed more sideways than this slips

const PROBES: Vec[] = [];
for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) PROBES.push(norm(v3(x, y, z)));

/** Never collides with its own limbs, nor with things of the kind in `without`. */
export const groupsFor = (index: number, without = 0) => ((1 << (index + 1)) << 16) | (0xffff & ~(1 << (index + 1)) & ~without);

const footAt = (a: Astronaut) => toWorld(a.footing!.thing, a.footing!.local);
const normalAt = (a: Astronaut) => rotate(rotOf(a.footing!.thing), a.footing!.normal);

/** What is under the feet right now, straight down the legs. */
function underfoot(a: Astronaut, space: Space, accept: (t: Thing) => boolean): Hit | null {
  const down = rotate(rotOf(a.thing), v3(0, -1, 0));
  const hit = space.sweep(posOf(a.thing), down, 0.17, TUNING.legReach - 0.1, accept);
  return hit && dist(hit.point, posOf(a.thing)) <= TUNING.legReach ? hit : null;
}
/** Holding on with a hand, the feet can be swung onto anything close. The best is behind where I want to go. */
function closeBy(a: Astronaut, space: Space, accept: (t: Thing) => boolean): Hit | null {
  const p = posOf(a.thing), to = unit(sub(a.aim.point, p), lookDir(a));
  let best: Hit | null = null, score = -Infinity;
  for (const d of PROBES) {
    const hit = space.nearest(mad(p, d, 0.65), 0.6, accept);
    if (!hit) continue;
    const away = sub(p, hit.point), far = len(away);
    if (far > TUNING.legReach || far < 0.1) continue;
    const s = dot(away, to) / far - far * 0.4 + Math.min(1, hit.thing.mass / 200) * 0.6;
    if (s > score) { score = s; best = hit; }
  }
  return best;
}

export function moveLegs(a: Astronaut, input: Input, space: Space, dt: number, events: SimEvent[]) {
  const me = a.thing, p = posOf(me);
  const carried = a.hands.map((h) => (h.carry ? h.thing : null));
  const accept = (t: Thing) => t.owner !== a.index && !carried.includes(t);

  if (a.tuck) {
    // The legs fold past what was kicked for a moment, and a little longer if that would end inside something.
    a.tuck.time += dt;
    const { kind, time } = a.tuck;
    const inside = time > 0.45 && time < 1 && [0, 0.36, -0.36].some((y) => space.nearest(add(p, rotate(rotOf(me), v3(0, TORSO.up + y, 0))), RADIUS, (t) => t.kind === kind && accept(t)));
    if (time > 0.45 && !inside) { a.tuck = null; me.body.collider(0).setCollisionGroups(groupsFor(a.index)); }
  }
  if (a.shove) {
    a.shove.time += dt;
    const l = dist(p, footAt(a));
    if (a.shove.time > 0.8 || l > TUNING.legReach + 0.05) { a.shove = null; a.footing = null; a.launch = null; }
    return;
  }

  if (input.kick) {
    a.charge = Math.min(1, a.charge + dt / TUNING.kickCharge);
    if (a.footing && dist(p, footAt(a)) > TUNING.legReach + 0.15) a.footing = null;
    if (!a.footing) {
      const hit = (hanging(a) ? closeBy(a, space, accept) : null) ?? underfoot(a, space, accept);
      if (hit) {
        const tube = hit.part.shape !== "box" && hit.part.size.x < 0.12;
        a.footing = { thing: hit.thing, local: toLocal(hit.thing, hit.point), normal: unrotate(rotOf(hit.thing), hit.normal), tube };
      }
    }
    if (a.footing) {
      // Line the body up between the feet and where I look, as far as the boots hold.
      const to = unit(sub(a.aim.point, footAt(a)), lookDir(a)), off = a.off ?? normalAt(a);
      if (a.footing.tube) { a.launch = norm(mad(to, off, Math.max(0, 0.25 - dot(to, off)) * 1.4), off); return; }
      const n = normalAt(a), angle = Math.acos(clamp(dot(n, to), -1, 1));
      const axis = cross(n, to);
      const tilt = Math.min(angle, GRIP * 0.95) * (angle > 2.2 ? clamp((Math.PI - angle) / 0.94, 0, 1) : 1); // facing the surface: straight off it
      a.launch = len(axis) < 1e-4 ? n : rotate(axisAngle(axis, tilt), n);
    } else {
      // Nothing yet. In flight, swing the legs towards what I am about to hit.
      const v = me.body.linvel(), ahead = len(v) > 0.3 ? space.sweep(p, norm(v), 0.3, Math.min(12, len(v) * 5), (t) => accept(t) && t.mass >= CARRY_LIMIT) : null;
      a.launch = ahead ? mul(norm(v), -1) : null;
    }
  } else if (a.was.kick) {
    if (a.footing) {
      a.shove = { speed: TUNING.kickSpeed * (0.3 + 0.7 * a.charge), time: 0 };
      for (const h of a.hands) if (isHanging(h)) { release(h); h.needsRelease = true; }
      a.tuck = { kind: a.footing.thing.kind, time: 0 };
      me.body.collider(0).setCollisionGroups(groupsFor(a.index, KIND_BIT[a.footing.thing.kind]));
      events.push({ type: "kick", who: a.index, at: footAt(a), strength: 0.3 + 0.7 * a.charge });
    } else { a.launch = null; events.push({ type: "miss", who: a.index, at: p, strength: a.charge, note: "Your feet are not on anything" }); }
    a.charge = 0;
  } else { a.footing = null; a.launch = null; }
}

/** Where the arms should bring my body while I crouch. */
export const crouchPlace = (a: Astronaut): Vec | null =>
  a.footing && a.launch && !a.shove ? add(mad(footAt(a), a.launch, CROUCH), sub(posOf(a.thing), balance(a))) : null;

/** The way a push would send me now: from the feet through the body, or as near to that as the boots hold. */
export function pushLine(a: Astronaut): Vec {
  const line = norm(sub(balance(a), footAt(a)), UP), n = normalAt(a);
  if (a.footing!.tube) return line;
  const angle = Math.acos(clamp(dot(line, n), -1, 1));
  return angle <= GRIP ? line : rotate(axisAngle(cross(n, line), GRIP), n);
}

/** Crouched, the boots hook on: a weak hold that brings the body in line for the jump. */
function hook(a: Astronaut, h: number, foot: Vec, under: Thing, place: Vec) {
  const me = a.thing, p = posOf(me);
  const want = limit(mul(sub(place, p), 4), 1.4), v = sub(me.body.linvel(), velAt(under, p));
  const pair = 1 / (1 / me.mass + 1 / under.mass);
  const j = limit(mul(sub(want, v), pair * (1 - Math.exp(-h / 0.1))), TUNING.bootForce * h);
  me.body.applyImpulse(j, true);
  under.body.applyImpulseAtPoint(mul(j, -1), foot, true);
  under.body.applyTorqueImpulse(cross(sub(foot, p), j), true);
  const k = spring(6, 1, h), turn = toRotVec(qmul(a.pose, qconj(rotOf(me))));
  const w = solve3((x) => add(invInertia(me, x), invInertia(under, x)), sub(mul(turn, k.pull), mul(sub(me.body.angvel(), under.body.angvel()), k.drag)));
  twistPair(me, under, limit(w, TUNING.bootForce * 0.4 * h));
}

export function pushLegs(a: Astronaut, h: number) {
  if (!a.footing) return;
  const me = a.thing, foot = footAt(a), under = a.footing.thing, p = posOf(me), l = dist(p, foot);
  const place = crouchPlace(a);
  if (place) hook(a, h, foot, under, place);
  if (l > TUNING.legReach || l < 0.05) return;
  const dir = pushLine(a);
  const speed = dot(sub(velAt(me, foot), velAt(under, foot)), dir);
  const give = dot(dir, add(yieldAt(me, foot, dir), yieldAt(under, foot, dir)));
  let j = 0;
  if (a.shove) {
    // The same force all the way, so that the legs reach their speed just before they are straight.
    const force = (a.shove.speed ** 2 / (2 * 0.5)) / give;
    j = Math.min(force * h, Math.max(0, a.shove.speed - speed) / give, 6000 * h);
  } else if (speed < 0) j = Math.min((-speed / give) * (1 - Math.exp(-h * (l < CROUCH ? 30 : 7))), 2500 * h); // bent knees soften a landing
  if (j <= 0) return;
  // Feet and body get the same push at the same point. Off centre, it makes me tumble.
  me.body.applyImpulseAtPoint(mul(dir, j), foot, true);
  under.body.applyImpulseAtPoint(mul(dir, -j), foot, true);
}
