import { Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { config, scene3d } from '../config';
import type { FireBreath } from './FireBreath';
import { fireNoise } from './fireNoise';

const I = scene3d.victory.inferno;
const { reelAreaWidth: W, reelAreaHeight: H, reelOffsetX: X, grid: { cols, rows } } = config;
const Y = config.reelOffsetY!;
const arrival = scene3d.dragon.jawMs + I.life * scene3d.fire.reach * 1000;
const padding = .09;

/** u runs left to right, v from the foot of the board up. Flame reaches
 * the lower rail first, then rolls up each column in the wake of the jet. */
export const ignitionMs = (u: number, v: number) => arrival + I.sweepMs * u + I.spreadMs * v;

const vertex = /* glsl */ `
  varying vec2 vBoard;
  void main() {
    vBoard = (uv - .5) * ${1 + 2 * padding} + .5;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  }`;

const fragment = /* glsl */ `
  uniform highp sampler3D uNoise;
  uniform vec4 uClock;
  uniform vec2 uLife, uGrid;
  varying vec2 vBoard;
  float noise3(vec3 p) { return texture(uNoise, p).r - .5; }

  // The flow accelerates vertically and entrains cooler air at the sides.
  // Advect two independent slices through the shared 3D density field.
  vec3 flame(vec2 p, float t, float seed) {
    vec3 stream = vec3(p * vec2(2.45,1.34), seed) + vec3(.061,-.72,.24) * t;
    float curl = noise3(stream);
    float eddy = noise3(stream.yxz * 1.62 + vec3(.31 * t,.17,-.37 * t));
    stream.xy += vec2(.28 * eddy + .12 * curl, .39 * curl);
    float plume = noise3(stream * vec3(1.47,.76,1.) + seed);
    float lace = noise3(stream * 3.65 - vec3(.1,.46,.17) * t);
    return vec3(plume + .52 * lace + .47 * curl, eddy, lace);
  }

  void main() {
    vec2 p = vBoard;
    float time = uClock.x;
    float age = time - uClock.y - dot(uClock.zw, clamp(p,0.,1.));
    if (age < -.19 || age > uLife.x + uLife.y + .28) discard;
    vec3 front = flame(p,time,.31);
    vec3 rear = flame(p * .84 + vec2(.31, .12),time * .79,.67);
    // Jets spread at the feet of the symbols. Their wisps merge at height.
    vec2 cell = fract(p * uGrid);
    float foot = smoothstep(.0,.21,cell.y) * (1. - smoothstep(.21,.89,cell.y)) * sin(cell.x * 3.14159);
    float roll = max(front.x, rear.x * .91);
    float leading = age + .19 * roll + .1 * front.y;
    float catchFire = smoothstep(-.095,.12,leading);
    float cooling = smoothstep(uLife.x - .26, uLife.x + uLife.y, age - .38 * roll);
    float edge = min(min(p.x,1.-p.x), min(p.y,1.-p.y));
    float border = smoothstep(-.067,.044,edge + .048 * roll + .02 * rear.y);
    float envelope = catchFire * border * (1. - cooling);
    if (envelope < .002) discard;
    float oxygen = .16 * foot + .12 * (1. - p.y);
    float heat = .37 + 1.03 * roll + oxygen - .51 * cooling;
    float shock = (1. - smoothstep(.02,.29,abs(leading - .13))) * .34;
    heat += shock + .15 * front.z;
    vec3 coals = mix(vec3(.30,.017,.007), vec3(.97,.124,.009), smoothstep(.02,.44,heat));
    vec3 fire = mix(coals,vec3(1.,.53,.031),smoothstep(.41,.78,heat));
    fire = mix(fire, vec3(1.,.92,.49),smoothstep(.69,1.13,heat));
    fire += vec3(.24,.12,.04) * shock;
    float density = .19 + .75 * smoothstep(.06,.68,heat + .15 * rear.y);
    gl_FragColor = vec4(fire, envelope * density);
  }`;

/** One transient draw below the lettering, plus timed bursts in the
 * existing particle pool. Never modifies the grid or its sticky wilds. */
export class Inferno {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  private age = Infinity;
  private at = new Vector3();

  constructor() {
    const geometry = new PlaneGeometry(W * (1 + padding * 2), H * (1 + padding * 2));
    const material = new ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment,
      uniforms: {
        uNoise: { value: fireNoise() },
        uClock: { value: [0, arrival / 1000, I.sweepMs / 1000, I.spreadMs / 1000] },
        uLife: { value: [I.burnMs / 1000, I.coolMs / 1000] }, uGrid: { value: [cols, rows] },
      },
      transparent: true, depthWrite: false, toneMapped: false,
    });
    this.mesh = new Mesh(geometry, material);
    this.mesh.renderOrder = 12;
    // The show has its own depth buffer. Put the fire behind even the
    // far wing of the orbit, retaining its exact projected board rectangle.
    const distance = scene3d.cameraDistance, scale = 1.55;
    const cx = config.canvas.width / 2, cy = config.canvas.height / 2;
    this.mesh.scale.setScalar(scale);
    this.mesh.position.set(cx + (X + W / 2 - cx) * scale, -cy - (Y + H / 2 - cy) * scale, distance * (1 - scale));
    this.mesh.visible = false;
  }

  start(): void { this.age = 0; }

  stop(): void {
    this.age = Infinity;
    this.mesh.visible = false;
  }

  update(ms: number, fire: FireBreath): void {
    if (!Number.isFinite(this.age)) return;
    const prev = this.age;
    this.age += ms;
    if (this.age >= ignitionMs(1, 1) + I.burnMs + I.coolMs + 280) return this.stop();
    this.mesh.visible = this.age > arrival - 190;
    this.mesh.material.uniforms.uClock.value[0] = this.age / 1000;
    for (let col = 0; col < cols; col++) {
      for (let row = 0; row < rows; row++) {
        const u = (col + .5) / cols, v = (row + .5) / rows;
        const hit = ignitionMs(u, v);
        if (prev < hit && hit <= this.age) {
          this.at.set(X + u * W, -(Y + (1 - v) * H), 16);
          fire.burst(this.at, I.sparks, Math.min(W / cols, H / rows) * .54, W / cols * .56);
        }
      }
    }
  }
}
