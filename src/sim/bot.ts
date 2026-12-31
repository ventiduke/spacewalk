// Players made of dice. They use the same input as a person, and exist to break things.
import { eyeOf, idle, type Input } from "./astronaut";
import { sub, unrotate } from "./math";
import type { Sim } from "./sim";

/** Presses buttons at random, holding each for a while, like someone who has never seen the controls. */
export function monkey(random: () => number): () => Input {
  let input = idle(), left = 0;
  const flip = (p: number) => random() < p;
  return () => {
    if (left-- <= 0) {
      left = 5 + Math.floor(random() * 50);
      input = {
        lookX: (random() - 0.5) * 0.08, lookY: (random() - 0.5) * 0.05,
        moveX: flip(0.4) ? random() * 2 - 1 : 0, moveZ: flip(0.6) ? (flip(0.7) ? 1 : -1) : 0, roll: flip(0.15) ? random() * 2 - 1 : 0,
        grip: [flip(0.5), flip(0.5)], kick: flip(0.3), tether: flip(0.15), strap: flip(0.1), gun: flip(0.08), reel: flip(0.3) ? (random() - 0.3) * 0.2 : 0,
        jet: flip(0.12), boots: flip(0.06), wrench: flip(0.06), drop: flip(0.1), arm: flip(0.04),
      };
    }
    return input;
  };
}

/** Half the time, turns that random player's eyes to the nearest handhold, so that they get hold of things. */
export function curious(sim: Sim, who: number, random: () => number): () => Input {
  const play = monkey(random);
  let left = 0, looking = false;
  return () => {
    const input = play(), a = sim.astronauts[who];
    if (left-- <= 0) { left = 60 + random() * 120; looking = random() < 0.6; }
    if (!looking) return input;
    const near = sim.space.nearest(eyeOf(a), 6, (t, p) => t.owner !== who && (!!p.handhold || t.kind === "loose"));
    if (!near) return input;
    const to = unrotate(a.view, sub(near.point, eyeOf(a)));
    return { ...input, lookX: Math.atan2(to.x, -to.z) * 0.12, lookY: -Math.atan2(to.y, Math.hypot(to.x, to.z)) * 0.12 };
  };
}
