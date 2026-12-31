// Clipping on by hand: the tether to something yellow or something small, the strap to a rail.
import { HARNESS, lookDir, takesLine, unit, type Astronaut, type Input, type SimEvent } from "./crew";
import { findRail } from "./lines";
import { clamp, dist, mad, sub, type Vec } from "./math";
import { toLocal, toWorld, type Part, type Space, type Thing } from "./space";
import { TUNING } from "./tuning";

export function useClips(a: Astronaut, input: Input, space: Space, events: SimEvent[]) {
  const at = toWorld(a.thing, HARNESS), who = a.index;
  if (input.tether && !a.was.tether) {
    if (a.tether) { a.tether = null; events.push({ type: "unclip", who, at, strength: 0.3 }); }
    else {
      const other = (t: Thing, p: Part) => t.owner !== a.index && takesLine(t, p), dir = unit(sub(a.aim.point, at), lookDir(a));
      const hit = space.sweep(at, dir, 0.12, TUNING.tetherRange, other) ?? space.sweep(at, dir, 0.45, TUNING.tetherRange, other) ?? space.nearest(at, TUNING.tetherRange * 0.75, other);
      if (hit) {
        attachTether(a, hit.thing, mad(hit.point, hit.normal, 0.03), space);
        events.push({ type: "clip", who, at: hit.point, strength: 0.5 });
      } else events.push({ type: "miss", who, at, strength: 0, note: "Nothing yellow in reach to clip to" });
    }
  }
  if (a.tether && input.reel) {
    const t = a.tether;
    if (Math.sign(input.reel) !== Math.sign(t.toReel)) t.toReel = 0;
    t.toReel = clamp(t.toReel + input.reel, -12, 12);
  }
  if (input.strap && !a.was.strap) {
    if (a.strap) { a.strap = null; events.push({ type: "unclip", who, at, strength: 0.3 }); }
    else {
      const r = findRail(space, at, TUNING.strapRange);
      if (r) {
        a.strap = {
          kind: "strap", a: { thing: a.thing, local: HARNESS }, b: { thing: r.thing, local: r.point }, wraps: [],
          length: TUNING.strapLength, rail: r.rail, along: r.along, toReel: 0, tension: 0,
        };
        events.push({ type: "clip", who, at: toWorld(r.thing, r.point), strength: 0.5 });
      } else events.push({ type: "miss", who, at, strength: 0, note: "No yellow rail in reach" });
    }
  }
  a.was.tether = input.tether;
  a.was.strap = input.strap;
}

export function attachTether(a: Astronaut, thing: Thing, at: Vec, space: Space, length?: number) {
  let b = { thing, local: toLocal(thing, at) };
  if (thing.kind === "limb") b = { thing: space.things.find((t) => t.kind === "astronaut" && t.owner === thing.owner)!, local: HARNESS };
  const from = toWorld(a.thing, HARNESS), to = toWorld(b.thing, b.local);
  a.tether = {
    kind: "tether", a: { thing: a.thing, local: HARNESS }, b, wraps: [], length: length ?? dist(from, to) + 0.25,
    rail: null, along: 0, toReel: 0, tension: 0,
  };
}
