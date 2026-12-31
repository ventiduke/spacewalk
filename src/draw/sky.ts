// Everything that is far away: stars, the Milky Way, the sun and a huge Earth. Drawn first, behind the rest.
import * as THREE from "three";
import { createRng } from "../rng";

export const SUN = new THREE.Vector3(0.8, 0.46, 0.34).normalize();
/** Where the middle of the Earth is, and how much of the view it fills (0.94 is about 400 km up). */
const EARTH = new THREE.Vector3(0.18, -1, -0.27).normalize();
const EARTH_SIZE = 0.94;

/** Cloudy noise that repeats without seams, as a 3D texture. Four sizes of detail are already mixed in. */
function noiseTexture(size: number): THREE.Data3DTexture {
  const random = createRng(11), data = new Uint8Array(size ** 3), sum = new Float32Array(size ** 3);
  const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  for (let octave = 0, cells = 4, weight = 1; octave < 4; octave++, cells *= 2, weight *= 0.55) {
    const grid = Float32Array.from({ length: cells ** 3 }, () => random() * 2 - 1);
    const at = (x: number, y: number, z: number) => grid[(x % cells) + cells * ((y % cells) + cells * (z % cells))];
    const steps = Array.from({ length: size }, (_, i) => { const p = (i / size) * cells, c = Math.floor(p); return [c, ease(p - c)]; });
    let i = 0;
    for (const [z, w] of steps) for (const [y, v] of steps) for (const [x, u] of steps) {
      const a = at(x, y, z), b = at(x + 1, y, z), c = at(x, y + 1, z), d = at(x + 1, y + 1, z);
      const e = at(x, y, z + 1), f = at(x + 1, y, z + 1), g = at(x, y + 1, z + 1), h = at(x + 1, y + 1, z + 1);
      const near = a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
      const far = e + (f - e) * u + (g - e) * v + (e - f - g + h) * u * v;
      sum[i++] += (near + (far - near) * w) * weight;
    }
  }
  for (let i = 0; i < sum.length; i++) data[i] = Math.max(0, Math.min(255, 127.5 + sum[i] * 95));
  const texture = new THREE.Data3DTexture(data, size, size, size);
  texture.format = THREE.RedFormat;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

const fragment = /* glsl */ `
  precision highp sampler3D;
  uniform sampler3D noise;
  uniform vec3 sun, earth;
  uniform float size, time;
  varying vec3 dir;

  // Each size of detail is turned differently, so that the repeats never line up.
  const mat3 T1 = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);
  const mat3 T2 = mat3(0.6, 0.0, 0.8, 0.64, 0.6, -0.48, -0.48, 0.8, 0.36);
  float n(vec3 p) { return texture(noise, p).r * 2.0 - 1.0; }

  float smooth3(vec3 p) { return textureLod(noise, p, 2.6).r * 2.0 - 1.0; } // only the large shapes: fine detail here would comb the clouds into fur
  float puff(vec3 p) { return 1.0 - abs(n(p)) * 2.2; } // round tops with thin gaps, like cumulus
  float relief(vec3 p) { return n(p * 0.9 + 0.31) + n(T1 * p * 3.3) * 0.5 + n(T2 * p * 11.0) * 0.26 + n(T1 * p * 37.0) * 0.13 + n(T2 * p * 120.0) * 0.06; }
  /** How much cloud there is: weather systems, bands, then towers and wisps. */
  float cover(vec3 p, float fine) {
    vec3 swirl = vec3(smooth3(T2 * p * 0.9 + 0.1), smooth3(p * 0.9 + 0.5), smooth3(T1 * p * 0.9 + 0.9)) * 0.05;
    vec3 c = p + swirl;
    float weather = n(c * 1.5 + 0.2) * 0.85 + n(T2 * c * 4.6) * 0.5;
    float towers = puff(T1 * c * 9.0) * 0.24 + puff(T2 * c * 29.0) * 0.22 + n(T1 * c * 17.0) * 0.26;
    if (fine > 0.0) towers += (puff(c * 88.0) * 0.17 + puff(T2 * c * 260.0) * 0.11) * fine;
    return weather * 1.15 + towers - 0.4;
  }

  vec3 ground(vec3 p, vec3 nrm, vec3 view, vec3 sunHere) {
    float facing = max(dot(nrm, view), 0.0), fine = smoothstep(0.05, 0.3, facing);
    float height = relief(p), land = smoothstep(-0.006, 0.006, height);
    // Slopes that face the sun are lighter.
    float slope = clamp((height - relief(p + sunHere * 0.004)) * 5.0, -1.0, 1.0);
    float dry = smoothstep(-0.35, 0.4, n(T2 * p * 1.3 + 0.7) + 0.35 * n(T1 * p * 7.0) + 0.15 * n(T2 * p * 31.0)), grain = n(T1 * p * 83.0) * 0.5 + n(T2 * p * 260.0) * 0.5;
    vec3 forest = mix(vec3(0.020, 0.040, 0.016), vec3(0.055, 0.072, 0.030), grain * 0.5 + 0.5);
    vec3 sand = mix(vec3(0.21, 0.145, 0.085), vec3(0.34, 0.25, 0.155), grain * 0.5 + 0.5);
    vec3 soil = mix(forest, sand, dry);
    soil = mix(soil, vec3(0.115, 0.095, 0.078), smoothstep(0.35, 0.8, height) * 0.8);
    soil = mix(soil, vec3(0.62, 0.66, 0.70), smoothstep(0.86, 1.05, height + grain * 0.1)); // snow
    soil *= 1.0 + slope * 0.55;
    float coast = smoothstep(-0.13, 0.0, height), shoal = smoothstep(-0.045, 0.0, height + n(T1 * p * 50.0) * 0.012);
    vec3 sea = mix(vec3(0.0035, 0.0125, 0.034), vec3(0.006, 0.036, 0.062), coast * 0.7 + 0.12 * n(T2 * p * 2.6));
    sea = mix(sea, vec3(0.030, 0.150, 0.150), shoal * shoal * 0.7);
    vec3 surface = mix(sea, soil, land);

    vec3 drift = p + vec3(0.0, time * 0.00025, 0.0);
    float amount = cover(drift, fine), cloud = smoothstep(0.0, 0.42, amount), thick = smoothstep(0.15, 1.0, amount);
    float beside = cover(drift + sunHere * 0.0036, 0.0), shade = smoothstep(0.0, 0.42, beside); // the shadow beside each cloud
    float lean = clamp((amount - beside) * 0.8, -0.35, 0.35); // the lit side of each tower

    float day = dot(nrm, sun), lit = smoothstep(-0.06, 0.25, day) * max(day, 0.0);
    float mirror = max(dot(reflect(-sun, nrm), view), 0.0), glint = (pow(mirror, 24.0) * 0.16 + pow(mirror, 260.0) * 0.8) * (1.0 - land) * (0.8 + 0.4 * n(T2 * p * 19.0));
    vec3 colour = surface * lit * 1.25 * (1.0 - shade * 0.6);
    colour += vec3(1.0, 0.86, 0.68) * glint * (1.0 - cloud) * (1.0 - shade * 0.5);
    vec3 white = mix(vec3(0.66, 0.71, 0.78), vec3(0.93, 0.94, 0.95), thick) * (lit * (0.86 + lean) + 0.004);
    colour = mix(colour, white, cloud * mix(0.62, 0.97, thick));
    float cities = smoothstep(0.35, 0.8, n(T2 * p * 60.0) + 0.6 * n(T1 * p * 14.0)) * land;
    colour += vec3(1.0, 0.55, 0.2) * cities * smoothstep(0.02, -0.12, day) * 0.12 * (1.0 - cloud);
    return colour;
  }

  void main() {
    vec3 d = normalize(dir);
    float along = dot(d, earth);
    float beside = sqrt(max(0.0, 1.0 - along * along)); // distance from the Earth's middle, where it is 1 away
    vec3 colour = vec3(0.0);

    if (along > 0.0 && beside < size) {
      float reach = along - sqrt(size * size - beside * beside);
      vec3 nrm = normalize(d * reach - earth);
      float turn = time * 0.0011; // the Earth slides by underneath
      vec3 p = nrm;
      mat2 slide = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
      p.yz = slide * p.yz;
      vec3 sunHere = sun; sunHere.yz = slide * sunHere.yz;
      colour = ground(p, nrm, -d, sunHere);
      // Air: a blue veil that thickens towards the edge.
      float facing = max(dot(nrm, -d), 0.0), day = dot(nrm, sun);
      float veil = pow(1.0 - facing, 3.2);
      vec3 air = mix(vec3(0.75, 0.32, 0.12), vec3(0.20, 0.43, 0.88), smoothstep(-0.02, 0.3, day));
      float light = smoothstep(-0.18, 0.35, day);
      colour = mix(colour, air * light * 0.85, clamp(0.045 + veil * 0.85, 0.0, 1.0) * light);
    } else {
      // The Milky Way: a broad band with dark lanes.
      vec3 pole = normalize(vec3(0.55, 0.35, -0.75));
      float h = dot(d, pole);
      float band = exp(-h * h * 22.0), core = exp(-h * h * 90.0);
      float dust = n(d * 1.3 + 0.6) * 0.8 + n(T1 * d * 3.7) * 0.5 + n(T2 * d * 11.0) * 0.25;
      colour += vec3(0.55, 0.60, 0.80) * band * smoothstep(-0.5, 0.9, dust) * 0.034;
      colour += vec3(0.95, 0.80, 0.62) * core * smoothstep(-0.1, 0.8, -dust + 0.25) * 0.04;
      if (along > 0.0) { // thin glowing air along the edge
        float up = (beside - size) / (1.0 - size);
        vec3 edge = normalize(d * along - earth);
        float light = smoothstep(-0.16, 0.3, dot(edge, sun));
        colour += vec3(0.20, 0.48, 1.0) * exp(-up * 26.0) * light * 1.15;
        colour += vec3(0.10, 0.20, 0.55) * exp(-up * 7.0) * light * 0.09;
      }
      float s = max(dot(d, sun), 0.0);
      colour += vec3(1.0, 0.97, 0.92) * (smoothstep(0.99985, 0.99992, s) * 60.0 + pow(s, 5000.0) * 6.0 + pow(s, 900.0) * 1.2 + pow(s, 220.0) * 0.4 + pow(s, 24.0) * 0.045);
    }
    gl_FragColor = vec4(colour, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** As far away as can be, wherever the camera is. */
const FAR = "vec4 far = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = far.xyww;";

export function createSky() {
  const scene = new THREE.Scene();
  const uniforms = {
    noise: { value: noiseTexture(64) }, sun: { value: SUN }, earth: { value: EARTH }, size: { value: EARTH_SIZE }, time: { value: 0 },
  };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({
    uniforms, fragmentShader: fragment, side: THREE.BackSide, depthWrite: false,
    vertexShader: `varying vec3 dir; void main() { dir = position; ${FAR} }`,
  }));
  dome.frustumCulled = false;
  scene.add(dome);

  // Stars: mostly faint, a few bright, some warm and some blue. None in front of the Earth.
  const random = createRng(5), position: number[] = [], colour: number[] = [], size: number[] = [];
  const d = new THREE.Vector3(), c = new THREE.Color(), pole = new THREE.Vector3(0.55, 0.35, -0.75).normalize();
  while (size.length < 5200) {
    d.set(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1);
    const l = d.length();
    if (l > 1 || l < 0.1) continue;
    d.divideScalar(l);
    if (d.dot(EARTH) > Math.sqrt(1 - EARTH_SIZE ** 2) - 0.012) continue;
    if (random() > 0.45 + 0.9 * Math.exp(-((d.dot(pole)) ** 2) * 14)) continue;
    const bright = 0.07 + random() ** 9 * 2.6;
    c.setHSL(random() < 0.35 ? 0.07 : 0.6, 0.5 * random(), 0.8).multiplyScalar(bright);
    position.push(d.x * 40, d.y * 40, d.z * 40);
    colour.push(c.r, c.g, c.b);
    size.push(0.75 + Math.min(1.5, bright * 0.75));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("tint", new THREE.Float32BufferAttribute(colour, 3));
  geometry.setAttribute("size", new THREE.Float32BufferAttribute(size, 1));
  const scale = { value: 1 };
  const stars = new THREE.Points(geometry, new THREE.ShaderMaterial({
    uniforms: { scale }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: "attribute vec3 tint; attribute float size; uniform float scale; varying vec3 c; void main() { c = tint; " + FAR + " gl_PointSize = size * scale * 1.6; }",
    fragmentShader: "varying vec3 c; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(c * smoothstep(1.0, 0.1, r), 1.0);\n#include <colorspace_fragment>\n}",
  }));
  stars.frustumCulled = false;
  stars.renderOrder = 1;
  scene.add(stars);

  return {
    scene,
    /** Hangs the sky in the game's own scene, drawn after everything solid, so that nothing hidden is worked out. */
    hang(world: THREE.Scene) { dome.renderOrder = 100; stars.renderOrder = -1; world.add(dome, stars); },
    prepare(renderer: THREE.WebGLRenderer, seconds: number) { uniforms.time.value = seconds; scale.value = renderer.getPixelRatio(); },
  };
}
