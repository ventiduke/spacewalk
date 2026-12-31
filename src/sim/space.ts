// The physics world: things made of simple parts, and the helpers that push them in equal and opposite pairs.
import RAPIER from "@dimforge/rapier3d-compat";
import { add, copy, cross, len, mad, mul, qconj, qmul, quat, rotate, sub, unrotate, v3, type Quat, type Vec } from "./math";

import type { Panel } from "./bolts";
import type { RobotArm } from "./robot";

export { RAPIER };
export const initPhysics = () => RAPIER.init();

/** A simple shape. The simulation collides with it and the drawing code draws it. */
export interface Part {
  shape: "box" | "cylinder" | "capsule" | "sphere" | "frustum" | "torus";
  size: Vec; // box: full size. Others: x = radius, y = full length (capsules without their round ends),
  // z = the frustum's radius at its +Y end. A torus lies around Y, with y = the radius of its tube, and is only drawn
  pos: Vec;
  rot: Quat;
  look: string; // the material the drawing code should use
  handhold?: boolean; // rails and rungs, yellow or orange: hands find these more easily
  bar?: boolean; // a tube of a truss: thin enough for a hand to close around, but found after the rails
  clip?: boolean; // painted yellow: tethers and the grapple hook hold here
  ghost?: boolean; // drawn, but nothing collides with it
  steel?: boolean; // flat metal that magnetic boots hold on to
  unseen?: boolean; // solid, but not drawn: something finer is drawn in its place
}
export const part = (shape: Part["shape"], size: Vec, pos: Vec, look: string, extra: Partial<Part> = {}): Part =>
  ({ shape, size, pos, rot: quat(), look, ...extra });

export interface Rail { points: Vec[]; closed: boolean }

export interface Thing {
  id: number;
  name: string;
  kind: "station" | "loose" | "astronaut" | "limb";
  body: RAPIER.RigidBody;
  mass: number;
  parts: Part[];
  rails: Rail[];
  owner: number; // astronaut index, or -1
  boltedTo: Thing | null;
  home: { pos: Vec; rot: Quat } | null; // the station tries to stay here
  invI: Vec;
  frame: Quat;
  prev: { pos: Vec; rot: Quat }; // the pose one tick ago, for smooth drawing
}

export interface ThingSpec {
  name: string; kind?: Thing["kind"]; mass: number; parts: Part[]; pos?: Vec; rot?: Quat; vel?: Vec; spin?: Vec;
  rails?: Rail[]; owner?: number; keepStation?: boolean; bounce?: number; groups?: number;
  inertia?: Vec; // for one solid part only: how hard it is to turn, about the thing's own middle
}

/** Lets an astronaut ignore the station, or loose things, for a moment. */
export const KIND_BIT = { station: 0x4000, loose: 0x2000, astronaut: 0, limb: 0 };

export const LOOSE_GROUPS = (KIND_BIT.loose << 16) | 0xffff;
const setGroups = (t: Thing, groups: number) => { for (let i = 0; i < t.body.numColliders(); i++) t.body.collider(i).setCollisionGroups(groups); };

const volume = (p: Part) => p.shape === "box" ? p.size.x * p.size.y * p.size.z
  : p.shape === "sphere" ? 4.19 * p.size.x ** 3
  : p.shape === "frustum" ? (Math.PI / 3) * p.size.y * (p.size.x ** 2 + p.size.x * p.size.z + p.size.z ** 2)
  : Math.PI * p.size.x ** 2 * (p.size.y + (p.shape === "capsule" ? 1.33 * p.size.x : 0));

export class Space {
  world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  things: Thing[] = [];
  panels: Panel[] = [];
  arms: RobotArm[] = [];
  /** How hard the whole station is being shoved right now (m/s²), by its faulty thruster. */
  shove: Vec = v3();
  supplies: { thing: Thing; local: Vec }[] = []; // where a jet pack fills up
  /** Things that touch nothing for now, because they would be stuck inside something. */
  private soft = new Set<Thing>();
  private owners = new Map<number, { thing: Thing; part: Part }>();

  constructor() { this.world.numSolverIterations = 8; }
  free() { this.world.free(); }

  add(spec: ThingSpec): Thing {
    const pos = spec.pos ?? v3(), rot = spec.rot ?? quat(), vel = spec.vel ?? v3();
    const desc = RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z).setRotation(rot)
      .setLinvel(vel.x, vel.y, vel.z).setAngvel(spec.spin ?? v3()).setCanSleep(false).setCcdEnabled(spec.kind !== "station");
    const body = this.world.createRigidBody(desc);
    const solid = spec.parts.filter((p) => !p.ghost);
    const total = solid.reduce((sum, p) => sum + volume(p), 0);
    const thing: Thing = {
      id: this.things.length, name: spec.name, kind: spec.kind ?? "loose", body, mass: spec.mass, parts: spec.parts,
      rails: spec.rails ?? [], owner: spec.owner ?? -1, boltedTo: null, home: spec.keepStation ? { pos: copy(pos), rot } : null,
      invI: v3(), frame: quat(), prev: { pos: copy(pos), rot },
    };
    for (const p of solid) {
      const { x, y, z } = p.size;
      const shape = p.shape === "box" ? RAPIER.ColliderDesc.cuboid(x / 2, y / 2, z / 2)
        : p.shape === "sphere" ? RAPIER.ColliderDesc.ball(x)
        : p.shape === "capsule" ? RAPIER.ColliderDesc.capsule(y / 2, x)
        : p.shape === "frustum" ? RAPIER.ColliderDesc.convexHull(Float32Array.from({ length: 96 }, (_, i) => { const k = Math.floor(i / 3), a = (k % 16) / 8 * Math.PI, r = k < 16 ? x : z; return [Math.cos(a) * r, k < 16 ? -y / 2 : y / 2, Math.sin(a) * r][i % 3]; }))!
        : RAPIER.ColliderDesc.cylinder(y / 2, x);
      shape.setTranslation(p.pos.x, p.pos.y, p.pos.z).setRotation(p.rot).setMass(spec.mass * volume(p) / total)
        .setFriction(spec.kind === "astronaut" ? 0.15 : 0.5).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min).setRestitution(spec.bounce ?? 0.25);
      if (spec.inertia) shape.setMassProperties(spec.mass, mul(p.pos, -1), spec.inertia, quat());
      shape.setCollisionGroups(spec.groups ?? ((KIND_BIT[thing.kind] << 16) | 0xffff));
      this.owners.set(this.world.createCollider(shape, body).handle, { thing, part: p });
    }
    body.recomputeMassPropertiesFromColliders();
    const i = body.invPrincipalInertia(), f = body.principalInertiaLocalFrame();
    thing.invI = v3(i.x, i.y, i.z);
    thing.frame = quat(f.x, f.y, f.z, f.w);
    this.things.push(thing);
    return thing;
  }

  ownerOf(collider: RAPIER.Collider) { return this.owners.get(collider.handle)!; }

  /** What a thrown ball of this radius touches first. Returns the nearest point on that surface. */
  sweep(from: Vec, dir: Vec, radius: number, reach: number, accept: (t: Thing, p: Part) => boolean): Hit | null {
    const hit = this.world.castShape(from, quat(), dir, new RAPIER.Ball(radius), 0, reach, true, undefined, undefined, undefined, undefined,
      (c) => { const o = this.ownerOf(c); return accept(o.thing, o.part); });
    if (!hit) return null;
    return this.surface(hit.collider, mad(from, dir, hit.time_of_impact), mul(dir, -1));
  }

  /** The closest surface to a point, within reach. */
  nearest(at: Vec, reach: number, accept: (t: Thing, p: Part) => boolean): Hit | null {
    const hit = this.world.projectPoint(at, false, undefined, undefined, undefined, undefined,
      (c) => { const o = this.ownerOf(c); return accept(o.thing, o.part); });
    if (!hit) return null;
    const found = this.surface(hit.collider, at, v3(0, 1, 0));
    return len(sub(found.point, at)) <= reach ? found : null;
  }

  surface(collider: RAPIER.Collider, at: Vec, fallback: Vec): Hit {
    const { thing, part: p } = this.ownerOf(collider);
    const s = collider.projectPoint(at, false)!;
    const point = copy(s.point);
    const away = s.isInside ? sub(point, at) : sub(at, point);
    const l = len(away);
    return { thing, part: p, collider, point, normal: l > 1e-5 ? mul(away, 1 / l) : fallback };
  }

  /** Touches nothing, until it is made solid again. */
  soften(t: Thing) { setGroups(t, 0); this.soft.delete(t); }
  /** Solid again, but only once it is clear of everything. Inside something, it would shoot out. */
  harden(t: Thing) { setGroups(t, 0); this.soft.add(t); }
  /** Once per tick. */
  settle() {
    for (const t of this.soft) {
      let free = true;
      for (let i = 0; i < t.body.numColliders() && free; i++) {
        const c = t.body.collider(i);
        free = !this.world.intersectionWithShape(c.translation(), c.rotation(), c.shape, undefined, undefined, undefined, t.body, (o) => { const other = this.ownerOf(o).thing; return other !== t.boltedTo && !this.soft.has(other); });
      }
      if (free) { setGroups(t, LOOSE_GROUPS); this.soft.delete(t); }
    }
  }

  step(h: number) {
    this.world.timestep = h;
    this.world.step();
  }
}

export interface Hit { thing: Thing; part: Part; collider: RAPIER.Collider; point: Vec; normal: Vec }

// --- reading and pushing bodies ---

export const posOf = (t: Thing): Vec => copy(t.body.translation());
export const rotOf = (t: Thing): Quat => { const q = t.body.rotation(); return quat(q.x, q.y, q.z, q.w); };
export const comOf = (t: Thing): Vec => copy(t.body.worldCom());
export const toWorld = (t: Thing, local: Vec): Vec => add(t.body.translation(), rotate(t.body.rotation(), local));
export const toLocal = (t: Thing, world: Vec): Vec => unrotate(t.body.rotation(), sub(world, t.body.translation()));
export const velAt = (t: Thing, p: Vec): Vec => add(t.body.linvel(), cross(t.body.angvel(), sub(p, t.body.worldCom())));

/** How much spin a turning push gives this body. (Rapier's own world-space version of this returns wrong numbers.) */
export function invInertia(t: Thing, a: Vec): Vec {
  const q = qmul(t.body.rotation(), t.frame);
  const l = rotate(qconj(q), a);
  return rotate(q, v3(l.x * t.invI.x, l.y * t.invI.y, l.z * t.invI.z));
}
/** How far a push at a point moves that point: used to push exactly as hard as needed. */
export function yieldAt(t: Thing, p: Vec, j: Vec): Vec {
  const r = sub(p, comOf(t));
  return mad(cross(invInertia(t, cross(r, j)), r), j, 1 / t.mass);
}

/** Pushes `to` with j and `from` with -j at the same point, so nothing is gained or lost. */
export function pushPair(to: Thing, from: Thing, j: Vec, at: Vec) {
  to.body.applyImpulseAtPoint(j, at, true);
  from.body.applyImpulseAtPoint(mul(j, -1), at, true);
}
export function twistPair(to: Thing, from: Thing, j: Vec) {
  to.body.applyTorqueImpulse(j, true);
  from.body.applyTorqueImpulse(mul(j, -1), true);
}

/**
 * The gains of a spring that stays stable however stiff it is and however light the body.
 * Push = mass * (pull * stretch - drag * speed).
 */
export function spring(stiffness: number, damping: number, h: number) {
  const w = stiffness, a = 1 / (1 + 2 * damping * w * h + w * w * h * h);
  return { pull: a * w * w * h, drag: a * (w * w * h * h + 2 * damping * w * h) };
}

/** Everything's momentum added up. With no outside force this must never change. */
export function momentum(things: Thing[]): { linear: Vec; angular: Vec } {
  let linear = v3(), angular = v3();
  for (const t of things) {
    const p = mul(t.body.linvel(), t.mass);
    linear = add(linear, p);
    const q = qmul(t.body.rotation(), t.frame);
    const w = rotate(qconj(q), t.body.angvel());
    const spin = rotate(q, v3(w.x / t.invI.x, w.y / t.invI.y, w.z / t.invI.z));
    angular = add(angular, add(cross(comOf(t), p), spin));
  }
  return { linear, angular };
}
