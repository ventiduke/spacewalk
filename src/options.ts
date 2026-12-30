// Switches in the address, used for testing:
//   ?cam=hero|top|side|third   a fixed camera, for screenshots that can be compared
//   ?hud=0               hide the interface
//   ?seed=7              the same yard every time
//   ?auto                a random player plays
//   ?freeze=300          play 300 ticks at once, then stop, so every screenshot shows the same moment
//   ?debug               start with the debug view on
const query = new URLSearchParams(location.search);

export const options = {
  cam: query.get("cam"),
  hud: query.get("hud") !== "0",
  seed: Number(query.get("seed") ?? 1),
  auto: query.has("auto"),
  freeze: query.has("freeze") ? Number(query.get("freeze")) : null,
  debug: query.has("debug"),
};
