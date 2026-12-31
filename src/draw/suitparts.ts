// The parts of the spacesuit, after the reference sheet. Made in code: cloth is lofted and creased, hard parts are bevelled.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { assemble, crease, fbm, loft, move, noise, ribbon, Surface, type Piece, type Ring } from "./paint";

const WHITE = "#cbc8c0", BLUE = "#2c4d86", NAVY = "#2b3648";
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const mat = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);

const plain = (o: THREE.MeshStandardMaterialParameters) => { const m = mat(o); m.userData.plain = true; return m; };

/** Cloth with folds that gather towards the ends given in `gather` (0 to 1 along the piece). */
const cloth = (s: Surface, gather: number[], amount = 1, sx = 5, sy = 22) => mat({
  ...s.finish({
    bump: 4,
    relief: (u, v) => {
      const near = Math.max(0.22, ...gather.map((g) => 1 - Math.min(1, Math.abs(1 - v - g) / 0.3)));
      const fold = crease(u * sx + noise(u * 4, v * 6, 4, 6) * 0.6, v * sy, sx, sy) * 0.5 + crease(u * sx * 2, v * sy * 1.7, sx * 2, 64) * 0.22;
      return (fold - 0.4) * near * 0.75 * amount + ((Math.floor(u * s.w) + Math.floor(v * s.t)) % 2) * 0.022 + fbm(u * 24, v * 24, 24, 2) * 0.05;
    },
    dirt: (u, v) => 0.95 + fbm(u * 5, v * 5, 5, 4) * 0.26,
    rough: () => 0.88,
  }),
});
const folds = (gather: number[], size: number, sx = 5, sy = 14) => (u: number, v: number) => {
  const near = Math.max(0.15, ...gather.map((g) => 1 - Math.min(1, Math.abs(v - g) / 0.32)));
  return (crease(u * sx + v * 0.7, v * sy, sx, 64) - 0.35) * near * size;
};

function flag(s: Surface, x: number, y: number, w: number, h: number) {
  s.rect(x - 0.006, y - 0.004, w + 0.012, h + 0.008, "#e8e6e0", 0.25);
  for (let i = 0; i < 13; i++) s.rect(x, y + (h * i) / 13, w, h / 13 + 0.0005, i % 2 ? "#e9e7e2" : "#a82a33");
  s.rect(x, y, w * 0.42, (h * 7) / 13, "#27396b");
  for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) s.dot(x + w * (0.05 + i * 0.08), y + h * (0.07 + j * 0.13), 0.0028, "#f2f2f2");
}

/** Gold over glass. main.ts gives it something to mirror. */
export const VISOR = new THREE.MeshStandardMaterial({ color: "#d79a35", metalness: 1, roughness: 0.05 });

type Materials = ReturnType<typeof newMaterials>;
const shelf = new Map<string, Materials>();
const makeMaterials = (accent: string): Materials => { let m = shelf.get(accent); if (!m) shelf.set(accent, (m = newMaterials(accent))); return m; };
function newMaterials(accent: string) {
  const hard = new Surface(512, 512, "#cfcec9");
  for (let i = 1; i < 4; i++) { hard.path([[i / 4, 0], [i / 4, 1]], 0.004, "rgba(70,70,70,.55)", -0.6); hard.path([[0, i / 4], [1, i / 4]], 0.004, "rgba(70,70,70,.55)", -0.6); }
  const shell = mat({ ...hard.finish({ bump: 1.4, relief: (u, v) => fbm(u * 6, v * 6, 6, 3) * 0.05, dirt: (u, v) => 0.97 + fbm(u * 7, v * 7, 7, 4) * 0.12, rough: (u, v) => 0.36 + fbm(u * 9, v * 9, 9, 3) * 0.2 }) });
  const web = new Surface(64, 128, "#a3a5a6");
  const webbing = mat({ ...web.finish({ bump: 2, relief: (u, v) => Math.sin(v * 128 * 0.8) * 0.12 * Math.sin(u * 40), rough: () => 0.85 }) });
  return {
    shell, webbing,
    blue: plain({ color: BLUE, roughness: 0.75 }), navy: plain({ color: NAVY, roughness: 0.8 }), dark: plain({ color: "#1c2026", roughness: 0.5, metalness: 0.2 }),
    accent: plain({ color: accent, roughness: 0.65 }), metal: plain({ color: "#b4b7ba", roughness: 0.3, metalness: 0.95 }), grey: plain({ color: "#83888d", roughness: 0.55, metalness: 0.1 }),
    red: plain({ color: "#8f1f22", roughness: 0.35, metalness: 0.3 }), bluecap: plain({ color: "#1f4fa3", roughness: 0.35, metalness: 0.3 }),
    visor: VISOR,
    lamp: mat({ color: "#ffffff", emissive: "#dfeaff", emissiveIntensity: 3 }),
    white: plain({ color: WHITE, roughness: 0.85 }),
  };
}

function torsoCloth(accent: string) {
  const s = new Surface(1024, 1024, WHITE);
  // Around: 0 back, .25 right, .5 front, .75 left. Down: 0 neck, 1 crotch.
  for (const x of [0.25, 0.75]) {
    s.rect(x - 0.045, 0.2, 0.09, 0.52, BLUE, 0.12, 0.01);
    s.seam([[x - 0.046, 0.18], [x - 0.046, 0.74]]); s.seam([[x + 0.044, 0.18], [x + 0.044, 0.74]]);
    s.rect(x - 0.05, 0.0, 0.1, 0.13, accent, 0.1);
  }
  s.rect(0.492, 0.2, 0.016, 0.58, BLUE, 0.3); s.path([[0.5, 0.2], [0.5, 0.78]], 0.0025, "#c9ccd0", 0.5); // zip
  for (const m of [1, -1]) { // straps from the hips to between the legs
    s.path([[0.5 + m * 0.24, 0.66], [0.5 + m * 0.1, 0.84], [0.5 + m * 0.03, 0.97]], 0.022, BLUE, 0.35);
    s.path([[0.5 + m * 0.5, 0.86], [0.5 + m * 0.34, 0.8], [0.5 + m * 0.24, 0.66]], 0.02, BLUE, 0.3);
    s.seam([[0.5 + m * 0.1, 0.3], [0.5 + m * 0.12, 0.62]]);
  }
  s.rect(0, 0.655, 1, 0.022, "#c4c1ba", 0.35); s.seam([[0, 0.65], [1, 0.65]]); s.seam([[0, 0.682], [1, 0.682]]);
  s.rect(0.45, 0.86, 0.1, 0.075, "#d7d5cf", 0.5, 0.012); for (const m of [-1, 1]) s.dot(0.5 + m * 0.035, 0.88, 0.005, "#8b8f93", 0.8);
  return cloth(s, [0.34, 0.05], 0.9, 6, 20);
}

/** The torso with helmet, pack, chest console, straps and hoses. The middle of the body is at 0. */
export function buildTorso(accent: string): THREE.Group {
  const m = makeMaterials(accent), out: Piece[] = [];
  const add = (material: THREE.Material, g: THREE.BufferGeometry) => out.push([material, g]);
  const box = (material: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, r = 0.012, rx = 0, ry = 0, rz = 0) => add(material, move(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), x, y, z, rx, ry, rz));
  const disc = (material: THREE.Material, r: number, d: number, x: number, y: number, z: number, rx = Math.PI / 2, rz = 0, r2 = r) => add(material, move(new THREE.CylinderGeometry(r, r2, d, 28), x, y, z, rx, 0, rz));

  const rings: Ring[] = [
    { y: -0.44, rx: 0.07, rz: 0.09 }, { y: -0.4, rx: 0.15, rz: 0.135 }, { y: -0.32, rx: 0.205, rz: 0.165, square: 2.3 }, { y: -0.2, rx: 0.208, rz: 0.17, square: 2.4 },
    { y: -0.07, rx: 0.198, rz: 0.162, square: 2.4 }, { y: 0.06, rx: 0.212, rz: 0.17, square: 2.6 }, { y: 0.2, rx: 0.235, rz: 0.182, square: 2.8 },
    { y: 0.32, rx: 0.232, rz: 0.178, square: 2.7 }, { y: 0.4, rx: 0.19, rz: 0.158, square: 2.3 }, { y: 0.46, rx: 0.14, rz: 0.142 },
  ];
  add(torsoCloth(accent), loft(rings, 52, 48, folds([0.36, 0.12], 0.011, 7, 16)));

  // Neck: a blue collar and a metal lock ring.
  add(m.blue, move(new THREE.TorusGeometry(0.158, 0.026, 14, 48), 0, 0.45, -0.005, Math.PI / 2));
  disc(m.metal, 0.166, 0.022, 0, 0.476, -0.005, 0);
  disc(m.shell, 0.172, 0.02, 0, 0.497, -0.005, 0);

  // Helmet: a shell, a big gold visor that bulges out of it, and a rim where they meet.
  const hy = 0.645;
  add(m.shell, move(new THREE.SphereGeometry(0.195, 40, 26).scale(0.97, 1.03, 1.06), 0, hy, 0.012));
  add(m.visor, move(new THREE.SphereGeometry(0.171, 48, 32).scale(1, 1.02, 1), 0, hy - 0.004, -0.06));
  add(m.shell, move(new THREE.TorusGeometry(0.155, 0.017, 10, 48).scale(1, 1.04, 1.1), 0, hy, -0.114));
  add(m.dark, move(new THREE.TorusGeometry(0.146, 0.009, 8, 48).scale(1, 1.04, 1), 0, hy, -0.131));
  box(m.shell, 0.13, 0.03, 0.2, 0, hy + 0.198, -0.02, 0.014, 0.06); // brow
  for (const s of [-1, 1]) {
    box(m.shell, 0.05, 0.115, 0.095, s * 0.208, hy + 0.07, -0.052, 0.014, 0, s * 0.1);
    for (const y of [0.03, -0.025]) { disc(m.dark, 0.019, 0.02, s * 0.211, hy + 0.07 + y, -0.1); disc(y > 0 ? m.lamp : m.metal, 0.014, 0.008, s * 0.211, hy + 0.07 + y, -0.11); }
    disc(m.shell, 0.052, 0.035, s * 0.197, hy - 0.035, 0.0, 0, Math.PI / 2); disc(m.grey, 0.034, 0.045, s * 0.199, hy - 0.035, 0.0, 0, Math.PI / 2);
    disc(m.metal, 0.012, 0.03, s * 0.15, hy - 0.13, -0.1, 0.6);
  }
  box(m.blue, 0.11, 0.09, 0.05, 0, hy - 0.13, 0.165, 0.01, -0.35); box(m.shell, 0.05, 0.05, 0.03, 0, hy - 0.05, 0.215, 0.008); disc(m.dark, 0.013, 0.012, 0, hy - 0.05, 0.232);

  // Chest console.
  const face = new Surface(512, 384, "#d3d3cf");
  face.rect(0.03, 0.03, 0.42, 0.42, "#c6c8c6", 0.4, 0.02); face.rect(0.5, 0.03, 0.46, 0.36, "#cfd0cc", 0.35, 0.02);
  face.fill([[0.24, 0.07], [0.09, 0.41], [0.39, 0.41]], "#16254b", 0.6); face.path([[0.24, 0.09], [0.11, 0.395], [0.37, 0.395]], 0.012, "#d9dde4", 0.7, true); face.fill([[0.24, 0.17], [0.19, 0.35], [0.24, 0.31], [0.29, 0.35]], "#8fb5ff");
  face.rect(0.56, 0.1, 0.32, 0.22, "#c4531c", 0.2, 0.01); for (const y of [0.15, 0.2, 0.25]) face.rect(0.6, y, 0.24, 0.018, "#ffd9a8");
  for (let i = 0; i < 6; i++) { face.rect(0.07 + i * 0.085, 0.66, 0.06, 0.24, i % 2 ? "#33373c" : "#14161a", -0.6, 0.006); face.rect(0.08 + i * 0.085, 0.7, 0.04, 0.05, "#8d9298", 0.2); }
  for (let i = 0; i < 3; i++) { face.rect(0.09 + i * 0.1, 0.53, 0.07, 0.06, "#e7e7e3", 0.5, 0.006); }
  face.rect(0.42, 0.52, 0.2, 0.08, "#0d2a1e", -0.3, 0.004); face.text("4.3  98%", 0.52, 0.562, 0.042, "#7dffb0", 600);
  for (const [x, y] of [[0.02, 0.03], [0.98, 0.03], [0.02, 0.97], [0.98, 0.97]]) face.dot(x, y, 0.009, "#777", -0.5);
  const console_ = mat({ ...face.finish({ bump: 2.2, relief: (u, v) => fbm(u * 8, v * 8, 8, 3) * 0.04, dirt: (u, v) => 0.96 + fbm(u * 6, v * 6, 6, 4) * 0.16, rough: (u, v) => 0.42 + fbm(u * 6, v * 6, 6, 3) * 0.2 }) });
  box(m.shell, 0.31, 0.2, 0.075, 0, 0.17, -0.205, 0.018); box(m.shell, 0.24, 0.05, 0.06, 0, 0.285, -0.2, 0.012);
  add(console_, move(new THREE.PlaneGeometry(0.29, 0.182), 0, 0.17, -0.2437, 0, Math.PI));
  disc(m.metal, 0.026, 0.02, -0.095, 0.135, -0.25); disc(m.dark, 0.018, 0.026, -0.095, 0.135, -0.25);
  for (const s of [-1, 1]) box(m.grey, 0.022, 0.05, 0.022, s * 0.07, 0.315, -0.205, 0.005);

  // Hoses from the belly round to the pack.
  const ribs = new Surface(64, 512, "#c9c7c0"), hose = mat({ ...ribs.finish({ bump: 3, relief: (_, v) => Math.sin(v * Math.PI * 2 * 60) * 0.3, rough: () => 0.7 }) });
  for (const s of [-1, 1]) for (const [i, y] of [0.005, -0.075].entries()) {
    const cap = s > 0 && i === 0 ? m.red : s < 0 && i === 0 ? m.bluecap : m.red;
    disc(m.metal, 0.03, 0.012, s * 0.1, y, -0.167); disc(cap, 0.024, 0.04, s * 0.1, y, -0.185); disc(m.metal, 0.017, 0.02, s * 0.1, y, -0.21);
    const curve = new THREE.CatmullRomCurve3([V(s * 0.1, y, -0.2), V(s * 0.125, y - 0.01, -0.24), V(s * 0.2, y - 0.045, -0.2), V(s * 0.262, y - 0.03, -0.06), V(s * 0.255, y + 0.02, 0.1), V(s * 0.2, y + 0.04, 0.22)]);
    const g = new THREE.TubeGeometry(curve, 48, 0.0165, 10); const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getY(k), uv.getX(k));
    add(hose, g);
  }

  // Shoulder and waist straps with buckles.
  for (const s of [-1, 1]) {
    add(m.webbing, ribbon([V(s * 0.115, 0.1, -0.19), V(s * 0.125, 0.3, -0.2), V(s * 0.13, 0.415, -0.12), V(s * 0.13, 0.445, 0.02), V(s * 0.13, 0.4, 0.17)],
      [V(0, 0, -1), V(0, 0.2, -1), V(0, 0.8, -0.6), V(0, 1, 0), V(0, 0.7, 0.7)], 0.05, 0.01));
    box(m.grey, 0.066, 0.05, 0.022, s * 0.126, 0.325, -0.205, 0.008, 0.25); box(m.metal, 0.044, 0.012, 0.03, s * 0.126, 0.327, -0.208, 0.004, 0.25);
    add(m.webbing, ribbon([V(s * 0.12, 0.08, -0.2), V(s * 0.21, 0.05, -0.14), V(s * 0.25, 0.04, 0), V(s * 0.22, 0.05, 0.18)], [V(0, 0, -1), V(s, 0, -0.8), V(s, 0, 0), V(s, 0, 0.6)], 0.042, 0.01));
    box(m.grey, 0.05, 0.05, 0.026, s * 0.2, 0.052, -0.158, 0.008, 0, s * 0.75);
    // Hip pouches and a ring to clip onto.
    box(m.blue, 0.05, 0.15, 0.12, s * 0.222, -0.27, 0.0, 0.016); box(m.blue, 0.056, 0.05, 0.126, s * 0.224, -0.21, 0.0, 0.012); disc(m.metal, 0.007, 0.01, s * 0.255, -0.222, 0, 0, Math.PI / 2);
  }
  add(m.metal, move(new THREE.TorusGeometry(0.026, 0.006, 8, 24), 0, -0.11, -0.185)); box(m.metal, 0.05, 0.028, 0.016, 0, -0.085, -0.178, 0.005);

  // Life support pack: a bevelled shell with a painted back.
  const w = 0.27, t = 0.36, k = 0.075, shape = new THREE.Shape();
  shape.moveTo(-w + k, -t); shape.lineTo(w - k, -t); shape.lineTo(w - 0.02, -t + k * 1.5); shape.lineTo(w, t - k); shape.lineTo(w - k, t); shape.lineTo(-w + k, t); shape.lineTo(-w, t - k); shape.lineTo(-w + 0.02, -t + k * 1.5); shape.closePath();
  const pack = new THREE.ExtrudeGeometry(shape, { depth: 0.13, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 5, bevelOffset: -0.035 });
  const uv = pack.attributes.uv, p = pack.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / (2 * w) + 0.5, p.getY(i) / (2 * t) + 0.5);
  const back = new Surface(768, 1024, "#c8c7c2");
  back.rect(0.22, 0.13, 0.56, 0.72, "#d2d1cb", 0.35, 0.02);
  back.rect(0.33, 0.045, 0.34, 0.1, "#7d8287", -0.4, 0.012); for (let i = 0; i < 6; i++) back.rect(0.345, 0.053 + i * 0.0145, 0.31, 0.008, "#2c3035", -0.9, 0.003);
  for (const s of [-1, 1]) {
    const x = (v: number) => 0.5 + s * v;
    back.path([[x(0.46), 0.17], [x(0.33), 0.29], [x(0.33), 0.58], [x(0.46), 0.72]], 0.038, BLUE, 0.45);
    back.rect(Math.min(x(0.395), x(0.355)), 0.32, 0.04, 0.23, accent, 0.4, 0.006);
    for (const y of [0.16, 0.82]) { back.dot(x(0.24), y, 0.017, "#8c9196", 0.5); back.dot(x(0.24), y, 0.008, "#3a3d42", -0.4); }
    back.path([[x(0.28), 0.14], [x(0.28), 0.84]], 0.004, "rgba(60,60,60,.6)", -0.7);
  }
  back.fill([[0.34, 0.86], [0.66, 0.86], [0.76, 1], [0.24, 1]], "#6d7277", 0.2); back.rect(0.44, 0.9, 0.12, 0.018, "#25282c", -0.6);
  back.text("PLSS-9", 0.5, 0.24, 0.035, "#5a5e63", 700); back.text("CAUTION  O2 UNDER PRESSURE", 0.5, 0.79, 0.019, "#a8401c", 700);
  const plss = mat({ ...back.finish({ bump: 2, relief: (u, v) => fbm(u * 7, v * 7, 7, 3) * 0.04, dirt: (u, v) => 0.95 + fbm(u * 5, v * 5, 5, 5) * 0.2, rough: (u, v) => 0.4 + fbm(u * 8, v * 8, 8, 3) * 0.22 }) });
  add(plss, move(pack, 0, 0.12, 0.2));
  for (const s of [-1, 1]) { box(m.grey, 0.02, 0.2, 0.09, s * 0.258, 0.16, 0.27, 0.01); disc(m.dark, 0.02, 0.02, s * 0.264, 0.34, 0.27, 0, Math.PI / 2); box(m.accent, 0.012, 0.018, 0.07, s * 0.262, 0.4, 0.27, 0.004); }
  box(m.grey, 0.16, 0.022, 0.04, 0, 0.492, 0.28, 0.01); // carry handle
  // Jet nozzles at the corners of the pack: NOZZLES in suit.ts lists the same places.
  for (const s of [-1, 1]) for (const y of [0.4, -0.16]) {
    box(m.shell, 0.075, 0.09, 0.09, s * 0.285, y, 0.27, 0.014); box(m.accent, 0.078, 0.014, 0.092, s * 0.285, y + (y > 0 ? -0.036 : 0.036), 0.27, 0.004);
    for (const [dx, dy, dz] of [[s, 0, 0], [0, y > 0 ? 1 : -1, 0], [0, 0, 1], [0, 0, -1]]) add(m.metal, new THREE.CylinderGeometry(0.02, 0.011, 0.034, 14, 1, true).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), V(dx, dy, dz))).translate(s * 0.285 + dx * 0.05, y + dy * 0.058, 0.27 + dz * 0.058));
  }
  return assemble(out);
}

export interface LimbSet { upperArm: THREE.Group; elbow: THREE.Group; foreArm: THREE.Group; thigh: THREE.Group; knee: THREE.Group; shin: THREE.Group; boot: THREE.Group; hand: THREE.Group }
export const ARM = { upper: 0.37, fore: 0.35, wrist: 0.1 }, LEG = { thigh: 0.45, shin: 0.45, ankle: 0.1 };

/** Limbs run along +Y from the joint nearest the body. +Z is the back of an elbow, and -Z the front of a knee. `side` is -1 for left. */
export function buildLimbs(side: -1 | 1, accent: string): LimbSet {
  const m = makeMaterials(accent), outer = side > 0 ? 0.75 : 0.25; // where the outside of the limb is, around it
  /** An elbow or knee: folded cloth, with a ribbed pad on the outside. `at` is where the pad's middle is, around the joint. */
  const ribbed = (radius: number, half: number, at: number) => {
    const s = new Surface(512, 256, WHITE), pads = at === 0 ? [0, 1] : [at], wide = 0.21;
    const inside = (u: number) => Math.max(...pads.map((c) => 1 - Math.min(1, Math.abs(u - c) / wide)));
    for (const c of pads) { s.rect(c - wide, 0.13, wide * 2, 0.74, "#8f9296", 0.5, 0.05); s.rect(c - wide + 0.014, 0.16, wide * 2 - 0.028, 0.68, NAVY, 0.7, 0.045); }
    const material = mat({ ...s.finish({ bump: 3, relief: (u, v) => {
      const pad = inside(u) > 0.04 && v > 0.14 && v < 0.86;
      return pad ? Math.abs(Math.sin((v - 0.14) / 0.72 * Math.PI * 5)) * 0.55 : (crease(u * 6 + noise(u * 5, v * 5, 5) * 0.5, v * 11, 6, 11) - 0.4) * 0.6;
    }, dirt: (u, v) => 0.94 + fbm(u * 4, v * 4, 4, 3) * 0.24, rough: () => 0.82 }) });
    const rings = Array.from({ length: 13 }, (_, i) => { const t = (i / 12) * 2 - 1; return { y: t * half, rx: radius * Math.sqrt(1 - (t * 0.6) ** 2) }; });
    return assemble([[material, loft(rings, 32, 30, (u, v) => (inside(u) > 0.04 && Math.abs(v - 0.5) < 0.37 ? 0.008 + Math.abs(Math.sin((v - 0.13) / 0.74 * Math.PI * 5)) * 0.004 : (crease(u * 6, v * 5, 6, 64) - 0.4) * 0.01))]]);
  };

  // Upper arm: orange shoulder, a flag or patch, an orange band.
  const u = new Surface(512, 512, WHITE);
  u.rect(0, 0.84, 1, 0.16, accent, 0.15); u.seam([[0, 0.835], [1, 0.835]]);
  u.rect(0, 0.27, 1, 0.075, accent, 0.4); u.seam([[0, 0.262], [1, 0.262]]); u.seam([[0, 0.352], [1, 0.352]]);
  // The picture is upside down on the arm, because the arm runs downwards.
  for (const c of [u.c]) { c.save(); c.translate(outer * 512, 0.58 * 512); c.rotate(Math.PI); c.translate(-outer * 512, -0.58 * 512); }
  if (side < 0) flag(u, outer - 0.13, 0.5, 0.26, 0.16);
  else { u.dot(outer, 0.58, 0.085, "#c9a227", 0.3); u.dot(outer, 0.58, 0.075, "#1c3a70", 0.3); u.fill([[outer, 0.52], [outer - 0.045, 0.63], [outer, 0.605], [outer + 0.045, 0.63]], "#e8eefc"); }
  u.c.restore();
  const upperArm = assemble([[cloth(u, [0.9, 0.12], 1.1), loft([{ y: -0.1, rx: 0.05 }, { y: -0.075, rx: 0.088 }, { y: -0.02, rx: 0.118 }, { y: 0.05, rx: 0.12 }, { y: 0.14, rx: 0.109 }, { y: 0.225, rx: 0.103 }, { y: 0.3, rx: 0.098 }, { y: 0.35, rx: 0.092 }], 30, 30, folds([0.85, 0.35], 0.009))]]);

  // Forearm: a double cuff, a wrist display on the left, a checklist on the right.
  const f = new Surface(512, 512, WHITE);
  f.rect(0, 0.0, 1, 0.09, BLUE, 0.4); f.seam([[0, 0.1], [1, 0.1]]); f.seam([[0, 0.45], [1, 0.45]]); f.seam([[0, 0.9], [1, 0.9]]);
  f.rect(outer - 0.02, 0.5, 0.04, 0.4, accent, 0.15);
  const fore: Piece[] = [[cloth(f, [0.1, 0.5], 0.9), loft([{ y: 0.0, rx: 0.086 }, { y: 0.03, rx: 0.094 }, { y: 0.1, rx: 0.096 }, { y: 0.17, rx: 0.09 }, { y: 0.185, rx: 0.081 }, { y: 0.27, rx: 0.075 }, { y: 0.33, rx: 0.07 }, { y: 0.345, rx: 0.066 }], 30, 30, folds([0.15, 0.5], 0.007))]];
  const ox = side > 0 ? -1 : 1; // the outside of the arm, in its own directions
  fore.push([m.shell, move(new RoundedBoxGeometry(0.03, 0.115, 0.085, 3, 0.01), ox * 0.082, 0.25, 0, 0, 0, ox * 0.06)]);
  if (side < 0) {
    const d = new Surface(128, 192, "#0b1726");
    d.rect(0.08, 0.06, 0.84, 0.2, "#17406b"); for (let i = 0; i < 6; i++) d.rect(0.1, 0.34 + i * 0.09, 0.25 + ((i * 37) % 50) / 100, 0.035, i % 3 ? "#6fd3ff" : "#ffb55a");
    const screen = d.finish({ bump: 0.1, rough: () => 0.15 });
    fore.push([mat({ map: screen.map, emissiveMap: screen.map, emissive: "#ffffff", emissiveIntensity: 0.9, roughness: 0.15 }), move(new THREE.PlaneGeometry(0.066, 0.092), 0.0985, 0.25, 0, 0, Math.PI / 2, 0)]);
  } else fore.push([m.webbing, move(new RoundedBoxGeometry(0.014, 0.085, 0.066, 2, 0.004), ox * 0.1, 0.25, 0)]);
  const foreArm = assemble(fore);

  // Leg: side stripe, pocket, folds behind the knee, a blue patch on the calf.
  const h = new Surface(512, 768, WHITE);
  h.rect(outer - 0.028, 0, 0.056, 1, accent, 0.2); h.rect(outer - 0.05, 0.62, 0.1, 0.38, BLUE, 0.25, 0.01);
  h.seam([[outer - 0.03, 0], [outer - 0.03, 1]]); h.seam([[outer + 0.028, 0], [outer + 0.028, 1]]); h.seam([[0, 0.12], [1, 0.12]]); h.seam([[0.0, 0.6], [0.55, 0.52], [1, 0.6]]);
  const px = side > 0 ? -0.05 : 0.05;
  const thigh = assemble([[cloth(h, [0.92, 0.1], 1.1), loft([{ y: -0.1, rx: 0.07 }, { y: -0.06, rx: 0.12 }, { y: 0.0, rx: 0.142 }, { y: 0.09, rx: 0.143 }, { y: 0.2, rx: 0.134 }, { y: 0.32, rx: 0.122 }, { y: 0.4, rx: 0.114 }, { y: 0.43, rx: 0.108 }], 32, 36, folds([0.9, 0.2], 0.011))],
    [m.white, move(new RoundedBoxGeometry(0.115, 0.16, 0.045, 3, 0.014), px, 0.2, -0.128, -0.05, px * 4)], [m.white, move(new RoundedBoxGeometry(0.122, 0.05, 0.052, 3, 0.014), px, 0.145, -0.131, -0.05, px * 4)],
    [m.navy, move(new RoundedBoxGeometry(0.07, 0.007, 0.006, 1, 0.002), px, 0.163, -0.158, -0.05, px * 4, 0.35)]]);
  const n = new Surface(512, 768, WHITE);
  n.rect(outer - 0.028, 0, 0.056, 1, accent, 0.2); n.seam([[outer - 0.03, 0], [outer - 0.03, 1]]); n.seam([[outer + 0.028, 0], [outer + 0.028, 1]]);
  n.seam([[0, 0.3], [1, 0.3]]); n.seam([[0, 0.72], [1, 0.72]]); n.rect(0.94, 0.06, 0.06, 0.22, BLUE, 0.3); n.rect(0, 0.06, 0.06, 0.22, BLUE, 0.3);
  const shin = assemble([[cloth(n, [0.08, 0.32, 0.9], 1), loft([{ y: 0.01, rx: 0.104 }, { y: 0.05, rx: 0.113 }, { y: 0.14, rx: 0.114 }, { y: 0.24, rx: 0.106 }, { y: 0.3, rx: 0.102 }, { y: 0.315, rx: 0.093 }, { y: 0.4, rx: 0.09 }, { y: 0.45, rx: 0.092 }, { y: 0.475, rx: 0.085 }], 32, 36, folds([0.1, 0.65, 0.95], 0.01))]]);

  // Boot: shaft, foot and a thick tread. The ankle is at 0, the toes point to -Z.
  const b = new Surface(256, 256, "#d3d0c8"); b.seam([[0, 0.4], [1, 0.4]]); b.seam([[0.35, 0.4], [0.35, 1]]); b.seam([[0.65, 0.4], [0.65, 1]]);
  const leather = cloth(b, [0.5], 0.7, 4, 10);
  const foot = loft([{ y: -0.115, rx: 0.045, rz: 0.03 }, { y: -0.105, rx: 0.068, rz: 0.055, z: 0 }, { y: -0.02, rx: 0.078, rz: 0.068, z: -0.004 }, { y: 0.08, rx: 0.076, rz: 0.054, z: 0.008 }, { y: 0.16, rx: 0.074, rz: 0.042, z: 0.018 }, { y: 0.21, rx: 0.056, rz: 0.03, z: 0.026 }, { y: 0.225, rx: 0.03, rz: 0.015, z: 0.03 }], 24, 22, folds([0.45], 0.005, 4, 9));
  const sole = new THREE.Shape(); sole.absellipse(0, 0.13, 0.082, 0.105, 0, Math.PI, false, 0); sole.lineTo(-0.066, 0.0); sole.absellipse(0, -0.06, 0.07, 0.068, Math.PI, Math.PI * 2, false, 0); sole.closePath();
  const tread = new THREE.ExtrudeGeometry(sole, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 20 });
  const boot = assemble([
    [leather, loft([{ y: -0.055, rx: 0.066, rz: 0.08 }, { y: -0.02, rx: 0.078, rz: 0.088 }, { y: 0.04, rx: 0.088 }, { y: 0.09, rx: 0.095 }, { y: 0.1, rx: 0.086 }], 24, 14, folds([0.4], 0.005))],
    [leather, move(foot, 0, -0.045, 0, -Math.PI / 2)], [m.navy, move(tread, 0, -0.118, 0, -Math.PI / 2)],
    [m.navy, move(new THREE.SphereGeometry(0.079, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.02, 0.72, 1.02), 0, -0.096, -0.142)], [m.navy, move(new THREE.SphereGeometry(0.075, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.85, 0.95), 0, -0.096, 0.042)],
    [m.webbing, move(new THREE.TorusGeometry(0.081, 0.009, 8, 32).scale(1, 1.12, 1), 0, 0.0, 0.0, Math.PI / 2)],
  ]);
  return { upperArm, elbow: ribbed(0.1, 0.11, 0), foreArm, thigh, knee: ribbed(0.122, 0.125, 0.5), shin, boot, hand: buildHand(side, m) };
}

/** The glove: open, with a second shape for a fist. The middle of the palm is at 0, the fingers point to -Z, the back of the hand is up. */
function buildHand(side: -1 | 1, m: Materials): THREE.Group {
  const pose = (curl: number): Piece[] => {
    const out: Piece[] = [];
    const cuff = loft([{ y: 0.03, rx: 0.036, rz: 0.028 }, { y: 0.06, rx: 0.042, rz: 0.036 }, { y: 0.085, rx: 0.053, rz: 0.049 }, { y: 0.125, rx: 0.06, rz: 0.058 }, { y: 0.135, rx: 0.056, rz: 0.054 }], 24, 12);
    out.push([m.white, move(cuff, 0, 0, 0, Math.PI / 2)], [m.navy, move(new THREE.TorusGeometry(0.047, 0.007, 8, 28).scale(1, 0.88, 1), 0, 0, 0.073)]);
    out.push([m.white, move(new RoundedBoxGeometry(0.094, 0.04, 0.095, 4, 0.018), 0, 0.004, 0.005)], [m.navy, move(new RoundedBoxGeometry(0.082, 0.022, 0.085, 3, 0.01), 0, -0.016, 0.004)]);
    out.push([m.white, move(new RoundedBoxGeometry(0.078, 0.014, 0.036, 3, 0.006), 0, 0.025, -0.02)]); // knuckle guard
    for (let i = 0; i < 4; i++) {
      const long = [0.86, 1, 0.96, 0.78][i], at = new THREE.Matrix4().makeTranslation(-0.034 + i * 0.0228, 0.002, -0.04), bendBy = curl * [1.2, 1.35, 1.0][0];
      const spread = new THREE.Matrix4().makeRotationY((1.5 - i) * 0.05 * (1 - curl * 0.6));
      at.multiply(spread);
      for (let j = 0; j < 3; j++) {
        at.multiply(new THREE.Matrix4().makeRotationX(-(0.1 + bendBy * [1, 1.15, 0.7][j])));
        const l = [0.036, 0.027, 0.02][j] * long, r = 0.0118 - j * 0.0009;
        const g = new THREE.CapsuleGeometry(r, l, 3, 9).rotateX(Math.PI / 2).translate(0, 0, -l / 2);
        out.push([j === 2 ? m.navy : m.white, g.applyMatrix4(at)]);
        at.multiply(new THREE.Matrix4().makeTranslation(0, 0, -l));
      }
    }
    const thumb = new THREE.Matrix4().makeTranslation(-side * 0.04, -0.008, 0.015).multiply(new THREE.Matrix4().makeRotationY(side * (0.75 - curl * 0.35))).multiply(new THREE.Matrix4().makeRotationZ(side * curl * 0.9));
    for (let j = 0; j < 3; j++) {
      const l = [0.03, 0.026, 0.018][j], r = 0.0145 - j * 0.0012;
      thumb.multiply(new THREE.Matrix4().makeRotationX(-curl * 0.45)).multiply(new THREE.Matrix4().makeRotationY(-side * curl * 0.35));
      out.push([j === 2 ? m.navy : m.white, new THREE.CapsuleGeometry(r, l, 3, 9).rotateX(Math.PI / 2).translate(0, 0, -l / 2).applyMatrix4(thumb)]);
      thumb.multiply(new THREE.Matrix4().makeTranslation(0, 0, -l));
    }
    return out;
  };
  const open = assemble(pose(0.12)), fist = assemble(pose(1));
  open.children.forEach((o, i) => {
    const mesh = o as THREE.Mesh, other = (fist.children[i] as THREE.Mesh).geometry;
    mesh.geometry.morphAttributes = { position: [other.attributes.position], normal: [other.attributes.normal] };
    mesh.updateMorphTargets();
  });
  return open;
}
