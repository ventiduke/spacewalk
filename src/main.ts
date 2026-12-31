// Input and drawing. All the rules are in src/sim.
import * as THREE from "three";
import { CSM } from "three/addons/csm/CSM.js";
import { DebugView } from "./draw/debug";
import { Rope } from "./draw/ropes";
import { painted } from "./draw/paint";
import { createSky, SUN } from "./draw/sky";
import { drawBolts, drawClaw, drawThruster, Gas } from "./draw/gadgets";
import { NOZZLES, Q, Suit, V } from "./draw/suit";
import { VISOR } from "./draw/suitparts";
import { drawParts, place } from "./draw/things";
import { SPACEPLANE, SUITS } from "./draw/workshop";
import { Hud } from "./hud";
import { options } from "./options";
import { createPanel } from "./panel";
import { CAMERA, cameraPivot, cameraPull, EYE, lookAround, upFor, handAt, HARNESS, idle, pushLine, type Input } from "./sim/astronaut";
import { curious } from "./sim/bot";
import { createRng } from "./rng";
import { type Line } from "./sim/lines";
import { createYard } from "./sim/level";
import { PLANE } from "./sim/station";
import { TUNING } from "./sim/tuning";
import { STEP, type Sim } from "./sim/sim";
import { initPhysics, toLocal, toWorld, type Thing } from "./sim/space";

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.autoClear = false;
renderer.info.autoReset = false;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, 1, 0.04, 400);
scene.add(camera);
const sky = createSky();

// One hard sun, and a little blue light from the Earth below. Shadows are nearly black.
// Three shadow pictures: a fine one close by, coarser ones for the station far off.
const sun = new CSM({ parent: scene, camera, cascades: 3, maxFar: 110, mode: "custom", customSplitsCallback: (_n: number, _near: number, _far: number, out: number[]) => { out.push(0.075, 0.27, 1); }, shadowMapSize: 2048, lightDirection: SUN.clone().negate(), lightIntensity: 3.5, lightMargin: 60, lightFar: 300 });
sun.lights.forEach((l, i) => { l.color.set("#fff4e4"); l.shadow.normalBias = [0.02, 0.04, 0.1][i]; l.shadow.bias = -0.0002; });
const sunlit = new WeakSet<THREE.Material>();
/** Every surface has to be told about the shadows once. */
const shine = (root: THREE.Object3D) => root.traverse((o) => { if (o instanceof THREE.Mesh) for (const m of [o.material].flat()) if (m instanceof THREE.MeshStandardMaterial && !sunlit.has(m)) { sunlit.add(m); sun.setupMaterial(m); } });
const earthlight = new THREE.HemisphereLight("#0a0e16", "#5f8ac4", 0.62);
scene.add(earthlight);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(sky.scene, 0.02, 0.1, 100).texture;
scene.environmentIntensity = 0.55;
// The visor mirrors a brighter copy of the surroundings, with a sunlit station in it.
{
  const room = createSky().scene, slab = (w: number, h: number, x: number, y: number, z: number, c: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.4), new THREE.MeshBasicMaterial({ color: new THREE.Color(c, c * 0.97, c * 0.9), depthTest: false })); m.position.set(x, y, z); m.lookAt(0, 0, 0); m.renderOrder = 5; room.add(m);
  };
  for (const s of [-1, 1]) { slab(44, 1.3, 0, 3 * s - 2, 16 * s, 0.9); slab(3.4, 14, 13 * s, 5, 15 * s, 0.35); slab(3.4, 14, -9 * s, 4, 17 * s, 0.3); slab(7, 5, 6 * s, -5, -14 * s, 1.1); slab(1.4, 26, 18, 2, 5 * s, 0.7); slab(1.4, 26, -18, 2, 5 * s, 0.7); }
  VISOR.envMap = pmrem.fromScene(room, 0, 0.1, 100, { size: 512 }).texture;
  VISOR.envMapIntensity = 1.9;
}

const lamp = new THREE.SpotLight("#e8f1ff", 26, 22, 0.52, 0.65, 1.8);
scene.add(lamp, lamp.target); // on the helmet, just in front of the visor

sky.hang(scene);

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

const ROPE = { tether: new THREE.MeshStandardMaterial({ color: "#ff9a3c", roughness: 0.6, emissive: "#ff7a18", emissiveIntensity: 0.28 }), strap: new THREE.MeshStandardMaterial({ color: "#5cc8ff", roughness: 0.6, emissive: "#2a9be0", emissiveIntensity: 0.25 }) };
let sim: Sim;
let bot: () => Input;
let drawings: { thing: Thing; object: THREE.Object3D }[] = [];
let suits: Suit[] = [];
const wardrobe = SUITS.map((parts) => new Suit(parts)), plane = SPACEPLANE; // made once
let world = new THREE.Group();
let firingRope: Rope | null = null;
let moving: ((dt: number) => void)[] = []; // bolts and claws
const gas = new Gas(), exhaust = new Gas(700, 2.6);
scene.add(gas.points, exhaust.points);
const ropes = new Map<Line, { rope: Rope; clip: THREE.Mesh }>();
scene.add(world);

function restart() {
  if (sim) sim.free();
  scene.remove(world);
  world.remove(hookMesh, guide, ...rings, ...spots); // these are kept
  plane.removeFromParent(); // kept
  world.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
  world = new THREE.Group();
  scene.add(world);
  ropes.clear();
  firingRope = null;
  hud.reach = [null, null]; // these point into the old yard
  world.add(hookMesh, guide, ...rings, ...spots);
  sim = createYard(options.seed);
  bot = curious(sim, 0, createRng(options.seed));
  drawings = [];
  suits = sim.astronauts.map((a) => wardrobe[a.index % 2]);
  for (const s of suits) scene.add(s.group);
  for (const thing of sim.things) {
    if (thing.kind === "astronaut") {
      if (!sim.astronauts[thing.owner].limp) continue;
      drawings.push({ thing, object: new THREE.Object3D() });
    } else {
      const object = thing.kind === "limb" ? new THREE.Object3D() : drawParts(thing.parts);
      if (thing.name === "Station") { plane.position.copy(V(PLANE.pos)); plane.quaternion.copy(Q(PLANE.rot)); object.add(plane); }
      drawings.push({ thing, object });
      world.add(object);
    }
  }
  moving = [];
  const on = (thing: Thing, g: THREE.Object3D) => drawings.find((d) => d.thing === thing)!.object.add(g);
  for (const p of sim.space.panels) { const b = drawBolts(p); on(p.thing, b.group); moving.push(b.update); }
  for (const r of sim.space.arms) { const c = drawClaw(r); on(r.links[2], c.group); moving.push(c.update); }
  for (const n of sim.fault.nozzles) { const t = drawThruster(sim.fault); t.group.position.copy(V(n.local)); on(n.thing, t.group); moving.push(t.update); }
  shine(scene);
}

// Small rings on what each hand would grab, dots along the way a jump would go, and the hook in flight.
const ringPicture = (() => {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d")!; g.lineWidth = 8; g.strokeStyle = "#fff"; g.beginPath(); g.arc(32, 32, 24, 0, 7); g.stroke();
  return new THREE.CanvasTexture(c);
})();
const rings = ["#7fe3ff", "#ffc53d"].map((color) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringPicture, color, depthTest: false, transparent: true, sizeAttenuation: false, toneMapped: false }));
  s.scale.setScalar(0.032); s.renderOrder = 9;
  return s;
});
// With the gun out, a mark on every tether point and rail that the hook could reach.
const spots = Array.from({ length: 24 }, () => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringPicture, color: "#ffc53d", transparent: true, opacity: 0.85, depthWrite: false, sizeAttenuation: false, toneMapped: false }));
  s.scale.setScalar(0.03); s.renderOrder = 120;
  return s;
});
const guide = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 10, 8), new THREE.MeshBasicMaterial({ color: "#ffc53d", toneMapped: false }), 12);
guide.frustumCulled = false;
const hookMesh = new THREE.Group();
hookMesh.add(new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 10).rotateX(-Math.PI / 2), ROPE.tether), new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.016, 8, 20), ROPE.tether));
restart();

// --- input ---

const keys = new Set<string>();
const taps = new Set<string>(); // keys that act once for each press
const mouse = { x: 0, y: 0, left: false, right: false, wheel: 0 };
let playing = false, helmet = false, ownView = false, seconds = 0, back = CAMERA.back;
const start = document.getElementById("start")!, button = start.querySelector("button")!;

function setPlaying(on: boolean) {
  playing = on;
  if (options.hud) panel.show(!on);
  start.hidden = on || !options.hud || options.auto || options.freeze !== null || !!options.cam;
  if (!on) { keys.clear(); mouse.left = mouse.right = false; mouse.x = mouse.y = 0; }
}
const locked = () => document.pointerLockElement === renderer.domElement;
let asking = 0;
/** The mouse must stay with the game, or looking around stops at the edge of the window. Browsers refuse for a second after Esc, so ask again. */
async function capture() {
  const mine = ++asking;
  for (let i = 0; i < 8 && playing && !locked() && mine === asking; i++) {
    try { await renderer.domElement.requestPointerLock(); return; } catch { await new Promise((r) => setTimeout(r, 250)); }
  }
}
start.addEventListener("click", () => { if (button.disabled) return; setPlaying(true); capture(); });
document.addEventListener("pointerlockchange", () => { if (locked()) setPlaying(true); else setPlaying(false); });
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
  if (e.code === "KeyV") { if (sim.astronauts[0].arm) ownView = !ownView; else helmet = !helmet; }
  if (e.code === "KeyB") debug.group.visible = !debug.group.visible;
  if (e.code === "KeyL") lamp.visible = !lamp.visible;
  if (e.code === "KeyH") { const h = document.getElementById("hud")!; h.hidden = !h.hidden; }
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("mousedown", (e) => { if (playing && e.target instanceof HTMLCanvasElement) { if (!locked()) capture(); if (e.button === 0) mouse.left = true; if (e.button === 2) mouse.right = true; } });
addEventListener("mouseup", (e) => { if (e.button === 0) mouse.left = false; if (e.button === 2) mouse.right = false; });
addEventListener("pointermove", (e) => {
  if (!playing) return;
  // One event can hold many small moves, more of them when frames are slow, so a quick flick must not look like an error.
  const moves = e.getCoalescedEvents?.() ?? [];
  for (const m of moves.length ? moves : [e]) {
    if (Math.abs(m.movementX) > 500 || Math.abs(m.movementY) > 500) continue; // some browsers jump now and then
    mouse.x += m.movementX * 0.0021 * view.sensitivity;
    mouse.y += m.movementY * 0.0021 * view.sensitivity;
  }
});
addEventListener("wheel", (e) => { if (playing) mouse.wheel += -Math.sign(e.deltaY) * Math.min(3, Math.abs(e.deltaY) / 100) * 0.8; }, { passive: true });

function readInput(): Input {
  if (options.auto || (options.freeze !== null && !options.cam)) return bot();
  if (!playing) return idle();
  const down = (code: string) => (keys.has(code) ? 1 : 0);
  const input: Input = {
    lookX: mouse.x, lookY: mouse.y,
    moveX: down("KeyD") - down("KeyA"), moveZ: down("KeyW") - down("KeyS"), roll: down("KeyE") - down("KeyQ"),
    grip: [mouse.left, mouse.right], kick: keys.has("Space"),
    tether: taps.has("KeyT"), strap: taps.has("KeyF"), gun: taps.has("KeyG") || taps.has("Digit1"), reel: mouse.wheel + down("KeyX") * 0.06,
    jet: keys.has("ShiftLeft") || keys.has("ShiftRight"), wrench: taps.has("Digit2"), drop: taps.has("KeyC"), boots: taps.has("Digit3"), arm: taps.has("Digit4"),
  };
  mouse.x = mouse.y = mouse.wheel = 0;
  taps.clear();
  return input;
}

// --- drawing ---

const CAMERAS: Record<string, { at: [number, number, number]; to: [number, number, number] }> = {
  hero: { at: [9.5, 5.2, 8.5], to: [-0.5, 0.2, -4.5] },
  earth: { at: [0, 7, -9], to: [6, -8, -30] }, down: { at: [0, -30, 0], to: [0.5, -60, -9] }, out: { at: [0, -30, 0], to: [40, -52, -60] },
  plates: { at: [-1.5, 5, 5], to: [1.5, 0.6, 0] },
  robot: { at: [3.4, 4.2, 3.4], to: [7.2, 3, -2] },
  station: { at: [2, 16, -14], to: [13, 8, -48] },
  near: { at: [0, 6, -30], to: [14, 7, -44] },
  top: { at: [0, 34, -5], to: [0, 0, -5.01] },
  side: { at: [24, 5, 3], to: [0, 1, -7] },
  dave: { at: [-1.2, 3.9, -2], to: [-2.4, 3.0, -4.6] },
};
const eye = new THREE.Vector3(), pos = new THREE.Vector3(), rot = new THREE.Quaternion(), look = new THREE.Quaternion(), extra = new THREE.Quaternion();
const shoulderAt = new THREE.Vector3(CAMERA.side, CAMERA.up, 0);
let drawn = 0, shake = 0, near: number[] | null = null, nearWho = 0;

function draw(alpha: number, dt: number) {
  for (const d of drawings) place(d.object, d.thing, alpha);
  const placed = new Map(drawings.map((d) => [d.thing, d.object]));

  sim.astronauts.forEach((a, i) => {
    if (a.limp) { suits[i].hang(a, (t) => { const o = placed.get(t)!; return { p: o.position, q: o.quaternion }; }); return; }
    place(world, a.thing, alpha); // borrowed for a moment to work out the pose
    pos.copy(world.position); rot.copy(world.quaternion);
    world.position.set(0, 0, 0); world.quaternion.identity();
    look.copy(Q(a.viewPrev)).slerp(Q(a.view), alpha);
    if (i === 0) {
      // mouse movement not yet seen by the simulation
      if (a.first) look.multiply(extra.setFromEuler(new THREE.Euler(-mouse.y, -mouse.x, 0, "YXZ")));
      else look.copy(Q(lookAround({ x: look.x, y: look.y, z: look.z, w: look.w }, upFor(a), mouse.x, mouse.y)));
    }
    const grips = a.hands.map((h) => {
      const o = h.thing && placed.get(h.thing);
      return o ? V(h.local).applyQuaternion(o.quaternion).add(o.position) : null;
    });
    const remote = i === 0 && a.arm && !ownView ? a.arm : null, first = i === 0 && helmet && !options.cam && !remote;
    if (i === 0) a.first = first;
    suits[i].update(a, sim.space, pos, rot, look, grips, alpha, dt, first || (i === 0 && !options.cam && !near && !remote && back < 0.75)); // squeezed against a wall, look past myself
    if (i > 0) return;
    drawMarks(alpha, dt);
    const push = V(a.jet.push), force = push.length(), blow = force > 5 && a.jet.mode !== "off";
    const room = renderer.domElement.height / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    gas.update(dt, room, blow ? NOZZLES.map((n) => n.clone().applyQuaternion(rot).add(pos)) : null, push.divideScalar(-Math.max(force, 1)), V(a.thing.body.linvel()), Math.min(1, force / 200));

    eye.copy(V(EYE)).applyQuaternion(rot).add(pos);
    lamp.position.set(0, 0.12, -0.3).applyQuaternion(look).add(eye);
    lamp.target.position.set(0, -0.05, -6).applyQuaternion(look).add(eye);
    camera.quaternion.copy(look);
    if (remote) { // over the robot's shoulder
      const hand = placed.get(remote.links[2])!, claw = new THREE.Vector3(0, 0.4, 0).applyQuaternion(hand.quaternion).add(hand.position), side = new THREE.Vector3(1.5, 1.7, 0).applyQuaternion(look).add(claw), away = new THREE.Vector3(0, 0, 1).applyQuaternion(look);
      const hit = sim.space.sweep(side, away, 0.25, 4.2, (t, p) => !remote.links.includes(t) && t !== remote.held?.thing && t.owner < 0 && Math.max(p.size.x, p.size.z) > 0.85);
      camera.position.copy(side).addScaledVector(away, hit ? Math.max(0.5, side.distanceTo(V(hit.point)) - 0.3) : 4.2);
    } else if (helmet) camera.position.copy(eye);
    else {
      const at = { x: pos.x, y: pos.y, z: pos.z }, turned = { x: look.x, y: look.y, z: look.z, w: look.w };
      const room = cameraPull(sim.space, at, turned);
      back += (room - back) * (1 - Math.exp(-(room < back ? 22 : 3.5) * dt)); // in quickly, out slowly, never in one jump
      const beside = V(cameraPivot(sim.space, at, turned)).sub(pos).applyQuaternion(extra.copy(look).invert());
      shoulderAt.lerp(beside, 1 - Math.exp(-14 * dt));
      camera.position.copy(shoulderAt).add(new THREE.Vector3(0, 0, back)).applyQuaternion(look).add(pos);
    }
    if (view.shake && shake > 0.001) {
      const t = performance.now() / 1000;
      camera.quaternion.multiply(extra.setFromEuler(new THREE.Euler(Math.sin(t * 61) * shake * 0.03, Math.sin(t * 47 + 1) * shake * 0.03, Math.sin(t * 53 + 2) * shake * 0.05)));
    }
    shake *= Math.exp(-7 * dt);
  });
  const fixed = options.cam ? CAMERAS[options.cam] : undefined;
  if (near) { // a photographer who follows one astronaut, for pictures of the suit
    place(probe, sim.astronauts[nearWho].thing, alpha);
    camera.position.set(near[0], near[1], near[2]).applyQuaternion(probe.quaternion).add(probe.position);
    camera.up.set(0, 1, 0).applyQuaternion(probe.quaternion);
    camera.lookAt(new THREE.Vector3(0, near[1] > 0.6 ? 0.55 : -0.12, 0).applyQuaternion(probe.quaternion).add(probe.position));
  }
  if (fixed) { camera.position.set(...fixed.at); camera.up.set(0, 1, 0); camera.lookAt(...fixed.to); }
  if (camera.fov !== view.fov) { camera.fov = view.fov; camera.updateProjectionMatrix(); sun.updateFrustums(); }

  drawLines(alpha, dt);
  for (const m of moving) m(dt);
  { // the faulty thruster blows the other way than the station goes
    const f = sim.fault, fires = f.phase === "push" || f.phase === "brake", out = V(f.dir).multiplyScalar(f.phase === "brake" ? 1 : -1);
    const from = fires ? f.nozzles.map((n) => { const o = placed.get(n.thing)!; return V(n.local).applyQuaternion(o.quaternion).add(o.position).addScaledVector(out, 0.35); }) : null;
    exhaust.update(dt, renderer.domElement.height / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), from, out, V(f.vel), f.phase === "push" ? (f.big ? 1.6 : 0.9) : 0.35);
    if (f.phase === "push") shake = Math.max(shake, f.big ? 0.9 : 0.3);
  }

  camera.updateMatrixWorld();
  sun.update();
  // Shadows close by are redrawn for every picture, those far off in turns.
  drawn++;
  sun.lights.forEach((l, i) => { l.shadow.autoUpdate = false; l.shadow.needsUpdate = i === 0 || drawn < 4 || !playing && !options.auto || drawn % 4 === (i === 1 ? 1 : 3) || i === 1 && drawn % 2 === 1; });

  middle.value.copy(camera.position);
  dots.value = renderer.getPixelRatio();
  if (debug.group.visible) debug.update(sim);
  if (options.hud) { hud.update(sim, dt); drawGoal(alpha); }
  renderer.info.reset();
  sky.prepare(renderer, seconds);
  renderer.clear();
  renderer.render(scene, camera);
}

/** The marker on whatever the job needs next. Out of view, it stays at the edge. */
const goalBox = document.getElementById("goal")!, goalText = goalBox.querySelector("span")!, goalAt = new THREE.Vector3();
function drawGoal(alpha: number) {
  const job = sim.job, me = sim.astronauts[0];
  goalBox.hidden = !job || job.stage === "done" || !!options.cam || !!near;
  if (goalBox.hidden || !job) return;
  const on = job.stage === "fetch" ? job.unit : job.seat.host;
  place(probe, on, alpha);
  goalAt.copy(V(toLocal(on, job.target))).applyQuaternion(probe.quaternion).add(probe.position);
  const far = goalAt.distanceTo(pos.copy(V(me.thing.body.translation())));
  goalAt.applyMatrix4(camera.matrixWorldInverse);
  const behind = goalAt.z > -0.1;
  if (!behind) goalAt.applyMatrix4(camera.projectionMatrix); else goalAt.multiplyScalar(1 / Math.max(0.01, Math.hypot(goalAt.x, goalAt.y))); // points the short way round
  const edge = Math.max(Math.abs(goalAt.x) / 0.9, Math.abs(goalAt.y) / 0.8), k = behind || edge > 1 ? 1 / Math.max(edge, 0.01) : 1;
  goalBox.style.transform = `translate(${((goalAt.x * k + 1) / 2) * innerWidth}px, ${((1 - goalAt.y * k) / 2) * innerHeight}px) translate(-50%, -8px)`;
  goalBox.style.opacity = far < 1.6 ? "0.35" : "1";
  const text = `${job.stage === "fetch" ? "Control unit" : job.stage === "carry" ? "Frame" : "Bolts"} ${far.toFixed(0)} m`;
  if (goalText.textContent !== text) goalText.textContent = text;
}

function drawLines(alpha: number, dt: number) {
  const live = new Set(sim.lines);
  for (const [line, r] of ropes) if (!live.has(line)) { world.remove(r.rope.mesh, r.clip); r.rope.dispose(); r.clip.geometry.dispose(); ropes.delete(line); }
  for (const line of live) {
    let r = ropes.get(line);
    if (!r) {
      r = { rope: new Rope(line.kind === "tether" ? 0.018 : 0.02, ROPE[line.kind]), clip: new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.014, 8, 20), ROPE[line.kind]) };
      r.clip.castShadow = true;
      ropes.set(line, r);
      world.add(r.rope.mesh, r.clip);
      shine(r.clip); shine(r.rope.mesh);
    }
    // The ends follow the drawn bodies, so the rope does not tremble between ticks.
    const at = (thing: Thing, local: { x: number; y: number; z: number }) => { place(probe, thing, alpha); return V(local).applyQuaternion(probe.quaternion).add(probe.position); };
    // The rope runs through the hands that hold it, nearest to me first.
    const owner = sim.astronauts[line.a.thing.owner];
    const held = owner.hands.filter((h) => h.rope?.line === line).sort((x, y) => y.rope!.far - x.rope!.far).map((h) => V(h.relPrev).lerp(V(h.rel), alpha).add(at(line.a.thing, { x: 0, y: 0, z: 0 })));
    const points = [at(line.a.thing, line.a.local), ...held, ...line.wraps.map((w) => at(w.thing, w.local)), at(line.b.thing, line.b.local)];
    r.rope.update(points, line.length, dt);
    r.clip.position.copy(points.at(-1)!);
    r.clip.lookAt(points.at(-2)!);
    r.clip.rotateY(Math.PI / 2);
  }
}
const probe = new THREE.Object3D();

function drawMarks(alpha: number, dt: number) {
  const a = sim.astronauts[0], m = new THREE.Matrix4();
  rings.forEach((r, i) => {
    const goal = a.hands[i].goal ?? hud.reach[i];
    r.visible = options.hud && !options.cam && !!goal && a.hands[i].state !== "gripped";
    if (goal) r.position.copy(V(toWorld(goal.thing, goal.local)));
  });
  const show = options.hud && !options.cam && a.gun.out && !a.tether && a.gun.charges > 0;
  let used = 0;
  if (show) for (const t of sim.things) if (t.home) for (const p of [...t.parts.filter((p) => p.look === "anchor").map((p) => p.pos), ...t.rails.map((r) => { const [q, w] = r.points; return { x: (q.x + w.x) / 2, y: (q.y + w.y) / 2, z: (q.z + w.z) / 2 }; })]) {
    const at = V(toWorld(t, p)), far = at.distanceTo(pos);
    if (far < 3 || far > TUNING.hookRange || used >= spots.length) continue;
    spots[used++].position.copy(at).lerp(camera.position, 0.5 / far); // a little in front, so that it is not cut in half
  }
  spots.forEach((s, i) => { s.visible = i < used; });
  guide.visible = !!a.footing && a.charge > 0;
  if (guide.visible) {
    const d = V(pushLine(a)), far = 0.12 + 0.3 * a.charge;
    for (let i = 0; i < 12; i++) guide.setMatrixAt(i, m.makeTranslation(pos.x + d.x * (1 + i * far), pos.y + d.y * (1 + i * far), pos.z + d.z * (1 + i * far)));
    guide.instanceMatrix.needsUpdate = true;
  }
  const hook = a.gun.hook;
  hookMesh.visible = !!hook;
  if (hook) {
    hookMesh.position.copy(V(hook.prev)).lerp(V(hook.pos), alpha);
    const from = V(HARNESS).applyQuaternion(rot).add(pos), hand = V(handAt(a, a.hands[1]));
    hookMesh.lookAt(hand); hookMesh.rotateY(Math.PI);
    if (!firingRope) { firingRope = new Rope(0.018, ROPE.tether); world.add(firingRope.mesh); }
    const points = [from, hand, hookMesh.position.clone()];
    firingRope.update(points, (from.distanceTo(hand) + hand.distanceTo(hookMesh.position)) * 1.03, dt);
  } else if (firingRope) { world.remove(firingRope.mesh); firingRope.dispose(); firingRope = null; }
}

function react() {
  for (const e of sim.events) {
    if (e.type === "job") { hud.note(e.note!); continue; }
    if (e.type === "alarm") { hud.note(e.note!, true); continue; }
    if (e.who !== 0) continue;
    if (e.type === "tear") { shake = Math.max(shake, 0.5 + e.strength); hud.flash(0.6); hud.note("Lost your grip"); }
    if (e.type === "bonk") { shake = Math.max(shake, e.strength); if (e.strength > 0.45) hud.flash(e.strength * 0.4); }
    if (e.type === "kick") shake = Math.max(shake, e.strength * 0.35);
    if (e.type === "catch" && e.strength > 0.45) shake = Math.max(shake, e.strength * 0.5);
    if (e.type === "step") shake = Math.max(shake, e.strength * 0.3);
    if (e.type === "fire") shake = Math.max(shake, 0.6);
    if (e.type === "throw") shake = Math.max(shake, e.strength * 0.3);
    if (e.type === "hook") hud.note("Hooked. 1 puts the gun away, then pull hand over hand");
    if (e.note) hud.note(e.note);
  }
}

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  sun.updateFrustums();
}
addEventListener("resize", resize);
resize();

// A slower computer gets a slightly less sharp picture instead of a jerky one.
let sharp = Math.min(devicePixelRatio, 2), slow = 0, calm = 0;
function keepSmooth(ms: number) {
  if (ms > 250) return; // the window was hidden
  slow = slow * 0.98 + (ms > 18.5 ? 0.02 : 0);
  if (slow > 0.45 && ++calm > 60 && sharp > 0.7) { sharp = Math.max(0.7, sharp * 0.85); renderer.setPixelRatio(sharp); slow = calm = 0; }
}

// The simulation always runs at 60 steps a second, however fast the screen is.
let last = 0, owed = 0;
function tick() { sim.step([readInput()]); seconds += STEP; react(); }
function frame(now: number) {
  const dt = Math.min((now - last) / 1000, 0.1);
  if (playing || options.auto) keepSmooth(now - last);
  last = now;
  if (playing || options.auto) {
    owed += dt;
    while (owed >= STEP) { tick(); owed -= STEP; }
  }
  draw(owed / STEP, dt);
}

setPlaying(false);
await Promise.all([painted(), renderer.compileAsync(scene, camera)]); // before the first drawing, so the browser can prepare the surfaces side by side
draw(1, 0);
if (options.freeze !== null) {
  for (let i = 0; i < options.freeze; i++) { tick(); if (i > options.freeze - 90) draw(1, STEP); }
  renderer.setAnimationLoop(() => draw(1, 0));
} else {
  last = performance.now();
  renderer.setAnimationLoop(frame);
}

button.textContent = "Play"; button.disabled = false;

// Test scripts read this.
declare global { interface Window { __game?: unknown } }
window.__game = {
  ready: true,
  get state() { return { tick: sim.tick }; },
  get sim() { return sim; },
  tuning: TUNING,
  get draws() { return renderer.info.render.calls; },
  get triangles() { return renderer.info.render.triangles; },
  /** Starts the yard again with a given view, so one page can show many scenes. */
  scene(v: { cam: string | null; helmet: boolean; debug: boolean; near: number[] | null; who: number; own?: boolean }) { restart(); ownView = !!v.own; near = v.near; nearWho = v.who; if (near) v.cam = "none"; options.cam = v.cam; helmet = v.helmet; back = CAMERA.back; debug.group.visible = v.debug; shake = 0; },
};
