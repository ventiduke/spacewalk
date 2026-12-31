// Every number that affects feel. Metres, kilograms, seconds, newtons, radians.
// The sliders in the game change these while it runs.
export const DEFAULTS = {
  // hands
  armReach: 0.9, // shoulder to grip
  armSpeed: 1.9, // how fast an arm can haul you along
  armForce: 520, // the most one arm can push or pull
  gripForce: 4000, // the most a straight arm holds before the fingers slip
  bodySwing: 0.3, // how much of every pull also swings your body around the hand
  throwSpeed: 8,
  wristTorque: 150, // how hard one hand can turn you while holding on
  grabRange: 0.35, // how far past the arm a hand still finds a handhold
  tearStretch: 0.35, // how far the grip may be overstretched before it slips
  gloveHold: 330, // newtons one hand can take while the station is being shoved. Two hands share it
  // catching
  cleanSpeed: 2.5, // below this, a clean grab
  catchSpeed: 5.5, // above this, the hand is torn off
  swingTime: 1.3, // after a fairly fast catch, how long until the arm is firm again
  tearSpin: 3.2, // spin you get from a missed catch
  stunTime: 0.7, // how long a torn hand is useless
  // kick
  kickSpeed: 3.4, // at full charge
  kickCharge: 0.9, // time to full charge
  bootForce: 380, // how hard the boots hold on while you crouch
  legReach: 1.3, // middle of the body to the feet, legs straight
  // climbing with the legs
  climbForce: 380, // how hard the feet push and hook
  climbStep: 0.16, // seconds between two steps
  linger: 0.7, // a hand holds on this long while the other one is still on its way
  // rotation in open space
  turnAccel: 1.2,
  turnSpeed: 0.9, // your own effort never turns you faster than this
  steady: 0.18, // slowly takes away spin when you do nothing
  neckSpeed: 0.9, // spin slower than this does not drag your view along
  neckAngle: 1.9, // how far you can look away from where the body faces
  // tether and strap
  tetherRange: 2.2, // how far you can clip by hand
  tetherMax: 30,
  tetherStiffness: 18,
  tetherDamping: 0.35,
  reelSpeed: 3,
  reelForce: 500,
  strapLength: 1.1,
  strapRange: 1.5,
  strapDrag: 0.25,
  // grapple gun
  hookMass: 1.6, // a heavier or faster hook kicks harder
  hookSpeed: 20,
  hookRange: 28,
  hookCharges: 3, // a green box fills it up again
  hookMagnet: 0.5, // how close to something yellow the hook must come
  // jet pack
  jetForce: 330,
  jetBurst: 0.7, // seconds before you must let go and press again
  jetFuel: 14, // a full tank could bring you to this speed (m/s)
  // grav boots
  magnetRange: 1.1, // how far the soles feel a surface
  magnetForce: 420, // the pull just before they touch
  magnetHold: 850, // how hard you can be pulled before they let go
  stepTime: 0.5,
  // wrench
  wrenchSpeed: 5, // radians a second
  wrenchTorque: 85,
  // robot arm
  robotSpeed: 2,
  robotForce: 2200, // newtons at the hand,
  robotGrip: 4000,
  // the station's faulty thruster
  faultSize: 1, // 0: it is repaired
  faultEvery: 11, // seconds of rest between shoves. Every third is a big one
  // world
  bounce: 0.25,
  stationKeeping: 1, // 1: the station slowly returns to its place. 0: it drifts off when pushed
};
export type Tuning = typeof DEFAULTS;
export const TUNING: Tuning = { ...DEFAULTS };
