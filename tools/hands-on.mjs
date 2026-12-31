// Plays with a real mouse and keyboard, to prove that every control reaches the simulation, and times the frames.
//   node tools/hands-on.mjs [address]
import { chromium } from "playwright-core";
let browser;
for (const channel of ["msedge", "chrome"]) try { browser = await chromium.launch({ channel, args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] }); break; } catch { /* try the next */ }
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
let bad = 0;
page.on("pageerror", (e) => { bad++; console.log("crashed:", e.message); });
page.on("console", (m) => { if (m.type() === "error") { bad++; console.log(m.text()); } });
await page.goto(process.argv[2] ?? "http://localhost:5179/");
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
await page.evaluate(() => { window.__game.tuning.faultSize = 0; }); // the faulty thruster has its own check at the end
const me = () => page.evaluate(() => {
  const a = window.__game.sim.astronauts[0], v = a.thing.body.linvel(), p = a.thing.body.translation();
  return { rope: a.hands.map((h) => !!h.rope), tick: window.__game.sim.tick, hands: a.hands.map((h) => h.state), on: a.hands.map((h) => h.thing?.name), speed: +Math.hypot(v.x, v.y, v.z).toFixed(2), x: +p.x.toFixed(2), view: a.view, tether: a.tether?.length, strap: !!a.strap, charge: a.charge };
});
const check = (name, ok, more = "") => { if (!ok) bad++; console.log(ok ? "ok  " : "FAIL", name, more); };
const wait = (ms) => page.waitForTimeout(ms);

let s = await me(); await wait(300);
check("paused until Play", (await me()).tick === s.tick);
const play = page.getByRole("button", { name: "Play" }), b = await play.boundingBox(), cx = b.x + b.width / 2, cy = b.y + b.height / 2;
await play.click(); await wait(200);
check("mouse is captured", await page.evaluate(() => !!document.pointerLockElement));
const before = (await me()).view;
await page.mouse.move(cx, cy + 110, { steps: 8 }); await wait(150);
const after = (await me()).view;
check("mouse looks", Math.hypot(before.x - after.x, before.y - after.y, before.z - after.z) > 0.03);
await page.mouse.move(cx, cy, { steps: 8 });
await page.mouse.down({ button: "left" }); await page.mouse.down({ button: "right" }); await wait(700);
s = await me(); check("both hands grip the truss", s.on.every((n) => n === "Truss A"), s.on.join(", "));
await page.mouse.move(cx + 700, cy + 40, { steps: 20 }); await wait(300); // look along the truss
const x0 = (await me()).x; await page.keyboard.down("w");
let swaps = 0;
for (let i = 0; i < 6; i++) { // hand over hand, as a person would
  const [off, on] = i % 2 ? ["left", "right"] : ["right", "left"];
  await page.mouse.up({ button: off }); await page.mouse.down({ button: on }); await wait(480);
  if ((await me()).hands[on === "left" ? 0 : 1] === "gripped") swaps++;
}
s = await me(); check("hand over hand moves you along", Math.abs(s.x - x0) > 2.5 && swaps >= 5, `${x0} to ${s.x}, ${swaps} of 6 grabs`);
await page.keyboard.up("w");
await page.mouse.up({ button: "left" }); await page.mouse.up({ button: "right" }); await wait(100);
check("hands open", (await me()).hands.every((h) => h !== "gripped"));
await page.keyboard.press("r"); await wait(200);
await page.keyboard.press("t"); await wait(150); check("T clips on by hand", (await me()).tether > 0);
await page.keyboard.press("t"); await wait(150); check("T drops it", !(await me()).tether);
await page.keyboard.press("f"); await wait(150); check("F clips the strap", (await me()).strap);
await page.keyboard.press("f"); await wait(150); check("F unclips it", !(await me()).strap);
await page.keyboard.press("g"); await wait(500);
await page.mouse.move(cx + 662, cy + 40, { steps: 6 }); await wait(150); // onto truss B
await page.mouse.down({ button: "right" }); await wait(90); await page.mouse.up({ button: "right" });
s = await me(); check("firing knocks you back", s.speed > 0.1, `${s.speed} m/s`);
await wait(900); s = await me(); check("the hook holds", s.tether > 5, s.tether);
await page.keyboard.press("g"); await wait(100);
const far = s.tether; let pulls = 0;
for (let i = 0; i < 5; i++) { // along the rope
  const [off, on] = i % 2 ? ["left", "right"] : ["right", "left"];
  await page.mouse.up({ button: off }); await page.mouse.down({ button: on }); await wait(480);
  if ((await me()).rope[on === "left" ? 0 : 1]) pulls++;
}
s = await me(); check("hand over hand along the rope", pulls >= 4 && s.tether < far - 1 && s.speed > 0.5, `${far.toFixed(1)} to ${s.tether?.toFixed(1)} m, ${pulls} of 5 grabs, ${s.speed} m/s`);
await page.screenshot({ path: "shots/on-the-rope.png" });
await page.mouse.up({ button: "left" }); await page.mouse.up({ button: "right" }); await page.keyboard.press("g"); await wait(150); s = await me();
await page.mouse.wheel(0, 300); await wait(700); let t = (await me()).tether; check("wheel down lets line out", t > s.tether + 0.5);
await page.keyboard.down("x"); await wait(1500); await page.keyboard.up("x"); s = await me(); check("X reels it in", s.tether < t - 1 && s.speed > 0.5, `${s.speed} m/s`);
await page.screenshot({ path: "shots/hands-on.png" });
await page.mouse.down({ button: "right" }); await wait(90); await page.mouse.up({ button: "right" }); await wait(60); check("right button lets go", !(await me()).tether);
await page.keyboard.press("r"); await wait(200);
await page.mouse.down({ button: "left" }); await wait(600);
await page.keyboard.down("Space"); await wait(1200); check("space charges", (await me()).charge > 0.9);
await page.keyboard.up("Space"); await wait(500); s = await me(); check("letting go jumps", s.speed > 2.5, `${s.speed} m/s`);
await page.mouse.up({ button: "left" });
await page.keyboard.down("Space"); await wait(300); await page.keyboard.up("Space"); await wait(300);
check("no feet on anything, no jump", Math.abs((await me()).speed - s.speed) < 0.3);
for (const k of ["v", "b", "l", "v", "b", "l"]) await page.keyboard.press(k);
await page.keyboard.press("r"); await wait(150); s = await me(); check("R starts again", s.tick < 30 && s.speed < 0.1);
// --- jet pack, grav boots, wrench and robot arm ---
const gadget = () => page.evaluate(() => { const s = window.__game.sim, a = s.astronauts[0], r = s.space.arms[0], w = r.links[2].body.translation(); return { fuel: a.jet.fuel, feet: a.boots.feet.filter(Boolean).length, bolts: s.space.panels[0].bolts.map((b) => b.angle), wrench: a.wrench.out, on: !!a.wrench.bolt, drives: !!a.arm, closed: r.closed, held: r.held?.thing.name, claw: [w.x, w.y, w.z] }; });
const tap = async (k, ms = 150) => { await page.keyboard.press(k); await wait(ms); };
await page.keyboard.down("Shift"); await page.keyboard.down("d"); await wait(900); await page.keyboard.up("d"); await page.keyboard.up("Shift"); s = await me(); let g = await gadget();
check("Shift and D: a burst of gas", s.speed > 0.8 && s.speed < 3 && g.fuel < 0.97, `${s.speed} m/s, ${Math.round(g.fuel * 100)}% left`);
await page.keyboard.down("Shift"); await wait(1500); await page.keyboard.up("Shift"); s = await me(); check("Shift alone steadies you", s.speed < 0.15, `${s.speed} m/s`);
await tap("r", 250); await tap("3", 1500); check("3: no boots on open lattice", (await gadget()).feet === 0); await tap("3");
await tap("r", 250); await page.evaluate(() => window.__game.sim.astronauts[0].thing.body.setTranslation({ x: 0, y: 2.3, z: 0.72 }, true)); await tap("3", 1800); g = await gadget(); check("3: the boots stand on a tread plate", g.feet === 2);
const x1 = (await me()).x; await page.keyboard.down("d"); await wait(2600); await page.keyboard.up("d"); await wait(600); s = await me(); check("they walk", Math.abs(s.x - x1) > 1 && (await gadget()).feet === 2, `${x1} to ${s.x}`);
await page.screenshot({ path: "shots/walking.png" });
await tap("3"); check("3 again: off", (await gadget()).feet === 0);
await tap("r", 250);
await page.evaluate(() => { const a = window.__game.sim.astronauts[0]; a.thing.body.setTranslation({ x: -0.15, y: 1.75, z: -0.6 }, true); a.view = a.viewPrev = { x: -0.24, y: 0.5, z: 0.14, w: 0.82 }; }); // beside the cabinet
await page.mouse.down({ button: "left" }); await wait(700); await tap("2"); check("2: the wrench comes out", (await gadget()).wrench);
await page.mouse.down({ button: "right" }); await wait(300); check("it finds a bolt", (await gadget()).on);
await page.keyboard.down("a"); await wait(1500); await page.screenshot({ path: "shots/wrenching.png" }); await page.keyboard.up("a"); g = await gadget(); check("A loosens it", Math.min(...g.bolts) < 12, g.bolts.map((b) => b.toFixed(1)).join(", "));
await page.mouse.up({ button: "right" }); await page.mouse.up({ button: "left" }); await tap("2");
await tap("r", 250); await tap("4", 300); g = await gadget(); check("4: you drive the robot arm", g.drives);
const c0 = g.claw; await page.keyboard.down("a"); await wait(2000); await page.keyboard.up("a"); g = await gadget(); check("it moves", Math.hypot(...g.claw.map((v, i) => v - c0[i])) > 1.5);
await page.mouse.down({ button: "right" }); await wait(90); await page.mouse.up({ button: "right" }); await wait(300); check("the claw closes", (await gadget()).closed);
await page.screenshot({ path: "shots/driving.png" });
await tap("4"); check("4 again: leaves it", !(await gadget()).drives);
await tap("r", 200);
// --- the faulty thruster ---
await page.evaluate(() => { window.__game.tuning.faultSize = 1; }); await tap("r", 250);
const surge = async (right) => { await page.mouse.down({ button: "left" }); if (right) await page.mouse.down({ button: "right" }); await wait(900); await page.evaluate(() => window.__game.sim.fault.start(true, { x: 0, y: 0, z: 1 })); await wait(2950); if (right) await page.screenshot({ path: "shots/surge.png" }); await wait(1000); const h = (await me()).hands; await page.mouse.up({ button: "left" }); await page.mouse.up({ button: "right" }); await tap("r", 250); return h.filter((x) => x === "gripped").length; };
check("a surge: one hand slips", (await surge(false)) === 0); check("a surge: both hands hold", (await surge(true)) === 2);
await page.evaluate(() => { window.__game.tuning.faultSize = 0; });
const frames = await page.evaluate(() => new Promise((done) => {
  const f = []; let last = performance.now(); const t0 = last;
  requestAnimationFrame(function go(now) { f.push(now - last); last = now; if (now - t0 < 5000) return requestAnimationFrame(go); f.sort((a, b) => a - b); done([0.5, 0.95, 0.99].map((q) => +f[Math.floor(f.length * q)].toFixed(1))); });
}));
console.log("frame ms, typical / slowest 5% / slowest 1%:", frames.join(" / "));
await browser.close();
process.exit(bad ? 1 : 0);
