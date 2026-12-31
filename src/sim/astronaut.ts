// One astronaut: puts hands, legs, gun and clips together, and turns the body. The player and the limp coworker use the same code.
import { useClips } from "./clips";
import {
  BODY_MASS, findAim, flatten, FORWARD, hanging, lookDir, RADIUS, TORSO, UP, unit, type Astronaut, type Hand, type Input, type Joint, type SimEvent,
} from "./crew";
import { useGun } from "./gun";
import { haulRope, moveHands, pushHands } from "./hands";
import { pushWrench, useWrench } from "./bolts";
import { ahead, moveBoots, planted, pushBoots, standing } from "./boots";
import { moveJet, pushJet } from "./jet";
import { hooked, moveClimb, noClimb, pushClimb } from "./climb";
import { moveLoad, pushLoad } from "./load";
import { lookAround, upFor } from "./look";
import { crouchPlace, groupsFor, moveLegs, pushLegs } from "./legs";
import {
  add, axisAngle, between, clamp, cross, dot, fromBasis, fromRotVec, len, limit, mad, mul, norm, qconj, qmul, qnorm, quat, rotate,
  solve3, sub, toRotVec, unrotate, v3, type Quat, type Vec,
} from "./math";
import { invInertia, part, posOf, rotOf, spring, twistPair, RAPIER, type Part, type Space, type Thing } from "./space";
import { linePoints } from "./lines";
import { TUNING } from "./tuning";

export * from "./crew";
export { attachTether } from "./clips";
export { catchSpeed, findGrip } from "./hands";
export { pushLine } from "./legs";
export { lookAround, upFor } from "./look";

const hand = (side: -1 | 1): Hand => ({
  side, state: "free", thing: null, local: v3(), carry: false, rope: null, offset: v3(), turn: quat(), goal: null,
  rel: v3(side * 0.4, 0, -0.35), relPrev: v3(side * 0.4, 0, -0.35), needsRelease: false, stun: 0, linger: 0, told: false, slip: 0, loose: 0, force: v3(), stretch: 0,
});

export function createAstronaut(space: Space, index: number, name: string, pos: Vec, rot: Quat, limp = false): Astronaut {
  const groups = groupsFor(index);
  const thing = space.add({
    name, kind: "astronaut", mass: limp ? 78 : BODY_MASS, pos, rot, owner: index, groups, bounce: TUNING.bounce,
    // A person is long and thin: easy to spin like a pencil, harder to tip over.
    ...(limp ? { parts: [part("capsule", v3(RADIUS, TORSO.height), v3(0, TORSO.up, 0), "suit")] }
      : { parts: [part("capsule", v3(RADIUS, TORSO.height), v3(0, TORSO.up, 0), "suit")], inertia: v3(21, 8, 20) }),
  });
  const joints: Joint[] = [];
  if (limp) {
    for (const side of [-1, 1]) {
      limb(space, thing, joints, groups, "arm", v3(side * 0.24, 0.36, 0), v3(side * 0.7, -0.5, -0.4), 0.27, 0.1, 4, v3(side * 0.15, -0.35, -0.9), 0.27, 0.09, 3);
      limb(space, thing, joints, groups, "leg", v3(side * 0.13, -0.3, 0), v3(side * 0.22, -0.85, -0.45), 0.32, 0.13, 8, v3(side * 0.1, -0.9, 0.4), 0.33, 0.12, 6);
    }
  }
  return {
    index, thing, limp, joints, hands: [hand(-1), hand(1)], first: false, view: rot, viewPrev: rot,
    aim: { point: add(pos, rotate(rot, v3(0, 0, -45))), hit: null }, pose: rot, off: null, intent: v3(),
    charge: 0, footing: null, launch: null, shove: null, tuck: null, gun: { out: false, hook: null, charges: TUNING.hookCharges },
    jet: { fuel: 1, mode: "off", burst: 0, dir: v3(), push: v3(), gone: v3(), filling: false },
    boots: { on: false, feet: [null, null], step: null, up: v3(0, 1, 0), pull: null, rest: 0, stuck: false },
    wrench: { out: false, bolt: null, drive: 0, slipped: false }, arm: null, latch: [false, false], climb: noClimb(), load: null, tether: null, strap: null,
    was: { tether: false, strap: false, kick: false, gun: false, trigger: false, jet: false, boots: false, wrench: false, arm: false, claw: false, drop: false },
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

// --- once per tick ---

export function control(a: Astronaut, input: Input, space: Space, dt: number, events: SimEvent[]) {
  if (a.limp) return;
  if (a.first) { // in the helmet, the view belongs to the head
    let look = qmul(axisAngle(UP, -input.lookX), axisAngle(v3(1, 0, 0), -input.lookY));
    if (input.roll && hanging(a)) look = qmul(look, axisAngle(FORWARD, input.roll * 1.3 * dt));
    a.viewPrev = qnorm(qmul(a.view, look));
  } else a.viewPrev = lookAround(a.view, upFor(a), input.lookX, input.lookY, input.roll * 1.6 * dt, input.roll ? 0 : 1 - Math.exp(-3.5 * dt));
  a.view = a.viewPrev;
  a.aim = findAim(a, space);

  moveJet(a, input, space, dt, events);
  useWrench(a, input, space, events);
  const mine = own(a, input);
  moveHands(a, mine, space, dt, events);
  moveClimb(a, mine, space, dt);
  moveLoad(a, input, space, dt, events);
  moveLegs(a, mine, space, dt, events);
  moveBoots(a, mine, space, dt, events);
  a.was.kick = input.kick;
  useGun(a, input, space, dt, events);
  useClips(a, input, space, events);
  a.pose = findPose(a, dt);
}

/** The jets and the wrench borrow the direction keys. */
const own = (a: Astronaut, input: Input): Input => (input.jet ? { ...input, moveX: 0, moveZ: 0 } : a.wrench.bolt ? { ...input, moveX: 0 } : input);

/** How the body wants to be turned: feet to the surface to jump, belly to the surface to climb, or simply the way I look. */
function findPose(a: Astronaut, dt: number): Quat {
  const now = rotOf(a.thing);
  if (a.wrench.bolt && hanging(a)) return a.pose; // at work: brace, and do not follow every glance
  let want = a.view;
  if (a.launch) want = qmul(between(rotate(now, UP), a.launch), now);
  else if (planted(a) || (a.boots.pull && !hanging(a))) {
    const up = a.boots.pull ? a.boots.pull.normal : a.boots.up, front = ahead(a, up);
    want = fromBasis(cross(front, up), up, mul(front, -1));
  } else if ((hanging(a) || hooked(a)) && a.off) {
    // Belly to the surface. The head goes where I look or climb, so along a truss I lie flat, and at a wall I stand up.
    const f = mul(a.off, -1);
    const head = add(add(lookDir(a), mul(rotate(a.view, UP), 0.8)), mul(a.intent, 0.7));
    const up = unit(flatten(head, f), unit(flatten(rotate(now, UP), f), UP));
    want = fromBasis(cross(up, mul(f, -1)), up, mul(f, -1));
  } else if (a.hands.some((h) => h.rope)) {
    // Along a rope I fly head first, belly down.
    const line = linePoints(a.tether ?? a.hands.find((h) => h.rope)!.rope!.line), ahead = norm(sub(line[1], line[0])), down = mul(rotate(a.view, UP), -1);
    const up = norm(add(ahead, mul(down, -0.45))), front = unit(flatten(add(down, mul(ahead, 0.5)), up), rotate(now, FORWARD));
    want = fromBasis(cross(up, mul(front, -1)), up, mul(front, -1));
  } else if (!hanging(a)) return a.view;
  const from = a.pose, step = toRotVec(qmul(want, qconj(from)));
  return qnorm(qmul(fromRotVec(limit(mul(step, 1 - Math.exp(-dt * 7)), 3.5 * dt)), from));
}

// --- several times per tick: the actual pushing ---

export function push(a: Astronaut, input: Input, space: Space, h: number, events: SimEvent[]) {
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
  const stand = planted(a) ? standing(a) : null, anchored = !!hanging(a) || !!stand || hooked(a);
  pushJet(a, space, h);
  pushBoots(a, h);
  pushWrench(a, space, h, events);
  haulRope(a, space, h, events);
  pushHands(a, space, h, crouchPlace(a) ?? stand, events);
  pushClimb(a, h);
  pushLegs(a, h);
  pushLoad(a, h);
  if (!anchored && !crouchPlace(a)) turnFreely(a, own(a, input), h);
}

/** In open space: weak and slow. This is the one force from nowhere, so that nobody is stuck facing the wrong way. */
function turnFreely(a: Astronaut, input: Input, h: number) {
  const me = a.thing, w = me.body.angvel(), speed = len(w);
  const fast = speed > TUNING.turnSpeed * 1.4;
  const keys = a.launch ? v3() : turnKeys(a, input);
  let dw: Vec;
  if (len(keys) > 0) {
    const axis = rotate(a.view, norm(keys));
    const room = TUNING.turnSpeed - dot(w, axis);
    dw = mul(axis, clamp(room, 0, TUNING.turnAccel * (fast ? 0.4 : 1) * h));
  } else {
    const e = toRotVec(qmul(a.pose, qconj(rotOf(me)))), angle = len(e);
    const pace = Math.min(TUNING.turnSpeed, 0.7 * Math.sqrt(2 * TUNING.turnAccel * angle), angle * 3);
    const want = fast ? v3() : mul(norm(e), angle > 0.01 ? pace : 0);
    dw = limit(sub(want, w), (fast ? TUNING.steady : TUNING.turnAccel) * h);
  }
  me.body.setAngvel(add(w, dw), true);
}
const turnKeys = (a: Astronaut, input: Input): Vec => a.hands.some((h) => h.state !== "free") ? v3() : v3(-input.moveZ, -input.moveX, a.first ? -input.roll : 0);

// --- after the physics ---

/** From behind, the camera stays steady while the body tumbles. In the helmet, fast spinning drags the view along. */
export function moveView(a: Astronaut, input: Input, before: Map<Thing, Quat>, dt: number) {
  if (a.limp) { a.view = rotOf(a.thing); a.viewPrev = before.get(a.thing) ?? a.view; return; }
  if (!a.first) return;
  const mine = toRotVec(qmul(rotOf(a.thing), qconj(before.get(a.thing)!))), rate = len(mine) / dt;
  if (!hanging(a)) {
    const keys = len(turnKeys(a, input)) > 0;
    a.view = qnorm(qmul(fromRotVec(keys ? mine : mul(mine, rate > 1e-6 ? Math.max(0, rate - TUNING.neckSpeed) / rate : 0)), a.view));
  }
  const body = rotOf(a.thing), away = toRotVec(qmul(a.view, qconj(body))), angle = len(away);
  if (angle > TUNING.neckAngle) a.view = qnorm(qmul(fromRotVec(mul(away, TUNING.neckAngle / angle)), body));
}
