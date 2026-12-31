// The grapple gun. The hook has weight: firing it pushes you back, and where it lands it hits.
// It has a few charges, and the hook only holds on yellow things and small ones. From anything else it bounces off.
import { CARRY_LIMIT, HARNESS, handAt, lookDir, takesLine, unit, type Astronaut, type Input, type SimEvent } from "./crew";
import { add, dist, dot, len, mad, mul, norm, sub, type Vec } from "./math";
import { attachTether } from "./clips";
import { posOf, toWorld, velAt, type Hit, type Part, type Space, type Thing } from "./space";
import { TUNING } from "./tuning";

export const muzzleOf = (a: Astronaut): Vec => {
  const at = handAt(a, a.hands[1]);
  return mad(at, unit(sub(a.aim.point, at), lookDir(a)), 0.3);
};

const NEAR = 2; // the hook's magnet wakes up this far from the gun, so that it does not take the rail I hold
const yellow = (a: Astronaut) => (t: Thing, p: Part) => !!p.clip && !p.ghost && t.owner !== a.index;

/** Where the hook would hold if I fired now. */
export function hookSpot(a: Astronaut, space: Space): Hit | null {
  const at = muzzleOf(a), dir = unit(sub(a.aim.point, at), lookDir(a)), far = TUNING.hookRange, hit = a.aim.hit;
  const near = hit ? dist(hit.point, at) : far;
  if (hit && near < far && takesLine(hit.thing, hit.part)) return hit;
  const spot = near > NEAR ? space.sweep(mad(at, dir, NEAR), dir, TUNING.hookMagnet * 0.8, Math.min(near, far) - NEAR, yellow(a)) : null;
  return spot && dist(spot.point, at) < far ? spot : null;
}

export function useGun(a: Astronaut, input: Input, space: Space, dt: number, events: SimEvent[]) {
  const me = a.thing;
  if (input.gun && !a.was.gun) {
    a.gun.out = !a.gun.out;
    if (a.gun.out) a.wrench.out = false;
    if (!a.gun.out && a.gun.hook) a.gun.hook = null;
  }
  a.was.gun = input.gun;
  const g = a.gun, full = Math.round(TUNING.hookCharges);
  if (g.charges < full && space.supplies.some((s) => dist(toWorld(s.thing, s.local), posOf(me)) < 1.7)) {
    g.charges = full;
    events.push({ type: "clip", who: a.index, at: posOf(me), strength: 0.2, note: `Grapple gun loaded: ${full} charges` });
  }

  const trigger = input.grip[1];
  if (a.gun.out && trigger && !a.was.trigger) {
    const at = muzzleOf(a), dir = unit(sub(a.aim.point, at), lookDir(a));
    if (a.tether) { a.tether = null; events.push({ type: "unclip", who: a.index, at, strength: 0.3 }); }
    else if (!a.gun.hook && g.charges < 1) events.push({ type: "miss", who: a.index, at, strength: 0, note: "No charges left. A green box reloads the gun" });
    else if (!a.gun.hook) {
      g.charges--;
      a.gun.hook = { pos: at, prev: at, vel: mad(velAt(me, at), dir, TUNING.hookSpeed), returning: false };
      me.body.applyImpulseAtPoint(mul(dir, -TUNING.hookMass * TUNING.hookSpeed), at, true);
      events.push({ type: "fire", who: a.index, at, strength: 0.6 });
    }
  }
  a.was.trigger = trigger;

  const hook = a.gun.hook;
  if (!hook) return;
  hook.prev = hook.pos;
  const home = muzzleOf(a);
  if (hook.returning) { // wound back in
    const to = sub(home, hook.pos);
    if (len(to) < 0.6) { a.gun.hook = null; return; }
    hook.pos = mad(hook.pos, norm(to), Math.min(len(to), 22 * dt));
    return;
  }
  const far = len(hook.vel) * dt, dir = norm(hook.vel);
  const hit = space.sweep(hook.pos, dir, 0.09, far, (t) => t.owner !== a.index);
  // A strong magnet: passing or landing close to something yellow is good enough.
  const spot = hit && takesLine(hit.thing, hit.part) ? hit : dist(hook.pos, home) > NEAR ? space.nearest(hit ? hit.point : hook.pos, TUNING.hookMagnet, yellow(a)) : null;
  if (spot) {
    const hit = spot, v = sub(hook.vel, velAt(hit.thing, hit.point));
    hit.thing.body.applyImpulseAtPoint(mul(v, TUNING.hookMass), hit.point, true);
    attachTether(a, hit.thing, mad(hit.point, hit.normal, 0.03), space);
    a.gun.hook = null;
    events.push({ type: "hook", who: a.index, at: hit.point, strength: hit.thing.mass < CARRY_LIMIT ? 0.3 : 0.6 });
    return;
  }
  if (hit) { // it bounces off, and the gun winds it in
    hit.thing.body.applyImpulseAtPoint(mul(sub(hook.vel, velAt(hit.thing, hit.point)), TUNING.hookMass * 1.2), hit.point, true);
    hook.returning = true;
    events.push({ type: "miss", who: a.index, at: hit.point, strength: 0.2, note: "It bounced off. The hook only holds on yellow, or on small things" });
    return;
  }
  hook.pos = mad(hook.pos, hook.vel, dt);
  if (dist(hook.pos, posOf(me)) > TUNING.hookRange) {
    // End of the line: the hook tugs me once, and then the gun winds it in.
    const at = toWorld(me, HARNESS), out = norm(sub(hook.pos, at));
    const apart = dot(sub(hook.vel, velAt(me, at)), out);
    me.body.applyImpulseAtPoint(mul(out, Math.max(0, apart) * TUNING.hookMass), at, true);
    hook.vel = add(hook.vel, mul(out, -Math.max(0, apart)));
    hook.returning = true;
    events.push({ type: "miss", who: a.index, at, strength: 0, note: "Out of line" });
  }
}
