// Panels held by four bolts, and the wrench that turns them. The wrench turns the bolt and you, whichever gives way first.
import { lookDir, shoulder, type Astronaut, type Input, type SimEvent } from "./crew";
import { add, clamp, cross, dist, dot, len, limit, mad, mul, norm, qconj, qmul, rotate, solve3, sub, toRotVec, v3, type Quat, type Vec } from "./math";
import { invInertia, part, posOf, pushPair, RAPIER, rotOf, spring, toWorld, twistPair, velAt, yieldAt, type Space, type Thing } from "./space";
import { TUNING } from "./tuning";

export const TURNS = 16; // radians from loose to tight
export interface Bolt { panel: Panel; local: Vec; angle: number }
export interface Panel { thing: Thing; host: Thing; at: Vec; rot: Quat; bolts: Bolt[]; joint: RAPIER.ImpulseJoint | null; seated: boolean; caught: boolean; snaps: boolean } // snaps: it clicks in by itself, before any bolt is turned. caught: a frame is drawing it in, with force

/** A cover plate on `host`. Its +Y side faces out. */
export function addPanel(space: Space, host: Thing, at: Vec, rot: Quat, w: number, d: number): Panel {
  const thing = space.add({
    name: "Cover panel", mass: 25, pos: toWorld(host, at), rot: qmul(rotOf(host), rot), vel: { ...host.body.linvel() },
    parts: [
      part("box", v3(w, 0.03, d), v3(), "panel"),
      part("capsule", v3(0.022, 0.26), v3(0, 0.085, 0), "ladder", { handhold: true, rot: { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 } }),
      ...[-0.13, 0.13].map((x) => part("cylinder", v3(0.016, 0.08), v3(x, 0.045, 0), "strut")),
    ],
  });
  const panel = addSeat(space, thing, host, at, rot, w, d);
  for (const b of panel.bolts) b.angle = TURNS;
  fasten(space, panel);
  return panel;
}
/** A place on `host` where `thing` can be bolted down at its four corners. It starts empty. */
export function addSeat(space: Space, thing: Thing, host: Thing, at: Vec, rot: Quat, w: number, d: number): Panel {
  const panel: Panel = { thing, host, at, rot, bolts: [], joint: null, seated: false, caught: false, snaps: false };
  for (const x of [-1, 1]) for (const z of [-1, 1]) panel.bolts.push({ panel, local: v3(x * (w / 2 - 0.07), 0.02, z * (d / 2 - 0.07)), angle: 0 });
  space.panels.push(panel);
  return panel;
}
export function fasten(space: Space, p: Panel) {
  p.joint = space.world.createImpulseJoint(RAPIER.JointData.fixed(p.at, p.rot, v3(), { x: 0, y: 0, z: 0, w: 1 }), p.host.body, p.thing.body, true);
  p.joint.setContactsEnabled(false);
  p.thing.boltedTo = p.host;
}
function unfasten(space: Space, p: Panel) {
  if (p.joint) space.world.removeImpulseJoint(p.joint, true);
  p.joint = null;
  p.thing.boltedTo = null;
}
const HALF_TURN: Quat = { x: 0, y: 1, z: 0, w: 0 };
/** Draws a loose cover or unit into its place, whichever way it is turned. It fits both ways round, and catches on nothing. */
export function drawIn(space: Space, p: Panel) {
  const angle = (q: Quat) => len(toRotVec(qmul(qmul(rotOf(p.host), q), qconj(rotOf(p.thing))))), other = qmul(p.rot, HALF_TURN);
  if (angle(other) < angle(p.rot)) p.rot = other;
  p.caught = true;
  space.soften(p.thing);
}
function endDraw(space: Space, p: Panel) { p.caught = false; space.harden(p.thing); }

/** Too much force: all bolts go at once. */
export function rip(space: Space, p: Panel) { unfasten(space, p); p.seated = false; for (const b of p.bolts) b.angle = 0; }

/** A loose cover close to its place settles into it, softly enough to pull it off again. */
export function pushPanels(space: Space, h: number) {
  for (const p of space.panels) {
    if (p.joint) { p.seated = true; continue; }
    const to = toWorld(p.host, p.at), at = posOf(p.thing), off = sub(to, at), turn = toRotVec(qmul(qmul(rotOf(p.host), p.rot), qconj(rotOf(p.thing))));
    p.seated = len(off) < 0.05 && len(turn) < 0.12;
    if (p.caught && (len(off) > 3.5 || (len(off) < 0.03 && len(turn) < 0.05))) { endDraw(space, p); if (p.snaps && len(off) < 0.03) fasten(space, p); continue; }
    if (!p.caught && (len(off) > 0.16 || len(turn) > 0.5)) continue;
    const [most, twist] = p.caught ? [400, 60] : [30, 8];
    const k = spring(6, 1, h), v = sub(p.thing.body.linvel(), velAt(p.host, at));
    pushPair(p.thing, p.host, limit(solve3((x) => add(yieldAt(p.thing, at, x), yieldAt(p.host, at, x)), sub(mul(off, k.pull), mul(v, k.drag))), most * h), at);
    twistPair(p.thing, p.host, limit(solve3((x) => add(invInertia(p.thing, x), invInertia(p.host, x)), sub(mul(turn, k.pull), mul(sub(p.thing.body.angvel(), p.host.body.angvel()), k.drag))), twist * h));
  }
}

export const boltAt = (b: Bolt): Vec => toWorld(b.panel.thing, b.local);
export const boltAxis = (b: Bolt): Vec => rotate(rotOf(b.panel.thing), v3(0, 1, 0));
const REACH = 0.4; // the wrench makes the arm longer

export function findBolt(a: Astronaut, space: Space): Bolt | null {
  const s = toWorld(a.thing, shoulder(1)), eye = a.aim.point, from = mad(eye, lookDir(a), -dist(eye, s));
  let best: Bolt | null = null, score = Infinity;
  for (const p of space.panels) if (p.thing.owner < 0) for (const b of p.bolts) {
    const at = boltAt(b);
    if (dist(at, s) > TUNING.armReach + REACH) continue;
    const to = sub(at, from), off = len(sub(to, mul(lookDir(a), dot(to, lookDir(a))))) + (p.snaps && b.angle >= TURNS ? 5 : 0); // how far from the crosshair. On the job, tight bolts are done
    if (off < score) { score = off; best = b; }
  }
  return best;
}

export function useWrench(a: Astronaut, input: Input, space: Space, events: SimEvent[]) {
  const w = a.wrench, who = a.index;
  if (input.wrench && !a.was.wrench) { w.out = !w.out; w.bolt = null; if (w.out) { a.gun.out = false; a.gun.hook = null; } }
  a.was.wrench = input.wrench;
  if (a.gun.out) w.out = false;
  w.drive = 0;
  if (!w.out || !input.grip[1]) { w.bolt = null; w.slipped = false; return; }
  if (!w.bolt && !w.slipped) {
    w.bolt = findBolt(a, space);
    if (!w.bolt) { w.slipped = true; events.push({ type: "miss", who, at: posOf(a.thing), strength: 0, note: "No bolt in reach" }); return; }
  }
  if (!w.bolt) return;
  const bolt = w.bolt, spin = len(sub(a.thing.body.angvel(), bolt.panel.host.body.angvel()));
  if (dist(boltAt(bolt), toWorld(a.thing, shoulder(1))) > TUNING.armReach + REACH + 0.35 || spin > 4) {
    w.bolt = null; w.slipped = true;
    events.push({ type: "miss", who, at: boltAt(bolt), strength: 0.3, note: spin > 3 ? "It turned you instead. Hold on with the other hand" : "The wrench slipped off" });
    return;
  }
  w.drive = clamp(input.moveX, -1, 1);
}

export function pushWrench(a: Astronaut, space: Space, h: number, events: SimEvent[]) {
  const w = a.wrench, bolt = w.bolt;
  if (!bolt) return;
  const me = a.thing, p = bolt.panel, host = p.joint ? p.host : p.thing, at = boltAt(bolt);
  // The arm holds the wrench on the bolt.
  const s = toWorld(me, shoulder(1)), out = sub(at, s), far = len(out), room = TUNING.armReach + REACH * 0.6;
  if (far > room) {
    const n = mul(out, 1 / far), k = spring(8, 1, h), apart = dot(sub(velAt(host, at), velAt(me, at)), n);
    pushPair(me, host, mul(n, clamp((k.pull * (far - room) + k.drag * apart) / dot(n, add(yieldAt(me, at, n), yieldAt(host, at, n))), 0, 260 * h)), at);
  }
  if (Math.abs(w.drive) < 0.1 || (!p.seated && w.drive > 0)) return;
  const tighten = w.drive > 0, pace = TUNING.wrenchSpeed * Math.abs(w.drive), u = mul(boltAxis(bolt), tighten ? -1 : 1);
  const mine = dot(sub(me.body.angvel(), host.body.angvel()), u), rate = Math.max(0, pace + mine); // how fast the bolt goes round
  const stuck = tighten && bolt.angle >= TURNS, free = !tighten && bolt.angle <= 0;
  const drag = stuck ? TUNING.wrenchTorque : free ? 0 : Math.min(TUNING.wrenchTorque, 12 + 40 * (bolt.angle / TURNS));
  const j = Math.min(drag * h, rate / dot(u, add(invInertia(me, u), invInertia(host, u))));
  twistPair(host, me, mul(u, j));
  if (stuck || free) return;
  const before = bolt.angle;
  bolt.angle = clamp(bolt.angle + (tighten ? 1 : -1) * rate * h, 0, TURNS);
  const say = (note: string) => events.push({ type: "bolt", who: a.index, at, strength: 0.5, note });
  if (bolt.angle === TURNS && before < TURNS && p.snaps && p.bolts.some((b) => b.angle < TURNS)) w.bolt = null; // on to the next one
  if (bolt.angle === TURNS && before < TURNS) say(p.bolts.every((b) => b.angle >= TURNS) ? "All bolts tight" : "Tight");
  if (bolt.angle === 0 && before > 0) {
    if (p.bolts.some((b) => b.angle > 0)) return say("Bolt loose");
    if (p.joint) {
      unfasten(space, p);
      const pop = mul(boltAxis(bolt), p.thing.mass * 0.25); // it springs open a little
      pushPair(p.thing, p.host, pop, posOf(p.thing));
    }
    say("It is free");
  }
  if (tighten && !p.joint && bolt.angle > TURNS * 0.15) fasten(space, p);
}

/** Where the hand is on the handle: it swings back and forth, like a ratchet. */
export function wrenchHand(b: Bolt, a: Astronaut): { grip: Vec; along: Vec; axis: Vec } {
  const axis = boltAxis(b), t = b.angle % 1.2, swing = t < 0.9 ? t / 0.9 : (1.2 - t) / 0.3;
  const toMe = sub(toWorld(a.thing, shoulder(1)), boltAt(b)), flat = norm(mad(toMe, axis, -dot(toMe, axis)), norm(cross(axis, v3(1, 0.3, 0))));
  const along = norm(add(flat, mul(cross(axis, flat), (swing - 0.5) * -0.9)));
  return { grip: add(mad(boltAt(b), along, 0.36), mul(axis, 0.05)), along, axis };
}
