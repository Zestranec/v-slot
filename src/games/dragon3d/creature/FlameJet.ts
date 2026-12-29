import {
  BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, NoBlending, ShaderMaterial, Vector3,
} from 'three';
import { config, scene3d } from '../config';
import type { JetShape } from './FireBreath';
import { flameFragment, flameVertex } from './flameShader';
import { HeatRefraction } from './HeatRefraction';
import { fireNoise } from './fireNoise';

const F = scene3d.fire;
const N = F.jet.sections;
const { width, height } = config.canvas;
const eye = new Vector3(width / 2, -height / 2, scene3d.cameraDistance);

/** The centre of each cross-section travels from the mouth along the
 * direction at emission. Old flame keeps going when the head turns. */
export class FlameJet {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private points = new Float32Array((N + 1) * 6);
  private stream = new Float32Array((N + 1) * 4);
  private bounds = new Float32Array(2);
  private history = Array.from({ length: 96 }, () => ({ from: new Vector3(), to: new Vector3(), time: -Infinity }));
  private next = 0;
  private first = -Infinity;
  private last = -Infinity;
  private flight = 1;
  private halfWidth = 0;
  private p = new Vector3();
  private a = new Vector3();
  private b = new Vector3();
  private across = new Vector3();

  constructor() {
    const heat = new HeatRefraction();
    const geometry = new BufferGeometry();
    const indices = [];
    for (let i = 0; i < N * 2; i += 2) indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
    geometry.setIndex(indices);
    geometry.setAttribute('position', new BufferAttribute(this.points, 3).setUsage(DynamicDrawUsage));
    geometry.setAttribute('aStream', new BufferAttribute(this.stream, 2).setUsage(DynamicDrawUsage));
    const material = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uFlight: { value: 1 }, uPower: { value: 0 }, uBounds: { value: this.bounds },
        uNoise: { value: fireNoise() }, uScene: heat.image, uBox: heat.rect, uPixels: heat.pixels,
        uBend: { value: F.jet.refractionPx }, uLinger: { value: F.jet.hazeSeconds },
      },
      vertexShader: flameVertex, fragmentShader: flameFragment,
      transparent: true, depthWrite: false, blending: NoBlending, side: DoubleSide, forceSinglePass: true,
    });
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.onBeforeRender = (renderer, _scene, camera) => heat.capture(renderer, camera, this.points);
  }

  emit(time: number, dt: number, from: Vector3, to: Vector3, shape: JetShape, power: number): void {
    if (time - this.last > dt + .0001) {
      this.first = time - dt;
      this.next = 0;
    }
    const h = this.history[this.next++ % this.history.length];
    h.from.copy(from);
    h.to.copy(to);
    h.time = this.last = time;
    this.halfWidth = shape.size * (.75 + shape.spread) * Math.sqrt(power);
    this.flight = shape.life * F.reach;
    const u = this.mesh.material.uniforms;
    u.uFlight.value = this.flight;
    u.uPower.value = power;
    this.update(time);
  }

  clear(): void {
    this.first = this.last = -Infinity;
    this.next = 0;
    this.mesh.visible = false;
  }

  update(time: number): void {
    const start = (time - this.last) / this.flight;
    const end = Math.min(1 + F.jet.afterglow, (time - this.first) / this.flight);
    this.mesh.visible = start < end + F.jet.hazeSeconds / this.flight && this.next > 0;
    if (!this.mesh.visible) return;
    this.mesh.material.uniforms.uTime.value = time;
    this.bounds[0] = start;
    this.bounds[1] = end;
    const ring = this.history;
    let sample = this.next - 1;
    const oldest = Math.max(0, this.next - ring.length);
    // Keep the air behind the dying flame in the strip until it cools.
    const cool = Math.max(0, start - F.jet.hazeSeconds / this.flight);
    for (let i = 0; i <= N; i++) {
      const t = cool + (end - cool) * i / N;
      const born = time - t * this.flight;
      while (sample > oldest && ring[(sample - 1) % ring.length].time > born) sample--;
      const h = ring[sample % ring.length];
      const prev = ring[Math.max(oldest, sample - 1) % ring.length];
      const k = h.time === prev.time ? 1 : Math.max(0, Math.min(1, (born - prev.time) / (h.time - prev.time)));
      this.a.lerpVectors(prev.from, h.from, k);
      this.b.lerpVectors(prev.to, h.to, k);
      this.p.lerpVectors(this.a, this.b, t * (1.24 - .24 * t));
      const residual = Math.max(0, start - t) * this.flight / F.jet.hazeSeconds;
      this.p.y += this.halfWidth * (.12 * t * t + .33 * residual * residual);
      // Perpendicular to the projected travel, including for a cropped camera.
      this.a.sub(eye);
      this.b.sub(eye);
      this.across.set(this.a.z * this.b.y - this.b.z * this.a.y, this.b.z * this.a.x - this.a.z * this.b.x, 0).normalize();
      const radius = this.halfWidth * (.275 + t * (.86 - t * .19));
      for (let j = 0; j < 2; j++) {
        const side = j * 2 - 1, index = i * 2 + j;
        this.a.copy(this.p).addScaledVector(this.across, side * radius).toArray(this.points, index * 3);
        this.stream[index * 2] = t;
        this.stream[index * 2 + 1] = side;
      }
    }
    const attributes = this.mesh.geometry.attributes;
    attributes.position.needsUpdate = attributes.aStream.needsUpdate = true;
  }
}
