// Moves the parts of a suit: arms reach their grips, legs trail behind, stand on what they push, or hang limp.
// All of this is only for show. The simulation knows one body and two hands, or for a limp suit, one body and eight limbs.
import * as THREE from "three";
import { HIP, shoulder, type Astronaut } from "../sim/astronaut";
import { boltAt, wrenchHand } from "../sim/bolts";
import { footNow, planted } from "../sim/boots";
import { toeNow } from "../sim/climb";
import { drawWrench } from "./gadgets";
import { axisAngle, v3 } from "../sim/math";
import { part, toWorld, type Space, type Thing } from "../sim/space";
import { ARM, LEG, type LimbSet } from "./suitparts";
import { drawParts } from "./things";
import type { SuitParts } from "./workshop";

/** Where the jet pack blows from, seen by the body. */
export const NOZZLES = [-1, 1].flatMap((s) => [0.4, -0.16].map((y) => new THREE.Vector3(s * 0.285, y, 0.27)));
const UNSEEN = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
const V = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.x, p.y, p.z);
const Q = (q: { x: number; y: number; z: number; w: number }) => new THREE.Quaternion(q.x, q.y, q.z, q.w);

const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), basis = new THREE.Matrix4();
/** Lays a part from one joint to the next. `back` is where its +Z should point. */
function lay(o: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, back: THREE.Vector3, length: number) {
  Y.subVectors(to, from);
  const l = Math.max(Y.length(), 1e-4);
  turn(o, from, Y.divideScalar(l), back);
  o.scale.y = l / length;
}
function turn(o: THREE.Object3D, at: THREE.Vector3, y: THREE.Vector3, back: THREE.Vector3) {
  Y.copy(y);
  Z.copy(back).addScaledVector(Y, -back.dot(Y));
  if (Z.lengthSq() < 1e-6) Z.set(Y.z, Y.x, Y.y).addScaledVector(Y, -(Y.z * Y.x + Y.x * Y.y + Y.y * Y.z));
  Z.normalize();
  X.crossVectors(Y, Z);
  o.position.copy(at);
  o.quaternion.setFromRotationMatrix(basis.makeBasis(X, Y, Z));
}
/** Where the elbow or knee goes: bent towards `pole`. */
function bend(root: THREE.Vector3, tip: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3): THREE.Vector3 {
  const d = new THREE.Vector3().subVectors(tip, root), far = d.length(), l = Math.min(far, (l1 + l2) * 0.998);
  d.normalize();
  const x = (l1 * l1 - l2 * l2 + l * l) / (2 * Math.max(l, 0.05)), y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  return root.clone().addScaledVector(d, x * (far > l ? far / l : 1)).addScaledVector(side, y);
}
const curlHand = (hand: THREE.Group, curl: number) => hand.children.forEach((o) => { (o as THREE.Mesh).morphTargetInfluences![0] = curl; });

export class Suit {
  group = new THREE.Group();
  gun: THREE.Group;
  private wrench = drawWrench();
  private body: THREE.Group;
  private limbs: LimbSet[];
  private hidden = false;
  private hold = [0, 0];
  private feet = [-1, 1].map((side) => ({ side, at: new THREE.Vector3(side * 0.16, -1.1, 0.2), speed: new THREE.Vector3() }));
  private lastVelocity = new THREE.Vector3();

  constructor(parts: SuitParts) {
    this.body = parts.torso;
    this.limbs = parts.limbs;
    this.group.add(this.body);
    for (const l of this.limbs) for (const o of Object.values(l)) this.group.add(o);
    const across = axisAngle(v3(1), Math.PI / 2);
    this.gun = drawParts([
      part("box", v3(0.06, 0.085, 0.3), v3(0, 0.055, -0.08), "gunmetal"), part("cylinder", v3(0.034, 0.24), v3(0, 0.06, -0.33), "dark", { rot: across }), part("cylinder", v3(0.042, 0.03), v3(0, 0.06, -0.44), "ladder", { rot: across }),
      part("cylinder", v3(0.075, 0.07), v3(0, 0.035, -0.12), "ladder", { rot: axisAngle(v3(0, 0, 1), Math.PI / 2) }), part("cylinder", v3(0.05, 0.085), v3(0, 0.035, -0.12), "gunmetal", { rot: axisAngle(v3(0, 0, 1), Math.PI / 2) }),
      part("box", v3(0.042, 0.13, 0.05), v3(0, -0.045, 0.01), "dark"), part("box", v3(0.02, 0.03, 0.12), v3(0, 0.115, -0.05), "dark"), part("box", v3(0.05, 0.06, 0.1), v3(0, 0.05, 0.12), "dark"),
    ]);
    this.gun.visible = this.wrench.visible = false;
    this.group.add(this.gun, this.wrench);
  }

  /** `grips` are the drawn places of what the hands hold. `firstPerson` hides what would block the view. */
  update(a: Astronaut, space: Space, pos: THREE.Vector3, rot: THREE.Quaternion, view: THREE.Quaternion, grips: (THREE.Vector3 | null)[], alpha: number, dt: number, firstPerson: boolean) {
    this.body.position.copy(pos);
    this.body.quaternion.copy(rot);
    // Hidden from the eyes, but still there for the sun, so you cast a whole shadow.
    if (firstPerson !== this.hidden) {
      this.hidden = firstPerson;
      for (const o of [this.body, ...this.limbs.flatMap((l) => [l.upperArm, l.elbow])]) o.traverse((o) => { if (o instanceof THREE.Mesh) { o.userData.own ??= o.material; o.material = firstPerson ? UNSEEN : o.userData.own; } });
    }
    const back = rot.clone().invert();
    const world = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyQuaternion(rot).add(pos);
    const way = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyQuaternion(rot);

    this.limbs.forEach((l, i) => {
      const side = i ? 1 : -1, h = a.hands[i], s = shoulder(side), root = world(s.x, s.y, s.z);
      const grip = grips[i], tip = grip ? grip.clone() : V(h.relPrev).lerp(V(h.rel), alpha).add(pos);
      this.hold[i] += ((h.state === "gripped" ? 1 : 0) - this.hold[i]) * (1 - Math.exp(-(h.state === "gripped" ? 26 : 12) * dt));
      const facing = tip.clone().sub(root), far = facing.length();
      facing.normalize();
      root.addScaledVector(facing, Math.max(0, Math.min(0.08, far - 0.78))); // the shoulder follows a long reach
      const wrist = tip.clone().addScaledVector(facing, -ARM.wrist), pole = way(side * 0.75, -0.8, 0.35);
      const elbow = bend(root, wrist, ARM.upper, ARM.fore, pole);
      const out = elbow.clone().sub(root.clone().lerp(wrist, 0.5)); if (out.lengthSq() < 1e-5) out.copy(pole);
      lay(l.upperArm, root, elbow, out, ARM.upper);
      lay(l.foreArm, elbow, wrist, out, ARM.fore);
      turn(l.elbow, elbow, wrist.clone().sub(root).normalize(), out);
      const tool = i === 1 && a.wrench.out, armed = i === 1 && a.gun.out, aimed = armed || (tool && !a.wrench.bolt) ? V(a.aim.point).sub(tip).normalize() : wrist.clone().sub(elbow).normalize().lerp(facing, 0.5).normalize();
      l.hand.position.copy(tip);
      l.hand.quaternion.setFromRotationMatrix(basis.lookAt(new THREE.Vector3(), aimed, new THREE.Vector3(side * 0.25, 1, 0).applyQuaternion(h.state === "gripped" && !h.rope ? view : rot)));
      curlHand(l.hand, armed || tool ? 0.95 : this.hold[i] * 0.95 + (h.state === "free" ? 0.28 : 0) * (1 - this.hold[i]));
      if (armed) { this.gun.position.copy(tip); this.gun.quaternion.copy(l.hand.quaternion); }
    });
    this.gun.visible = a.gun.out;
    this.wrench.visible = a.wrench.out;
    if (a.wrench.out) {
      const hand = this.limbs[1].hand, bolt = a.wrench.bolt;
      if (bolt) {
        const { along, axis } = wrenchHand(bolt, a), y = V(along), z = V(axis);
        this.wrench.position.copy(V(boltAt(bolt))).addScaledVector(z, 0.02);
        this.wrench.quaternion.setFromRotationMatrix(basis.makeBasis(new THREE.Vector3().crossVectors(y, z), y, z));
      } else {
        const front = new THREE.Vector3(0, 0, -1).applyQuaternion(hand.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(hand.quaternion).addScaledVector(front, 0.5).normalize();
        turn(this.wrench, hand.position.clone().addScaledVector(up, 0.36).addScaledVector(front, -0.02), up.clone().negate(), front);
      }
    }

    // Legs trail behind and swing when you are thrown about. On a foothold they fold and stretch.
    const v = V(a.thing.body.linvel()), jolt = v.clone().sub(this.lastVelocity).applyQuaternion(back);
    this.lastVelocity.copy(v);
    const spin = V(a.thing.body.angvel()).applyQuaternion(back);
    this.feet.forEach((leg, i) => {
      const toe = a.footing ? null : toeNow(a, i);
      const l = this.limbs[i], hip = new THREE.Vector3(leg.side * 0.115, HIP.y - 0.04, 0);
      const want = new THREE.Vector3(leg.side * 0.17, -1.09, 0.24 + leg.side * 0.05);
      const boot = planted(a) ? footNow(a, i) : null, foot = a.footing ? V(toWorld(a.footing.thing, a.footing.local)).sub(pos).applyQuaternion(back) : boot ? V(boot).sub(pos).applyQuaternion(back) : toe ? V(toe).sub(pos).applyQuaternion(back) : null;
      if (foot) want.copy(foot).add(boot ? V(a.boots.up).applyQuaternion(back).multiplyScalar(LEG.ankle + 0.02) : new THREE.Vector3(toe ? 0 : leg.side * 0.12, LEG.ankle, toe ? 0.06 : 0));
      const drag = new THREE.Vector3().crossVectors(spin, want).multiplyScalar(-0.045);
      leg.speed.addScaledVector(jolt, -0.6);
      const k = boot ? 1500 : foot ? 420 : 24, c = boot ? 74 : foot ? 34 : 4.6, step = Math.min(dt, 1 / 30);
      leg.speed.addScaledVector(want.clone().add(drag).sub(leg.at), k * step).multiplyScalar(Math.exp(-c * step));
      leg.at.addScaledVector(leg.speed, step);
      const reach = leg.at.clone().sub(hip).clampLength(0.24, LEG.thigh + LEG.shin - 0.004);
      const root = world(hip.x, hip.y, hip.z);
      if (!foot) { // loose legs do not pass through what is in front of them
        const d = reach.clone().applyQuaternion(rot).normalize();
        const hit = space.sweep(root, d, 0.1, reach.length() + 0.1, (t) => t.owner !== a.index && t.mass > 60);
        if (hit) reach.setLength(Math.max(0.3, Math.min(reach.length(), root.distanceTo(V(hit.point)) - 0.17)));
      }
      leg.at.copy(hip).add(reach);
      const ankle = world(leg.at.x, leg.at.y, leg.at.z), pole = way(leg.side * 0.22, 0.05, -1);
      const knee = bend(root, ankle, LEG.thigh, LEG.shin, pole), rear = root.clone().lerp(ankle, 0.5).sub(knee);
      if (rear.lengthSq() < 1e-4) rear.copy(pole).negate();
      this.leg(l, root, knee, ankle, rear, boot ? V(a.boots.up) : foot ? way(0, 1, 0).lerp(knee.clone().sub(ankle).normalize(), 0.35) : knee.clone().sub(ankle), way(leg.side * -0.12, 0, 1));
    });
  }

  private leg(l: LimbSet, hip: THREE.Vector3, knee: THREE.Vector3, ankle: THREE.Vector3, rear: THREE.Vector3, up: THREE.Vector3, heel: THREE.Vector3) {
    lay(l.thigh, hip, knee, rear, LEG.thigh);
    lay(l.shin, knee, ankle, rear, LEG.shin);
    turn(l.knee, knee, ankle.clone().sub(hip).normalize(), rear);
    turn(l.boot, ankle, up.clone().normalize(), heel);
  }

  /** A limp suit: every limb is a real body. `joints` go arm, forearm, thigh, shin, first left and then right. */
  hang(a: Astronaut, where: (t: Thing) => { p: THREE.Vector3; q: THREE.Quaternion }) {
    const torso = where(a.thing);
    this.body.position.copy(torso.p);
    this.body.quaternion.copy(torso.q);
    const ends = (t: Thing) => { const { p, q } = where(t), half = t.parts[0].size.y / 2 + t.parts[0].size.x / 2; return { q, from: new THREE.Vector3(0, -half, 0).applyQuaternion(q).add(p), to: new THREE.Vector3(0, half, 0).applyQuaternion(q).add(p) }; };
    this.limbs.forEach((l, i) => {
      const [arm, fore, thigh, shin] = a.joints.slice(i * 4, i * 4 + 4).map((j) => ends(j.limb));
      const away = (from: THREE.Vector3, mid: THREE.Vector3, to: THREE.Vector3, other: THREE.Vector3) => { const o = mid.clone().sub(from.clone().lerp(to, 0.5)); return o.lengthSq() < 4e-4 ? other : o; };
      const axis = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyQuaternion(torso.q);
      const out = away(arm.from, arm.to, fore.to, axis(0, 0, 1));
      lay(l.upperArm, arm.from, arm.to, out, ARM.upper);
      lay(l.foreArm, fore.from, fore.to, out, ARM.fore);
      turn(l.elbow, arm.to, fore.to.clone().sub(arm.from).normalize(), out);
      const d = fore.to.clone().sub(fore.from).normalize();
      l.hand.position.copy(fore.to).addScaledVector(d, ARM.wrist);
      l.hand.quaternion.setFromRotationMatrix(basis.lookAt(new THREE.Vector3(), d, out));
      curlHand(l.hand, 0.35);
      const rear = away(thigh.from, thigh.to, shin.to, axis(0, 0, -1)).clone().negate();
      this.leg(l, thigh.from, thigh.to, shin.to, rear, shin.from.clone().sub(shin.to), rear);
    });
  }
}
export { Q, V };
