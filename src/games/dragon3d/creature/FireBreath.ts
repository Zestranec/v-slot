import { Object3D, PointLight, Vector3 } from 'three';
import { scene3d } from '../config';
import { FireParticles } from './FireParticles';
import { FlameJet } from './FlameJet';

export interface JetShape { rate: number; size: number; life: number; spread: number }

const F = scene3d.fire;
const random = () => Math.random() - .5;

export class FireBreath {
  readonly mesh = new Object3D();
  readonly light = new PointLight(0xff8627, 0, 900, 1.1);
  readonly mouthLight = new PointLight(0xff761c, 0, 156, 1.35);
  glow = 0;
  private plume = new FlameJet();
  private gas = new FireParticles(F.particles, false);
  private sparks = new FireParticles(Math.ceil(F.particles / 2), true);
  private time = 0;
  private power = 0;
  private last = -Infinity;
  private carry = [0, 0, 0];
  private lightAt = new Vector3();
  private from = new Vector3();
  private dir = new Vector3();
  private travel = new Vector3();

  constructor() {
    this.mesh.add(this.gas.mesh, this.plume.mesh, this.sparks.mesh, this.mouthLight);
    this.order = 60;
  }

  set order(n: number) {
    this.gas.mesh.renderOrder = n;
    this.plume.mesh.renderOrder = n + .1;
    this.sparks.mesh.renderOrder = n + .2;
  }

  /** The light is inside the real jaw. Only the visible jet needs the depth lift. */
  warmMouth(at: Vector3, heat: number): void {
    this.mouthLight.position.copy(at);
    this.mouthLight.intensity = F.jet.mouthLight * heat * (.89 + .11 * Math.sin(this.time * 44));
  }

  jet(from: Vector3, target: Vector3, power: number, dt: number, s: JetShape): void {
    const seconds = dt / 60;
    const dir = this.dir.subVectors(target, from);
    const wide = Math.min(dir.length() * s.spread, s.size * 1.25);
    this.plume.emit(this.time, seconds, from, target, s, power);
    const rates = [s.rate, F.smoke.rate, F.sparks.rate];
    // Distribute births across each frame, even when frames are far apart.
    for (let kind = 0; kind < rates.length; kind++) {
      const rate = rates[kind] * power;
      this.carry[kind] += seconds * rate;
      while (this.carry[kind] >= 1) {
        const age = --this.carry[kind] / rate;
        const t = this.travel;
        if (kind === 0) {
          t.copy(dir).multiplyScalar(.98 + random() * .37);
          t.x += random() * wide * 1.45;
          t.y += random() * wide * 1.32;
          t.z += random() * wide * .78;
          this.gas.spawn(from, t, s.life * (.91 + random() * .46), s.size * (.65 + random() * .66), age, .26);
        } else if (kind === 1) {
          t.copy(dir).multiplyScalar(.85 + random() * .62);
          t.x += random() * wide * 1.4;
          t.y += random() * wide + s.size * .26;
          this.gas.spawn(from, t, F.smoke.life * (1 + random() * .48), s.size * F.smoke.size, age, power, true);
        } else {
          t.copy(dir).multiplyScalar(.95 + random() * 1.03);
          t.x += random() * s.size * 1.68;
          t.y += (random() * 2.88 + .35) * s.size;
          t.z += random() * s.size;
          this.sparks.spawn(from, t, F.sparks.life * (.82 + random() * .75), 1.75 + random() * 1.8, age, power);
        }
      }
    }
    this.from.copy(from);
    this.last = this.time;
    this.power = Math.max(this.power, power);
    this.lightAt.copy(from).addScaledVector(dir, .54);
    this.lightAt.z += 90;
  }

  /** Hot debris and a short flash where a cell or shell catches fire. */
  burst(at: Vector3, count: number, size: number, reach: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * reach;
      const v = this.travel.set(Math.cos(a) * r, Math.sin(a) * r, Math.random() * reach * .6);
      this.gas.spawn(at, v, .45 + Math.random() * .5, size * (1 + random() * .8), 0, .86);
      this.sparks.spawn(at, v.multiplyScalar(1.48), F.sparks.life * (.73 + random() * .55), 2.5 + random() * 2, 0, 1);
      if (i % 5 === 0) this.gas.spawn(at, v.multiplyScalar(.48), F.smoke.life * .72, size, 0, .5, true);
    }
    this.power = Math.max(this.power, .7);
    this.lightAt.copy(at);
    this.lightAt.z += 90;
  }

  /** A cut away from a near-camera blast must also retire detached particles. */
  clear(): void {
    this.gas.clear();
    this.plume.clear();
    this.sparks.clear();
    this.carry.fill(0);
    this.power = this.glow = this.light.intensity = this.mouthLight.intensity = 0;
    this.last = -Infinity;
  }

  /** Called once before any emitters. Let the detached front and embers
   * finish their own flight, including if an idle display is interrupted. */
  update(dt: number): void {
    this.time += dt / 60;
    this.gas.update(this.time);
    this.sparks.update(this.time);
    this.plume.update(this.time);
    if (this.time - this.last > dt / 60 + .0001 && Number.isFinite(this.last)) {
      for (let i = 0; i < 10; i++) {
        const v = this.travel.copy(this.dir).multiplyScalar(.06 + Math.random() * .32);
        v.y += Math.random() * 34;
        v.x += random() * 40;
        this.gas.spawn(this.from, v, F.smoke.life * (.86 + random() * .52), 74 + random() * 32, 0, .67, true);
      }
      this.last = -Infinity;
    }
    const flicker = .82 + .18 * Math.sin(this.time * 31) * Math.sin(this.time * 17.3);
    this.glow += (this.power - this.glow) * Math.min(1, dt * (this.power > this.glow ? .3 : .07));
    this.power *= .8 ** dt;
    this.light.position.lerp(this.lightAt, Math.min(1, dt * .3));
    this.light.intensity = this.glow * flicker * F.light;
  }
}
