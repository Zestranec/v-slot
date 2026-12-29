import {
  type Bone, type Group, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3, Vector4,
} from 'three';
import { scene3d } from '../config';
import { ORDER } from '../ui/order';
import { fireNoise } from './fireNoise';
import { towardsPlayer } from './headLift';
import type { Contact } from './railPass';

const { grip, rail: { dust: D } } = scene3d.dragon;
const lip = scene3d.nestMeter;
const PER_SIDE = D.grains + D.clouds;

// Two small impact jets followed by two wider gusts. Each event has its
// own clock so releasing the rail or changing scenes cannot tow the dust.
const vertex = /* glsl */ `
  uniform vec4 uEvent[4];
  uniform vec2 uWind;
  uniform float uTime, uHeight, uSpread;
  varying vec2 vUv;
  varying float vT, vSeed, vAlpha, vKind, vSide;
  float rand(float x) { return fract(sin(x * 12.9898) * 43758.5453); }
  void main() {
    int channel = gl_InstanceID / ${PER_SIDE};
    int slot = gl_InstanceID - channel * ${PER_SIDE};
    vec4 jet = uEvent[channel];
    bool gust = channel >= 2;
    bool grain = slot >= ${D.clouds};
    float side = channel % 2 == 0 ? -1. : 1.;
    float seed = float(gl_InstanceID + 1) + mod(jet.z, 7.);
    float a = rand(seed), b = rand(seed + 13.2), c = rand(seed + 4.65);
    float age = uTime - jet.z - a * (gust ? .17 : .047);
    float life = (grain ? .32 : .65) + .32 * c;
    float t = age / life;
    if (t < 0. || t >= 1. || jet.w <= 0.) { gl_Position = vec4(2.,2.,2.,1.); return; }
    float wind = side < 0. ? uWind.x : uWind.y;
    float push = 1. - exp(-3.3 * t);
    float spread = gust ? .65 + .72 * b : .15 + .63 * b;
    float dir = !gust && b < .24 ? -side : side;
    // The gust picks up loose ash along the whole rim, then curls upwards.
    vec3 p = vec3(jet.xy, ${(lip.z + 4).toFixed(1)});
    p.x += (a - .5) * 42. + (gust ? side * 97. * c : 0.);
    p.x += dir * spread * push * uSpread * jet.w + side * wind * .32 * push;
    p.z += push * (c - .35) * 65.;
    float lift = (.25 + .95 * a) * uHeight * jet.w;
    float eddy = t * 5.4 + b * 6.28;
    vT = t;
    vSeed = c;
    vSide = side;
    vAlpha = jet.w * (.52 + .48 * b);
    vUv = position.xy * 2.;
    if (grain) {
      // A dense grain falls back, a light mote is carried around the eddy.
      float heavy = !gust && c > .38 ? 1. : 0.;
      vKind = 1. + heavy;
      p.y += lift * (push + t * .36) - heavy * 470. * age * age;
      p.y += (1. - heavy) * (12. * sin(eddy) * push - 11. * t);
      float angle = dir * (lift * (1. - push) * .014 - heavy * age * 2.4);
      vec2 size = vec2(1.7 + 4.5 * (1. - push), 1.2 + 1.6 * heavy) * (.42 + b);
      p.xy += mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * position.xy * size;
    } else {
      vKind = 0.;
      p.y += lift * (gust ? .52 : .78) * push + (16. + 35. * b) * t * t;
      p.xy += vec2(side * cos(eddy), sin(eddy)) * push * (6. + 15. * c);
      float size = (24. + 112. * pow(t,.66)) * (.68 + .56 * c);
      p.xy += position.xy * size * vec2(gust ? 1.85 : 1.22, .43 + .64 * t);
      vAlpha *= gust ? .65 : 1.;
    }
    gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
  }`;

const fragment = /* glsl */ `
  uniform highp sampler3D uNoise;
  uniform float uOpacity;
  varying vec2 vUv;
  varying float vT, vSeed, vAlpha, vKind, vSide;
  void main() {
    float r = length(vUv);
    if (r > 1.) discard;
    float t = vT;
    float fade = smoothstep(0., .065, t) * (1. - smoothstep(.16, 1., t)) * vAlpha;
    if (vKind > .5) {
      vec3 sand = mix(vec3(.57,.34,.19), vec3(1.,.89,.63), vSeed);
      float flash = .7 + .48 * sin(t * 19. + vSeed * 37.);
      gl_FragColor = vec4(sand * flash, (1. - smoothstep(.43,1.,r)) * fade);
    } else {
      vec3 uvw = vec3(vUv * vec2(.55,.36), .56 * t) + vSeed * vec3(5.,3.,1.);
      uvw.x -= vSide * t * .52;
      float cloud = texture(uNoise, uvw).r;
      float fine = texture(uNoise, uvw * 2.6 + vec3(cloud, -t, .5 * t)).r;
      float fog = 1. - smoothstep(.09, .96, r + (.53 - cloud) * 1.14 + (.5 - fine) * .48);
      float density = fog * (1. - smoothstep(.67,1.,r)) * (.52 + fine);
      // Warm bounce from the gold below, cool sky on the thinning edge.
      vec3 colour = mix(vec3(.45,.32,.26), vec3(1.,.81,.57), cloud * .74 + fine * .32);
      colour = mix(colour, vec3(.71,.74,.85), smoothstep(.05,1.,t + .2 * vUv.y));
      gl_FragColor = vec4(colour, uOpacity * fade * density);
    }
  }`;

/** Air speed comes from the outer rays relative to the body, excluding
 * the velocity of the route itself. This same flow bends the rising embers. */
export class Downwash {
  readonly mesh: Mesh;
  readonly wind = new Vector2();
  private velocity = new Vector2();
  private at = new Vector3();
  private old: number[] = [];
  private tips: Bone[];
  private clock = { value: 0 };
  private until = 0;
  private pass: boolean | undefined;
  private emitted = 0;
  private events = Array.from({ length: 4 }, (_, i) => {
    const p = towardsPlayer(new Vector3(grip.paws[i % 2][0], -lip.y + lip.h / 2, 0), lip.z + 4);
    return new Vector4(p.x, p.y, 0, 0);
  });

  constructor(find: (prefix: string) => Bone) {
    this.tips = ['R', 'L'].map(tag => find('flywing003' + tag));
    const quad = new PlaneGeometry();
    const geo = new InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position);
    geo.instanceCount = PER_SIDE * this.events.length;
    this.mesh = new Mesh(geo, new ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false,
      uniforms: {
        uEvent: { value: this.events }, uWind: { value: this.wind }, uTime: this.clock, uNoise: { value: fireNoise() },
        uHeight: { value: D.height }, uSpread: { value: D.spread }, uOpacity: { value: D.opacity },
      },
    }));
    this.mesh.renderOrder = ORDER.meter + 1.75;
    this.mesh.frustumCulled = this.mesh.visible = false;
  }

  update(ms: number, root: Group, rail: Contact | null): void {
    this.clock.value += ms / D.lifeMs;
    if (this.pass !== rail?.landing) {
      this.pass = rail?.landing;
      this.emitted = 0;
      this.old.length = 0;
    }
    for (let i = 0; i < 2; i++) {
      let force = 0;
      if (rail) {
        const y = root.worldToLocal(this.at.setFromMatrixPosition(this.tips[i].matrixWorld)).y;
        const speed = ((this.old[i] ?? y) - y) * 1000 / Math.max(1, ms);
        this.old[i] = y;
        const { landing, power, t, paws } = rail;
        if (paws[i].planted === landing) this.emit(i, power * (landing ? 1 : .78));
        if (t > (landing ? -.25 : .02)) {
          force = power * Math.tanh(Math.max(0, speed) / 135);
          if (force > .25) this.emit(i + 2, .5 * (force + power));
        }
      }
      const speed = this.velocity.getComponent(i);
      const air = speed + (force * D.wind - speed) * (1 - Math.exp(-ms / (force ? 54 : 195)));
      this.velocity.setComponent(i, air);
      const drift = this.wind.getComponent(i);
      this.wind.setComponent(i, drift + (air - drift) * (1 - Math.exp(-ms / 120)));
    }
    this.mesh.visible = this.clock.value < this.until;
  }

  private emit(i: number, power: number): void {
    if (this.emitted & (1 << i)) return;
    this.emitted |= 1 << i;
    const jet = this.events[i];
    jet.z = this.clock.value;
    jet.w = power;
    this.until = jet.z + 1.15;
  }
}
