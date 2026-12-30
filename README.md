# spacewalk

Friendslop Space Walking game. For now: a sandbox to find out whether moving around in zero-g is fun.

```
npm install
npm run dev      # play it
npm test         # 37 physics checks, no browser needed
npm run build    # the version to publish, in dist/
```

## Controls

| Input | Action |
|---|---|
| Mouse | Look |
| Left / right mouse button | Hold to grip with that hand |
| W A S D | While gripping: move your body around your hands. Otherwise: a weak turn |
| Q / E | Roll |
| Space | Hold to charge, let go to kick off towards where you look |
| T | Throw or drop the tether |
| Mouse wheel | Up reels the tether in, down lets it out |
| F | Clip to or off a yellow rail |
| L, V, B, H | Lamp, view from behind, debug view, hide text |
| R | Start again |
| Esc | Pause, and use the sliders |

The brackets around the middle of the screen are your hands. White: nothing in reach. Green: a clean grab. Yellow: you will swing. Red: too fast, you will lose your grip.

## Where things are

| Place | Job |
|---|---|
| `src/sim/` | The whole simulation. Knows nothing about drawing or the page |
| `src/sim/tuning.ts` | Every number that affects feel |
| `src/sim/astronaut.ts` | Hands, legs, turning, clips. The player and Dave use the same code |
| `src/sim/lines.ts` | Tether and strap |
| `src/sim/level.ts` | The test yard |
| `src/draw/`, `src/main.ts` | Drawing and input |
| `tests/` | Physics checks |
| `tools/scenes.mjs`, `tools/hands-on.mjs` | Pictures of set moments, and a test with a real mouse and keyboard. Both need `npm run dev -- --port 5179` |

`DESIGN.md` has the plan and the choices made so far.
