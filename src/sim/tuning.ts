// Every number that affects feel. Metres, kilograms, seconds, newtons, radians.
// The sliders in the game change these while it runs.
export const DEFAULTS = {
  // hands
  armReach: 0.95, // shoulder to grip
  armSpeed: 2.2, // how fast you pull yourself along
  armForce: 900, // the most one arm can push or pull
  gripForce: 4000, // the most a straight arm holds before the fingers slip
  armStiffness: 11, // how tightly the body follows the hand
  wristTorque: 260, // how hard one hand can turn you while holding on
  grabRange: 0.3, // how far past the arm a hand still finds a handhold
  tearStretch: 0.45, // how far the grip may be overstretched before it slips
  // catching
  cleanSpeed: 2.5, // below this, a clean grab
  catchSpeed: 5.5, // above this, the hand is torn off
  swingTime: 1.3, // after a fairly fast catch, how long until the arm is firm again
  tearSpin: 3.2, // spin you get from a missed catch
  stunTime: 0.7, // how long a torn hand is useless
  // kick
  kickSpeed: 6.5, // at full charge
  kickCharge: 0.8, // time to full charge
  legReach: 1.35, // body centre to surface
  // rotation in open space
  turnAccel: 0.9,
  turnSpeed: 0.9, // your own effort never turns you faster than this
  steady: 0.18, // slowly takes away spin when you do nothing
  neckSpeed: 0.9, // spin slower than this does not drag your view along
  neckAngle: 1.9, // how far you can look away from where the body faces
  // tether and strap
  tetherRange: 7, // how far you can throw the clip
  tetherMax: 30,
  tetherStiffness: 18,
  tetherDamping: 0.35,
  reelSpeed: 3,
  reelForce: 500,
  strapLength: 1.1,
  strapRange: 1.5,
  strapDrag: 0.25,
  // world
  bounce: 0.25,
  stationKeeping: 1, // 1: the station slowly returns to its place. 0: it drifts off when pushed
};
export type Tuning = typeof DEFAULTS;
export const TUNING: Tuning = { ...DEFAULTS };
