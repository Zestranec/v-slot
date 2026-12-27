import { BackSide, Mesh, ShaderMaterial, SphereGeometry, type Vector3 } from 'three';
import { NOISE } from '../gl/noise';
import type { WorldUniforms } from './uniforms';

/** Night sky dome: gradient, twinkling stars, full moon with maria and halo, two layers of moonlit clouds. */
export function buildSky(u: WorldUniforms, moonDir: Vector3): Mesh {
  const mat = new ShaderMaterial({
    side: BackSide, depthWrite: false,
    uniforms: { ...u, uMoon: { value: moonDir } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 uMoon;
      uniform float uTime, uNight, uFlash;
      ${NOISE}
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y * 1.9 + 0.05, 0.0, 1.0);
        vec3 col = mix(vec3(0.42, 0.13, 0.22), vec3(0.10, 0.09, 0.34), smoothstep(0.0, 0.28, h));
        col = mix(col, vec3(0.015, 0.025, 0.14), smoothstep(0.25, 0.95, h));
        col = mix(col, col * vec3(0.55, 0.75, 1.35), uNight);

        vec2 sp = vec2(atan(d.x, -d.z), d.y) * 46.0;
        vec2 cell = floor(sp);
        float star = step(0.93, hash(cell)) * smoothstep(0.16, 0.0, length(fract(sp) - 0.5 - (hash(cell + 3.0) - 0.5) * 0.6));
        col += star * (0.55 + 0.45 * sin(uTime * 2.0 + hash(cell) * 40.0)) * smoothstep(0.1, 0.5, h);

        // moon disc in its own tangent plane
        vec3 right = normalize(cross(vec3(0, 1, 0), uMoon)), up = cross(uMoon, right);
        vec2 m = vec2(dot(d, right), dot(d, up)) / 0.057;
        float r = length(m), front = step(0.0, dot(d, uMoon));
        float maria = fbm(m * 1.6 + 4.0) * 0.6 + fbm(m * 5.0) * 0.4;
        float disc = smoothstep(1.0, 0.97, r) * front;
        vec3 moon = mix(vec3(0.55, 0.62, 0.86), vec3(1.0, 0.98, 0.92), smoothstep(0.3, 0.62, maria)) * (1.05 - 0.35 * r * r);
        col = mix(col, moon * 1.02, disc);
        col += front * (vec3(0.34, 0.42, 0.85) * exp(-max(r - 0.9, 0.0) * 1.7) * 0.8 + vec3(0.10, 0.12, 0.3) * exp(-r * 0.28)) * (1.0 - disc) * (0.8 + 0.5 * uNight);

        vec2 cp = d.xz / (d.y + 0.22);
        float c1 = fbm(cp * 1.5 + vec2(uTime * 0.018, 0.0));
        float c2 = fbm(cp * 3.2 + vec2(uTime * 0.034, 4.0) + c1);
        float cloud = smoothstep(0.42, 0.85, c1 * 0.62 + c2 * 0.48) * smoothstep(0.0, 0.16, d.y);
        float lit = exp(-r * 0.22) * front;
        vec3 cc = mix(vec3(0.10, 0.07, 0.2), vec3(0.62, 0.66, 0.95), lit * 0.85);
        cc += vec3(0.5, 0.13, 0.03) * smoothstep(0.3, 0.0, d.y) * (1.0 - uNight * 0.6) + vec3(0.7, 0.35, 0.12) * uFlash * 0.4;
        col = mix(col, cc, cloud * 0.72);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new Mesh(new SphereGeometry(600, 32, 20), mat);
  sky.renderOrder = 10; // last of the solid passes: only the pixels nothing else covers
  sky.frustumCulled = false;
  return sky;
}
