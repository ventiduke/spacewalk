// Everything that is far away: stars, the Milky Way, the sun and a huge Earth. Drawn first, behind the rest.
import * as THREE from "three";
import { createRng } from "../rng";

export const SUN = new THREE.Vector3(0.62, 0.5, 0.42).normalize();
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

  vec3 ground(vec3 p, vec3 nrm, vec3 view) {
    float height = n(p * 0.9 + 0.31) * 1.0 + n(T1 * p * 4.1) * 0.42 + n(T2 * p * 17.0) * 0.17;
    float fine = n(T1 * p * 43.0);
    float land = smoothstep(-0.02, 0.005, height);
    float coast = smoothstep(-0.24, -0.01, height) * (1.0 - land);
    float dry = smoothstep(-0.25, 0.45, n(T2 * p * 1.7 + 0.7) + 0.25 * n(T1 * p * 9.0));
    vec3 green = mix(vec3(0.035, 0.07, 0.022), vec3(0.09, 0.115, 0.04), fine * 0.5 + 0.5);
    vec3 sand = mix(vec3(0.30, 0.20, 0.105), vec3(0.44, 0.31, 0.18), fine * 0.5 + 0.5);
    vec3 soil = mix(green, sand, dry);
    soil = mix(soil, vec3(0.16, 0.13, 0.10), smoothstep(0.55, 0.95, height));
    vec3 sea = mix(vec3(0.004, 0.020, 0.062), vec3(0.012, 0.105, 0.135), coast * coast);
    vec3 surface = mix(sea, soil, land);

    // Clouds, pulled into streaks and swirls, with a shadow on the ground beside them.
    vec3 drift = p + vec3(0.0, time * 0.00025, 0.0);
    vec3 bend = vec3(n(T1 * drift * 2.3), n(T2 * drift * 2.3 + 0.4), n(drift * 2.3 + 0.8)) * 0.055;
    vec3 c = drift + bend;
    float large = n(c * 1.6 + 0.2) * 0.75 + n(T2 * c * 6.0) * 0.5;
    float small = n(T1 * c * 22.0) * 0.34 + n(T2 * c * 71.0) * 0.2;
    float cloud = smoothstep(0.05, 0.62, large + small);
    vec3 off = c + sun * 0.0035;
    float shade = smoothstep(0.05, 0.62, n(off * 1.6 + 0.2) * 0.75 + n(T2 * off * 6.0) * 0.5 + n(T1 * off * 22.0) * 0.34);

    float day = dot(nrm, sun);
    float lit = smoothstep(-0.06, 0.25, day) * max(day, 0.0);
    float glint = pow(max(dot(reflect(-sun, nrm), view), 0.0), 60.0) * (1.0 - land);
    vec3 colour = surface * lit * (1.0 - shade * 0.55);
    colour += vec3(1.0, 0.82, 0.6) * glint * 0.55 * (1.0 - cloud);
    colour = mix(colour, vec3(0.78, 0.82, 0.88) * (lit * (0.82 + 0.3 * small) + 0.004), cloud * 0.94);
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
      p.yz = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * p.yz;
      colour = ground(p, nrm, -d);
      // Air: a blue veil that thickens towards the edge.
      float facing = max(dot(nrm, -d), 0.0), day = dot(nrm, sun);
      float veil = pow(1.0 - facing, 2.6);
      vec3 air = mix(vec3(0.75, 0.32, 0.12), vec3(0.16, 0.40, 0.95), smoothstep(-0.02, 0.3, day));
      float light = smoothstep(-0.18, 0.35, day);
      colour = mix(colour, air * light * 0.85, clamp(0.055 + veil * 0.8, 0.0, 1.0) * light);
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
      colour += vec3(1.0, 0.97, 0.92) * (smoothstep(0.99985, 0.99992, s) * 60.0 + pow(s, 5000.0) * 6.0 + pow(s, 400.0) * 0.5 + pow(s, 24.0) * 0.035);
    }
    gl_FragColor = vec4(colour, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function createSky() {
  const scene = new THREE.Scene();
  const uniforms = {
    noise: { value: noiseTexture(64) }, sun: { value: SUN }, earth: { value: EARTH }, size: { value: EARTH_SIZE }, time: { value: 0 },
  };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({
    uniforms, fragmentShader: fragment, side: THREE.BackSide, depthTest: false, depthWrite: false,
    vertexShader: "varying vec3 dir; void main() { dir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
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
    uniforms: { scale }, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
    vertexShader: "attribute vec3 tint; attribute float size; uniform float scale; varying vec3 c; void main() { c = tint; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * scale * 1.6; }",
    fragmentShader: "varying vec3 c; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(c * smoothstep(1.0, 0.1, r), 1.0);\n#include <colorspace_fragment>\n}",
  }));
  stars.frustumCulled = false;
  stars.renderOrder = 1;
  scene.add(stars);

  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 100);
  return {
    scene,
    render(renderer: THREE.WebGLRenderer, from: THREE.PerspectiveCamera, seconds: number) {
      uniforms.time.value = seconds;
      scale.value = renderer.getPixelRatio();
      camera.quaternion.copy(from.quaternion);
      camera.fov = from.fov;
      camera.aspect = from.aspect;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    },
  };
}
