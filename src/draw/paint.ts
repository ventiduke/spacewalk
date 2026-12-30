// Tools to make surfaces and shapes in code: painted colour with real relief, and lofted cloth.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createRng } from "../rng";

// --- noise that repeats every `period` ---

const table = (() => { const r = createRng(77); return Float32Array.from({ length: 4096 }, () => r() * 2 - 1); })();
export function noise(x: number, y: number, periodX = 1048576, periodY = periodX): number {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  let x0 = xi % periodX, y0 = yi % periodY;
  if (x0 < 0) x0 += periodX;
  if (y0 < 0) y0 += periodY;
  const x1 = (x0 + 1 === periodX ? 0 : x0 + 1) * 73, y1 = (y0 + 1 === periodY ? 0 : y0 + 1) * 179;
  x0 *= 73; y0 *= 179;
  const a = table[(x0 ^ y0) & 4095], b = table[(x1 ^ y0) & 4095], c = table[(x0 ^ y1) & 4095], d = table[(x1 ^ y1) & 4095];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// Cloudy noise is worked out once for each kind, then looked up: painting would take ten times as long otherwise.
const SIZE = 256, clouds = new Map<number, Float32Array>();
export function fbm(x: number, y: number, period: number, octaves = 4): number {
  let t = clouds.get(period * 8 + octaves);
  if (!t) {
    clouds.set(period * 8 + octaves, (t = new Float32Array(SIZE * SIZE)));
    for (let j = 0, i = 0; j < SIZE; j++) for (let k = 0; k < SIZE; k++, i++)
      for (let o = 0, p = period, weight = 0.5; o < octaves; o++, p *= 2, weight *= 0.5) t[i] += noise((k / SIZE) * p, (j / SIZE) * p, p) * weight;
  }
  const px = (x / period) * SIZE, py = (y / period) * SIZE, xi = Math.floor(px), yi = Math.floor(py), u = px - xi, v = py - yi;
  const x0 = xi & 255, x1 = (xi + 1) & 255, y0 = (yi & 255) * SIZE, y1 = ((yi + 1) & 255) * SIZE;
  return (t[y0 + x0] * (1 - u) + t[y0 + x1] * u) * (1 - v) + (t[y1 + x0] * (1 - u) + t[y1 + x1] * u) * v;
}
/** Sharp creases, like folded cloth. */
export const crease = (x: number, y: number, px: number, py = px) => 1 - Math.abs(noise(x, y, px, py)) * 2;

// Painting takes a few seconds, so helpers in the background do it (painter.ts). They run this same code in the same order,
// each doing its share of the pictures. The page itself only counts the pictures and fills them in as they arrive.
const page = typeof document !== "undefined";
const [mine, HELPERS] = page ? [-1, Math.max(2, Math.min(6, navigator.hardwareConcurrency - 2))] : self.name.split("/").map(Number);
let count = 0;
export interface Painted { id: number; w: number; h: number; layers: Uint8Array<ArrayBuffer>[] }
const waiting = new Map<number, (p: Painted) => void>();
let allDone: Promise<unknown> = Promise.resolve();
if (page) allDone = Promise.all(Array.from({ length: HELPERS }, (_, i) => new Promise<void>((done) => {
  const helper = new Worker(new URL("./painter.ts", import.meta.url), { type: "module", name: `${i}/${HELPERS}` });
  const early: Painted[] = [];
  helper.onmessage = (e: MessageEvent<Painted | "done">) => {
    if (e.data !== "done") { early.push(e.data); return; }
    // By now the page has asked for everything, or will have once its own code has run.
    const fill = () => { for (const p of early) { const put = waiting.get(p.id); if (!put) { setTimeout(fill, 5); return; } put(p); } helper.terminate(); done(); };
    fill();
  };
  helper.onerror = (e) => { console.error("painting failed:", e.message); done(); }; // plain surfaces are better than no game
})));
export const painted = () => allDone;

type Ctx = OffscreenCanvasRenderingContext2D;
const canvas = (w: number, h: number): Ctx => new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true })!;

let detail = 1;
/** How sharp the surfaces painted from now on are. */
export const setDetail = (d: number) => { detail = d; };

/** Something to paint on: `c` is colour, `h` is height (grey: 128 is level). Lengths are parts of the picture, 0 to 1, y downwards. */
export class Surface {
  c: Ctx; h: Ctx;
  w: number; t: number;
  private id = count++;
  private skip = this.id % HELPERS !== mine;
  constructor(width: number, height: number, base: string) {
    const w = (this.w = Math.max(64, width * detail)), t = (this.t = Math.max(64, height * detail));
    this.c = this.skip ? canvas(1, 1) : canvas(w, t); this.h = this.skip ? canvas(1, 1) : canvas(w, t);
    this.c.fillStyle = base; this.c.fillRect(0, 0, w, t);
    this.h.fillStyle = "#808080"; this.h.fillRect(0, 0, w, t);
  }
  rect(x: number, y: number, w: number, h: number, colour: string | null, lift = 0, round = 0) {
    for (const [ctx, style] of [[this.c, colour], [this.h, lift ? grey(lift) : null]] as const) {
      if (!style) continue;
      ctx.fillStyle = style; ctx.beginPath();
      ctx.roundRect(x * this.w, y * this.t, w * this.w, h * this.t, round * this.w); ctx.fill();
    }
  }
  path(points: [number, number][], width: number, colour: string | null, lift = 0, close = false) {
    for (const [ctx, style] of [[this.c, colour], [this.h, lift ? grey(lift) : null]] as const) {
      if (!style) continue;
      ctx.strokeStyle = style; ctx.lineWidth = width * this.w; ctx.lineJoin = "round"; ctx.beginPath();
      points.forEach(([x, y], i) => (i ? ctx.lineTo(x * this.w, y * this.t) : ctx.moveTo(x * this.w, y * this.t)));
      if (close) ctx.closePath();
      ctx.stroke();
    }
  }
  fill(points: [number, number][], colour: string | null, lift = 0) {
    for (const [ctx, style] of [[this.c, colour], [this.h, lift ? grey(lift) : null]] as const) {
      if (!style) continue;
      ctx.fillStyle = style; ctx.beginPath();
      points.forEach(([x, y], i) => (i ? ctx.lineTo(x * this.w, y * this.t) : ctx.moveTo(x * this.w, y * this.t)));
      ctx.fill();
    }
  }
  /** A sewn seam: a groove with stitches beside it. */
  seam(points: [number, number][], width = 0.004) {
    this.path(points, width, "rgba(60,56,50,.5)", -0.5);
    this.c.setLineDash([4, 4]); this.path(points.map(([x, y]) => [x + width * 1.6, y] as [number, number]), 0.0016, "rgba(90,86,80,.45)"); this.c.setLineDash([]);
  }
  dot(x: number, y: number, r: number, colour: string | null, lift = 0) {
    for (const [ctx, style] of [[this.c, colour], [this.h, lift ? grey(lift) : null]] as const) {
      if (!style) continue;
      ctx.fillStyle = style; ctx.beginPath(); ctx.arc(x * this.w, y * this.t, r * this.w, 0, 7); ctx.fill();
    }
  }
  text(s: string, x: number, y: number, size: number, colour: string, weight = 700, align: CanvasTextAlign = "center") {
    this.c.fillStyle = colour; this.c.textAlign = align; this.c.textBaseline = "middle";
    this.c.font = `${weight} ${size * this.w}px system-ui, sans-serif`; this.c.fillText(s, x * this.w, y * this.t);
  }

  /**
   * Turns the painting into textures. `relief` adds height (about -1 to 1) at each place, and `dirt` darkens it.
   * `rough` gives roughness 0 to 1; `metal` does the same for metalness.
   */
  finish(o: { bump: number; relief?: (u: number, v: number) => number; dirt?: (u: number, v: number, h: number) => number; rough?: (u: number, v: number, lum: number) => number; metal?: () => number; size?: number }) {
    const { w, t, id } = this;
    const sheets = [0, 1, 2].map((i) => {
      const x = new THREE.DataTexture(null, w, t);
      x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = 8; x.flipY = true; x.generateMipmaps = true;
      x.magFilter = THREE.LinearFilter; x.minFilter = THREE.LinearMipmapLinearFilter;
      if (i === 0) x.colorSpace = THREE.SRGBColorSpace;
      return x;
    });
    const result = { map: sheets[0], normalMap: sheets[1], roughnessMap: sheets[2], metalnessMap: sheets[2], roughness: 1, metalness: o.metal ? 1 : 0 };
    if (page) waiting.set(id, (p) => sheets.forEach((x, i) => { x.image = { data: p.layers[i], width: p.w, height: p.h }; x.needsUpdate = true; }));
    if (this.skip) return result;
    const colour = this.c.getImageData(0, 0, w, t), high = this.h.getImageData(0, 0, w, t).data;
    const height = new Float32Array(w * t);
    for (let y = 0, i = 0; y < t; y++) for (let x = 0; x < w; x++, i++) height[i] = (high[i * 4] - 128) / 128 + (o.relief ? o.relief(x / w, y / t) : 0);
    const normal = new ImageData(w, t), orm = new ImageData(w, t);
    // Dirt and shine change slowly, so one value serves four dots. `rough` and `metal` that look at the colour are worked out for each dot.
    const half = w >> 1, slow = (f: (u: number, v: number, x: number) => number, use: (i: number) => number) => {
      const out = new Float32Array(half * (t >> 1));
      for (let y = 0, i = 0; y < t >> 1; y++) for (let x = 0; x < half; x++, i++) out[i] = f((x * 2) / w, (y * 2) / t, use(y * 2 * w + x * 2));
      return out;
    };
    const dirt = o.dirt && slow(o.dirt, (i) => height[i]), rough = o.rough && o.rough.length < 3 ? slow(o.rough, () => 0) : null, metal = o.metal ? o.metal() : 0;
    for (let y = 0, i = 0; y < t; y++) for (let x = 0; x < w; x++, i++) {
      const row = y * w, up = ((y + t - 1) % t) * w, down = ((y + 1) % t) * w, l = (x + w - 1) % w, r = (x + 1) % w;
      const dx = (height[row + l] - height[row + r]) * o.bump, dy = (height[down + x] - height[up + x]) * o.bump, k = 1 / Math.hypot(dx, dy, 1);
      const p = i * 4;
      normal.data[p] = 127.5 + dx * k * 127.5; normal.data[p + 1] = 127.5 + dy * k * 127.5; normal.data[p + 2] = 127.5 + k * 127.5; normal.data[p + 3] = 255;
      const lum = (colour.data[p] + colour.data[p + 1] + colour.data[p + 2]) / 765;
      // Hollows are darker than what is around them, as in life.
      const around = (height[row + ((x + w - 7) % w)] + height[row + ((x + 7) % w)] + height[((y + t - 7) % t) * w + x] + height[((y + 7) % t) * w + x]) / 4;
      const shade = Math.max(0.55, Math.min(1.06, 1 + (height[i] - around) * 0.55)) * (dirt ? dirt[(y >> 1) * half + (x >> 1)] : 1);
      for (let k = 0; k < 3; k++) colour.data[p + k] *= shade;
      orm.data[p] = 255;
      orm.data[p + 1] = 255 * Math.max(0.04, Math.min(1, rough ? rough[(y >> 1) * half + (x >> 1)] : o.rough ? o.rough(x / w, y / t, lum) : 1));
      orm.data[p + 2] = 255 * metal;
      orm.data[p + 3] = 255;
    }
    const layers = [colour, normal, orm].map((d) => new Uint8Array(d.data.buffer as ArrayBuffer));
    (self as unknown as Worker).postMessage({ id, w, h: t, layers } satisfies Painted, layers.map((l) => l.buffer));
    return result;
  }
}
const grey = (lift: number) => { const v = Math.max(0, Math.min(255, Math.round(128 + lift * 127))); return `rgb(${v},${v},${v})`; };

// --- shapes ---

export interface Ring { y: number; rx: number; rz?: number; x?: number; z?: number; square?: number } // square: 2 is round, 4 is boxy

/**
 * A tube through these rings, from the first to the last. Around it, u is 0 at the back (+Z), 1/4 at +X, 1/2 at the front.
 * `push` moves the surface in or out, for folds.
 */
export function loft(rings: Ring[], around = 36, along = 32, push?: (u: number, v: number) => number): THREE.BufferGeometry {
  if (!page) return new THREE.BufferGeometry(); // helpers only paint
  const at = (key: keyof Ring, t: number, fallback: (r: Ring) => number) => {
    const f = t * (rings.length - 1), i = Math.min(rings.length - 2, Math.floor(f)), k = f - i, g = (n: number) => { const r = rings[Math.max(0, Math.min(rings.length - 1, n))]; return r[key] ?? fallback(r); };
    const a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2);
    return b + 0.5 * k * (c - a + k * (2 * a - 5 * b + 4 * c - d + k * (3 * (b - c) + d - a)));
  };
  const position: number[] = [], uv: number[] = [], index: number[] = [], low = rings[0].y, high = rings.at(-1)!.y;
  for (let j = 0; j <= along; j++) {
    const t = j / along, y = at("y", t, () => 0), rx = at("rx", t, () => 0), rz = at("rz", t, (r) => r.rx), x = at("x", t, () => 0), z = at("z", t, () => 0), e = 2 / at("square", t, () => 2);
    for (let i = 0; i <= around; i++) {
      const u = i / around, a = u * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), v = (y - low) / (high - low), out = 1 + (push ? push(u % 1, v) / Math.max(rx, 0.02) : 0);
      position.push(x + rx * out * Math.sign(s) * Math.abs(s) ** e, y, z + rz * out * Math.sign(c) * Math.abs(c) ** e);
      uv.push(u, v);
    }
  }
  const row = around + 1;
  for (let j = 0; j < along; j++) for (let i = 0; i < around; i++) { const a = j * row + i, b = a + 1, c = a + row, d = c + 1; index.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  const n = g.attributes.normal; // close the seam
  for (let j = 0; j <= along; j++) {
    const a = j * row, b = a + around, v = new THREE.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z);
  }
  return g;
}

/** A flat strap along a curve. `up` is the way its face looks, at each point. */
export function ribbon(points: THREE.Vector3[], faces: THREE.Vector3[], width: number, thick = 0.006, steps = 30): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points), look = new THREE.CatmullRomCurve3(faces), parts: number[] = [], uv: number[] = [], index: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, p = curve.getPoint(t), along = curve.getTangent(t), n = look.getPoint(t).normalize(), side = new THREE.Vector3().crossVectors(along, n).normalize().multiplyScalar(width / 2);
    n.multiplyScalar(thick);
    for (const [s, k] of [[-1, 0], [-1, 1], [1, 1], [1, 0]]) { parts.push(p.x + side.x * s + n.x * k, p.y + side.y * s + n.y * k, p.z + side.z * s + n.z * k); uv.push(s * 0.5 + 0.5, t * 8); }
    if (i < steps) for (let q = 0; q < 4; q++) { const a = i * 4 + q, b = i * 4 + ((q + 1) % 4); index.push(a, b, a + 4, b, b + 4, a + 4); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(parts, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

export type Piece = [THREE.Material, THREE.BufferGeometry];
const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68 }), polished = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.9 });
/** One mesh for each material, and one for all plain colours together, so that a detailed thing stays cheap to draw. */
export function assemble(pieces: Piece[]): THREE.Group {
  if (!page) return new THREE.Group();
  const group = new THREE.Group(), by = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const [m, g] of pieces) {
    const plain = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(plain.attributes)) if (!["position", "normal", "uv"].includes(name)) plain.deleteAttribute(name);
    const s = m as THREE.MeshStandardMaterial;
    if (s.userData.plain) { // the colour goes into the shape
      const n = plain.attributes.position.count, c = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) c.set([s.color.r, s.color.g, s.color.b], i * 3);
      plain.setAttribute("color", new THREE.BufferAttribute(c, 3));
      const to = s.metalness > 0.5 ? polished : matte;
      by.set(to, [...(by.get(to) ?? []), plain]);
    } else by.set(m, [...(by.get(m) ?? []), plain]);
  }
  for (const [m, list] of by) {
    const merged = mergeGeometries(list);
    if (!merged) throw new Error(`could not merge ${m.name}`);
    const mesh = new THREE.Mesh(merged, m);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
export const move = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
