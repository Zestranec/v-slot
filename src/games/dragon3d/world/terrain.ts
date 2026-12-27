import { Group, Mesh, PlaneGeometry, ShaderMaterial, type Vector3 } from 'three';
import { NOISE } from '../gl/noise';
import type { WorldUniforms } from './uniforms';

/** Fog colour at distance `d`: everything far melts into the warm haze over the lava. */
const FOG = /* glsl */ `
vec3 haze(vec3 col, float d) {
  vec3 fog = mix(vec3(0.30, 0.10, 0.17), vec3(0.07, 0.09, 0.26), uNight);
  return mix(col, fog, 1.0 - exp(-d * 0.0065));
}`;

const fract = (x: number) => x - Math.floor(x);
const hash = (x: number, y: number) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
function noise(x: number, y: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const s = (t: number) => t * t * (3 - 2 * t);
  const fx = s(x - ix), fy = s(y - iy);
  const a = hash(ix, iy) * (1 - fx) + hash(ix + 1, iy) * fx;
  const b = hash(ix, iy + 1) * (1 - fx) + hash(ix + 1, iy + 1) * fx;
  return a * (1 - fy) + b * fy;
}
/** Ridged multifractal, 0..1: sharp mountain crests. */
export function ridges(x: number, y: number): number {
  let v = 0, a = 0.55, w = 1;
  for (let i = 0; i < 5; i++) {
    const n = (1 - Math.abs(noise(x, y) * 2 - 1)) ** 2 * w;
    v += n * a;
    w = Math.min(1, n * 1.6);
    a *= 0.5; x = x * 2.07 + 31.4; y = y * 2.07 + 11.8;
  }
  return v;
}

/** Cooled basalt plates drifting on a lava lake; cracks glow and flow towards the player. */
function buildLava(u: WorldUniforms): Mesh {
  const mat = new ShaderMaterial({
    uniforms: u,
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vPos = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vPos;
      uniform float uTime, uNight, uFlash;
      ${NOISE} ${FOG}
      vec2 cellPoint(vec2 id) { return 0.5 + 0.36 * sin(uTime * 0.12 + 6.28 * vec2(hash(id), hash(id + 7.7))); }
      // distance to the nearest plate border (two-pass voronoi)
      float plates(vec2 p, out float id) {
        vec2 n = floor(p), f = fract(p), mr, mg; float md = 8.0;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 g = vec2(i, j), r = g + cellPoint(n + g) - f; float d = dot(r, r);
          if (d < md) { md = d; mr = r; mg = g; }
        }
        id = hash(n + mg + 1.3); md = 8.0;
        for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
          vec2 g = mg + vec2(i, j), r = g + cellPoint(n + g) - f;
          if (dot(mr - r, mr - r) > 1e-4) md = min(md, dot(0.5 * (mr + r), normalize(r - mr)));
        }
        return md;
      }
      void main() {
        vec2 p = vPos.xz * 0.4 + vec2(0.0, -uTime * 0.04);
        p += (vec2(fbm(p * 2.1), fbm(p * 2.1 + 9.0)) - 0.5) * 0.7;
        float id, d = plates(p, id);
        float rough = fbm(p * 7.0);
        float heat = 1.0 - smoothstep(0.005, 0.045 + 0.1 * rough, d);
        float flow = fbm(p * 3.0 + vec2(uTime * 0.05, -uTime * 0.16));
        vec3 rock = mix(vec3(0.028, 0.018, 0.034), vec3(0.11, 0.065, 0.095), rough) * (0.7 + 0.6 * id);
        rock += vec3(0.08, 0.09, 0.2) * smoothstep(0.5, 0.8, rough) * (0.3 + uNight);
        rock += vec3(0.75, 0.13, 0.01) * exp(-d * 13.0) * 0.6 + vec3(0.4, 0.17, 0.05) * uFlash * rough;
        vec3 lava = fireRamp(clamp(heat * (0.2 + 0.8 * flow), 0.0, 1.0)) * 1.05;
        vec3 col = mix(rock, lava, heat) * mix(1.0, 0.6, uNight);
        gl_FragColor = vec4(haze(col, distance(vPos, cameraPosition)), 1.0); // per pixel: the plane has only 4 vertices
      }`,
  });
  const g = new PlaneGeometry(420, 420);
  g.rotateX(-Math.PI / 2);
  const mesh = new Mesh(g, mat);
  mesh.position.z = -190;
  return mesh;
}

interface Range { z: number; width: number; depth: number; height: number; seed: number; valley: number }

/** One mountain range: real displaced geometry, moonlit from above, lava-lit from below. */
function buildRange(u: WorldUniforms, moonDir: Vector3, r: Range): Mesh {
  const g = new PlaneGeometry(r.width, r.depth, 130, 26);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const edge = 1 - Math.min(1, Math.abs(z) / (r.depth / 2));
    const gap = 1 - r.valley * Math.exp(-((x / (r.width * 0.12)) ** 2));
    const h = ridges(x * 0.021 + r.seed, z * 0.021 + r.seed * 2.7) + 0.16 * ridges(x * 0.11 + r.seed, z * 0.11);
    pos.setY(i, h * edge ** 0.8 * r.height * gap - 1);
  }
  g.computeVertexNormals();
  const mesh = new Mesh(g, new ShaderMaterial({
    uniforms: { ...u, uMoon: { value: moonDir }, uTop: { value: r.height } },
    vertexShader: /* glsl */ `
      varying vec3 vPos, vN; varying float vDist;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vPos = w.xyz; vN = normal;
        vec4 mv = viewMatrix * w; vDist = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vPos, vN; varying float vDist;
      uniform vec3 uMoon; uniform float uTime, uNight, uTop, uFlash;
      ${NOISE} ${FOG}
      void main() {
        float grain = fbm(vec2(vPos.x + vPos.z, vPos.y) * 0.6);
        vec3 n = normalize(vN + (grain - 0.5) * 0.9);
        float moon = max(dot(n, normalize(uMoon * vec3(1.6, 1.0, 0.25))), 0.0);
        float low = exp(-max(vPos.y, 0.0) * 0.16);
        vec3 col = vec3(0.075, 0.04, 0.085) * (0.5 + grain);
        col += vec3(0.32, 0.38, 0.85) * moon * (0.5 + 0.4 * uNight) * (0.5 + 0.7 * grain);
        col += vec3(1.0, 0.24, 0.03) * low * (0.5 + 0.5 * n.z) * (0.55 + 0.12 * sin(uTime * 0.9 + vPos.x * 0.1)) * (1.0 - 0.6 * uNight);
        // lava falls in the steepest gullies
        float gully = smoothstep(0.80, 0.86, noise(vec2(vPos.x * 0.16, 3.0 + vPos.y * 0.02))) * smoothstep(uTop * 0.55, 0.0, vPos.y);
        float run = fbm(vec2(vPos.x * 0.9, vPos.y * 0.35 + uTime * 0.7));
        col += fireRamp(run) * gully * smoothstep(0.35, 0.7, run) * 1.3 * (1.0 - 0.45 * uNight);
        col += vec3(0.5, 0.2, 0.05) * uFlash * max(n.z, 0.0) * 0.4;
        gl_FragColor = vec4(haze(col, vDist), 1.0);
      }`,
  }));
  mesh.position.z = r.z;
  return mesh;
}

export function buildTerrain(u: WorldUniforms, moonDir: Vector3): Group {
  const g = new Group();
  g.add(
    buildLava(u),
    buildRange(u, moonDir, { z: -70, width: 210, depth: 46, height: 15, seed: 3.2, valley: 0.92 }),
    buildRange(u, moonDir, { z: -135, width: 330, depth: 70, height: 33, seed: 8.9, valley: 0.55 }),
    buildRange(u, moonDir, { z: -230, width: 520, depth: 90, height: 62, seed: 14.4, valley: 0.2 }),
  );
  return g;
}
