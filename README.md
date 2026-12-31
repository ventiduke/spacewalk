# spacewalk

Friendslop Space Walking game. For now: a sandbox to find out whether moving around in zero-g is fun.

```
npm install
npm run dev      # play it
npm test         # 109 physics checks, no browser needed
npm run build    # the version to publish, in dist/
```

## The job

A broken thruster keeps shoving the station. Fetch the new control unit from its rack on the other truss, carry it to the blue frame beside the thruster, and tighten its four bolts. A marker shows the way. After that the station is quiet. R starts again.

**What holds what:** hands hold anything that looks like a bar (yellow rails, orange rungs, the tubes and braces of a truss) and anything small. Walls, boxes and hulls are too smooth. Tethers and the hook hold only on yellow (rails and striped tether points) and on small things.

## Controls

| Input | Action |
|---|---|
| Mouse, Q / E | Look around, lean the view. The horizon stays level |
| Left / right mouse button | Hold to grab with that hand. It draws you in. Small loose things are clipped to your back, so both hands stay free |
| W A S D | While holding on: pull yourself that way. Keep it pressed and swap hands to climb: your legs step along and push. Looking at a surface, W climbs up it. In open space: a weak turn |
| C | Let go of what is on your back. With W: throw it. Beside the place it belongs, it goes there |
| Space | Hold to hook your feet on and line up, let go to jump. With no feet on anything, nothing happens |
| Shift | Jet pack. With W A S D: a short burst. Alone: it steadies you. Green N2 boxes refill it |
| 1 or G | Take out or put away the grapple gun. Three charges, and green N2 boxes reload it. Its line is clipped to your harness |
| 2 | Wrench. Hold the right button at a bolt, then A loosens and D tightens. Brace yourself first |
| 3 | Grav boots on or off. W A S D walks, Space jumps off. They only hold on to flat metal: tread plates and bare metal boxes |
| 4 | Drive the robot arm, or leave it. W A S D, Q and E move its hand, the mouse points it, the right button works the claw, the wheel turns it, V changes the view |
| Right button, gun out | Fire. Again: let go of the line |
| Wheel up or X, wheel down | Reel the line in, let it out |
| T | Clip the line to something yellow or small in reach, or drop it |
| F | Clip to or off a yellow rail |
| V, B, L, H | Helmet view, debug view, lamp, hide text |
| Left and right button on your own line | Pull yourself along it, hand over hand. Something heavy: you go to it. Something light: it comes to you |
| R | Start again |
| Esc | Pause, and use the sliders |

The station has a faulty thruster. Small jolts come without warning: keep one hand on something. When the red lamps flash, a big one follows: use both hands, your boots or the strap. The sliders under "faulty thruster" change it or switch it off.

The small rings show what each hand would grab. The brackets around the middle of the screen are your hands. White: nothing in reach. Green: a clean grab. Yellow: you will swing. Red: too fast, you will lose your grip. With the gun out, orange means loaded and green means that the hook would hold there.

## Where things are

| Place | Job |
|---|---|
| `src/sim/` | The whole simulation. Knows nothing about drawing or the page |
| `src/sim/tuning.ts` | Every number that affects feel |
| `src/sim/hands.ts`, `legs.ts`, `gun.ts`, `clips.ts` | What each of them does |
| `src/sim/jet.ts`, `boots.ts`, `bolts.ts`, `robot.ts` | Jet pack, grav boots, wrench with bolts, robot arm |
| `src/sim/fault.ts` | The faulty thruster that shoves the station |
| `src/sim/job.ts` | The job: rack, frame and steps |
| `src/sim/crew.ts`, `astronaut.ts` | What an astronaut is, and how the body turns. The player and Dave use the same code |
| `src/sim/load.ts`, `look.ts` | What is clipped to your back; how the mouse turns the view |
| `src/sim/lines.ts` | Tether and strap |
| `src/sim/level.ts`, `station.ts`, `build.ts` | The yard, the big station, and the building blocks for both |
| `src/draw/looks.ts`, `paint.ts`, `painter.ts` | Every surface, painted in code by helpers in the background |
| `src/draw/sky.ts`, `gadgets.ts` | Earth and stars; gas, bolts, wrench and claw |
| `src/draw/suitparts.ts`, `suit.ts`, `craft.ts` | The spacesuit, how it moves, and the spaceplane |
| `src/sim/level.ts` | The test yard |
| `src/draw/`, `src/main.ts` | Drawing and input |
| `tests/` | Physics checks |
| `tools/scenes.mjs`, `tools/hands-on.mjs` | Pictures of set moments, and a test with a real mouse and keyboard. Both need `npm run dev -- --port 5179` |

`DESIGN.md` has the plan and the choices made so far.
