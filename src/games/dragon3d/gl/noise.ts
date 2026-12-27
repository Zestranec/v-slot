/** Shared GLSL value noise / fbm. */
export const NOISE = /* glsl */ `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }
  return v;
}
vec3 fireRamp(float h) {
  return mix(mix(vec3(0.45, 0.03, 0.0), vec3(1.0, 0.27, 0.02), smoothstep(0.0, 0.4, h)),
    mix(vec3(1.0, 0.68, 0.14), vec3(1.0, 0.95, 0.72), smoothstep(0.7, 1.0, h)), smoothstep(0.32, 0.75, h));
}
`;
