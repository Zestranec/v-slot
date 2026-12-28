import { AdditiveBlending, Group, InstancedMesh, MeshBasicMaterial, Object3D, SphereGeometry, Vector3 } from 'three';
import { t } from '@/engine/headless';
import { config } from '../config';
import { Label, Plate, type LabelStyle } from '../gl/Label';
import { ORDER } from './order';

const W = config.reelAreaWidth * 0.86;
const X = config.reelOffsetX + config.reelAreaWidth / 2;
const Y = config.reelOffsetY! - 19;
const TEXT: LabelStyle = { size: 17, fill: ['#FFF3C4', '#FFC94A'], stroke: '#2A0A00', strokeWidth: 3 };
const TAIL = 12;

interface Comet { from: Vector3; to: Vector3; age: number; ms: number; side: number; done: () => void }

/** Plate over the reels: "FREE SPINS 3 … NEST 12.00"; new respins fly in as fire comets. */
export class NestMeter {
  readonly group = new Group();
  private plate = new Group();
  private label = new Label({ ...TEXT, align: 'left', maxWidth: W * 0.3 }, ORDER.meter + 1).at(-W / 2 + 16, 0);
  private count = new Label({ ...TEXT, size: 23, fill: ['#FFFFFF', '#FFD34A'] }, ORDER.meter + 1);
  private total = new Label({ ...TEXT, align: 'right', maxWidth: W * 0.48 }, ORDER.meter + 1).at(W / 2 - 16, 0);
  private bounce = 1;
  private comets: Comet[] = [];
  private sparks = new InstancedMesh(
    new SphereGeometry(1, 10, 8), new MeshBasicMaterial({ color: 0xff9a30, blending: AdditiveBlending, transparent: true, depthTest: false, toneMapped: false }), 20 * TAIL,
  );
  private o = new Object3D();

  constructor() {
    this.plate.position.set(X, -Y, 0);
    this.plate.add(new Plate(ORDER.meter, { inner: false }).size(W, 31), this.label, this.count, this.total);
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
    this.count.at(-W / 2 + 16 + this.label.width + 12 + this.count.width / 2, 0);
  }

  setTotal(amount: string): void { this.total.set(t('feature.collected', { amount })); }
  pop(): void { this.bounce = 0; }
  hide(): void { this.plate.visible = false; }

  fly(from: Vector3, ms: number): Promise<void> {
    const to = new Vector3(X + this.count.position.x, -Y, 40);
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
