import { Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector4 } from 'three';
import { config } from '../config';
import { ORDER } from '../ui/order';
import { fireNoise } from './fireNoise';

// Clip space keeps both effects registered to the glass as the camera kicks.
const vertex = /* glsl */ `
  varying vec2 vUV;
  void main() {
    vUV = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }`;

const shared = /* glsl */ `
  varying vec2 vUV;
  uniform highp sampler3D uNoise;
  uniform vec4 uWave;
  uniform vec2 uCentre;
  uniform float uTime, uAspect, uFade;
  float n(vec3 p) { return texture(uNoise, p).r - .5; }`;

// Separate depth pass under the dragon. The streaks accelerate towards the
// edges and darken behind the face as the background loses contrast.
const rush = shared + /* glsl */ `
  void main() {
    vec2 p = (vUV - vec2(.5,.53)) * vec2(uAspect, 1.);
    float d = length(p);
    vec2 axis = p / max(d, .0001);
    float fly = n(vec3(axis * 7., d * 1.65 - uTime * 2.3));
    float cinder = smoothstep(.34,.61,fly) * smoothstep(.11,.37,d);
    float back = max(0., 1. - 2.3 * d);
    vec3 color = mix(vec3(.032,.009,.071), vec3(.38,.109,.029),back * back);
    color += vec3(1.,.51,.127) * cinder;
    gl_FragColor = vec4(color, .72 * uWave.x * (1. - uWave.z));
  }`;

const blast = shared + /* glsl */ `
  // Follow the billows outward from the jaw. Different depths of the
  // turbulent front travel at different speeds, then buoyancy takes over.
  float cloud(vec2 xy, float speed, float seed, float t, out float filaments) {
    vec3 p = vec3(xy * (1.87 - .59 * uWave.z), seed) - vec3(0., .33, .54) * speed * t;
    vec3 flow = vec3(n(p), n(p.yzx * 1.24 + 1.7), n(p.zxy - .3));
    p += .38 * flow;
    float lobe = n(p * 1.36);
    p = p.yzx * 2.26 + lobe * .21 + vec3(0., .18, -.16) * t;
    float fold = n(p);
    filaments = n(p * 2.16 - .24 * fold + vec3(.12 * t, 0., 0.));
    return lobe + .59 * fold + .31 * filaments + .33 * flow.x;
  }
  void main() {
    float rush = uWave.y, shock = uWave.z, clear = uWave.w;
    float t = uTime;
    vec2 delta = (vUV - mix(uCentre, vec2(.5), shock)) * vec2(uAspect, 1.);
    float d = length(delta);
    float radius = .012 + .22 * rush + .69 * shock;
    if (d > radius * 1.62 + .06) discard;
    vec2 p = delta / (.23 + .66 * rush + .28 * shock + .32 * clear);
    float vein, lace;
    float front = cloud(p, 1., .16, t, vein);
    float under = cloud(p * .77, .61, .68, t, lace);
    float roll = max(front, under * .93);
    float edge = d / radius - .42 * front - .18 * under;
    float advancing = 1. - smoothstep(.72, 1.16, edge);
    float caught = mix(advancing, 1., smoothstep(.78,1.,shock));
    float cooling = clear * 1.22 - .17 - d - .32 * front - .12 * lace;
    float burned = smoothstep(-.05,.13,cooling);
    float shell = (1. - smoothstep(.06, .37, abs(edge - .73))) * (1. - shock);
    float core = exp(-d * 4.8) * (1. - clear);
    float heat = .34 + .96 * roll + .22 * vein + .38 * core + .2 * shell;
    heat -= .33 * clear + .32 * burned;
    vec3 color = mix(vec3(.108,.019,.016), vec3(.81,.106,.009), smoothstep(-.11,.36,heat));
    color = mix(color, vec3(1.,.50,.048), smoothstep(.31,.67,heat));
    color = mix(color, vec3(1.,.906,.48), smoothstep(.58,.93,heat));
    color = mix(color, vec3(1.,.985,.864), smoothstep(.9,1.34,heat));
    color += vec3(.18,.063,.01) * core;
    // Cooling edges break into thin charred smoke, opening the middle first.
    float soot = smoothstep(-.34,.04,cooling) * smoothstep(.18,.58,clear);
    color = mix(color,vec3(.11,.072,.089) + .13 * roll,soot * (1. - smoothstep(.14,.66,heat)));
    float alpha = caught * (1. - burned) * smoothstep(0.,.11,rush) * (1. - smoothstep(.83,1.,clear));
    gl_FragColor = vec4(color, alpha);
  }`;

const halo = shared + /* glsl */ `
  void main() {
    vec2 p = (vUV - vec2(.5,.55)) * vec2(uAspect,1.);
    float d = length(p);
    vec2 dir = p / max(.002,d);
    float t = uTime;
    float beam = n(vec3(dir * .94, t * .14)) + .66 * n(vec3(dir * 2.6,.01 - .22 * t));
    float glint = pow(max(0., .53 + .7 * beam), 3.);
    float sun = (1. - smoothstep(.04,.53,d)) * (.34 + glint);
    float gold = uWave.z * (1. - .45 * uWave.w);
    vec3 dawn = mix(vec3(.074,.01,.056),vec3(1.,.48,.055),clamp(sun * 2.2,0.,1.));
    vec3 shade = mix(vec3(.019,.007,.049),dawn,gold);
    float edge = smoothstep(.16,.54,d);
    float opacity = mix(.065 + .62 * edge, .63 + .18 * edge, uWave.z);
    gl_FragColor = vec4(shade, uWave.x * opacity * (1. - uFade));
  }`;

export function lensFlame() {
  const centre = new Vector2(.5, .5);
  const wave = new Vector4();
  const uniforms = {
    uNoise: { value: fireNoise() }, uTime: { value: 0 }, uCentre: { value: centre }, uWave: { value: wave },
    uFade: { value: 0 }, uAspect: { value: config.canvas.width / config.canvas.height },
  };
  const make = (fragmentShader: string, order: number) => {
    const mesh = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
      vertexShader: vertex, fragmentShader, uniforms, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    }));
    mesh.frustumCulled = mesh.visible = false;
    mesh.renderOrder = order;
    return mesh;
  };
  return { backdrop: make(rush, ORDER.shade + 1), veil: make(halo, ORDER.coins - 1), fire: make(blast, ORDER.words + 5), uniforms, wave, centre };
}
