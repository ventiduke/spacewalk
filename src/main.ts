// Input and drawing. All the rules are in src/sim.
import * as THREE from "three";
import { DebugView } from "./draw/debug";
import { Rope } from "./draw/ropes";
import { createSky, SUN } from "./draw/sky";
import { Q, Suit, torso, V } from "./draw/suit";
import { drawParts, place } from "./draw/things";
import { Hud } from "./hud";
import { options } from "./options";
import { createPanel } from "./panel";
import { EYE, idle, type Input } from "./sim/astronaut";
import { curious } from "./sim/bot";
import { createRng } from "./rng";
import { type Line } from "./sim/lines";
import { createYard } from "./sim/level";
import { STEP, type Sim } from "./sim/sim";
import { initPhysics, type Thing } from "./sim/space";

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.autoClear = false;
renderer.info.autoReset = false;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, 1, 0.04, 400);
scene.add(camera);
const sky = createSky();

// One hard sun, and a little blue light from the Earth below. Shadows are nearly black.
const sun = new THREE.DirectionalLight("#fff6ea", 3.3);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.normalBias = 0.02;
sun.shadow.bias = -0.0002;
Object.assign(sun.shadow.camera, { left: -21, right: 21, top: 21, bottom: -21, near: 1, far: 100 });
const earthlight = new THREE.HemisphereLight("#05070b", "#3d6fb8", 0.42);
scene.add(sun, sun.target, earthlight);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(sky.scene, 0.02, 0.1, 100).texture;
scene.environmentIntensity = 0.3;

const lamp = new THREE.SpotLight("#e8f1ff", 26, 22, 0.52, 0.65, 1.8);
lamp.position.set(0.08, 0.14, -0.05);
lamp.target.position.set(0, -0.05, -5);
camera.add(lamp, lamp.target);

// Specks of dust close by. Without them you cannot tell in open space that you are moving.
const DUST = 260, BOX = 14, specks = new THREE.BufferGeometry(), seed = createRng(3);
specks.setAttribute("position", new THREE.Float32BufferAttribute(Float32Array.from({ length: DUST * 3 }, () => seed() * BOX), 3));
const middle = { value: new THREE.Vector3() }, dots = { value: 1 };
const dust = new THREE.Points(specks, new THREE.ShaderMaterial({
  uniforms: { middle, dots }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `uniform vec3 middle; uniform float dots; varying float fade; void main() {
    vec3 p = mod(position - middle, ${BOX}.0) - ${BOX / 2}.0; fade = smoothstep(${BOX / 2}.0, 3.0, length(p)) * smoothstep(0.3, 1.0, length(p));
    vec4 v = viewMatrix * vec4(p + middle, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = clamp(5.0 / -v.z, 1.0, 3.5) * dots; }`,
  fragmentShader: "varying float fade; void main() { gl_FragColor = vec4(vec3(0.85, 0.9, 1.0) * fade * 0.45, 1.0); }",
}));
dust.frustumCulled = false;
scene.add(dust);

const debug = new DebugView();
debug.group.visible = options.debug;
scene.add(debug.group);

await initPhysics();
const view = { shake: true, sensitivity: 1, fov: 75 };
const panel = createPanel(view);
const hud = new Hud();
document.getElementById("hud")!.hidden = !options.hud;
if (!options.hud) panel.hide();

// --- the yard and its drawings ---

const ROPE = { tether: new THREE.MeshStandardMaterial({ color: "#ff8a2b", roughness: 0.6 }), strap: new THREE.MeshStandardMaterial({ color: "#5cc8ff", roughness: 0.6 }) };
let sim: Sim;
let bot: () => Input;
let drawings: { thing: Thing; object: THREE.Object3D }[] = [];
let suits: Suit[] = [];
let world = new THREE.Group();
const ropes = new Map<Line, { rope: Rope; clip: THREE.Mesh }>();
scene.add(world);

function restart() {
  if (sim) sim.free();
  scene.remove(world);
  world.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
  world = new THREE.Group();
  scene.add(world);
  ropes.clear();
  sim = createYard(options.seed);
  bot = curious(sim, 0, createRng(options.seed));
  drawings = [];
  suits = sim.astronauts.map((a) => new Suit(["#d8432b", "#3f8fd6"][a.index % 2]));
  for (const thing of sim.things) {
    if (thing.kind === "astronaut") {
      const a = sim.astronauts[thing.owner];
      if (!a.limp) { world.add(suits[a.index].group); continue; }
      const object = torso("#3f8fd6");
      drawings.push({ thing, object });
      world.add(object);
    } else {
      const object = drawParts(thing.parts);
      drawings.push({ thing, object });
      world.add(object);
    }
  }
}
restart();

// --- input ---

const keys = new Set<string>();
const taps = new Set<string>(); // keys that act once for each press
const mouse = { x: 0, y: 0, left: false, right: false, wheel: 0 };
let playing = false, third = options.cam === "third", seconds = 0;
const start = document.getElementById("start")!;

function setPlaying(on: boolean) {
  playing = on;
  if (options.hud) panel.show(!on);
  start.hidden = on || !options.hud || options.auto || options.freeze !== null || !!options.cam;
  if (!on) { keys.clear(); mouse.left = mouse.right = false; mouse.x = mouse.y = 0; }
}
start.addEventListener("click", async () => {
  try { await renderer.domElement.requestPointerLock(); } catch { /* no lock here: the mouse still works inside the window */ }
  setPlaying(true);
});
document.addEventListener("pointerlockchange", () => setPlaying(!!document.pointerLockElement));
addEventListener("blur", () => setPlaying(false));
addEventListener("contextmenu", (e) => e.preventDefault());
addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey) return;
  if (e.code === "Escape" && playing && !document.pointerLockElement) return setPlaying(false);
  if (!playing && e.code !== "KeyR" && e.code !== "KeyV" && e.code !== "KeyB") return;
  if (["Space", "Tab", "Quote", "Slash"].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  taps.add(e.code);
  if (e.code === "KeyR") restart();
  if (e.code === "KeyV") third = !third;
  if (e.code === "KeyB") debug.group.visible = !debug.group.visible;
  if (e.code === "KeyL") lamp.visible = !lamp.visible;
  if (e.code === "KeyH") { const h = document.getElementById("hud")!; h.hidden = !h.hidden; }
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("mousedown", (e) => { if (playing && e.target instanceof HTMLCanvasElement) { if (e.button === 0) mouse.left = true; if (e.button === 2) mouse.right = true; } });
addEventListener("mouseup", (e) => { if (e.button === 0) mouse.left = false; if (e.button === 2) mouse.right = false; });
addEventListener("mousemove", (e) => {
  if (!playing || Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return; // some browsers jump now and then
  mouse.x += e.movementX * 0.0021 * view.sensitivity;
  mouse.y += e.movementY * 0.0021 * view.sensitivity;
});
addEventListener("wheel", (e) => { if (playing) mouse.wheel += -Math.sign(e.deltaY) * Math.min(3, Math.abs(e.deltaY) / 100) * 0.45; }, { passive: true });

function readInput(): Input {
  if (options.auto || (options.freeze !== null && !options.cam)) return bot();
  if (!playing) return idle();
  const down = (code: string) => (keys.has(code) ? 1 : 0);
  const input: Input = {
    lookX: mouse.x, lookY: mouse.y,
    moveX: down("KeyD") - down("KeyA"), moveZ: down("KeyW") - down("KeyS"), roll: down("KeyE") - down("KeyQ"),
    grip: [mouse.left, mouse.right], kick: keys.has("Space"),
    tether: taps.has("KeyT"), strap: taps.has("KeyF"), reel: mouse.wheel,
  };
  mouse.x = mouse.y = mouse.wheel = 0;
  taps.clear();
  return input;
}

// --- drawing ---

const CAMERAS: Record<string, { at: [number, number, number]; to: [number, number, number] }> = {
  hero: { at: [9.5, 5.2, 8.5], to: [-0.5, 0.2, -4.5] },
  top: { at: [0, 34, -5], to: [0, 0, -5.01] },
  side: { at: [24, 5, 3], to: [0, 1, -7] },
  dave: { at: [-1.2, 3.9, -2], to: [-2.4, 3.0, -4.6] },
};
const eye = new THREE.Vector3(), pos = new THREE.Vector3(), rot = new THREE.Quaternion(), look = new THREE.Quaternion(), extra = new THREE.Quaternion();
let shake = 0;

function draw(alpha: number, dt: number) {
  for (const d of drawings) place(d.object, d.thing, alpha);
  const placed = new Map(drawings.map((d) => [d.thing, d.object]));

  sim.astronauts.forEach((a, i) => {
    if (a.limp) return;
    place(world, a.thing, alpha); // borrowed for a moment to work out the pose
    pos.copy(world.position); rot.copy(world.quaternion);
    world.position.set(0, 0, 0); world.quaternion.identity();
    look.copy(Q(a.viewPrev)).slerp(Q(a.view), alpha);
    if (i === 0) {
      extra.setFromEuler(new THREE.Euler(-mouse.y, -mouse.x, 0, "YXZ")); // mouse movement not yet seen by the simulation
      look.multiply(extra);
    }
    const grips = a.hands.map((h) => {
      const o = h.thing && placed.get(h.thing);
      return o ? V(h.local).applyQuaternion(o.quaternion).add(o.position) : null;
    });
    const first = i === 0 && !third && !options.cam;
    suits[i].update(a, pos, rot, look, grips, dt, first);
    if (i > 0) return;

    eye.copy(V(EYE)).applyQuaternion(rot).add(pos);
    camera.quaternion.copy(look);
    if (third) camera.position.copy(pos).add(new THREE.Vector3(0.7, 0.9, 3.4).applyQuaternion(look));
    else camera.position.copy(eye);
    if (view.shake && shake > 0.001) {
      const t = performance.now() / 1000;
      camera.quaternion.multiply(extra.setFromEuler(new THREE.Euler(Math.sin(t * 61) * shake * 0.03, Math.sin(t * 47 + 1) * shake * 0.03, Math.sin(t * 53 + 2) * shake * 0.05)));
    }
    shake *= Math.exp(-7 * dt);
  });
  const fixed = options.cam ? CAMERAS[options.cam] : undefined;
  if (fixed) { camera.position.set(...fixed.at); camera.up.set(0, 1, 0); camera.lookAt(...fixed.to); }
  if (camera.fov !== view.fov) { camera.fov = view.fov; camera.updateProjectionMatrix(); }

  drawLines(alpha, dt);

  // The sun's shadows follow you in whole pixels, so their edges stay still.
  const focus = fixed ? new THREE.Vector3(-1, 0, -6) : pos.clone();
  const texel = 42 / 4096, across = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUN).normalize(), over = new THREE.Vector3().crossVectors(SUN, across);
  const sx = Math.round(focus.dot(across) / texel) * texel, sy = Math.round(focus.dot(over) / texel) * texel;
  sun.target.position.copy(across).multiplyScalar(sx).addScaledVector(over, sy).addScaledVector(SUN, focus.dot(SUN));
  sun.position.copy(sun.target.position).addScaledVector(SUN, 50);

  middle.value.copy(camera.position);
  dots.value = renderer.getPixelRatio();
  if (debug.group.visible) debug.update(sim);
  if (options.hud) hud.update(sim, dt);
  renderer.info.reset();
  sky.render(renderer, camera, seconds);
  renderer.render(scene, camera);
}

function drawLines(alpha: number, dt: number) {
  const live = new Set(sim.lines);
  for (const [line, r] of ropes) if (!live.has(line)) { world.remove(r.rope.mesh, r.clip); r.rope.dispose(); r.clip.geometry.dispose(); ropes.delete(line); }
  for (const line of live) {
    let r = ropes.get(line);
    if (!r) {
      r = { rope: new Rope(line.kind === "tether" ? 0.012 : 0.017, ROPE[line.kind]), clip: new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.014, 8, 20), ROPE[line.kind]) };
      r.clip.castShadow = true;
      ropes.set(line, r);
      world.add(r.rope.mesh, r.clip);
    }
    // The ends follow the drawn bodies, so the rope does not tremble between ticks.
    const at = (thing: Thing, local: { x: number; y: number; z: number }) => { place(probe, thing, alpha); return V(local).applyQuaternion(probe.quaternion).add(probe.position); };
    const points = [at(line.a.thing, line.a.local), ...line.wraps.map((w) => at(w.thing, w.local)), at(line.b.thing, line.b.local)];
    r.rope.update(points, line.length, dt);
    r.clip.position.copy(points.at(-1)!);
    r.clip.lookAt(points.at(-2)!);
    r.clip.rotateY(Math.PI / 2);
  }
}
const probe = new THREE.Object3D();

function react() {
  for (const e of sim.events) {
    if (e.who !== 0) continue;
    if (e.type === "tear") { shake = Math.max(shake, 0.5 + e.strength); hud.flash(0.6); hud.note("Lost your grip"); }
    if (e.type === "bonk") { shake = Math.max(shake, e.strength); if (e.strength > 0.45) hud.flash(e.strength * 0.4); }
    if (e.type === "kick") shake = Math.max(shake, e.strength * 0.35);
    if (e.type === "catch" && e.strength > 0.45) shake = Math.max(shake, e.strength * 0.5);
    if (e.type === "miss" && e.strength > 0) hud.note("Nothing to push off from");
    else if (e.type === "miss") hud.note("Nothing to clip to");
  }
}

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

// The simulation always runs at 60 steps a second, however fast the screen is.
let last = 0, owed = 0;
function tick() { sim.step([readInput()]); seconds += STEP; react(); }
function frame(now: number) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (playing || options.auto) {
    owed += dt;
    while (owed >= STEP) { tick(); owed -= STEP; }
  }
  draw(owed / STEP, dt);
}

setPlaying(false);
draw(1, 0);
await renderer.compileAsync(scene, camera);
if (options.freeze !== null) {
  for (let i = 0; i < options.freeze; i++) { tick(); if (i > options.freeze - 90) draw(1, STEP); }
  renderer.setAnimationLoop(() => draw(1, 0));
} else {
  last = performance.now();
  renderer.setAnimationLoop(frame);
}

// Test scripts read this.
declare global { interface Window { __game?: unknown } }
window.__game = {
  ready: true,
  get state() { return { tick: sim.tick }; },
  get sim() { return sim; },
  get draws() { return renderer.info.render.calls; },
  get triangles() { return renderer.info.render.triangles; },
  /** Starts the yard again with a given view, so one page can show many scenes. */
  scene(v: { cam: string | null; third: boolean; debug: boolean }) { restart(); options.cam = v.cam; third = v.third; debug.group.visible = v.debug; shake = 0; },
};
