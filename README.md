# spacewalk

Friendslop Space Walking game. For now: a sandbox to find out whether moving around in zero-g is fun.

```
npm install
npm run dev      # play it
npm test         # 47 physics checks, no browser needed
npm run build    # the version to publish, in dist/
```

## Controls

| Input | Action |
|---|---|
| Mouse, Q / E | Look, roll |
| Left / right mouse button | Hold to grab with that hand. It draws you in |
| W A S D | While holding on: pull yourself that way. Keep it pressed and swap hands to climb. In open space: a weak turn |
| W while letting go | Throw what you carry |
| Space | Hold to hook your feet on and line up, let go to jump. With no feet on anything, nothing happens |
| G | Take out or put away the grapple gun. Its line is clipped to your harness |
| Right button, gun out | Fire. Again: let go of the line |
| Wheel up or X, wheel down | Reel the line in, let it out |
| T | Clip the line to something in reach by hand, or drop it |
| F | Clip to or off a yellow rail |
| V, B, L, H | Helmet view, debug view, lamp, hide text |
| Left and right button on your own line | Pull yourself along it, hand over hand. Something heavy: you go to it. Something light: it comes to you |
| R | Start again |
| Esc | Pause, and use the sliders |

The small rings show what each hand would grab. The brackets around the middle of the screen are your hands. White: nothing in reach. Green: a clean grab. Yellow: you will swing. Red: too fast, you will lose your grip. Orange: the gun is loaded.

## Where things are

| Place | Job |
|---|---|
| `src/sim/` | The whole simulation. Knows nothing about drawing or the page |
| `src/sim/tuning.ts` | Every number that affects feel |
| `src/sim/hands.ts`, `legs.ts`, `gun.ts`, `clips.ts` | What each of them does |
| `src/sim/crew.ts`, `astronaut.ts` | What an astronaut is, and how the body turns. The player and Dave use the same code |
| `src/sim/lines.ts` | Tether and strap |
| `src/sim/level.ts`, `station.ts`, `build.ts` | The yard, the big station, and the building blocks for both |
| `src/draw/looks.ts`, `paint.ts`, `painter.ts` | Every surface, painted in code by helpers in the background |
| `src/draw/suitparts.ts`, `suit.ts`, `craft.ts` | The spacesuit, how it moves, and the spaceplane |
| `src/sim/level.ts` | The test yard |
| `src/draw/`, `src/main.ts` | Drawing and input |
| `tests/` | Physics checks |
| `tools/scenes.mjs`, `tools/hands-on.mjs` | Pictures of set moments, and a test with a real mouse and keyboard. Both need `npm run dev -- --port 5179` |

`DESIGN.md` has the plan and the choices made so far.
