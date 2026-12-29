import {
  AdditiveBlending, DynamicDrawUsage, InstancedMesh, MeshStandardMaterial, Object3D, PlaneGeometry, ShaderMaterial,
} from 'three';
import { config, scene3d } from '../config';
import { uiTexture } from '../assets';
import { coinGeometry } from '../world/coin';
import { ORDER } from './order';

const S = scene3d.victory.jackpot.coins;
const { width: W, height: H } = config.canvas;
const D = scene3d.cameraDistance;

/** One opening fan, then a staggered shower. Large foreground coins travel
 * near the sides of the frame. Position and spin are sampled analytically. */
function mint(i: number) {
  const r = Math.random;
  const fan = i < S.count * .25;
  const close = i % 9 === 0;
  const depth = close ? 620 + 280 * r() : 640 * r() - 230;
  const k = 1 - depth / D;
  const direction = i % 2 ? 1 : -1;
  const x = fan ? W / 2 + direction * r() * 65 : close ? W / 2 + direction * (154 + r() * 106) : W * r();
  const y = fan ? H * .48 + r() * 76 : -86;
  return {
    born: fan ? 180 * r() : (i / S.count - .25) * S.rainMs * 1.33,
    x: (x - W / 2) * k, y: (y - H / 2) * k, depth,
    vx: fan ? direction * (86 + 358 * r()) : (r() - .5) * 102,
    vy: fan ? -521 - 640 * r() : 78 + r() * 302, vz: 40 + r() * 142,
    rx: r() * 6.28, speed: (r() * 8 + 4) * direction, tilt: r() * 2 - 1,
    size: (close ? 1.22 : .64) + .58 * r(),
  };
}

export class GoldRain {
  private seeds = Array.from({ length: S.count }, (_, i) => mint(i));
  private o = new Object3D();
  readonly mesh: InstancedMesh;
  readonly highlights: InstancedMesh;

  constructor() {
    const map = uiTexture('coin');
    const side = new MeshStandardMaterial({
      map, emissiveMap: map, emissive: 0xffc15e, emissiveIntensity: .85, metalness: .48,
      roughness: .25, transparent: true, depthWrite: false, toneMapped: false,
    });
    const rim = new MeshStandardMaterial({ color: 0xef9920, metalness: .9, roughness: .17, transparent: true, depthWrite: false });
    this.mesh = new InstancedMesh(coinGeometry(S.radius), [rim, side, side], S.count);
    this.highlights = new InstancedMesh(new PlaneGeometry(1, 1), new ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
      vertexShader: `varying vec2 v;
        void main(){ v = position.xy * 2.; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.); }`,
      fragmentShader: `varying vec2 v;
        void main(){
          float ray = exp(-40. * min(abs(v.x),abs(v.y))) * (1.-smoothstep(.0,1.,length(v)));
          float core = exp(-8. * length(v));
          gl_FragColor = vec4(vec3(1.,.79,.36) + core, .9 * ray + core);
        }`,
    }), S.count);
    for (const [i, m] of [this.mesh, this.highlights].entries()) {
      m.renderOrder = ORDER.coins + 1 + i;
      m.frustumCulled = m.visible = false;
      m.instanceMatrix.setUsage(DynamicDrawUsage);
    }
  }

  update(ms: number, fade: number): void {
    const { mesh, highlights, o } = this;
    mesh.count = highlights.count = 0;
    for (const c of this.seeds) {
      const t = (ms - c.born) / 1000;
      if (t <= 0) continue;
      const z = c.depth + c.vz * t;
      const x = c.x + t * c.vx;
      const y = c.y + t * (c.vy + .5 * S.gravity * t);
      const k = 1 - z / D;
      if (y > H / 2 * k + 40 || Math.abs(x) > W / 2 * k + 50 || y < -H / 2 * k - 50) continue;
      const a = c.rx + t * c.speed;
      o.position.set(W / 2 + x, -H / 2 - y, z);
      o.rotation.set(a, c.tilt + .34 * Math.sin(c.rx - 7 * t), t * c.tilt);
      o.scale.setScalar(c.size * (1 - fade));
      o.updateMatrix();
      mesh.setMatrixAt(mesh.count++, o.matrix);
      const gleam = Math.abs(Math.sin(a + .32));
      if (gleam > .17) continue;
      o.position.x -= 6 * c.size;
      o.position.y += 9 * c.size;
      o.rotation.set(0, 0, c.tilt * .6);
      o.scale.multiplyScalar(56 * (1 - gleam / .17));
      o.updateMatrix();
      highlights.setMatrixAt(highlights.count++, o.matrix);
    }
    for (const m of [mesh, highlights]) {
      m.visible = m.count > 0;
      if (m.visible) m.instanceMatrix.needsUpdate = true;
    }
  }
}
