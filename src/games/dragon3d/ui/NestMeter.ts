import { AdditiveBlending, Group, InstancedMesh, MeshBasicMaterial, Object3D, SphereGeometry, Vector3 } from 'three';
import { t } from '@/engine/headless';
import { config, scene3d } from '../config';
import { Label, Plate, type LabelStyle } from '../gl/Label';
import { ORDER } from './order';

/** Plate on the frame, game px: spins at the left end, winnings at the right end, the dragon's head hangs over the empty middle. */
const M = scene3d.nestMeter;
const PAD = 14;
const TEXT: LabelStyle = { size: 17, fill: ['#FFF3C4', '#FFC94A'], stroke: '#2A0A00', strokeWidth: 3 };
const TAIL = 12;

interface Comet { from: Vector3; to: Vector3; age: number; ms: number; side: number; done: () => void }

/**
 * "FREE SPINS 3" and "NEST 12.00" on the frame; new respins fly in as fire comets.
 * Part of the 3D scene: the dragon's head hangs over the plate, not under it.
 */
export class NestMeter {
  readonly group = new Group();
  private plate = new Group();
  private label = new Label({ ...TEXT, align: 'left', maxWidth: M.spinsW - 66 }, ORDER.meter + 1).at(M.x + PAD, M.y);
  private count = new Label({ ...TEXT, size: 23, fill: ['#FFFFFF', '#FFD34A'] }, ORDER.meter + 1);
  private total = new Label({ ...TEXT, align: 'right', maxWidth: M.totalW - PAD * 2 }, ORDER.meter + 1).at(M.x + M.w - PAD, M.y);
  private bounce = 1;
  private comets: Comet[] = [];
  private sparks = new InstancedMesh(
    new SphereGeometry(1, 10, 8), new MeshBasicMaterial({ color: 0xff9a30, blending: AdditiveBlending, transparent: true, depthTest: false, toneMapped: false }), 20 * TAIL,
  );
  private o = new Object3D();

  constructor() {
    const board = new Plate(ORDER.meter, { inner: false }).size(M.w, M.h).at(M.x + M.w / 2, M.y);
    this.plate.add(board, this.label, this.count, this.total);
    for (const p of [board, this.label, this.count, this.total]) p.material.depthTest = true;
    // in front of the frame relief, at the same place on the screen
    const k = 1 - M.z / scene3d.cameraDistance;
    this.plate.scale.set(k, k, 1);
    this.plate.position.set((config.canvas.width / 2) * (1 - k), (-config.canvas.height / 2) * (1 - k), M.z);
    this.plate.visible = this.sparks.visible = false;
    this.sparks.frustumCulled = false;
    this.sparks.renderOrder = ORDER.comet;
    this.group.add(this.plate, this.sparks);
  }

  show(respins: number, total: string): void {
    this.label.set(t('feature.respins'));
    this.plate.visible = true;
    this.setRespins(respins);
    this.setTotal(total);
  }

  setRespins(n: number): void {
    this.count.set(String(n));
    this.count.at(M.x + PAD + this.label.width + 10 + this.count.width / 2, M.y);
  }

  setTotal(amount: string): void { this.total.set(t('feature.collected', { amount })); }
  pop(): void { this.bounce = 0; }
  hide(): void { this.plate.visible = false; }

  /** `x`: where it lands on the plate (default: the spin counter). */
  fly(from: Vector3, ms: number, x = this.count.position.x): Promise<void> {
    const to = new Vector3(x, -M.y, 40);
    return new Promise((done) => { this.comets.push({ from, to, age: 0, ms, side: Math.random() < 0.5 ? -1 : 1, done }); });
  }

  update(dt: number): void {
    if (this.bounce < 1) {
      this.bounce = Math.min(1, this.bounce + dt / 20);
      this.count.scale.setScalar(1 + Math.sin(this.bounce * Math.PI) * 0.5);
    }
    this.sparks.visible = this.comets.length > 0;
    if (!this.comets.length) return;
    let n = 0;
    for (const c of this.comets) {
      c.age += (dt * 1000) / 60;
      for (let i = 0; i < TAIL; i++) {
        const p = Math.max(0, Math.min(1, c.age / c.ms - i * 0.022));
        const k = p * p * (3 - 2 * p);
        const arc = Math.sin(k * Math.PI);
        this.o.position.lerpVectors(c.from, c.to, k);
        this.o.position.x += arc * 60 * c.side;
        this.o.position.z += arc * 160;
        this.o.scale.setScalar(p > 0 ? 9 * (1 - i / TAIL) : 0);
        this.o.updateMatrix();
        this.sparks.setMatrixAt(n++, this.o.matrix);
      }
    }
    this.sparks.count = n;
    this.sparks.instanceMatrix.needsUpdate = true;
    const landed = this.comets.filter(c => c.age >= c.ms);
    this.comets = this.comets.filter(c => c.age < c.ms);
    landed.forEach(c => c.done());
  }
}
