// What everything is made of. Each surface is painted once, at a real size in metres, and repeats over whatever it covers.
import * as THREE from "three";
import { createRng } from "../rng";
import { crease, fbm, noise, Surface } from "./paint";

type Standard = THREE.MeshStandardMaterialParameters;
const flat = (color: string, roughness = 0.7, metalness = 0, more: Standard = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
const made = (s: Surface, o: Parameters<Surface["finish"]>[0], more: Standard = {}) => new THREE.MeshStandardMaterial({ ...s.finish(o), ...more });
const cloud = (k: number, octaves = 4) => (u: number, v: number) => fbm(u * k, v * k, k, octaves);
const grime = cloud(4, 5), fine = cloud(16, 3);
/** Dirt that has run and gathered, as on real spacecraft. */
const worn = (amount: number) => (u: number, v: number, h: number) => 1 - amount * (0.35 + grime(u, v) * 0.9 + Math.max(0, -h) * 0.5) + fine(u, v) * amount * 0.3;

/** Sheet metal panels: seams, rows of bolts, and here and there a hatch or a label. */
function panels(tones: string[], bolts: string, seed: number, across = 4, down = 4, marks = true): Surface {
  const size = marks ? 1024 : 512, s = new Surface(size, size, tones[0]), r = createRng(seed), w = 1 / across, h = 1 / down;
  for (let i = 0; i < across; i++) for (let j = 0; j < down; j++) {
    const x = i * w, y = j * h, half = r() < 0.35;
    const cells: [number, number, number, number][] = half ? [[x, y, w, h / 2], [x, y + h / 2, w, h / 2]] : [[x, y, w, h]];
    for (const [cx, cy, cw, ch] of cells) {
      s.rect(cx, cy, cw, ch, tones[Math.floor(r() * tones.length)], (r() - 0.5) * 0.12);
      s.path([[cx, cy], [cx + cw, cy], [cx + cw, cy + ch], [cx, cy + ch]], 0.0035, "rgba(40,42,46,.6)", -0.75, true);
      for (let k = 0.5; k < 9; k++) for (const e of [0.011, cw - 0.011]) s.dot(cx + e, cy + (ch * k) / 9, 0.0021, bolts, 0.5);
      for (let k = 0.5; k < 9; k++) for (const e of [0.011, ch - 0.011]) s.dot(cx + (cw * k) / 9, cy + e, 0.0021, bolts, 0.5);
      if (!marks) continue;
      const pick = r();
      if (pick < 0.16) { s.rect(cx + cw * 0.25, cy + ch * 0.25, cw * 0.5, ch * 0.5, tones[1], 0.35, 0.012); s.dot(cx + cw * 0.35, cy + ch * 0.5, 0.007, "#5d6166", -0.4); s.dot(cx + cw * 0.65, cy + ch * 0.5, 0.007, "#5d6166", -0.4); }
      else if (pick < 0.27) { s.rect(cx + cw * 0.3, cy + ch * 0.3, cw * 0.4, ch * 0.26, "#6c7176", -0.3, 0.006); for (let k = 0; k < 5; k++) s.rect(cx + cw * 0.32, cy + ch * (0.32 + k * 0.047), cw * 0.36, 0.004, "#2a2d31", -0.8); }
      else if (pick < 0.42) { s.text(["A-14", "LAB 2", "EVA HR 07", "NO STEP", "P6 / S4"][Math.floor(r() * 5)], cx + cw / 2, cy + ch * 0.4, 0.016, "#4b4f55", 700); s.rect(cx + cw * 0.32, cy + ch * 0.52, cw * 0.36, 0.004, "#a8482a"); }
    }
  }
  return s;
}

function solarCells(cell: [string, string, string], line: string): Surface {
  const s = new Surface(512, 512, line), r = createRng(9);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
    s.rect(i / 8 + 0.006, j / 8 + 0.006, 0.113, 0.113, cell[Math.floor(r() * 3)], 0.12, 0.012);
    for (const k of [0.36, 0.64]) s.rect(i / 8 + k * 0.125, j / 8 + 0.006, 0.0022, 0.113, "rgba(190,170,150,.35)");
  }
  s.rect(0, 0, 1, 0.012, line, 0.3); s.rect(0.494, 0, 0.012, 1, line, 0.3);
  return s;
}

function lattice(): THREE.MeshStandardMaterial {
  const c = new OffscreenCanvas(256, 256);
  const g = c.getContext("2d")!; g.strokeStyle = "#9a9c9e"; g.lineWidth = 20; g.strokeRect(0, 0, 256, 256);
  g.lineWidth = 11; g.beginPath(); g.moveTo(0, 0); g.lineTo(256, 256); g.moveTo(256, 0); g.lineTo(0, 256); g.stroke();
  const map = new THREE.CanvasTexture(c); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  return flat("#ffffff", 0.5, 0.4, { map, alphaTest: 0.4, side: THREE.DoubleSide });
}

/** The side of a box, crate or tank, with its name and weight. Not repeated. */
function label(name: string, weight: string, back: string, ink: string, stripes = false): Surface {
  const s = new Surface(512, 512, back);
  s.path([[0.03, 0.03], [0.97, 0.03], [0.97, 0.97], [0.03, 0.97]], 0.02, null, 0.6, true);
  s.path([[0.09, 0.09], [0.91, 0.09], [0.91, 0.91], [0.09, 0.91]], 0.006, "rgba(20,20,20,.4)", -0.7, true);
  if (stripes) for (const y of [0.1, 0.84]) { s.rect(0.1, y, 0.8, 0.06, "#d8a51f"); for (let i = 0; i < 10; i++) s.fill([[0.1 + i * 0.08, y + 0.06], [0.14 + i * 0.08, y + 0.06], [0.18 + i * 0.08, y], [0.14 + i * 0.08, y]], "#1c1c1c"); }
  s.text(weight, 0.5, 0.45, 0.2, ink); s.text(name, 0.5, 0.64, 0.085, ink, 600);
  for (const [x, y] of [[0.055, 0.055], [0.945, 0.055], [0.055, 0.945], [0.945, 0.945]]) s.dot(x, y, 0.014, "#8d9196", 0.8);
  return s;
}
const chipped = (v: number) => (u: number, w: number) => v + fbm(u * 9, w * 9, 9, 4) * 0.35;

const blanket = () => { // white insulation, tied down at points
  const s = new Surface(512, 512, "#d8d5cc");
  for (const k of [0.25, 0.75]) { s.seam([[k, 0], [k, 1]]); s.path([[0, k], [1, k]], 0.004, "rgba(70,66,58,.45)", -0.5); }
  for (const x of [0.25, 0.75]) for (const y of [0.25, 0.75]) s.dot(x, y, 0.012, "#a5a6a4", 0.7);
  return made(s, { bump: 2.4, relief: (u, v) => (crease(u * 6 + noise(u * 3, v * 3, 3), v * 6, 6) - 0.4) * 0.3 + crease(u * 13, v * 13, 13) * 0.12 + Math.abs(Math.sin(u * Math.PI * 2 + Math.PI / 2) * Math.sin(v * Math.PI * 2 + Math.PI / 2)) * 0.3, dirt: worn(0.16), rough: () => 0.8 });
};
const quilt = () => { // the thick fabric of an inflated hull
  const s = new Surface(1024, 1024, "#d3cec2");
  for (let i = 0; i < 4; i++) { s.rect(i / 4 - 0.012, 0, 0.024, 1, "#c0baad", 0.35); s.seam([[i / 4 - 0.013, 0], [i / 4 - 0.013, 1]]); s.path([[0, i / 4 + 0.12], [1, i / 4 + 0.12]], 0.004, "rgba(80,74,64,.5)", -0.6); }
  s.rect(0.32, 0.4, 0.12, 0.16, "#b9b6ae", 0.3, 0.01); s.rect(0.81, 0.66, 0.13, 0.1, "#8f9296", 0.35, 0.01); s.text("STA 04", 0.62, 0.32, 0.018, "#6a645a");
  return made(s, { bump: 2.8, relief: (u, v) => Math.abs(Math.sin(u * Math.PI * 4)) ** 0.5 * 0.35 + (crease(u * 8 + noise(u * 4, v * 4, 4) * 0.7, v * 16, 8, 16) - 0.4) * 0.28 + crease(u * 20, v * 20, 20) * 0.1, dirt: worn(0.26), rough: () => 0.85 });
};
const foil = (colour: string, metal: number) => made(new Surface(512, 512, colour), { bump: 5, relief: (u, v) => crease(u * 7 + noise(u * 4, v * 4, 4), v * 7, 7) * 0.5 + crease(u * 17, v * 17, 17) * 0.3, rough: (u, v) => 0.24 + fine(u, v) * 0.2, metal: () => metal });
const radiator = () => {
  const s = new Surface(512, 512, "#e3e4e2");
  for (let i = 0; i < 16; i++) s.path([[0, i / 16], [1, i / 16]], 0.003, "rgba(120,124,128,.5)", -0.3);
  s.rect(0, 0, 1, 0.03, "#a9acae", 0.4); s.rect(0, 0, 0.02, 1, "#b9bcbe", 0.3);
  return made(s, { bump: 1.2, dirt: worn(0.09), rough: (u, v) => 0.4 + grime(u, v) * 0.2 });
};
const metal = (colour: string, rough: number, shine: number) => made(new Surface(256, 256, colour), { bump: 0.5, relief: (u, v) => fbm(u * 32, v * 4, 4, 2) * 0.1, dirt: worn(0.2), rough: (u, v) => rough + grime(u, v) * 0.3, metal: () => shine });
const trussBox = () => {
  const s = panels(["#c3c3be", "#b1b3b1", "#cfcdc6", "#8f9495"], "#777b80", 21, 3, 3);
  for (const y of [0.17, 0.5]) { s.path([[0, y], [1, y]], 0.012, "#e4e2da", 0.9); s.path([[0, y + 0.02], [1, y + 0.02]], 0.007, "#3a3d42", 0.7); } // cables
  return made(s, { bump: 2, dirt: worn(0.3), rough: (u, v) => 0.55 + grime(u, v) * 0.3, metal: () => 0.2 });
};

export const LOOKS: Record<string, THREE.MeshStandardMaterial> = {
  test: flat("#999999"),
  truss: metal("#c2c4c4", 0.42, 0.45), strut: metal("#94989c", 0.45, 0.5), casing: metal("#b3b5b4", 0.45, 0.35), band: metal("#a89f8c", 0.4, 0.6),
  rail: metal("#dba42c", 0.42, 0.25), ladder: metal("#cf5a22", 0.5, 0.1), dark: metal("#30343a", 0.5, 0.4), hatch: metal("#83888d", 0.42, 0.55),
  trussbox: trussBox(), lattice: lattice(), locker: blanket(), quilt: quilt(), radiator: radiator(), foil: foil("#c98f35", 0.9), kapton: flat("#a8561d", 0.45, 0.3),
  module: made(panels(["#d9d9d5", "#cfd1cf", "#e0dfda", "#c2c5c6"], "#8c9094", 4), { bump: 1.8, dirt: worn(0.2), rough: (u, v) => 0.42 + grime(u, v) * 0.35, metal: () => 0.12 }),
  alu: made(panels(["#c4c5c4", "#b4b7b9", "#cfcfcc", "#a6aaad"], "#74787c", 8, 5, 4), { bump: 1.8, relief: (u, v) => fbm(u * 5, v * 5, 5, 2) * 0.35, dirt: worn(0.22), rough: (u, v) => 0.3 + grime(u, v) * 0.3, metal: () => 0.62 }),
  shell: made(panels(["#dedfdd", "#d9dad8"], "#a0a4a8", 14, 2, 2, false), { bump: 0.9, dirt: worn(0.16), rough: (u, v) => 0.35 + grime(u, v) * 0.3 }),
  solar: made(solarCells(["#231d30", "#2a2033", "#1f1b2c"], "#6b4a35"), { bump: 0.7, rough: (_u, _v, l) => (l > 0.25 ? 0.6 : 0.2), metal: () => 0.35, dirt: worn(0.1) }),
  bluesolar: made(solarCells(["#14265c", "#182c69", "#122252"], "#8d95a8"), { bump: 0.7, rough: (_u, _v, l) => (l > 0.4 ? 0.5 : 0.18), metal: () => 0.35 }),
  darkpanel: made(panels(["#23262b", "#2a2d33", "#1d2024"], "#50545a", 31, 6, 4, false), { bump: 1.2, rough: () => 0.35, metal: () => 0.4 }),
  window: flat("#1a1712", 0.15, 0, { emissive: "#ffc98a", emissiveIntensity: 1.5 }), glass: flat("#10161d", 0.06, 0.6),
  gunmetal: metal("#4d5259", 0.36, 0.8),
  duck: flat("#f0be1c", 0.33), beak: flat("#e8691a", 0.5), thermos: flat("#2c7f62", 0.25, 0.6),
  deck: made((() => { // steel tread plate
    const s = new Surface(512, 512, "#6d7278");
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const cx = (x + 0.5) / 8, cy = (y + 0.5) / 8, w = (x + y) % 2 ? 0.032 : -0.032;
      s.path([[cx - w - 0.012, cy - 0.032], [cx - w + 0.012, cy - 0.032], [cx + w + 0.012, cy + 0.032], [cx + w - 0.012, cy + 0.032]], 0.004, "#a9aeb3", 0.9, true);
    }
    return s;
  })(), { bump: 2.4, dirt: worn(0.35), rough: chipped(0.42), metal: () => 0.55 }),
  panel: made((() => {
    const s = new Surface(512, 512, "#d6d4cb");
    s.path([[0.035, 0.035], [0.965, 0.035], [0.965, 0.965], [0.035, 0.965]], 0.012, "#a9641f", 0.3, true);
    s.rect(0.2, 0.68, 0.6, 0.2, "#c9c7be", -0.35, 0.02); s.text("ACCESS 12", 0.5, 0.75, 0.066, "#33383f"); s.text("4 BOLTS  M24", 0.5, 0.83, 0.036, "#8d3a20", 700);
    for (const x of [0.12, 0.88]) for (let i = 0; i < 4; i++) s.rect(x - 0.05, 0.34 + i * 0.06, 0.1, 0.02, "#3a3e44", -0.7, 0.008);
    return s;
  })(), { bump: 2, dirt: worn(0.24), rough: chipped(0.45) }),
  anchor: made((() => { // tether point: black and yellow stripes around a plain middle
    const s = new Surface(256, 256, "#e3a81f");
    for (let i = -8; i < 9; i++) { const x = i * 0.18; s.fill([[x, 1], [x + 0.09, 1], [x + 1.09, 0], [x + 1, 0]], "#17181a"); }
    s.rect(0.17, 0.17, 0.66, 0.66, "#e3a81f", 0.35, 0.03);
    return s;
  })(), { bump: 1.4, dirt: worn(0.14), rough: chipped(0.42) }),
  beacon: flat("#ffcf6a", 0.4, 0, { emissive: "#ffb020", emissiveIntensity: 2.4 }),
  unit: made((() => {
    const s = new Surface(512, 512, "#1d5f86");
    s.path([[0.05, 0.05], [0.95, 0.05], [0.95, 0.95], [0.05, 0.95]], 0.018, "#134360", 0.6, true);
    s.text("CTRL", 0.5, 0.4, 0.24, "#f2f3ee"); s.text("THRUSTER A2", 0.5, 0.6, 0.09, "#f2f3ee"); s.text("40 kg", 0.5, 0.78, 0.1, "#ffd27a", 700);
    return s;
  })(), { bump: 1.8, dirt: worn(0.14), rough: chipped(0.36) }),
  dock: made((() => { // the frame the unit goes into, and the rack it comes from
    const s = new Surface(512, 512, "#34393f");
    s.path([[0.09, 0.09], [0.91, 0.09], [0.91, 0.91], [0.09, 0.91]], 0.022, "#5cc8ff", 0.4, true);
    for (const x of [0.2, 0.8]) for (const y of [0.2, 0.8]) s.dot(x, y, 0.028, "#0e1012", -0.9);
    s.text("CTRL UNIT", 0.5, 0.45, 0.09, "#9fdcff"); s.text("40 kg", 0.5, 0.58, 0.06, "#9fdcff");
    return s;
  })(), { bump: 1.6, dirt: worn(0.2), rough: chipped(0.45), metal: () => 0.3 }),
  supply: made((() => {
    const s = new Surface(512, 512, "#2f7a4c");
    s.path([[0.05, 0.05], [0.95, 0.05], [0.95, 0.95], [0.05, 0.95]], 0.02, "#235c39", 0.6, true);
    s.text("N2", 0.5, 0.42, 0.34, "#f1f1ea"); s.text("JET GAS", 0.5, 0.72, 0.1, "#f1f1ea");
    return s;
  })(), { bump: 1.6, dirt: worn(0.24), rough: chipped(0.42) }),
  toolbox: made(label("TOOLS", "20 kg", "#a5301f", "#f0ece4"), { bump: 2, dirt: worn(0.35), rough: chipped(0.4) }),
  battery: made(label("BATTERY", "200 kg", "#c9c8c1", "#24303f", true), { bump: 2, dirt: worn(0.28), rough: chipped(0.5) }),
  tank: made((() => { // three labels round it, on wrapped insulation
    const s = new Surface(1024, 512, "#d0cbbd");
    for (let i = 0; i < 3; i++) { s.text("5,000 kg", (i + 0.5) / 3, 0.46, 0.062, "#2f2a22"); s.text("PROPELLANT", (i + 0.5) / 3, 0.57, 0.026, "#8d3a20", 700); }
    for (const y of [0.3, 0.7]) s.rect(0, y - 0.012, 1, 0.024, "#8e9193", 0.8);
    for (let i = 0; i < 12; i++) s.seam([[i / 12, 0], [i / 12, 1]], 0.002);
    return s;
  })(), { bump: 2.2, relief: (u, v) => (crease(u * 16, v * 8, 16, 8) - 0.4) * 0.22, dirt: worn(0.25), rough: () => 0.6 }),
};
LOOKS.ring = LOOKS.quilt;

/** How many metres one picture of the surface covers. Looks that are not listed are stretched once over each part. */
export const TILE: Record<string, number> = {
  truss: 1, strut: 1, casing: 1.5, band: 1, rail: 1, ladder: 1, dark: 1, hatch: 1.5, trussbox: 3, lattice: 0.34, deck: 0.8, locker: 0.9, quilt: 3.4, ring: 3.4, radiator: 1.8, foil: 0.8,
  module: 3.4, alu: 3.4, shell: 3, solar: 1.05, bluesolar: 1.2, darkpanel: 2, gunmetal: 1,
};
