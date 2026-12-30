// Draws anything made of parts. One flat material for each look, and one mesh per look for each thing.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Part, Thing } from "../sim/space";

function picture(width: number, height: number, paint: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  paint(canvas.getContext("2d")!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}
const label = (name: string, weight: string, back: string, ink: string) => picture(256, 256, (c) => {
  c.fillStyle = back; c.fillRect(0, 0, 256, 256);
  c.strokeStyle = ink; c.globalAlpha = 0.35; c.lineWidth = 5; c.strokeRect(12, 12, 232, 232); c.globalAlpha = 1;
  c.fillStyle = ink; c.textAlign = "center"; c.textBaseline = "middle";
  c.font = "700 62px system-ui, sans-serif"; c.fillText(weight, 128, 116);
  c.font = "600 26px system-ui, sans-serif"; c.fillText(name, 128, 172);
});

const solar = picture(256, 512, (c) => {
  c.fillStyle = "#0b1230"; c.fillRect(0, 0, 256, 512);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) { c.fillStyle = (x + y) % 2 ? "#14215c" : "#101a4c"; c.fillRect(x * 32 + 2, y * 32 + 2, 28, 28); }
  c.strokeStyle = "#8f98b4"; c.lineWidth = 2;
  for (let y = 0; y <= 4; y++) { c.beginPath(); c.moveTo(0, y * 128); c.lineTo(256, y * 128); c.stroke(); }
});
const hull = picture(512, 256, (c) => {
  c.fillStyle = "#d5d7da"; c.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) { c.fillStyle = ["#d9dbde", "#cfd2d6", "#dcdddf", "#c8ccd1"][(i * 3 + j * 5) % 4]; c.fillRect(i * 64 + 1, j * 64 + 1, 62, 62); }
  c.strokeStyle = "#8e949b"; c.lineWidth = 1.5;
  for (let i = 0; i < 8; i++) c.strokeRect(i * 64, -4, 64, 264);
  for (let j = 0; j < 4; j++) c.strokeRect(-4, j * 64, 520, 64);
});

const flat = (color: string, roughness = 0.7, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });

export const LOOKS: Record<string, THREE.MeshStandardMaterial> = {
  test: flat("#999999"),
  truss: flat("#c4c8cc", 0.45, 0.35),
  strut: flat("#8b9096", 0.5, 0.4),
  rail: flat("#f2b51d", 0.45, 0.1),
  ladder: flat("#ff6a26", 0.5, 0.05),
  module: flat("#ffffff", 0.5, 0.1, { map: hull }),
  hatch: flat("#767d86", 0.5, 0.5),
  solar: flat("#ffffff", 0.22, 0.3, { map: solar }),
  duck: flat("#ffd21f", 0.35),
  beak: flat("#ff7a1a", 0.5),
  thermos: flat("#2f9e76", 0.25, 0.5),
  dark: flat("#2b2f35", 0.6, 0.3),
  toolbox: flat("#ffffff", 0.45, 0.1, { map: label("TOOLS", "20 kg", "#c8321f", "#ffffff") }),
  battery: flat("#ffffff", 0.55, 0.05, { map: label("BATTERY", "200 kg", "#2f6fb5", "#ffffff") }),
  tank: flat("#ffffff", 0.4, 0.15, { map: label("FUEL", "5,000 kg", "#d9d2c4", "#3a342b") }),
  suit: flat("#e9e9e6", 0.85),
  suit2: flat("#e9e9e6", 0.85),
  stripe: flat("#d8432b", 0.7),
  glove: flat("#868d96", 0.8),
  boot: flat("#5a6068", 0.75),
  pack: flat("#cfd2d4", 0.6, 0.1),
  visor: flat("#c98a1c", 0.12, 0.95),
};
LOOKS.tank.map!.repeat.set(3, 1);

export function shape(p: Part): THREE.BufferGeometry {
  const { x, y, z } = p.size, thin = x < 0.2;
  const g = p.shape === "box" ? new THREE.BoxGeometry(x, y, z)
    : p.shape === "sphere" ? new THREE.SphereGeometry(x, 20, 14)
    : p.shape === "cylinder" ? new THREE.CylinderGeometry(x, x, y, x > 1 ? 48 : 20)
    : new THREE.CapsuleGeometry(x, y, thin ? 2 : 10, thin ? 8 : 28);
  return g.applyQuaternion(new THREE.Quaternion(p.rot.x, p.rot.y, p.rot.z, p.rot.w)).translate(p.pos.x, p.pos.y, p.pos.z);
}

export function drawParts(parts: Part[]): THREE.Group {
  const group = new THREE.Group(), looks = new Map<string, THREE.BufferGeometry[]>();
  for (const p of parts) looks.set(p.look, [...(looks.get(p.look) ?? []), shape(p)]);
  for (const [look, pieces] of looks) {
    const merged = mergeGeometries(pieces.map((g) => (g.index ? g.toNonIndexed() : g)));
    if (!merged) throw new Error(`could not merge ${look}`);
    const mesh = new THREE.Mesh(merged, LOOKS[look] ?? LOOKS.test);
    mesh.castShadow = mesh.receiveShadow = true;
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
