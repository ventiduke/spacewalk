// Takes pictures of set moments, all at once:  node tools/scenes.mjs [address] [name,name]
// Each scene drives the real simulation with real inputs, then the game draws it.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const address = process.argv[2] ?? "http://localhost:5179/";
const only = process.argv[3]?.split(",");
/** [ticks, input] pairs, run in order. `v` shows it from the helmet. */
const BOTH = [true, true], HOLD = [50, { grip: BOTH }];
const SCENES = {
  hero: { cam: "hero" }, dave: { cam: "dave" }, side: { cam: "side" }, station: { cam: "station" }, ringside: { cam: "near" },
  start: { play: [[30, {}]] },
  hold: { play: [HOLD] },
  climb: { play: [HOLD, [30, { grip: BOTH, lookX: 0.05 }], [34, { grip: [true, false], moveZ: 1 }], [34, { grip: [false, true], moveZ: 1 }], [22, { grip: [true, false], moveZ: 1 }]] },
  crouch: { play: [HOLD, [85, { grip: BOTH, kick: true }]] },
  pushing: { play: [HOLD, [85, { grip: BOTH, kick: true }], [12, {}]] },
  flying: { play: [HOLD, [85, { grip: BOTH, kick: true }], [110, {}]] },
  gun: { play: [[1, { gun: true }], [35, {}]] },
  fired: { play: [[1, { gun: true }], [35, { lookX: -0.0035 }], [2, { grip: [false, true] }], [18, {}]] },
  hooked: { play: [[1, { gun: true }], [35, { lookX: -0.0035 }], [2, { grip: [false, true] }], [70, {}], [70, { reel: 0.06 }]] },
  helmet: { v: true, play: [HOLD] },
  rope: { play: [[1, { gun: true }], [35, { lookX: -0.0035 }], [2, { grip: [false, true] }], [60, {}], [2, { gun: true }], [30, { grip: [true, false] }], [30, { grip: [false, true] }], [24, { grip: [true, false] }]] },
  suitback: { near: [0.35, 0.35, 2.1], play: [[30, {}]] }, suitfront: { near: [-0.9, 0.35, -1.9], play: [[30, {}]] }, suitside: { near: [2.1, 0.2, -0.2], play: [HOLD] },
  earth: { cam: "earth" }, down: { cam: "down" }, out: { cam: "out" }, elbow: { near: [1.1, 0.25, 0.9], play: [[30, {}]] }, tool: { near: [1.5, 0.3, -0.7], play: [[1, { wrench: true }], [40, {}]] },
  suitclose: { near: [-0.35, 0.65, -0.95], play: [[30, {}]] }, limp: { near: [0.6, 0.6, 2.2], who: 1, play: [[60, {}]] },
  jet: { near: [1.6, 0.5, 1.9], play: [[20, {}], [14, { jet: true, moveZ: 1 }]] },
  boots: { at: [-1, 2.3, 0.72], play: [[1, { boots: true }], [120, { lookY: 0.002 }], [130, { moveX: 1 }]] }, plates: { cam: "plates" }, surge: { surge: true, play: [[60, { grip: [true, true] }], [168, { grip: [true, true] }]] },
  wrench: { play: [[34, { moveX: -1, lookY: 0.012, lookX: -0.02, grip: [true, false] }], [40, { grip: [false, true], moveX: -1 }], [30, { grip: [true, false], moveX: -1 }], [1, { grip: [true, false], wrench: true }], [90, { grip: [true, true] }], [60, { grip: [true, true], moveX: -1 }]] },
  arm: { play: [[1, { arm: true }], [120, { moveX: -1, moveZ: 0.4 }]] }, armside: { own: true, play: [[1, { arm: true }], [60, { moveX: -1, lookX: 0.008 }]] }, robot: { cam: "robot" }, start2: { play: [[30, { lookX: 0.004 }]] },
  climbside: { near: [2.2, 0.5, 1.4], play: [HOLD, [30, { grip: BOTH, lookX: 0.05 }], [34, { grip: [true, false], moveZ: 1 }], [34, { grip: [false, true], moveZ: 1 }], [22, { grip: [true, false], moveZ: 1 }]] },
  climbnext: { near: [2.2, 0.5, 1.4], play: [HOLD, [30, { grip: BOTH, lookX: 0.05 }], [34, { grip: [true, false], moveZ: 1 }], [34, { grip: [false, true], moveZ: 1 }], [34, { grip: [true, false], moveZ: 1 }], [16, { grip: [false, true], moveZ: 1 }]] },
  ladder: { near: [1.2, 0.8, 2.6], at: [1.4, 0, 1.75], play: [HOLD, [34, { grip: [true, false], moveX: 1 }], [34, { grip: [false, true], moveX: 1 }], [20, { grip: [true, false], moveX: 1 }]] },
  anchor: { near: [0.5, 0.5, 2.4], at: [-3.2, 0.9, -2.1], play: [[30, {}]] }, top: { cam: "top" },
  aimhook: { play: [[1, { gun: true }], [40, { lookX: -0.0035 }]] },
  rack: { at: [0.5, -2.6, -12.6], play: [[40, {}]] }, taken: { at: [0.5, -2.6, -12.8], play: [[60, { grip: [false, true] }]] },
  frame: { at: [5.5, 1.7, 1.9], play: [[40, { lookY: 0.012 }]] }, seated: { at: [5.5, 1.7, 1.9], seat: true, play: [[90, { lookY: 0.006 }]] },
  back: { at: [0.5, -2.6, -12.8], near: [1.6, 0.4, 2.3], play: [[40, { grip: [false, true] }], [60, {}]] }, backview: { at: [0.5, -2.6, -12.8], play: [[40, { grip: [false, true] }], [60, {}], [60, { grip: [true, true] }]] }, circles: { play: [[600, { circle: true }]] },
  debug: { debug: true, play: [HOLD, [60, { grip: BOTH, kick: true }]] },
};
const IDLE = { lookX: 0, lookY: 0, moveX: 0, moveZ: 0, roll: 0, grip: [false, false], kick: false, tether: false, strap: false, gun: false, reel: 0, jet: false, boots: false, wrench: false, drop: false, arm: false };

let browser;
for (const channel of ["msedge", "chrome"]) try { browser = await chromium.launch({ channel, args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] }); break; } catch { /* try the next */ }
mkdirSync("shots", { recursive: true });
let bad = 0;
const began = Date.now(), clock = () => `${((Date.now() - began) / 1000).toFixed(1)}s`;
// One page for all scenes: loading is the slow part, and many pages at once choke the graphics card.
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") { bad++; console.log(m.text().slice(0, 600)); } });
const told = new Set();
page.on("pageerror", (e) => { bad++; if (!told.has(e.message)) console.log("crashed:", e.message, e.stack?.split("\n")[2]); told.add(e.message); });
await page.goto(address);
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
console.log("ready after", clock());
for (const [name, s] of Object.entries(SCENES)) {
  if (only && !only.includes(name)) continue;
  const info = await page.evaluate(async ([s, IDLE]) => {
    document.getElementById("start").hidden = true;
    document.getElementById("hud").hidden = !!s.cam;
    window.__game.scene({ cam: s.cam ?? null, helmet: !!s.v, debug: !!s.debug, near: s.near ?? null, who: s.who ?? 0, own: !!s.own });
    const sim = window.__game.sim, seen = [];
    if (s.at) sim.astronauts[0].thing.body.setTranslation({ x: s.at[0], y: s.at[1], z: s.at[2] }, true);
    if (s.seat) { const j = sim.job, u = j.unit.body; j.clamp && (sim.space.world.removeImpulseJoint(j.clamp, true), j.clamp = null); u.setTranslation({ x: 6.5, y: 1.2, z: 0.7 }, true); u.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true); u.setLinvel({ x: 0, y: 0, z: 0 }, true); }
    if (s.surge) sim.fault.start(true, { x: 0.3, y: -0.2, z: 0.93 });
    for (const [ticks, input] of s.play ?? [[60, {}]]) for (let i = 0; i < ticks; i++) {
      sim.step([{ ...IDLE, ...input, ...(input.circle ? { lookX: Math.cos(i / 19) * 0.04, lookY: Math.sin(i / 19) * 0.03 } : {}) }]);
      seen.push(...sim.events.map((e) => e.type));
      if (i % 3 === 0) await new Promise(requestAnimationFrame);
    }
    await new Promise((r) => setTimeout(r, 300));
    return `${window.__game.draws} draws, ${window.__game.triangles} triangles ${seen.join(" ")}`;
  }, [s, IDLE]);
  await page.screenshot({ path: `shots/${name}.png` });
  console.log(clock(), name, info);
}
await browser.close();
process.exit(bad ? 1 : 0);
