// The astronaut you see: torso, helmet and pack, with arms that reach their grips and legs that trail behind.
// All of this is only for show. The simulation knows one body and two hands.
import * as THREE from "three";
import { restOffset, shoulder, type Astronaut } from "../sim/astronaut";
import { axisAngle, v3 } from "../sim/math";
import { part } from "../sim/space";
import { drawParts, LOOKS } from "./things";

const X = v3(1);
const UNSEEN = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
export function torso(stripe: string): THREE.Group {
  const group = drawParts([
    part("capsule", v3(0.27, 0.42), v3(0, 0.08, 0), "suit"),
    part("box", v3(0.46, 0.2, 0.36), v3(0, -0.42, 0), "suit"),
    part("sphere", v3(0.25), v3(0, 0.6, 0), "suit"),
    part("cylinder", v3(0.23, 0.07), v3(0, 0.38, 0), "glove"),
    part("box", v3(0.56, 0.74, 0.27), v3(0, 0.12, 0.35), "pack"),
    part("box", v3(0.3, 0.22, 0.1), v3(0, 0.05, -0.28), "pack"),
    part("cylinder", v3(0.035, 0.05), v3(-0.07, 0.05, -0.34), "dark", { rot: axisAngle(X, Math.PI / 2) }),
  ]);
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.262, 28, 18, Math.PI * 1.12, Math.PI * 0.76, 0.85, 1.2), LOOKS.visor);
  visor.position.set(0, 0.6, 0);
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.565, 0.09, 0.275), new THREE.MeshStandardMaterial({ color: stripe, roughness: 0.6 }));
  band.position.set(0, 0.34, 0.352);
  group.add(visor, band);
  return group;
}

const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
class Bone {
  mesh: THREE.Group;
  constructor(radius: number, look: string, stripe?: THREE.Material) {
    this.mesh = new THREE.Group();
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.94, radius, 1, 14, 1), LOOKS[look]);
    const joint = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.08, 14, 10), LOOKS[look]);
    this.mesh.add(tube, joint);
    if (stripe) { const s = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.03, radius * 1.03, 0.05, 14), stripe); s.name = "stripe"; this.mesh.add(s); }
    this.mesh.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  }
  set(from: THREE.Vector3, to: THREE.Vector3) {
    dir.subVectors(to, from);
    const l = Math.max(dir.length(), 1e-4), [tube, joint, stripe] = this.mesh.children;
    this.mesh.position.copy(from);
    this.mesh.quaternion.setFromUnitVectors(up, dir.divideScalar(l));
    tube.scale.y = l; tube.position.y = l / 2;
    joint.position.y = l;
    if (stripe) stripe.position.y = l * 0.35;
  }
}
/** Where the elbow or knee goes: bent towards `pole`. */
function bend(root: THREE.Vector3, tip: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, out: THREE.Vector3) {
  const d = new THREE.Vector3().subVectors(tip, root), l = Math.min(d.length(), l1 + l2 - 1e-3);
  d.normalize();
  const x = (l1 * l1 - l2 * l2 + l * l) / (2 * Math.max(l, 0.05)), y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  return out.copy(root).addScaledVector(d, x).addScaledVector(side, y);
}

const V = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.x, p.y, p.z);
const Q = (q: { x: number; y: number; z: number; w: number }) => new THREE.Quaternion(q.x, q.y, q.z, q.w);

export class Suit {
  group = new THREE.Group();
  body: THREE.Group;
  private arms; private legs;
  private hidden = false;
  private lastVelocity = new THREE.Vector3();

  constructor(stripe = "#d8432b") {
    const band = new THREE.MeshStandardMaterial({ color: stripe, roughness: 0.6 });
    this.body = torso(stripe);
    this.group.add(this.body);
    this.arms = [-1, 1].map((side) => {
      const glove = new THREE.Group();
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.065, 0.13), LOOKS.glove);
      glove.add(palm);
      for (let i = 0; i < 4; i++) {
        const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.0145, 0.06, 3, 8).rotateX(Math.PI / 2).translate(0, 0, -0.035), LOOKS.glove);
        finger.position.set(-0.037 + i * 0.0245, 0, -0.06);
        finger.name = "finger";
        glove.add(finger);
      }
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.017, 0.045, 3, 8).rotateX(Math.PI / 2), LOOKS.glove);
      thumb.position.set(-side * 0.062, -0.012, -0.03);
      thumb.rotation.y = side * 0.5;
      glove.add(thumb);
      glove.traverse((o) => { o.castShadow = o.receiveShadow = true; });
      const arm = { side, upper: new Bone(0.085, "suit", band), fore: new Bone(0.06, "suit", band), glove, at: new THREE.Vector3(side * 0.33, -0.1, -0.45), hold: 0, tip: new THREE.Vector3() };
      this.group.add(arm.upper.mesh, arm.fore.mesh, glove);
      return arm;
    });
    this.legs = [-1, 1].map((side) => {
      const boot = drawParts([part("box", v3(0.17, 0.12, 0.33), v3(0, -0.07, -0.06), "boot"), part("cylinder", v3(0.118, 0.16), v3(0, 0.04, 0), "boot")]);
      const leg = { side, thigh: new Bone(0.12, "suit"), shin: new Bone(0.1, "suit", band), boot, at: new THREE.Vector3(side * 0.2, -1.3, 0.2), speed: new THREE.Vector3() };
      this.group.add(leg.thigh.mesh, leg.shin.mesh, boot);
      return leg;
    });
  }

  /** `grips` are the drawn places of what the hands hold. `firstPerson` hides what would block the view. */
  update(a: Astronaut, pos: THREE.Vector3, rot: THREE.Quaternion, view: THREE.Quaternion, grips: (THREE.Vector3 | null)[], dt: number, firstPerson: boolean) {
    this.body.position.copy(pos);
    this.body.quaternion.copy(rot);
    // Hidden from the eyes, but still there for the sun, so you cast a whole shadow.
    if (firstPerson !== this.hidden) {
      this.hidden = firstPerson;
      // The upper arms go too: they would be right in front of your nose.
      for (const o of [this.body, ...this.arms.map((x) => x.upper.mesh)]) o.traverse((o) => { if (o instanceof THREE.Mesh) { o.userData.own ??= o.material; o.material = firstPerson ? UNSEEN : o.userData.own; } });
    }
    const back = rot.clone().invert();
    const world = (local: THREE.Vector3) => local.clone().applyQuaternion(rot).add(pos);

    this.arms.forEach((arm, i) => {
      const h = a.hands[i], root = world(V(shoulder(arm.side)));
      const want = V(restOffset(h)).applyQuaternion(view).applyQuaternion(back).add(V(shoulder(arm.side)));
      arm.at.lerp(want, 1 - Math.exp(-14 * dt));
      const grip = grips[i];
      arm.hold += ((grip ? 1 : 0) - arm.hold) * (1 - Math.exp(-(grip ? 30 : 12) * dt));
      const rest = world(arm.at);
      if (grip) arm.tip.copy(grip).sub(pos).applyQuaternion(back);
      const tip = rest.lerp(world(arm.tip), arm.hold);
      const facing = new THREE.Vector3().subVectors(tip, root).normalize();
      const wrist = tip.clone().addScaledVector(facing, -0.09);
      const elbow = bend(root, wrist, 0.44, 0.44, new THREE.Vector3(arm.side * 0.7, -0.9, 0.2).applyQuaternion(rot), new THREE.Vector3());
      arm.upper.set(root, elbow);
      arm.fore.set(elbow, wrist);
      arm.glove.position.copy(tip).addScaledVector(facing, -0.02);
      const top = new THREE.Vector3(0, 1, 0).applyQuaternion(view);
      arm.glove.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), facing, top));
      const curl = 0.25 + arm.hold * 1.25 - (h.state === "reaching" ? 0.25 : 0);
      arm.glove.children.forEach((o) => { if (o.name === "finger") o.rotation.x = -curl; });
    });

    // Legs trail behind and swing when you are thrown about. Charging a kick folds them onto the surface.
    const v = V(a.thing.body.linvel()), jolt = v.clone().sub(this.lastVelocity).applyQuaternion(back);
    this.lastVelocity.copy(v);
    const spin = V(a.thing.body.angvel()).applyQuaternion(back);
    for (const leg of this.legs) {
      const hip = new THREE.Vector3(leg.side * 0.14, -0.46, 0);
      const want = new THREE.Vector3(leg.side * 0.2, -1.28, 0.22 + leg.side * 0.05);
      const foot = a.foothold && a.charge > 0 ? V(a.foothold.point).sub(pos).applyQuaternion(back) : null;
      if (foot) want.lerp(foot.add(new THREE.Vector3(leg.side * 0.13, 0.05, 0)), 0.95);
      const drag = new THREE.Vector3().crossVectors(spin, want).multiplyScalar(-0.045);
      leg.speed.addScaledVector(jolt, -0.7);
      const k = foot ? 220 : 26, c = foot ? 24 : 4.2, step = Math.min(dt, 1 / 30);
      leg.speed.addScaledVector(want.clone().add(drag).sub(leg.at), k * step).multiplyScalar(Math.exp(-c * step));
      leg.at.addScaledVector(leg.speed, step);
      const reach = leg.at.clone().sub(hip).clampLength(0.25, 0.93);
      leg.at.copy(hip).add(reach);
      const root = world(hip), ankle = world(leg.at);
      const knee = bend(root, ankle, 0.46, 0.48, new THREE.Vector3(leg.side * 0.2, 0, -1).applyQuaternion(rot), new THREE.Vector3());
      leg.thigh.set(root, knee);
      leg.shin.set(knee, ankle);
      leg.boot.position.copy(ankle);
      const heel = new THREE.Vector3().subVectors(knee, ankle).normalize();
      const behind = new THREE.Vector3(0, 0, 1).applyQuaternion(rot).addScaledVector(heel, -new THREE.Vector3(0, 0, 1).applyQuaternion(rot).dot(heel));
      if (behind.lengthSq() < 1e-3) behind.set(0, 1, 0).applyQuaternion(rot);
      behind.normalize();
      leg.boot.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(heel, behind), heel, behind));
    }
  }
}
export { Q, V };
