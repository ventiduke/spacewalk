// What an astronaut is: shared by the hands, legs, gun and body code.
import { add, dot, len, mad, mul, norm, rotate, sub, v3, type Quat, type Vec } from "./math";
import type { Line } from "./lines";
import type { Bolt } from "./bolts";
import type { Climb } from "./climb";
import type { Load } from "./load";
import type { RobotArm } from "./robot";
import { posOf, toWorld, type Hit, type Part, type Space, type Thing } from "./space";

/** What a person, a bot or another computer tells an astronaut to do for one tick. */
export interface Input {
  lookX: number; // radians to turn the view this tick: + is right
  lookY: number; // + is down
  moveX: number; // -1 to 1: + is right
  moveZ: number; // + is forward
  roll: number; // + is clockwise
  grip: [boolean, boolean]; // left and right hand held closed. With the gun out, the right one is the trigger
  kick: boolean; // held to get the feet onto something and crouch, let go to push off
  tether: boolean; // clip on by hand, or drop the line
  strap: boolean;
  gun: boolean; // take out or put away the grapple gun
  reel: number; // metres to wind in (+) or let out (-)
  jet: boolean; // held: a burst the way the keys point, or with no keys, steady yourself
  boots: boolean; // grav boots on or off
  wrench: boolean; // take out or put away
  drop: boolean; // let go of what is clipped to my back, or with "forward", throw it
  arm: boolean; // take or leave the robot arm's remote control
}
export const idle = (): Input => ({ lookX: 0, lookY: 0, moveX: 0, moveZ: 0, roll: 0, grip: [false, false], kick: false, tether: false, strap: false, gun: false, reel: 0, jet: false, boots: false, wrench: false, drop: false, arm: false });

export interface Hand {
  side: -1 | 1;
  state: "free" | "reaching" | "gripped";
  thing: Thing | null;
  local: Vec; // the grip point, on the thing
  carry: boolean; // a light thing held in the hand, not something to hang on to
  rope: { line: Line; far: number; arm: number; pull: Line } | null; // holding my own tether: how much rope is beyond the hand, how far the arm is stretched, and the pull itself
  offset: Vec; // carrying: where the hand should be from the shoulder, as I see it
  turn: Quat; // carrying: how the thing is turned, as I see it
  goal: { thing: Thing; local: Vec } | null; // what an open hand is on its way to
  rel: Vec; // where the hand is, from the middle of my body
  relPrev: Vec; // the same one tick ago, for smooth drawing
  needsRelease: boolean; // open the hand before it can grip again
  stun: number;
  linger: number; // seconds this hand still holds after I let go, because the other one has not got hold yet
  told: boolean; // already said that there is nothing to hold here
  slip: number; // 0 to 1: how far the fingers have slipped while the station is being shoved
  loose: number; // 1: just caught something fast, the arm is limp and you swing. Goes back to 0
  force: Vec; // for the debug view, newtons on the astronaut
  stretch: number;
}

export interface Joint { torso: Thing; limb: Thing; rest: Quat }
/** The feet are on something: where, and which way is straight off it. Both seen by that thing. */
export interface Footing { thing: Thing; local: Vec; normal: Vec; tube: boolean } // a boot hooks around a tube, and can push off it any way that is clear
/** A boot on something. `normal` is away from it, both as that thing sees it. */
export interface Foot { thing: Thing; local: Vec; normal: Vec }
export interface Boots {
  on: boolean;
  feet: [Foot | null, Foot | null];
  step: { foot: number; t: number; from: Foot; to: Foot } | null; // the foot in the air
  up: Vec; // away from what I stand on, smoothed
  pull: Hit | null; // what the magnets reach for
  rest: number; // seconds until they pull again
  stuck: boolean;
}
export interface Jet {
  fuel: number; // 0 to 1
  mode: "off" | "burst" | "steady";
  burst: number; // how long this one has lasted
  dir: Vec;
  push: Vec; // newtons on me now, for drawing the gas
  gone: Vec; // all the momentum the gas has carried off
  filling: boolean;
}
export interface Hook { pos: Vec; prev: Vec; vel: Vec; returning: boolean }

export interface Astronaut {
  index: number;
  thing: Thing;
  limp: boolean;
  joints: Joint[];
  hands: [Hand, Hand];
  first: boolean; // first person: the view is in the helmet. Otherwise a steady camera follows
  view: Quat; // where the camera looks, in the world
  viewPrev: Quat; // the same one tick ago, with this tick's mouse movement already in it, for smooth drawing
  aim: { point: Vec; hit: Hit | null }; // what the crosshair is on
  pose: Quat; // how the body wants to be turned
  off: Vec | null; // away from the nearest surface, smoothed
  intent: Vec; // where the keys want me to go, in the world
  charge: number; // 0 to 1
  footing: Footing | null;
  launch: Vec | null; // where the body lines itself up to be pushed
  shove: { speed: number; time: number } | null; // the legs are pushing right now
  tuck: { kind: Thing["kind"]; time: number } | null; // just kicked off: slips past what was kicked
  gun: { out: boolean; hook: Hook | null; charges: number };
  jet: Jet;
  boots: Boots;
  wrench: { out: boolean; bolt: Bolt | null; drive: number; slipped: boolean }; // drive: 1 tightens, -1 loosens
  arm: RobotArm | null; // the one I am driving
  latch: [boolean, boolean]; // hands that stay closed while I drive it
  climb: Climb; // what the legs do while I climb
  load: Load | null; // clipped to my back
  tether: Line | null;
  strap: Line | null;
  was: { tether: boolean; strap: boolean; kick: boolean; gun: boolean; trigger: boolean; jet: boolean; boots: boolean; wrench: boolean; arm: boolean; claw: boolean; drop: boolean };
}

export type SimEvent = {
  type: "catch" | "tear" | "kick" | "clip" | "unclip" | "miss" | "bonk" | "throw" | "fire" | "hook" | "jet" | "step" | "bolt" | "alarm" | "shove" | "job"; who: number; // -1: nobody, the station itself
  at: Vec; strength: number; note?: string;
};

export const EYE = v3(0, 0.6, -0.06);
export const HARNESS = v3(0, -0.05, -0.16);
export const HIP = v3(0, -0.28, 0);
export const shoulder = (side: number) => v3(side * 0.24, 0.36, 0);
export const RADIUS = 0.31;
/** The part of me that bumps into things: head to hips. The middle of my mass is at the waist, below its middle. */
export const TORSO = { height: 0.72, up: 0.17 };
export const BODY_MASS = 120;
export const FORWARD = v3(0, 0, -1);
export const UP = v3(0, 1, 0);
export const CARRY_LIMIT = 60; // kg: lighter things are carried, heavier ones are hung on to

/** Loose things are small enough to take hold of anywhere, and so is a person. A cover that is screwed on counts as wall. */
const small = (t: Thing) => t.owner >= 0 || (t.mass < CARRY_LIMIT && !t.boltedTo);
/** Anything that looks like a bar on a playground is one: rails, rungs, tubes and braces. */
export const isBar = (t: Thing, p: Part): boolean => !p.ghost && !t.boltedTo && t.mass >= CARRY_LIMIT && t.owner < 0 && (!!p.handhold || !!p.bar || ((p.shape === "capsule" || p.shape === "cylinder") && p.size.x <= 0.08 && p.size.y > 0.3));
/** A hand needs something to close around. Walls, boxes and hulls are too smooth. */
export const graspable = (t: Thing, p: Part): boolean => !p.ghost && (!!p.handhold || small(t) || isBar(t, p));
/** Tethers and the hook hold on to yellow, and to anything small. */
export const takesLine = (t: Thing, p: Part): boolean => !p.ghost && (!!p.clip || small(t));

export const lookDir = (a: Astronaut): Vec => rotate(a.view, FORWARD);
export const eyeOf = (a: Astronaut): Vec => toWorld(a.thing, EYE);
export const handAt = (a: Astronaut, h: Hand): Vec => add(posOf(a.thing), h.rel);

const holds = (h: Hand) => h.state === "gripped" && !h.carry && !h.rope;
export const hanging = (a: Astronaut): Hand | null => {
  const [l, r] = a.hands;
  if (holds(l) && holds(r)) return l.thing!.mass >= r.thing!.mass ? l : r;
  return holds(l) ? l : holds(r) ? r : null;
};
export const isHanging = holds;

/** The camera behind the shoulder. Big solid things push it closer; it sees past thin and small ones. */
export const CAMERA = { side: 0.6, up: 0.75, back: 3.3 };
const big = (t: Thing, p: Part) => t.owner < 0 && !p.ghost && Math.max(p.size.x, p.size.z) * (p.shape === "box" ? 1 : 2) > 1.4;
/** The point it turns around, beside my head. Closer to me when a wall is in the way. */
export function cameraPivot(space: Space, body: Vec, view: Quat): Vec {
  const head = add(body, rotate(view, v3(0, 0.45, 0))), at = add(body, rotate(view, v3(CAMERA.side, CAMERA.up, 0))), out = sub(at, head), far = len(out);
  const hit = space.sweep(head, mul(out, 1 / far), 0.2, far, big);
  return hit ? mad(head, out, Math.max(0, dot(sub(hit.point, head), out) / far - 0.22) / far) : at;
}
export function cameraPull(space: Space, body: Vec, view: Quat): number {
  const pivot = cameraPivot(space, body, view), back = rotate(view, v3(0, 0, 1));
  const hit = space.sweep(pivot, back, 0.2, CAMERA.back, big);
  return hit ? Math.max(0.5, dot(sub(hit.point, pivot), back) - 0.15) : CAMERA.back;
}

/** Follows the crosshair from the camera to the first thing beyond my own body. */
export function findAim(a: Astronaut, space: Space): { point: Vec; hit: Hit | null } {
  const dir = lookDir(a), body = posOf(a.thing);
  const from = a.first ? eyeOf(a) : mad(cameraPivot(space, body, a.view), dir, 0.1);
  const hit = space.sweep(from, dir, 0.05, 45, (t) => t.owner !== a.index && !a.hands.some((h) => h.carry && h.thing === t)); // past what I carry
  return { hit, point: hit ? hit.point : mad(from, dir, 45) };
}

/** The bones of a direction: drops the part of `v` along the unit vector `n`. */
export const flatten = (v: Vec, n: Vec): Vec => mad(v, n, -dot(v, n));
export const unit = (v: Vec, fallback: Vec): Vec => (len(v) > 1e-4 ? norm(v) : fallback);
export const scaleTo = (v: Vec, size: number): Vec => mul(norm(v, v3()), size);
