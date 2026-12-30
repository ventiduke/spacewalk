// The debug view: forces, grip points, lines and collision shapes.
import * as THREE from "three";
import { HARNESS, lookDir, pushLine, shoulder } from "../sim/astronaut";
import { linePoints } from "../sim/lines";
import type { Sim } from "../sim/sim";
import { posOf, toWorld } from "../sim/space";
import type { Vec } from "../sim/math";

const MAX = 600;
export class DebugView {
  group = new THREE.Group();
  private geometry = new THREE.BufferGeometry();
  private shapes = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: "#3fa7ff", transparent: true, opacity: 0.28, depthTest: false }));
  private count = 0;

  constructor() {
    for (const name of ["position", "color"]) this.geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(MAX * 6), 3));
    const lines = new THREE.LineSegments(this.geometry, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true }));
    lines.frustumCulled = this.shapes.frustumCulled = false;
    lines.renderOrder = 10;
    this.group.add(this.shapes, lines);
  }
  private line(a: Vec, b: Vec, color: string) {
    if (this.count >= MAX) return;
    const c = new THREE.Color(color), p = this.geometry.attributes.position, k = this.geometry.attributes.color, i = this.count++ * 2;
    p.setXYZ(i, a.x, a.y, a.z); p.setXYZ(i + 1, b.x, b.y, b.z);
    k.setXYZ(i, c.r, c.g, c.b); k.setXYZ(i + 1, c.r, c.g, c.b);
  }
  private arrow(from: Vec, v: Vec, scale: number, color: string) { this.line(from, { x: from.x + v.x * scale, y: from.y + v.y * scale, z: from.z + v.z * scale }, color); }
  private cross(p: Vec, r: number, color: string) {
    this.line({ ...p, x: p.x - r }, { ...p, x: p.x + r }, color);
    this.line({ ...p, y: p.y - r }, { ...p, y: p.y + r }, color);
    this.line({ ...p, z: p.z - r }, { ...p, z: p.z + r }, color);
  }

  update(sim: Sim) {
    this.count = 0;
    for (const a of sim.astronauts) {
      const p = posOf(a.thing);
      this.arrow(p, a.thing.body.linvel(), 1, "#7dff9a"); // green: where you are going in a second
      this.arrow(p, a.thing.body.angvel(), 0.4, "#c98bff"); // purple: spin axis
      this.arrow(p, lookDir(a), 0.8, "#ffffff");
      for (const h of a.hands) if (h.thing) {
        const g = toWorld(h.thing, h.local);
        this.cross(g, 0.08, h.carry ? "#ffe14d" : "#7dff9a");
        this.line(toWorld(a.thing, shoulder(h.side)), g, "#ffffff");
        this.arrow(g, h.force, 1 / 900, "#ff5a4a"); // red: pull of the hand on you, 1 m is 900 N
      }
      if (a.footing) { this.cross(toWorld(a.footing.thing, a.footing.local), 0.1, "#ffa53d"); this.arrow(p, pushLine(a), 2, "#ffa53d"); }
      for (const l of [a.tether, a.strap]) if (l) {
        const points = linePoints(l), color = l.tension > 1 ? "#ff5a4a" : "#4de1ff";
        points.forEach((q, i) => { if (i) this.line(points[i - 1], q, color); this.cross(q, 0.05, color); });
      }
      this.cross(toWorld(a.thing, HARNESS), 0.03, "#4de1ff");
    }
    this.geometry.setDrawRange(0, this.count * 2);
    this.geometry.attributes.position.needsUpdate = this.geometry.attributes.color.needsUpdate = true;
    const { vertices } = sim.space.world.debugRender();
    this.shapes.geometry.dispose();
    this.shapes.geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(vertices, 3));
  }
}
