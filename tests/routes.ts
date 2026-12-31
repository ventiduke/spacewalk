// Climbs along set routes the way a person does: look where you want to go, hold W, and swap hands.
import { CAMERA } from "../src/sim/astronaut";
import { createYard } from "../src/sim/level";
import { add, dist, mad, norm, rotate, sub, v3, type Vec } from "../src/sim/math";
import type { Sim } from "../src/sim/sim";
import { posOf, toLocal, toWorld, type Thing } from "../src/sim/space";
import { press } from "./helpers";

export interface Route { name: string; on: string; from: Vec; off: Vec; to: Vec }
/** `from` and `to` are on the surface, seen by the thing, and `off` is away from it. */
const r = (name: string, on: string, from: Vec, off: Vec, to: Vec): Route => ({ name, on, from, off, to });
const [Y, Z] = [v3(0, 1, 0), v3(0, 0, 1)], neg = (v: Vec) => v3(-v.x, -v.y, -v.z);
export const ROUTES: Route[] = [
  r("A top, to the module", "Truss A", v3(3, 1, 0), Y, v3(-7, 1, 0)), r("A top, to the thruster", "Truss A", v3(-6, 1, 0), Y, v3(7, 1, 0)),
  r("A front, right", "Truss A", v3(-6, 0, 0.9), Z, v3(7, 0, 0.9)), r("A front, left", "Truss A", v3(6, 0, 0.9), Z, v3(-7, 0, 0.9)),
  r("A back, right", "Truss A", v3(-6, 0, -0.9), neg(Z), v3(7, 0, -0.9)), r("A back, left", "Truss A", v3(6, 0, -0.9), neg(Z), v3(-7, 0, -0.9)),
  r("A below, right", "Truss A", v3(-6, -0.9, 0), neg(Y), v3(7, -0.9, 0)), r("A below, left", "Truss A", v3(6, -0.9, 0), neg(Y), v3(-7, -0.9, 0)),
  r("A over the edge, down the front", "Truss A", v3(-4, 1, 0.4), Y, v3(-4, -0.7, 0.9)), r("A up the front, onto the top", "Truss A", v3(-4, -0.6, 0.9), Z, v3(-4, 1, 0.1)),
  r("A up the back, onto the top", "Truss A", v3(4.6, -0.6, -0.9), neg(Z), v3(4.6, 1, 0.1)), r("A from below to the front", "Truss A", v3(3, -0.9, -0.3), neg(Y), v3(3, 0.6, 1)),
  r("module, up to its rail", "Truss A", v3(-7.4, 1, 0), Y, v3(-12, 2.4, 0)),
  r("B front, up", "Truss B", v3(-5.5, 0, 0.8), Z, v3(6, 0, 0.8)), r("B front, down", "Truss B", v3(5.5, 0, 0.8), Z, v3(-6, 0, 0.8)),
  r("B back, up", "Truss B", v3(-5.5, 0, -0.8), neg(Z), v3(6, 0, -0.8)), r("B back, down", "Truss B", v3(5.5, 0, -0.8), neg(Z), v3(-6, 0, -0.8)),
  r("B side, up", "Truss B", v3(-5.5, 0.8, 0), Y, v3(3.5, 0.8, 0)), r("B round to the back", "Truss B", v3(-1, 0.8, 0.3), Y, v3(-1, 0.1, -0.9)),
  r("station truss, along", "Station", v3(-3, 1.2, 0.7), norm(v3(0, 1, 1)), v3(5, 1.2, 0.7)), r("station open truss", "Station", v3(6.2, 0.4, 0.8), Z, v3(9.5, 0.4, 0.8)),
];

export interface Climb { name: string; done: boolean; seconds: number; far: number; metres: number; stuck: number; grabs: number; where: string; slow: number }
export function climb(route: Route, beat = 34, most = 22, watch?: (sim: Sim, t: number, on: Thing) => void): Climb {
  const sim = createYard(1), a = sim.astronauts[0], on = sim.things.find((t) => t.name === route.on)!;
  const goal = () => toWorld(on, route.to), metres = dist(route.from, route.to);
  a.thing.body.setTranslation(toWorld(on, mad(route.from, route.off, 0.6)), true); a.thing.body.setLinvel(v3(), true); a.thing.body.setAngvel(v3(), true);
  sim.space.world.propagateModifiedBodyPositionsToColliders();
  let best = Infinity, since = 0, stuck = 0, grabs = 0, t = 0, where = "", slow = 0;
  /** Towards the goal along the surface, and a little down at it. */
  const step = (grip: [boolean, boolean], moveZ: number) => {
    const p = posOf(a.thing), from = add(p, rotate(a.view, v3(CAMERA.side, CAMERA.up, 0))), to = sub(mad(goal(), norm(sub(goal(), p)), dist(goal(), p) > 2.5 ? 1.5 : 0), from);
    // Turn the way a person does: around, then up or down. Close to straight down, stop turning around.
    const f = rotate(a.view, v3(0, 0, -1)), flat = Math.hypot(to.x, to.z), nose = Math.atan2(-f.x, -f.z);
    const way = sub(goal(), p), yaw = Math.hypot(way.x, way.z) > 0.7 ? Math.atan2(-way.x, -way.z) - nose : 0, pitch = Math.atan2(to.y, flat) - Math.asin(Math.max(-1, Math.min(1, f.y)));
    sim.step([press({ grip, moveZ, lookX: -Math.atan2(Math.sin(yaw), Math.cos(yaw)) * 0.12, lookY: -pitch * 0.12 })]);
    grabs += sim.events.filter((e) => e.type === "catch" && e.who === 0).length;
  };
  for (let i = 0; i < 60; i++) step([true, true], 0);
  for (; t < most * 60; t++) {
    const left = Math.floor(t / beat) % 2 === 0;
    step([left, !left], 1);
    watch?.(sim, t, on);
    const far = dist(posOf(a.thing), goal());
    if (far < 1.3) break;
    const v = a.thing.body.linvel(); if (Math.hypot(v.x, v.y, v.z) < 0.5) slow++;
    if (far < best - 0.25) { best = far; since = t; }
    if (t - since > stuck) { stuck = t - since; const q = toLocal(on, posOf(a.thing)); where = `${q.x.toFixed(1)}, ${q.y.toFixed(1)}, ${q.z.toFixed(1)}`; }
  }
  const far = dist(posOf(a.thing), goal());
  sim.free();
  return { name: route.name, done: far < 1.3, seconds: t / 60, far, metres, stuck: stuck / 60, grabs, where, slow: slow / Math.max(1, t) };
}
export const table = (rows: Climb[]) => rows.map((c) => `| ${c.done ? "ok  " : "FAIL"} ${c.name.padEnd(34)} ${c.metres.toFixed(1).padStart(4)} m in ${c.seconds.toFixed(1).padStart(4)} s = ${((c.metres - Math.max(0, c.far - 1.3)) / c.seconds).toFixed(2)} m/s, longest halt ${c.stuck.toFixed(1)} s at ${c.where}, ${c.grabs} grabs, slow ${(c.slow * 100).toFixed(0)}%`).join("\n");
