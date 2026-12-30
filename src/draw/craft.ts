// The small spaceplane docked under the station. Its nose points along -Z.
import * as THREE from "three";
import { assemble, fbm, loft, move, Surface, type Piece } from "./paint";
import { LOOKS } from "./looks";

export function buildPlane(): THREE.Group {
  // Around: 0 is the top (+Z of the loft, turned up later), .5 the belly. Along: 0 tail, 1 nose.
  const s = new Surface(1024, 1024, "#e2e3e1");
  s.rect(0.3, 0, 0.4, 1, "#1d2024", 0.15); s.path([[0.3, 0], [0.3, 1]], 0.004, "#777", -0.6); s.path([[0.7, 0], [0.7, 1]], 0.004, "#777", -0.6);
  for (let i = 0; i < 26; i++) s.path([[0.3, i / 26], [0.7, i / 26]], 0.0016, "rgba(110,114,120,.5)", -0.5);
  for (let i = 0; i < 9; i++) for (const x of [0.02, 0.98]) s.path([[x, 0.08], [x, 0.75]], 0.0018, "rgba(90,90,90,.5)", -0.4);
  for (const y of [0.3, 0.45, 0.6, 0.75]) s.path([[0, y], [0.3, y]], 0.002, "rgba(90,90,90,.6)", -0.4), s.path([[0.7, y], [1, y]], 0.002, "rgba(90,90,90,.6)", -0.4);
  s.rect(0, 0, 1, 0.075, "#1d2024"); // the nose is black
  for (const m of [1, -1]) { // cockpit windows
    const x = (v: number) => (((m * v) % 1) + 1) % 1;
    s.fill([[x(0.012), 0.19], [x(0.07), 0.185], [x(0.08), 0.25], [x(0.012), 0.262]], "#0b1016", -0.4); s.fill([[x(0.085), 0.19], [x(0.135), 0.2], [x(0.13), 0.25], [x(0.095), 0.25]], "#0b1016", -0.4);
    s.rect(m > 0 ? 0.17 : 0.785, 0.42, 0.045, 0.012, "#b4502a");
  }
  const skin = new THREE.MeshStandardMaterial(s.finish({ bump: 1.2, dirt: (u, v) => 0.96 + fbm(u * 5, v * 5, 5, 5) * 0.2, rough: (u, v, l) => (l < 0.1 ? 0.12 : 0.42 + fbm(u * 8, v * 8, 8, 3) * 0.2) }));
  const body = loft([
    { y: -2.9, rx: 0.85, rz: 0.75, square: 2.6 }, { y: -2.4, rx: 1.15, rz: 0.95, square: 2.7 }, { y: -1, rx: 1.3, rz: 1.05, square: 2.6 }, { y: 0.8, rx: 1.22, rz: 1.02, square: 2.4 },
    { y: 1.9, rx: 1.02, rz: 0.88, z: -0.04, square: 2.2 }, { y: 2.8, rx: 0.68, rz: 0.52, z: -0.22 }, { y: 3.3, rx: 0.36, rz: 0.27, z: -0.34 }, { y: 3.48, rx: 0.05, rz: 0.04, z: -0.38 },
  ], 64, 64);
  const wing = new THREE.Shape([[0, 1.1], [0.5, 0.2], [2, -1.6], [2, -2.7], [0, -2.8]].map(([x, y]) => new THREE.Vector2(x, y)));
  const fin = new THREE.Shape([[0, 0], [0.55, -1], [1.6, -1.55], [1.6, -0.95], [0, 1.1]].map(([x, y]) => new THREE.Vector2(x, y)));
  const bevel = { bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 3 };
  const out: Piece[] = [[skin, body.rotateX(-Math.PI / 2)]];
  for (const m of [-1, 1]) {
    const w = new THREE.ExtrudeGeometry(wing, { depth: 0.12, ...bevel }), f = new THREE.ExtrudeGeometry(fin, { depth: 0.08, ...bevel });
    if (m < 0) { for (const g of [w, f]) { g.rotateY(Math.PI); g.translate(0, 0, 0.1); } }
    out.push([LOOKS.darkpanel, move(w, m * 0.75, -0.6, 0, -Math.PI / 2, 0, 0)], [LOOKS.shell, move(f.rotateX(-Math.PI / 2).rotateZ(m * 1.05), m * 2.65, -0.45, 2.1)]);
    out.push([LOOKS.dark, move(new THREE.CylinderGeometry(0.2, 0.32, 0.45, 24, 1, true), m * 0.42, 0.05, 3.05, -Math.PI / 2)]);
  }
  out.push([LOOKS.hatch, move(new THREE.CylinderGeometry(0.78, 0.9, 0.35, 32), 0, 1.05, 0.2)]);
  return assemble(out);
}
