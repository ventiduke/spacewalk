// Builds the drawings that need painted surfaces. The page and its painting helpers must do this in the same order.
import { buildPlane } from "./craft";
import { setDetail } from "./paint";
import { buildLimbs, buildTorso } from "./suitparts";

const suit = (accent: string, detail: number) => {
  setDetail(detail);
  const parts = { torso: buildTorso(accent), limbs: [buildLimbs(-1, accent), buildLimbs(1, accent)] };
  setDetail(1);
  return parts;
};
export type SuitParts = ReturnType<typeof suit>;
export const SUITS = [suit("#d9601f", 1), suit("#3d7fb8", 0.5)];
export const SPACEPLANE = buildPlane();
