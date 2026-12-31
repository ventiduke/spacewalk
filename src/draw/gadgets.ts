// The moving bits of the gadgets: jet gas, bolts, the wrench and the robot arm's claw.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { TURNS, type Panel } from "../sim/bolts";
import type { Fault } from "../sim/fault";
import type { RobotArm } from "../sim/robot";
import { part } from "../sim/space";
import { axisAngle, v3 } from "../sim/math";
import { LOOKS } from "./looks";
import { drawParts } from "./things";

/** Cold gas: white, thin, and gone in a moment. */
export class Gas {
  points: THREE.Points;
  private at: Float32Array; private life: Float32Array; private speed: Float32Array; private next = 0; private owed = 0;
  constructor(private most = 420, private size = 1) {
    const g = new THREE.BufferGeometry();
    this.at = new Float32Array(most * 3); this.life = new Float32Array(most); this.speed = new Float32Array(most * 3);
    g.setAttribute("position", new THREE.BufferAttribute(this.at, 3)); g.setAttribute("life", new THREE.BufferAttribute(this.life, 1));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { tall: { value: 1 }, size: { value: size } }, transparent: true, depthWrite: false,
      vertexShader: "attribute float life; uniform float tall, size; varying float f; void main() { f = life; vec4 v = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = life > 0.0 ? tall * size * mix(0.4, 0.035, life) / max(0.2, -v.z) : 0.0; }",
      fragmentShader: `varying float f; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.85, 0.92, 1.0), f * f * ${(0.12 * Math.sqrt(size)).toFixed(3)} * smoothstep(1.0, 0.0, r)); }`,
    }));
    this.points.frustumCulled = false;
  }
  /** `from` are the nozzles, `out` the way the gas goes, `with_` the speed of whoever wears them. */
  update(dt: number, tall: number, from: THREE.Vector3[] | null, out: THREE.Vector3, with_: THREE.Vector3, amount: number) {
    (this.points.material as THREE.ShaderMaterial).uniforms.tall.value = tall;
    for (let i = 0; i < this.most; i++) if (this.life[i] > 0) { this.life[i] = Math.max(0, this.life[i] - (dt * 3) / this.size); for (let k = 0; k < 3; k++) this.at[i * 3 + k] += this.speed[i * 3 + k] * dt; }
    this.owed = from ? this.owed + dt * 420 * amount : 0;
    while (from && this.owed >= 1) {
      this.owed--;
      const i = (this.next = (this.next + 1) % this.most), n = from[Math.floor(Math.random() * from.length)], fast = (7 + Math.random() * 5) * Math.sqrt(this.size), late = Math.random() * dt;
      this.life[i] = 0.75 + Math.random() * 0.25;
      for (const [k, a] of (["x", "y", "z"] as const).entries()) { const v = with_[a] + (out[a] + (Math.random() - 0.5) * 0.32) * fast; this.speed[i * 3 + k] = v; this.at[i * 3 + k] = n[a] + (v - with_[a]) * late; }
    }
    this.points.geometry.attributes.position.needsUpdate = this.points.geometry.attributes.life.needsUpdate = true;
  }
}

/** The faulty thruster: cones on every side, and a lamp that flashes before it fires. */
export function drawThruster(fault: Fault) {
  const group = new THREE.Group(), lamp = new THREE.MeshStandardMaterial({ color: "#5a0f0a", emissive: "#ff1204", emissiveIntensity: 0, roughness: 0.3 });
  const cone = new THREE.CylinderGeometry(0.035, 0.085, 0.15, 18, 1, true);
  for (const d of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) {
    const m = new THREE.Mesh(cone.clone().applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3(...d))), LOOKS.gunmetal);
    m.position.set(d[0] * 0.23, 0, d[2] * 0.23); m.castShadow = true; group.add(m);
  }
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 20, 12), lamp), foot = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.05, 20), LOOKS.dark);
  bulb.position.y = 0.2; foot.position.y = 0.17; group.add(bulb, foot);
  let time = 0;
  return { group, update: (dt: number) => {
    time += dt;
    if (fault.repaired) { lamp.color.set("#0c4a1c"); lamp.emissive.set("#22e060"); lamp.emissiveIntensity = 1.2; return; }
    lamp.emissiveIntensity = fault.phase === "warn" && fault.big ? (time * 5 % 1 < 0.5 ? 1.7 : 0.15) : fault.phase === "push" ? 1.7 : 0.15;
  } };
}

const HEX = new THREE.CylinderGeometry(0.03, 0.03, 0.028, 6).translate(0, 0.018, 0), WASHER = new THREE.CylinderGeometry(0.042, 0.042, 0.006, 20).translate(0, 0.004, 0), SHAFT = new THREE.CylinderGeometry(0.013, 0.013, 0.06, 8).translate(0, -0.02, 0);
const BOLT = mergeGeometries([HEX, SHAFT])!; // one piece each, because every piece costs time to draw
const MARK = new THREE.BoxGeometry(0.008, 0.004, 0.026).translate(0, 0.033, 0.013);
/** Four bolt heads on a panel. They rise as they come loose. */
export function drawBolts(p: Panel) {
  const bolts = p.bolts.map((b) => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(BOLT.clone(), LOOKS.gunmetal), new THREE.Mesh(MARK.clone(), LOOKS.rail));
    g.position.set(b.local.x, b.local.y - 0.005, b.local.z);
    return g;
  });
  const group = new THREE.Group();
  group.add(new THREE.Mesh(mergeGeometries(p.bolts.map((b) => WASHER.clone().translate(b.local.x, b.local.y - 0.005, b.local.z)))!, LOOKS.ladder), ...bolts);
  group.traverse((o) => { if (o instanceof THREE.Mesh) o.receiveShadow = true; });
  return { group, update: () => p.bolts.forEach((b, i) => { bolts[i].rotation.y = -b.angle; bolts[i].position.y = b.local.y - 0.005 + (1 - b.angle / TURNS) * 0.032; }) };
}

/** Lies along +Y from the bolt to the end of the handle, with the bolt's axis along Z. */
export function drawWrench(): THREE.Group {
  const flat = { rot: axisAngle(v3(1), Math.PI / 2) };
  return drawParts([
    part("cylinder", v3(0.062, 0.05), v3(), "gunmetal", flat), part("cylinder", v3(0.045, 0.075), v3(0, 0, 0.01), "strut", flat), part("box", v3(0.05, 0.1, 0.034), v3(0, 0.085, 0), "gunmetal"),
    part("cylinder", v3(0.017, 0.34), v3(0, 0.24, 0), "strut"), part("cylinder", v3(0.024, 0.17), v3(0, 0.37, 0), "dark"), part("cylinder", v3(0.027, 0.022), v3(0, 0.28, 0), "ladder"), part("cylinder", v3(0.027, 0.022), v3(0, 0.46, 0), "ladder"),
  ]);
}

/** Three fingers on the robot hand. */
export function drawClaw(arm: RobotArm) {
  const fingers = [0, 1, 2].map((i) => {
    const turn = new THREE.Group(), root = new THREE.Group(), tip = new THREE.Group();
    turn.rotation.y = (i / 3) * Math.PI * 2; root.position.set(0, 0.3, 0.15);
    root.add(drawParts([part("box", v3(0.07, 0.26, 0.06), v3(0, 0.12, 0), "gunmetal"), part("cylinder", v3(0.045, 0.1), v3(), "strut", { rot: axisAngle(v3(0, 0, 1), Math.PI / 2) })]));
    tip.position.y = 0.25;
    tip.add(drawParts([part("box", v3(0.06, 0.24, 0.045), v3(0, 0.11, 0), "casing"), part("box", v3(0.05, 0.16, 0.02), v3(0, 0.13, -0.03), "dark"), part("cylinder", v3(0.036, 0.08), v3(), "ladder", { rot: axisAngle(v3(0, 0, 1), Math.PI / 2) })]));
    root.add(tip); turn.add(root);
    return { turn, root, tip };
  });
  const group = new THREE.Group();
  group.add(...fingers.map((f) => f.turn));
  group.traverse((o) => { o.castShadow = false; });
  let shut = 0;
  return { group, update: (dt: number) => {
    shut += ((arm.held ? 0.55 : arm.closed ? 1 : 0) - shut) * (1 - Math.exp(-9 * dt));
    for (const f of fingers) { f.root.rotation.x = 0.75 - shut * 0.65; f.tip.rotation.x = -0.6 - shut * 0.35; }
  } };
}
