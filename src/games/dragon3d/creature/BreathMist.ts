import {
  DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, Vector3,
} from 'three';
import { scene3d } from '../config';
import { NOISE } from '../gl/noise';
import { towardsPlayer } from './headLift';
import type { DragonFace } from './DragonFace';

const M = scene3d.dragon.life.mist;
const COUNT = 32;

/** Two thin trails that detach from the snout and keep rising as it turns.
 * One short-lived batch, no lights, no per-frame texture uploads. */
export class BreathMist {
  private clock = { value: 0 };
  private origin = new InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(DynamicDrawUsage);
  private strength = new InstancedBufferAttribute(new Float32Array(COUNT), 1).setUsage(DynamicDrawUsage);
  private next = 0;
  private carry = 0;
  private last = -Infinity;
  private at = new Vector3();
  readonly mesh: Mesh;

  constructor() {
    const geo = new InstancedBufferGeometry();
    const quad = new PlaneGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position);
    geo.setAttribute('aSource', this.origin);
    geo.setAttribute('aStrength', this.strength);
    geo.instanceCount = COUNT;
    this.mesh = new Mesh(geo, new ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uTime: this.clock, uSize: { value: M.size }, uRise: { value: M.rise }, uAlpha: { value: M.opacity } },
      vertexShader: /* glsl */ `
        uniform float uTime, uSize, uRise;
        attribute vec4 aSource; attribute float aStrength;
        varying vec2 vUv; varying float vAge, vAlpha, vSeed;
        void main() {
          float t = uTime - aSource.w;
          if (t >= 1. || aStrength <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
          float seed = float(gl_InstanceID);
          float side = mod(seed, 2.) * 2. - 1.;
          vec3 p = aSource.xyz;
          p.x += uSize * (.5 * side * t + .18 * t * sin(7. * t + seed));
          p.y += uRise * t * (t + .17);
          p.z += uSize * (.22 + t);
          p.xy += position.xy * uSize * (.25 + t);
          vUv = position.xy * 2.;
          vSeed = seed;
          vAge = t;
          vAlpha = aStrength;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uAlpha;
        varying vec2 vUv; varying float vAge, vAlpha, vSeed;
        ${NOISE}
        void main() {
          float density = fbm(vUv * 1.8 + vec2(vSeed, -vAge * 2.4));
          float mask = 1. - smoothstep(.15, 1., length(vUv) + .35 - density * .6);
          float alpha = uAlpha * vAlpha * mask * density * smoothstep(0., .1, vAge) * (1. - vAge);
          gl_FragColor = vec4(mix(vec3(1.,.73,.54), vec3(.76,.80,.94), vAge), alpha);
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 59;
    this.mesh.visible = false;
  }

  update(ms: number, face: DragonFace, lift: number, power: number): void {
    this.clock.value += ms / M.lifeMs;
    this.mesh.visible = this.clock.value - this.last < 1;
    if (power < 0.05) return;
    this.carry += ms / M.lifeMs * COUNT / 2;
    for (; this.carry >= 1; this.carry--) {
      for (let i = 0; i < 2; i++) {
        const p = towardsPlayer(face.nostril(i ? 1 : -1, this.at), lift);
        this.origin.setXYZW(this.next, p.x, p.y, p.z, this.clock.value);
        this.strength.setX(this.next, power);
        this.next = (this.next + 1) % COUNT;
      }
      this.last = this.clock.value;
      this.mesh.visible = true;
      this.origin.needsUpdate = this.strength.needsUpdate = true;
    }
  }
}
