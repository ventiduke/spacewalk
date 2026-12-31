// A robot arm like the one on the space station: two long links and a hand, bolted to a truss. Its joints have motors of limited
// strength, so a heavy load is slow to start and slow to stop, and the truss feels every move. You drive it by remote control.
import { type Astronaut, type Input, type SimEvent } from "./crew";
import { rip } from "./bolts";
import { add, axisAngle, clamp, cross, dist, dot, fromBasis, len, limit, mad, mix, mul, norm, qconj, qmul, qnorm, rotate, solve3, sub, toRotVec, v3, type Quat, type Vec } from "./math";
import { invInertia, KIND_BIT, part, posOf, pushPair, RAPIER, rotOf, toLocal, toWorld, twistPair, velAt, yieldAt, type Part, type Space, type Thing } from "./space";
import { TUNING } from "./tuning";

export const LINKS = [3.6, 3.4], CLAW = v3(0, 0.78, 0);
export interface RobotArm {
  base: Thing; root: Vec; links: [Thing, Thing, Thing]; // the last one is the hand
  goal: Vec; aim: Quat; // where the wrist should be and how the hand should be turned, as the base sees it
  roll: number;
  closed: boolean;
  held: { thing: Thing; local: Vec; grip: Vec; turn: Quat } | null;
  soft?: Thing;
  driver: number; // astronaut index, or -1
  pace: Vec; // how fast the goal moves, as the base sees it
  load: number; // 0 to 1: how hard the motors work
}

/** Links and hand all lie along +Y. */
export function addRobotArm(space: Space, base: Thing, root: Vec, tip: Vec): RobotArm {
  const at = toWorld(base, root), poses = reach(at, tip, rotate(rotOf(base), v3(0, 1, 0)));
  const link = (name: string, mass: number, pos: Vec, rot: Quat, parts: Part[]) => space.add({ name, kind: "station", mass, pos, rot, parts, bounce: 0.1 });
  const flat = { rot: axisAngle(v3(0, 0, 1), Math.PI / 2) };
  const links = LINKS.map((l, i) => link("Robot arm", i ? 180 : 230, poses[i].mid, poses[i].rot, [
    part("cylinder", v3(0.17 - i * 0.02, l - 0.7), v3(), "shell"),
    part("cylinder", v3(0.24 - i * 0.02, 0.42), v3(0, -l / 2 + 0.12, 0), "casing"), part("cylinder", v3(0.22 - i * 0.02, 0.36), v3(0, l / 2 - 0.2, 0), "casing"),
    part("cylinder", v3(0.26 - i * 0.02, 0.62), v3(0, -l / 2, 0), "band", { ...flat, ghost: true }),
    ...[-0.9, 0.9].map((y) => part("cylinder", v3(0.185 - i * 0.02, 0.09), v3(0, y, 0), "dark", { ghost: true })),
    part("capsule", v3(0.028, 1.1), v3(0, 0, 0.31), "ladder", { handhold: true }), ...[-0.5, 0.5].map((y) => part("cylinder", v3(0.02, 0.18), v3(0, y, 0.23), "strut", { rot: axisAngle(v3(1), Math.PI / 2) })),
    part("box", v3(0.22, 0.5, 0.12), v3(0, i ? 0.7 : -0.6, -0.2), "locker"),
  ])) as [Thing, Thing];
  const wrist = tipOf(poses[1], LINKS[1]), aim = fromBasis(v3(1), v3(0, 0, -1), v3(0, 1, 0)); // pointing along -Z
  const hand = link("Robot hand", 95, mad(wrist, rotate(aim, v3(0, 1, 0)), 0.3), aim, [
    part("cylinder", v3(0.17, 0.4), v3(0, 0, 0), "casing"), part("cylinder", v3(0.21, 0.12), v3(0, 0.24, 0), "gunmetal"), part("sphere", v3(0.2), v3(0, -0.28, 0), "band", { ghost: true }),
    part("box", v3(0.12, 0.14, 0.12), v3(0, 0.12, 0.22), "dark", { ghost: true }), part("cylinder", v3(0.04, 0.03), v3(0, 0.2, 0.22), "glass", { ghost: true }),
    ...[-1, 1].map((s) => part("capsule", v3(0.024, 0.24), v3(s * 0.27, -0.02, 0), "ladder", { handhold: true })), part("box", v3(0.54, 0.05, 0.05), v3(0, -0.1, 0), "gunmetal", { ghost: true }),
  ]);
  const join = (p: Thing, from: Vec, c: Thing, to: Vec) => {
    const j = space.world.createImpulseJoint(RAPIER.JointData.spherical(from, to), p.body, c.body, true);
    j.setContactsEnabled(false);
    c.body.setAdditionalSolverIterations(8);
  };
  join(base, root, links[0], v3(0, -LINKS[0] / 2, 0));
  join(links[0], v3(0, LINKS[0] / 2, 0), links[1], v3(0, -LINKS[1] / 2, 0));
  join(links[1], v3(0, LINKS[1] / 2, 0), hand, v3(0, -0.3, 0));
  const arm: RobotArm = { base, root, links: [...links, hand], goal: toLocal(base, wrist), aim: qmul(qconj(rotOf(base)), aim), roll: 0, closed: false, held: null, driver: -1, pace: v3(), load: 0 };
  space.arms.push(arm);
  return arm;
}

const tipOf = (l: { mid: Vec; rot: Quat }, length: number) => mad(l.mid, rotate(l.rot, v3(0, 1, 0)), length / 2);
/** How both links must lie to bring the wrist from `at` to `to`, with the elbow towards `pole`. */
function reach(at: Vec, to: Vec, pole: Vec): { mid: Vec; rot: Quat }[] {
  const [l1, l2] = LINKS, d = norm(sub(to, at)), l = clamp(dist(to, at), 1, (l1 + l2) * 0.985);
  const x = (l1 * l1 - l2 * l2 + l * l) / (2 * l), y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const side = norm(mad(pole, d, -dot(pole, d)), norm(cross(d, v3(0.3, 0.1, 1))));
  const elbow = add(mad(at, d, x), mul(side, y)), wrist = mad(at, d, l);
  return [[at, elbow], [elbow, wrist]].map(([p, q]) => {
    const up = norm(sub(q, p)), across = norm(cross(up, cross(d, side))), z = mul(across, -1);
    return { mid: mul(add(p, q), 0.5), rot: fromBasis(cross(up, z), up, z) };
  });
}
export const wristOf = (arm: RobotArm): Vec => toWorld(arm.links[2], v3(0, -0.3, 0));
export const clawOf = (arm: RobotArm): Vec => toWorld(arm.links[2], CLAW);

/** Takes and leaves the remote control, and turns the driver's keys into moves of the arm. Returns what is left for the driver's own body. */
export function operate(a: Astronaut, input: Input, space: Space, dt: number, events: SimEvent[]): Input {
  const who = a.index;
  if (input.arm && !a.was.arm && !a.limp) {
    if (a.arm) { a.arm.driver = -1; a.arm.pace = v3(); a.arm = null; events.push({ type: "unclip", who, at: posOf(a.thing), strength: 0.2, note: "Remote control off" }); }
    else {
      const arm = space.arms.find((x) => x.driver < 0);
      if (!arm) events.push({ type: "miss", who, at: posOf(a.thing), strength: 0, note: "There is no free robot arm" });
      else {
        arm.driver = who; a.arm = arm; arm.goal = toLocal(arm.base, wristOf(arm));
        a.latch = a.hands.map((h) => h.state === "gripped") as [boolean, boolean]; // hands that hold on keep holding on
        a.was.claw = true;
        events.push({ type: "clip", who, at: posOf(a.thing), strength: 0.2, note: "You drive the robot arm" });
      }
    }
  }
  a.was.arm = input.arm;
  const arm = a.arm;
  if (!arm) return input;
  const turn = rotOf(arm.base), wrist = wristOf(arm);
  const move = rotate(a.view, limit(v3(input.moveX, input.roll, -input.moveZ), 1));
  const goal = mad(toWorld(arm.base, arm.goal), move, TUNING.robotSpeed * dt);
  // The goal never runs far ahead of the hand, nor out of reach.
  const near = mad(wrist, limit(sub(goal, wrist), 1.1), 1), root = toWorld(arm.base, arm.root), out = sub(near, root), l = len(out), most = (LINKS[0] + LINKS[1]) * 0.97;
  const before = arm.goal;
  arm.goal = toLocal(arm.base, mad(root, norm(out), clamp(l, 1.2, most)));
  arm.pace = mix(arm.pace, limit(mul(sub(arm.goal, before), 1 / dt), TUNING.robotSpeed), 0.2);
  arm.roll += input.reel * 0.8;
  const face = qmul(a.view, axisAngle(v3(0, 0, 1), arm.roll)); // the hand points where I look
  arm.aim = qnorm(qmul(qconj(turn), qmul(face, axisAngle(v3(1), -Math.PI / 2))));
  if (input.grip[1] && !a.was.claw) squeeze(arm, a, space, events);
  a.was.claw = input.grip[1];
  return { ...input, moveX: 0, moveZ: 0, roll: 0, reel: 0, jet: false, kick: false, gun: false, wrench: false, grip: [a.latch[0] || input.grip[0], a.latch[1]] };
}

function squeeze(arm: RobotArm, a: Astronaut, space: Space, events: SimEvent[]) {
  const at = clawOf(arm), hand = arm.links[2];
  arm.closed = !arm.closed;
  if (!arm.closed) { arm.held = null; events.push({ type: "unclip", who: a.index, at, strength: 0.4 }); return; }
  const hit = space.nearest(at, 0.5, (t, p) => t !== arm.base && !arm.links.includes(t) && !p.ghost);
  if (!hit) { events.push({ type: "miss", who: a.index, at, strength: 0.1, note: "The claw closed on nothing" }); return; }
  arm.held = { thing: hit.thing, local: toLocal(hit.thing, hit.point), grip: limit(toLocal(hand, hit.point), 1), turn: qmul(qconj(rotOf(hand)), rotOf(hit.thing)) };
  events.push({ type: "clip", who: a.index, at, strength: 0.6, note: `The claw has: ${hit.thing.name}` });
}

/** Stiff springs, written so that they stay steady however light or heavy both ends are. `give` is how far a push moves them. */
function firm(pull: number, drag: number, off: Vec, speed: Vec, give: (x: Vec) => Vec, most: number, h: number): Vec {
  return limit(solve3((x) => mad(x, give(x), h * drag + h * h * pull), mul(sub(mul(off, pull), mul(speed, drag + h * pull)), h)), most * h);
}
const turnTo = (want: Quat, t: Thing) => toRotVec(qmul(want, qconj(rotOf(t))));
const giveTurn = (a: Thing, b: Thing) => (x: Vec) => add(invInertia(a, x), invInertia(b, x));

export function pushArms(space: Space, h: number, events: SimEvent[]) {
  for (const arm of space.arms) {
    if (arm.held?.thing !== arm.soft) { // the palm does not fight with what the claw holds
      arm.soft = arm.held?.thing;
      for (let i = 0; i < arm.links[2].body.numColliders(); i++) arm.links[2].body.collider(i).setCollisionGroups(arm.held ? 0 : (KIND_BIT.station << 16) | 0xffff);
    }
    const [one, two, hand] = arm.links, base = arm.base, turn = rotOf(base), wrist = wristOf(arm);
    // The joints work together, so that they add up to one push at the wrist and one turn of the hand. The base gets the opposite of both.
    const off = sub(toWorld(base, arm.goal), wrist), v = sub(sub(velAt(hand, wrist), velAt(base, wrist)), rotate(turn, arm.pace));
    const push = firm(2600, 2600, off, v, (x) => add(yieldAt(hand, wrist, x), yieldAt(base, wrist, x)), TUNING.robotForce, h);
    pushPair(hand, base, push, wrist);
    const twist = firm(9000, 5000, limit(turnTo(qmul(turn, arm.aim), hand), 0.6), sub(hand.body.angvel(), base.body.angvel()), giveTurn(hand, base), TUNING.robotForce * 1.4, h);
    twistPair(hand, base, twist);
    // Weaker motors keep the elbow up.
    const poses = reach(toWorld(base, arm.root), wrist, rotate(turn, v3(0, 1, 0)));
    for (const [i, link] of [one, two].entries()) twistPair(link, base, firm(3000, 1500, limit(turnTo(poses[i].rot, link), 0.6), sub(link.body.angvel(), base.body.angvel()), giveTurn(link, base), 700, h));
    const load = Math.max(len(push) / (TUNING.robotForce * h), len(twist) / (TUNING.robotForce * 1.4 * h));
    arm.load += (load - arm.load) * Math.min(1, h * 5);
    const held = arm.held;
    if (!held) continue;
    const g = toWorld(held.thing, held.local), gap = sub(toWorld(hand, held.grip), g);
    held.grip = mad(held.grip, sub(CLAW, held.grip), Math.min(1, h * 2)); // draws it into the claw
    const panel = space.panels.find((p) => p.thing === held.thing && p.joint);
    if (panel && len(gap) > 0.16) { rip(space, panel); events.push({ type: "tear", who: arm.driver, at: g, strength: 0.5, note: "You ripped the panel off" }); }
    if (len(gap) > 0.6) { arm.held = null; events.push({ type: "tear", who: arm.driver, at: g, strength: 0.3, note: "It slipped out of the claw" }); continue; }
    const both = (x: Vec) => add(yieldAt(held.thing, g, x), yieldAt(hand, g, x));
    pushPair(held.thing, hand, firm(24000, 5000, gap, sub(velAt(held.thing, g), velAt(hand, g)), both, TUNING.robotGrip, h), g);
    const spin = limit(toRotVec(qmul(qmul(rotOf(hand), held.turn), qconj(rotOf(held.thing)))), 0.6);
    twistPair(held.thing, hand, firm(9000, 3000, spin, sub(held.thing.body.angvel(), hand.body.angvel()), giveTurn(held.thing, hand), TUNING.robotGrip * 0.6, h));
  }
}
