import {
  AddEquation, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor,
  OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial, type Vector3,
} from 'three';
import { scene3d } from '../config';
import { fireNoise } from './fireNoise';

// One instanced draw for vapour, smoke and torn-off flame, one for sparks.
const vertex = /* glsl */ `
  uniform float uTime, uLift, uGravity, uShutter;
  attribute vec4 aBorn, aTravel, aLife;
  varying vec2 vUV;
  varying float vT, vSeed, vKind, vHot;
  void main() {
    float seconds = uTime - aBorn.w;
    float t = seconds / max(.001, aLife.x);
    if (aLife.x <= 0. || t < 0. || t >= 1.) { gl_Position = vec4(2.,2.,2.,1.); return; }
    float seed = aLife.z;
    vT = t;
    vKind = aLife.w;
    vHot = aTravel.w;
    vSeed = seed;
    vUV = position.xy * 2.;
    vec3 travel = aTravel.xyz;
    vec3 p = aBorn.xyz;
    #ifdef SPARK
      // Ballistic path with drag. Project the velocity as well as the
      // position so each hot streak foreshortens correctly on the turn.
      float speed = exp(-2.6 * t);
      p += travel * (1. - speed);
      p.y -= .5 * uGravity * seconds * seconds;
      vec3 velocity = travel * (speed * 2.6 / aLife.x);
      velocity.y -= uGravity * seconds;
      vec3 view = cameraPosition - p;
      vec2 projected = velocity.xy - velocity.z * view.xy / max(1., view.z);
      float streak = length(projected);
      vec2 tangent = projected / max(.001, streak);
      float width = aLife.y * (1. - .62 * t);
      p.xy += tangent * position.x * (width + min(26., streak * uShutter));
      p.xy += vec2(-tangent.y,tangent.x) * position.y * width;
    #else
      float smoke = 1. - step(.5, vKind);
      float go = 1. - pow(1. - t, mix(1.85, 3.9, smoke));
      p += travel * go;
      float angle = seed * 31.4 + (seed - .5) * 4.1 * t;
      float size = aLife.y * (.24 + 1.15 * pow(t,.66));
      p.xy += vec2(sin(angle + t * 5.), cos(angle - t * 3.)) * size * .23 * go;
      p.y += mix(aLife.y * .38, uLift, smoke) * t * t;
      p.xy += mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * position.xy * size;
    #endif
    gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
  }`;

const fragment = /* glsl */ `
  varying vec2 vUV;
  varying float vT, vSeed, vKind, vHot;
  uniform highp sampler3D uNoise;
  uniform float uOpacity;
  void main() {
    float t = vT;
    #ifdef SPARK
      float line = 1. - smoothstep(.08, .95, abs(vUV.y));
      float taper = smoothstep(-1., .48, vUV.x) * (1. - smoothstep(.52, 1., vUV.x));
      float intensity = (line * line * taper + .09 * line * (1. - abs(vUV.x))) * (1. - smoothstep(.23, 1., t));
      float flicker = .74 + .26 * sin(38. * t + vSeed * 37.);
      vec3 ember = mix(vec3(1.,.095,.008), vec3(1.,.62,.21), (1. - t) * taper);
      gl_FragColor = vec4(ember * intensity * vHot * flicker * 1.65, 0.);
    #else
      float r = length(vUV);
      if (r > 1.) discard;
      vec3 p = vec3(vUV * .44, t * .46) + vec3(vSeed * 13., vSeed * 4.3, vSeed);
      float cloud = texture(uNoise, p).r;
      float detail = texture(uNoise, p * 2.4 + vec3(cloud * .3, -t, t)).r;
      float body = 1. - smoothstep(.08, .84, r + (.54 - cloud) * .85 + (.48 - detail) * .41);
      float density = body * (1. - smoothstep(.70,1.,r));
      if (vKind < .5) {
        float alpha = uOpacity * density * smoothstep(.06,.32,t) * (1. - smoothstep(.45,1.,t));
        vec3 soot = mix(vec3(.045,.033,.049), vec3(.38,.39,.45), cloud * detail + .22 * t);
        float lit = (1. - smoothstep(.13,.62,t)) * vHot;
        vec3 smoke = soot + vec3(.55,.17,.05) * lit * (.15 + detail);
        gl_FragColor = vec4(smoke * alpha, alpha);
      } else {
        float fuel = density * (1. - smoothstep(.20,1.,t)) * vHot;
        float hot = clamp((cloud * .7 + density * .6) * (1. - t),0.,1.);
        vec3 flame = mix(vec3(.71,.044,.003),vec3(1.,.52,.045),hot);
        flame += vec3(.3,.48,.68) * smoothstep(.74, 1., hot);
        gl_FragColor = vec4(flame * fuel, .55 * fuel);
      }
    #endif
  }`;

/** Fixed GPU pool. A particle keeps its birth position when the emitter moves. */
export class FireParticles {
  readonly mesh: Mesh;
  private clock = { value: 0 };
  private attrs: InstancedBufferAttribute[];
  private next = 0;
  private until = 0;

  constructor(private count: number, sparks: boolean) {
    const { smoke, sparks: spark } = scene3d.fire;
    const quad = new PlaneGeometry();
    const geometry = new InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.attributes.position);
    geometry.instanceCount = count;
    this.attrs = ['aBorn', 'aTravel', 'aLife'].map(name => {
      const attr = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
      geometry.setAttribute(name, attr.setUsage(DynamicDrawUsage));
      return attr;
    });
    this.mesh = new Mesh(geometry, new ShaderMaterial({
      defines: sparks ? { SPARK: 1 } : {},
      uniforms: {
        uTime: this.clock, uNoise: { value: fireNoise() }, uLift: { value: smoke.lift }, uOpacity: { value: smoke.opacity },
        uGravity: { value: spark.gravity }, uShutter: { value: spark.length },
      },
      vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false,
      blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  clear(): void {
    this.until = this.next = 0;
    this.attrs[2].array.fill(0);
    this.attrs[2].needsUpdate = true;
    this.mesh.visible = false;
  }

  update(time: number): void {
    this.clock.value = time;
    this.mesh.visible = time < this.until;
  }

  spawn(at: Vector3, travel: Vector3, life: number, size: number, age: number, heat: number, smoke = false): void {
    const t = this.clock.value - age;
    const i = this.next++ % this.count;
    this.attrs[0].setXYZW(i, at.x, at.y, at.z, t);
    this.attrs[1].setXYZW(i, travel.x, travel.y, travel.z, heat);
    this.attrs[2].setXYZW(i, life, size, Math.random(), smoke ? 0 : 1);
    for (const attr of this.attrs) attr.needsUpdate = true;
    this.until = Math.max(this.until, t + life);
    this.mesh.visible = true;
  }
}
