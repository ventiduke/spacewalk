// Draws a line as a soft rope that floats when slack. Only for show: the simulation knows straight pieces.
import * as THREE from "three";

const NODES = 48, SIDES = 6;

export class Rope {
  mesh: THREE.Mesh;
  private at = Array.from({ length: NODES }, () => new THREE.Vector3());
  private old = Array.from({ length: NODES }, () => new THREE.Vector3());
  private fresh = true;

  constructor(radius: number, material: THREE.Material) {
    const geometry = new THREE.BufferGeometry(), index: number[] = [];
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(NODES * SIDES * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(NODES * SIDES * 3), 3).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < NODES - 1; i++) for (let s = 0; s < SIDES; s++) {
      const a = i * SIDES + s, b = i * SIDES + ((s + 1) % SIDES), c = a + SIDES, d = b + SIDES;
      index.push(a, c, b, b, c, d);
    }
    geometry.setIndex(index);
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.radius = radius;
  }
  private radius: number;

  /** `points` are the ends and every bend. `length` is how long the line really is. */
  update(points: THREE.Vector3[], length: number, dt: number) {
    const parts = points.slice(1).map((p, i) => p.distanceTo(points[i])), path = parts.reduce((a, b) => a + b, 0);
    const straight = (f: number, out: THREE.Vector3) => {
      let left = f * path, i = 0;
      while (i < parts.length - 1 && left > parts[i]) left -= parts[i++];
      return out.lerpVectors(points[i], points[i + 1], parts[i] > 1e-6 ? Math.min(1, left / parts[i]) : 0);
    };
    const pins = new Map<number, THREE.Vector3>([[0, points[0]], [NODES - 1, points.at(-1)!]]);
    let run = 0;
    for (let i = 1; i < points.length - 1; i++) { run += parts[i - 1]; const n = Math.round((run / Math.max(path, 1e-6)) * (NODES - 1)); if (n > 0 && n < NODES - 1) pins.set(n, points[i]); }

    if (this.fresh) { this.at.forEach((p, i) => { straight(i / (NODES - 1), p); p.y += Math.sin((i / (NODES - 1)) * Math.PI) * 0.02; this.old[i].copy(p); }); this.fresh = false; }
    const rest = Math.max(length, path) / (NODES - 1), t = new THREE.Vector3(), keep = Math.exp(-0.9 * Math.min(dt, 0.05));
    const taut = THREE.MathUtils.smoothstep(path / length, 0.94, 0.995);
    for (let i = 0; i < NODES; i++) {
      const p = this.at[i], o = this.old[i];
      t.subVectors(p, o).multiplyScalar(keep).clampLength(0, 0.2);
      o.copy(p);
      p.add(t);
    }
    for (let k = 0; k < 14; k++) {
      for (const [i, p] of pins) this.at[i].copy(p);
      for (let i = 0; i < NODES - 1; i++) {
        const a = this.at[i], b = this.at[i + 1], l = t.subVectors(b, a).length();
        if (l < 1e-6) continue;
        t.multiplyScalar(((l - rest) / l) * (l > rest ? 0.5 : 0.12));
        if (!pins.has(i)) a.add(t);
        if (!pins.has(i + 1)) b.sub(t);
      }
    }
    if (taut > 0) this.at.forEach((p, i) => p.lerp(straight(i / (NODES - 1), t), taut));
    this.shape();
  }

  private shape() {
    const position = this.mesh.geometry.attributes.position as THREE.BufferAttribute, normal = this.mesh.geometry.attributes.normal as THREE.BufferAttribute;
    const along = new THREE.Vector3(), side = new THREE.Vector3(1, 0, 0), over = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i < NODES; i++) {
      along.subVectors(this.at[Math.min(i + 1, NODES - 1)], this.at[Math.max(i - 1, 0)]);
      if (along.lengthSq() < 1e-10) along.set(0, 0, 1);
      along.normalize();
      side.addScaledVector(along, -side.dot(along));
      if (side.lengthSq() < 1e-4) side.set(along.y, along.z, along.x).addScaledVector(along, -(along.y * along.x + along.z * along.y + along.x * along.z));
      side.normalize();
      over.crossVectors(along, side);
      for (let s = 0; s < SIDES; s++) {
        const a = (s / SIDES) * Math.PI * 2;
        n.copy(side).multiplyScalar(Math.cos(a)).addScaledVector(over, Math.sin(a));
        normal.setXYZ(i * SIDES + s, n.x, n.y, n.z);
        position.setXYZ(i * SIDES + s, this.at[i].x + n.x * this.radius, this.at[i].y + n.y * this.radius, this.at[i].z + n.z * this.radius);
      }
    }
    position.needsUpdate = normal.needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); }
}
