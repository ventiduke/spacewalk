// Takes pictures of set moments, all at once:  node tools/scenes.mjs [address] [name,name]
// Each scene drives the real simulation with real inputs, then the game draws it.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const address = process.argv[2] ?? "http://localhost:5179/";
const only = process.argv[3]?.split(",");
/** [ticks, input] pairs, run in order. `v` shows it from behind. */
const SCENES = {
  hero: { cam: "hero" }, side: { cam: "side" }, dave: { cam: "dave" },
  start: { play: [[30, {}]] },
  rail: { play: [[24, { lookY: 0.012 }], [40, { grip: [true, true] }]] },
  behind: { v: true, play: [[24, { lookY: 0.012 }], [40, { grip: [true, true] }]] },
  charge: { v: true, play: [[60, { kick: true }]] },
  kicked: { play: [[24, { lookY: 0.012 }], [30, { grip: [true, true] }], [30, { grip: [true, true], lookY: -0.022 }], [60, { kick: true, grip: [true, true] }], [70, {}], [60, { grip: [true, true] }]] },
  tether: { v: true, debug: true, play: [[24, { lookY: 0.012 }], [1, { tether: true }], [80, { reel: -0.045 }], [50, { kick: true, lookY: -0.014 }], [50, {}]] },
  taut: { v: true, play: [[24, { lookY: 0.012 }], [1, { tether: true }], [50, { kick: true, lookY: -0.014 }], [40, {}]] },
  strap: { play: [[24, { lookY: 0.012 }], [1, { strap: true }], [20, {}], [40, { lookX: 0.035 }], [40, { grip: [true, true] }], [30, { grip: [true, true], moveZ: 1 }], [40, {}]] },
  earth: { play: [[40, { lookY: 0.024, lookX: 0.03 }]] },
};
const IDLE = { lookX: 0, lookY: 0, moveX: 0, moveZ: 0, roll: 0, grip: [false, false], kick: false, tether: false, strap: false, reel: 0 };

let browser;
for (const channel of ["msedge", "chrome"]) try { browser = await chromium.launch({ channel, args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] }); break; } catch { /* try the next */ }
mkdirSync("shots", { recursive: true });
let bad = 0;
const began = Date.now(), clock = () => `${((Date.now() - began) / 1000).toFixed(1)}s`;
// One page for all scenes: loading is the slow part, and many pages at once choke the graphics card.
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") { bad++; console.log(m.text().slice(0, 600)); } });
page.on("pageerror", (e) => { bad++; console.log("crashed:", e.message); });
await page.goto(address);
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
console.log("ready after", clock());
for (const [name, s] of Object.entries(SCENES)) {
  if (only && !only.includes(name)) continue;
  const info = await page.evaluate(async ([s, IDLE]) => {
    document.getElementById("start").hidden = true;
    document.getElementById("hud").hidden = !!s.cam;
    window.__game.scene({ cam: s.cam ?? null, third: !!s.v, debug: !!s.debug });
    const sim = window.__game.sim, seen = [];
    for (const [ticks, input] of s.play ?? [[60, {}]]) for (let i = 0; i < ticks; i++) {
      sim.step([{ ...IDLE, ...input }]);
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
