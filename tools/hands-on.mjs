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
const me = () => page.evaluate(() => {
  const a = window.__game.sim.astronauts[0], v = a.thing.body.linvel(), p = a.thing.body.translation();
  return { tick: window.__game.sim.tick, hands: a.hands.map((h) => h.state), on: a.hands.map((h) => h.thing?.name), speed: +Math.hypot(v.x, v.y, v.z).toFixed(2), x: +p.x.toFixed(2), view: a.view, tether: a.tether?.length, strap: !!a.strap, charge: a.charge };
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
await page.mouse.down({ button: "left" }); await page.mouse.down({ button: "right" }); await wait(400);
s = await me(); check("both hands grip", s.hands.every((h) => h === "gripped"), s.on.join(", "));
const x0 = s.x; await page.keyboard.down("d"); await wait(450); await page.keyboard.up("d");
s = await me(); check("D moves you while gripping", s.x > x0 + 0.15, `${x0} to ${s.x}`);
await page.mouse.up({ button: "left" }); await wait(100);
s = await me(); check("hands are separate", s.hands[0] === "free" && s.hands[1] === "gripped");
await page.keyboard.press("f"); await wait(150); check("F clips the strap", (await me()).strap);
await page.keyboard.press("f"); await wait(150); check("F unclips it", !(await me()).strap);
await page.keyboard.press("t"); await wait(150); s = await me(); check("T throws the tether", s.tether > 0, s.tether);
await page.mouse.wheel(0, 300); await wait(600); check("wheel down lets it out", (await me()).tether > s.tether + 0.5);
s = await me(); await page.mouse.wheel(0, -300); await wait(700); check("wheel up reels it in", (await me()).tether < s.tether - 0.3);
await page.keyboard.press("t"); await wait(100); check("T drops it", !(await me()).tether);
await page.mouse.move(cx, cy - 60, { steps: 6 });
await page.keyboard.down("Space"); await wait(900); check("space charges", (await me()).charge > 0.9);
await page.keyboard.up("Space"); await wait(120); s = await me(); check("letting go kicks", s.speed > 3, `${s.speed} m/s`);
await page.mouse.up({ button: "right" });
for (const k of ["v", "b", "l"]) await page.keyboard.press(k);
await wait(300); await page.screenshot({ path: "shots/hands-on.png" });
await page.keyboard.press("b"); await page.keyboard.press("v");
await page.keyboard.press("r"); await wait(150); s = await me(); check("R starts again", s.tick < 30 && s.speed < 0.1);
const frames = await page.evaluate(() => new Promise((done) => {
  const f = []; let last = performance.now(); const t0 = last;
  requestAnimationFrame(function go(now) { f.push(now - last); last = now; if (now - t0 < 5000) return requestAnimationFrame(go); f.sort((a, b) => a - b); done([0.5, 0.95, 0.99].map((q) => +f[Math.floor(f.length * q)].toFixed(1))); });
}));
console.log("frame ms, typical / slowest 5% / slowest 1%:", frames.join(" / "));
await browser.close();
process.exit(bad ? 1 : 0);
