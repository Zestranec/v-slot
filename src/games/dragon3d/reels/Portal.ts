import { Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { config, scene3d } from '../config';
import { NOISE } from '../gl/noise';

const W = config.reelAreaWidth + 8, H = config.reelAreaHeight + 8;

/** The burning lair behind the broken reel field; seen from the player's eye it exactly fills the window of the frame. */
export class Portal {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  private uniforms = { uTime: { value: 0 }, uOpen: { value: 0 }, uFlash: { value: 0 } };

  constructor() {
    this.mesh = new Mesh(new PlaneGeometry(W, H), new ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uTime, uOpen, uFlash;
        ${NOISE}
        void main() {
          vec2 p = (vUv - 0.5) * vec2(1.0, 0.94) * 2.0;
          float edge = max(abs(p.x), abs(p.y));
          float a = atan(p.y, p.x), r = length(p);
          float tunnel = fbm(vec2(a * 2.2 + sin(a) , 1.2 / (r + 0.25) + uTime * 0.55));
          float fire = fbm(p * 2.6 + vec2(0.0, -uTime * 0.7) + tunnel);
          float jag = edge + (fbm(p * 6.0 + 3.0) - 0.5) * 0.34;
          vec3 col = mix(vec3(0.035, 0.012, 0.03), vec3(0.16, 0.03, 0.035), tunnel);
          col += fireRamp(clamp(fire * 1.25 - 0.32, 0.0, 1.0)) * smoothstep(0.55, 1.15, r) * 0.5;       // flames near the rim
          col += vec3(0.9, 0.28, 0.05) * smoothstep(0.8, 0.93, jag) * smoothstep(1.06, 0.88, jag) * 0.9; // glowing broken edge
          col = mix(col, vec3(0.03, 0.012, 0.022), smoothstep(0.92, 1.0, jag));
          col += vec3(1.0, 0.62, 0.25) * uFlash * exp(-r * r * 1.6);
          gl_FragColor = vec4(mix(vec3(0.03, 0.012, 0.024), col, uOpen), 1.0);
        }`,
    }));
    this.depth = scene3d.portal.depth;
    this.mesh.visible = false;
  }

  /** How far behind the frame the back of the lair is, px; it looks the same at any depth, only what is behind it is hidden. */
  set depth(d: number) {
    const k = (scene3d.cameraDistance + d) / scene3d.cameraDistance;
    const cx = config.canvas.width / 2, cy = -config.canvas.height / 2;
    const x = config.reelOffsetX + config.reelAreaWidth / 2 - 1, y = -(config.reelOffsetY! + config.reelAreaHeight / 2) + 1;
    this.mesh.position.set(cx + (x - cx) * k, cy + (y - cy) * k, -d);
    this.mesh.scale.setScalar(k);
  }

  /** 0 = plain dark wall, 1 = burning. */
  set open(v: number) { this.uniforms.uOpen.value = v; }
  flash(): void { this.uniforms.uFlash.value = 1.6; }

  update(dt: number): void {
    this.uniforms.uTime.value += dt / 60;
    this.uniforms.uFlash.value *= 0.95 ** dt;
  }
}
