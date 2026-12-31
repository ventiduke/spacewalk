import { beforeAll } from "vitest";
import { idle, type Astronaut, type Input } from "../src/sim/astronaut";
import { add, len, sub, v3, type Vec } from "../src/sim/math";
import { initPhysics, momentum, part, type Thing } from "../src/sim/space";
import { Sim } from "../src/sim/sim";
import { DEFAULTS, TUNING } from "../src/sim/tuning";

/** Each test gets the real tuning, with the station's own thrusters off so nothing pushes from outside. */
export const setup = () => beforeAll(async () => { await initPhysics(); Object.assign(TUNING, DEFAULTS, { stationKeeping: 0, faultSize: 0 }); });

export const box = (sim: Sim, mass: number, pos: Vec, size = 1, vel = v3()): Thing =>
  sim.space.add({ name: `${mass} kg`, mass, pos, vel, parts: [part("box", v3(size, size, size), v3(), "test", { bar: true, clip: true })] }); // rough all over: hands and lines hold anywhere

export const press = (more: Partial<Input>): Input => ({ ...idle(), ...more });
export const run = (sim: Sim, ticks: number, input: Input | ((t: number) => Input), each?: (t: number) => void) => {
  for (let t = 0; t < ticks; t++) { sim.step([typeof input === "function" ? input(t) : input]); each?.(t); }
};
/** Prepares the lookup tables, so hands find things on the first tick. */
export const ready = (sim: Sim) => { sim.space.world.propagateModifiedBodyPositionsToColliders(); return sim; };

/** Everything that moves, and the gas that jet packs have blown away. */
export const linear = (sim: Sim) => sim.astronauts.reduce((sum, a) => add(sum, a.jet.gone), momentum(sim.things).linear);
export const angular = (sim: Sim) => momentum(sim.things).angular;
export const change = (a: Vec, b: Vec) => len(sub(a, b));
export const speed = (t: Thing) => len(t.body.linvel());
export const held = (a: Astronaut) => a.hands.some((h) => h.state === "gripped");

export { curious, monkey } from "../src/sim/bot";
