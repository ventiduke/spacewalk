// Tethers and rail straps. Both are the same thing: a line that may go slack but not get longer.
// A tether also bends around whatever it touches, and presses on it.
import { add, clamp, copy, cross, dist, dot, mad, mul, norm, rotate, sub, unrotate, v3, type Vec } from "./math";
import { comOf, invInertia, spring, toLocal, toWorld, velAt, yieldAt, type RAPIER, type Rail, type Space, type Thing } from "./space";
import { TUNING } from "./tuning";

interface Anchor { thing: Thing; local: Vec }
interface Wrap extends Anchor { collider: RAPIER.Collider; normal: Vec }

export interface Line {
  kind: "tether" | "strap";
  a: Anchor; // the astronaut's harness
  b: Anchor;
  wraps: Wrap[]; // from a to b
  length: number;
  rail: Rail | null;
  along: number; // strap: how far along the rail the clip is
  toReel: number; // metres still to wind in (+) or let out (-)
  tension: number; // newtons
}

const GAP = 0.03; // the line lies this far off a surface
const MAX_WRAPS = 14;

export const linePoints = (line: Line): Vec[] =>
  [toWorld(line.a.thing, line.a.local), ...line.wraps.map((w) => toWorld(w.thing, w.local)), toWorld(line.b.thing, line.b.local)];
export const pathLength = (points: Vec[]): number => points.reduce((sum, p, i) => (i ? sum + dist(points[i - 1], p) : 0), 0);

// --- rails ---

function segments(rail: Rail) {
  const out: { a: Vec; b: Vec; from: number; length: number }[] = [];
  let from = 0;
  const n = rail.points.length;
  for (let i = 0; i < (rail.closed ? n : n - 1); i++) {
    const a = rail.points[i], b = rail.points[(i + 1) % n], length = dist(a, b);
    out.push({ a, b, from, length });
    from += length;
  }
  return { list: out, total: from };
}
const railCache = new WeakMap<Rail, ReturnType<typeof segments>>();
const railOf = (rail: Rail) => { let r = railCache.get(rail); if (!r) railCache.set(rail, (r = segments(rail))); return r; };

/** The closest place on a rail. With `near`, only looks a short way along from there, so a clip cannot jump. */
export function closestOnRail(rail: Rail, local: Vec, near?: number): { point: Vec; along: number; distance: number; tangent: Vec } {
  const { list, total } = railOf(rail);
  let best = { point: rail.points[0], along: near ?? 0, distance: Infinity, tangent: v3(1) };
  for (const s of list) {
    const d = mul(sub(s.b, s.a), 1 / s.length);
    let t = clamp(dot(sub(local, s.a), d), 0, s.length);
    if (near !== undefined) {
      const middle = s.from + s.length / 2;
      let centre = near;
      if (rail.closed) centre = middle + ((near - middle + total * 1.5) % total) - total / 2;
      const lo = Math.max(0, centre - 0.4 - s.from), hi = Math.min(s.length, centre + 0.4 - s.from);
      if (lo > hi) continue;
      t = clamp(t, lo, hi);
    }
    const point = mad(s.a, d, t), distance = dist(point, local);
    if (distance < best.distance) best = { point, along: s.from + t, distance, tangent: d };
  }
  return best;
}

export function findRail(space: Space, at: Vec, reach: number) {
  let best: { thing: Thing; rail: Rail; point: Vec; along: number; distance: number } | null = null;
  for (const thing of space.things) for (const rail of thing.rails) {
    const c = closestOnRail(rail, toLocal(thing, at));
    if (c.distance < reach && c.distance < (best?.distance ?? Infinity)) best = { thing, rail, ...c };
  }
  return best;
}

// --- bending around things ---

function updateWraps(line: Line, space: Space) {
  const mine = line.a.thing.owner;
  const farOwner = line.b.thing.owner;
  const blocks = (t: Thing) => t.owner !== mine && (t !== line.b.thing || t.mass > 150) && !(t.owner >= 0 && t.owner === farOwner);

  // Let go of bends that the line no longer presses against.
  for (let i = 0; i < line.wraps.length; i++) {
    const p = linePoints(line), w = line.wraps[i], here = p[i + 1];
    const toPrev = norm(sub(p[i], here)), toNext = norm(sub(p[i + 2], here));
    const pressing = dot(add(toPrev, toNext), rotate(w.thing.body.rotation(), w.normal));
    if (pressing > -0.004 || dist(p[i], here) < 0.02) line.wraps.splice(i--, 1);
  }
  // Add a bend where a straight piece now goes through something.
  for (let i = 0; i <= line.wraps.length && line.wraps.length < MAX_WRAPS; i++) {
    const p = linePoints(line), from = p[i], to = p[i + 1], length = dist(from, to);
    if (length < 0.12) continue;
    const dir = mul(sub(to, from), 1 / length);
    const cast = (start: Vec, d: Vec) => space.world.castRay({ origin: start, dir: d } as RAPIER.Ray, length - 0.05, false,
      undefined, undefined, undefined, undefined, (c) => blocks(space.ownerOf(c).thing));
    const hit = cast(mad(from, dir, 0.025), dir);
    if (!hit) continue;
    const entry = mad(from, dir, 0.025 + hit.timeOfImpact);
    const back = hit.collider.castRay({ origin: mad(to, dir, -0.025), dir: mul(dir, -1) } as RAPIER.Ray, length, false);
    const exit = back >= 0 ? mad(to, dir, -0.025 - back) : entry;
    if (dist(entry, exit) < 0.015) continue; // only grazing
    const s = space.surface(hit.collider, mul(add(entry, exit), 0.5), v3(0, 1, 0));
    const at = mad(s.point, s.normal, GAP);
    if (dist(at, from) < 0.05 || dist(at, to) < 0.05) continue;
    line.wraps.splice(i, 0, { thing: s.thing, collider: hit.collider, local: toLocal(s.thing, at), normal: unrotate(s.thing.body.rotation(), s.normal) });
    i++; // the new second half is looked at next tick
  }
}

// --- pulling ---

/** Where the line is `far` metres of rope away from its far end, and which way it runs from there. */
export function pointOnLine(points: Vec[], far: number): Vec {
  let left = far;
  for (let i = points.length - 1; i > 0; i--) {
    const l = dist(points[i], points[i - 1]);
    if (left <= l) return mad(points[i], norm(sub(points[i - 1], points[i])), left);
    left -= l;
  }
  return points[0];
}

export function solveLine(line: Line, space: Space, h: number, firstOfTick: boolean) {
  if (line.rail) {
    const c = closestOnRail(line.rail, toLocal(line.b.thing, toWorld(line.a.thing, line.a.local)), line.along);
    line.b.local = copy(c.point);
    line.along = c.along;
    line.length = TUNING.strapLength;
  } else if (firstOfTick) updateWraps(line, space);

  const points = linePoints(line);
  const path = pathLength(points);
  if (line.toReel > 0) {
    const slack = path < line.length;
    const by = Math.min(line.toReel, h * TUNING.reelSpeed * (slack ? 2 : clamp(1 - line.tension / TUNING.reelForce, 0, 1)));
    line.length = Math.max(0.6, line.length - by);
    line.toReel = line.length <= 0.6 ? 0 : Math.max(0, line.toReel - Math.max(by, h * 0.3));
  } else if (line.toReel < 0) {
    const by = Math.min(-line.toReel, h * TUNING.reelSpeed * 1.5);
    line.length = Math.min(TUNING.tetherMax, line.length + by);
    line.toReel = line.length >= TUNING.tetherMax ? 0 : line.toReel + by;
  }

  const stretch = path - line.length;
  line.tension = 0;
  if (stretch <= 0) return;

  // Which way each body must move for the whole line to get longer, bends included.
  const things = [line.a.thing, ...line.wraps.map((w) => w.thing), line.b.thing];
  const pulls = new Map<Thing, { linear: Vec; angular: Vec }>();
  points.forEach((p, i) => {
    let g = v3();
    if (i > 0) g = add(g, norm(sub(p, points[i - 1])));
    if (i < points.length - 1) g = add(g, norm(sub(p, points[i + 1])));
    const t = things[i], sum = pulls.get(t) ?? { linear: v3(), angular: v3() };
    pulls.set(t, { linear: add(sum.linear, g), angular: add(sum.angular, cross(sub(p, comOf(t)), g)) });
  });
  let speed = 0, give = 0;
  for (const [t, g] of pulls) {
    speed += dot(g.linear, t.body.linvel()) + dot(g.angular, t.body.angvel());
    give += dot(g.linear, g.linear) / t.mass + dot(g.angular, invInertia(t, g.angular));
  }
  if (give < 1e-9) return;
  const k = spring(TUNING.tetherStiffness, TUNING.tetherDamping, h);
  const j = (k.pull * stretch + k.drag * speed) / give;
  if (j <= 0) return;
  line.tension = j / h;
  for (const [t, g] of pulls) {
    t.body.applyImpulse(mul(g.linear, -j), true);
    t.body.applyTorqueImpulse(mul(g.angular, -j), true);
  }

  if (line.rail) { // the clip rubs a little on the rail
    const c = closestOnRail(line.rail, line.b.local, line.along);
    const along = rotate(line.b.thing.body.rotation(), c.tangent), at = points[1];
    const slide = dot(sub(velAt(line.a.thing, at), velAt(line.b.thing, at)), along);
    const soft = dot(along, add(yieldAt(line.a.thing, at, along), yieldAt(line.b.thing, at, along)));
    const rub = mul(along, (-slide * (1 - Math.exp(-TUNING.strapDrag * h))) / soft);
    line.a.thing.body.applyImpulseAtPoint(rub, at, true);
    line.b.thing.body.applyImpulseAtPoint(mul(rub, -1), at, true);
  }
}
