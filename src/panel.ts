// Sliders for the numbers that affect feel. What you set is kept in this browser until you put it back.
import GUI from "lil-gui";
import { DEFAULTS, TUNING, type Tuning } from "./sim/tuning";

const KEY = "spacewalk-tuning-2"; // the first numbers no longer fit how hands and legs work
const save = () => {
  const changed = Object.fromEntries(Object.entries(TUNING).filter(([k, v]) => v !== DEFAULTS[k as keyof Tuning]));
  try { localStorage.setItem(KEY, JSON.stringify(changed)); } catch { /* private window */ }
  return changed;
};

export function createPanel(view: { shake: boolean; sensitivity: number; fov: number }): GUI {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, unknown>;
    for (const [k, v] of Object.entries(kept)) if (k in DEFAULTS && typeof v === "number" && Number.isFinite(v)) TUNING[k as keyof Tuning] = v;
  } catch { /* start from the defaults */ }

  const gui = new GUI({ title: "Tuning" });
  const add = (to: GUI, key: keyof Tuning, name: string, min: number, max: number, step?: number) => to.add(TUNING, key, min, max, step).name(name);
  add(gui, "gripForce", "Grip strength (N)", 500, 12000, 100);
  add(gui, "armForce", "Arm strength (N)", 100, 3000, 50);
  add(gui, "armSpeed", "Arm speed (m/s)", 0.5, 6, 0.1);
  add(gui, "catchSpeed", "Fastest catch (m/s)", 1, 15, 0.1);
  add(gui, "kickSpeed", "Kick power (m/s)", 0.5, 10, 0.1);
  add(gui, "turnAccel", "Turn strength", 0, 5, 0.05);

  const more = gui.addFolder("More: hands and kick").close();
  add(more, "armReach", "Arm reach (m)", 0.6, 1.8, 0.05);
  add(more, "grabRange", "Grab help (m)", 0, 1, 0.05);
  add(more, "bodySwing", "Body swings on pulls", 0, 1, 0.05);
  add(more, "throwSpeed", "Throw speed (m/s)", 1, 20, 0.5);
  add(more, "bootForce", "Boot hold (N)", 0, 1500, 20);
  add(more, "climbForce", "Legs help climbing (N)", 0, 1500, 20);
  add(more, "climbStep", "Time for a step (s)", 0.05, 1, 0.01);
  add(more, "linger", "Hand waits for the other (s)", 0, 2, 0.05);
  add(more, "wristTorque", "Wrist strength (Nm)", 0, 800, 10);
  add(more, "swingTime", "Swing after a catch (s)", 0.05, 4, 0.05);
  add(more, "tearSpin", "Spin after a miss", 0, 12, 0.1);
  add(more, "stunTime", "Numb hand (s)", 0, 3, 0.1);
  add(more, "kickCharge", "Time to charge (s)", 0.1, 3, 0.05);
  add(more, "legReach", "Leg reach (m)", 0.8, 2.5, 0.05);
  const turn = gui.addFolder("More: turning and view").close();
  add(turn, "turnSpeed", "Fastest own turn", 0.2, 4, 0.05);
  add(turn, "steady", "Fades a bad spin", 0, 2, 0.02);
  add(turn, "neckSpeed", "Steady gaze", 0, 4, 0.05);
  turn.add(view, "sensitivity", 0.2, 3, 0.05).name("Mouse speed");
  turn.add(view, "fov", 55, 100, 1).name("Field of view");
  turn.add(view, "shake").name("Camera shake");
  const line = gui.addFolder("More: gun, tether and strap").close();
  add(line, "hookMass", "Hook weight (kg)", 0.2, 15, 0.1);
  add(line, "hookSpeed", "Hook speed (m/s)", 5, 60, 1);
  add(line, "hookRange", "Line length (m)", 5, 30, 1);
  add(line, "hookCharges", "Gun charges (after R)", 0, 20, 1);
  add(line, "hookMagnet", "Hook magnet (m)", 0, 2, 0.05);
  add(line, "tetherRange", "Clip by hand (m)", 1, 15, 0.1);
  add(line, "tetherStiffness", "Tether stiffness", 4, 40, 1);
  add(line, "tetherDamping", "Tether damping", 0, 1.5, 0.05);
  add(line, "reelSpeed", "Reel speed (m/s)", 0.5, 12, 0.1);
  add(line, "reelForce", "Reel strength (N)", 50, 3000, 50);
  add(line, "strapLength", "Strap length (m)", 0.5, 4, 0.1);
  add(line, "strapDrag", "Strap rub", 0, 4, 0.05);
  const gadgets = gui.addFolder("More: jet, boots and wrench").close();
  add(gadgets, "jetForce", "Jet thrust (N)", 50, 1500, 10);
  add(gadgets, "jetBurst", "Longest burst (s)", 0.1, 5, 0.1);
  add(gadgets, "jetFuel", "Tank size (m/s)", 2, 100, 1);
  add(gadgets, "magnetRange", "Magnets feel (m)", 0.3, 3, 0.05);
  add(gadgets, "magnetForce", "Magnet pull (N)", 50, 2000, 10);
  add(gadgets, "magnetHold", "Magnet hold (N)", 200, 4000, 50);
  add(gadgets, "stepTime", "Time for a step (s)", 0.2, 1.2, 0.05);
  add(gadgets, "wrenchSpeed", "Wrench speed", 1, 20, 0.5);
  add(gadgets, "wrenchTorque", "Wrench strength (Nm)", 20, 400, 5);
  const fault = gui.addFolder("More: faulty thruster");
  add(fault, "faultSize", "Strength (0: repaired)", 0, 2, 0.05);
  add(fault, "faultEvery", "Seconds between", 3, 60, 1);
  add(fault, "gloveHold", "One hand holds (N)", 100, 1000, 10);
  const robot = gui.addFolder("More: robot arm").close();
  add(robot, "robotSpeed", "Hand speed (m/s)", 0.3, 8, 0.1);
  add(robot, "robotForce", "Motor strength (N)", 300, 20000, 100);
  add(robot, "robotGrip", "Claw strength (N)", 300, 20000, 100);
  const world = gui.addFolder("More: world").close();
  world.add({ get on() { return TUNING.stationKeeping > 0; }, set on(v: boolean) { TUNING.stationKeeping = v ? 1 : 0; } }, "on").name("Station holds its place");
  add(world, "bounce", "Bounciness (after R)", 0, 1, 0.05);

  gui.add({ copy: async () => {
    const text = JSON.stringify(save(), null, 1);
    try { await navigator.clipboard.writeText(text); copy.name("Copied"); } catch { prompt("Your changed numbers:", text); }
    setTimeout(() => copy.name("Copy my changes"), 1500);
  } }, "copy").name("Copy my changes");
  const copy = gui.controllers.at(-1)!;
  gui.add({ back: () => { Object.assign(TUNING, DEFAULTS); save(); gui.controllersRecursive().forEach((c) => c.updateDisplay()); } }, "back").name("Back to the defaults");
  gui.onFinishChange(save);
  return gui;
}
