// Draws anything made of parts. One mesh per look for each thing.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Part, Thing } from "../sim/space";
import { LOOKS, TILE } from "./looks";

/** Lays the surface over a part at its real size, starting at a different place on each part. */
function lay(g: THREE.BufferGeometry, p: Part): THREE.BufferGeometry {
  const tile = TILE[p.look], uv = g.attributes.uv, n = g.attributes.normal, at = g.attributes.position;
  if (!tile) return g;
  const { x, y, z } = p.size, whole = (l: number) => Math.max(1, Math.round(l / tile));
  const start = Math.abs(Math.sin(p.pos.x * 12.9 + p.pos.y * 78.2 + p.pos.z * 37.7) * 43.7), offX = p.look === "lattice" ? 0 : start % 1, offY = p.look === "lattice" ? 0 : (start * 7) % 1;
  for (let i = 0; i < uv.count; i++) {
    let u = uv.getX(i), v = uv.getY(i);
    if (p.shape === "box") {
      const ax = Math.abs(n.getX(i)) > 0.5, ay = Math.abs(n.getY(i)) > 0.5;
      u *= (ax ? z : x) / tile; v *= (ay ? z : y) / tile;
    } else if (p.shape === "torus") { u *= whole(2 * Math.PI * x); v *= whole(2 * Math.PI * y); }
    else if (p.shape === "sphere") { u *= whole(2 * Math.PI * x); v *= whole(Math.PI * x); }
    else if (p.shape !== "capsule" && Math.abs(n.getY(i)) > 0.99) { u = at.getX(i) / tile; v = at.getZ(i) / tile; }
    else { u *= whole(2 * Math.PI * x); v *= y / tile; }
    uv.setXY(i, u + offX, v + offY);
  }
  return g;
}

export function shape(p: Part): THREE.BufferGeometry {
  const { x, y, z } = p.size, thin = x < 0.2, round = x > 1 ? 56 : x > 0.4 ? 32 : 20;
  const g = p.shape === "box" ? new THREE.BoxGeometry(x, y, z)
    : p.shape === "sphere" ? new THREE.SphereGeometry(x, x > 1 ? 48 : 24, x > 1 ? 32 : 16)
    : p.shape === "cylinder" ? new THREE.CylinderGeometry(x, x, y, round)
    : p.shape === "frustum" ? new THREE.CylinderGeometry(z, x, y, round)
    : p.shape === "torus" ? new THREE.TorusGeometry(x, y, 36, 168).rotateX(Math.PI / 2)
    : new THREE.CapsuleGeometry(x, y, thin ? 2 : 12, thin ? 9 : 36);
  return lay(g, p).applyQuaternion(new THREE.Quaternion(p.rot.x, p.rot.y, p.rot.z, p.rot.w)).translate(p.pos.x, p.pos.y, p.pos.z);
}

export function drawParts(parts: Part[]): THREE.Group {
  const group = new THREE.Group(), looks = new Map<string, THREE.BufferGeometry[]>();
  for (const p of parts) if (!p.unseen) looks.set(p.look, [...(looks.get(p.look) ?? []), shape(p)]);
  for (const [look, pieces] of looks) {
    const merged = mergeGeometries(pieces.map((g) => (g.index ? g.toNonIndexed() : g)));
    if (!merged) throw new Error(`could not merge ${look}`);
    const mesh = new THREE.Mesh(merged, LOOKS[look] ?? LOOKS.test);
    mesh.receiveShadow = true;
    mesh.castShadow = look !== "beacon"; // too small to matter
    group.add(mesh);
  }
  return group;
}

/** Puts a drawing where its thing is, between the last two ticks. */
const a = new THREE.Quaternion(), b = new THREE.Quaternion();
export function place(object: THREE.Object3D, t: Thing, alpha: number) {
  const p = t.body.translation(), r = t.body.rotation(), o = t.prev;
  object.position.set(o.pos.x + (p.x - o.pos.x) * alpha, o.pos.y + (p.y - o.pos.y) * alpha, o.pos.z + (p.z - o.pos.z) * alpha);
  a.set(o.rot.x, o.rot.y, o.rot.z, o.rot.w);
  object.quaternion.copy(a.slerp(b.set(r.x, r.y, r.z, r.w), alpha));
}
