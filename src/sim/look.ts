// Looking around. The mouse always does the same: sideways turns around "up", forward and back tilts. The horizon stays level.
import { flatten, FORWARD, UP, unit, type Astronaut } from "./crew";
import { axisAngle, clamp, cross, dot, fromBasis, mad, mul, qmul, qnorm, rotate, v3, type Quat, type Vec } from "./math";
import { planted } from "./boots";

const STEEP = 1.33; // 76 degrees: closer to straight up or down, a small move sideways would whirl the view around
const LEAN = 1.2; // the furthest Q and E lean the view

/** Which way is up for the camera: away from the Earth, or away from what my boots stand on. */
export const upFor = (a: Astronaut): Vec => (planted(a) ? a.boots.up : UP);

/** Turns a view by the mouse. `lean` changes the tilt of the horizon, and `settle` (0 to 1) takes that much of it away. */
export function lookAround(view: Quat, up: Vec, right: number, down: number, lean = 0, settle = 0): Quat {
  const dir = rotate(view, FORWARD), rise = Math.asin(clamp(dot(dir, up), -1, 1));
  const flat = unit(flatten(Math.abs(rise) > 1.55 ? mul(rotate(view, UP), -Math.sign(rise)) : dir, up), unit(flatten(FORWARD, up), v3(1)));
  // How far the horizon is tilted now.
  const side = cross(flat, up), over = cross(side, dir), x = rotate(view, v3(1));
  let tilt = Math.atan2(-dot(x, over), dot(x, side)) * (1 - settle);
  if (lean) tilt = clamp(tilt + lean, -LEAN, LEAN);
  const ahead = rotate(axisAngle(up, -right), flat), level = cross(ahead, up), pitch = clamp(rise - down, -STEEP, STEEP);
  const front = mad(mul(ahead, Math.cos(pitch)), up, Math.sin(pitch));
  return qnorm(qmul(fromBasis(level, cross(level, front), mul(front, -1)), axisAngle(FORWARD, tilt)));
}
