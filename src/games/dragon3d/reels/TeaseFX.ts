import { Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import type { AnticipationFXPort } from '@/engine/headless';
import { config } from '../config';
import { FlameBorder } from './FlameBorder';

const { reelOffsetX: X, reelWidth: RW, reelAreaHeight: H, symbol, grid } = config;
const CY = config.reelOffsetY! + H / 2;

/**
 * Anticipation: the teasing column burns, the others go dark — but only once the
 * dragon's fire has reached it (`ignite`, see DragonDirector.onTeaseHit).
 */
export class TeaseFX implements AnticipationFXPort {
  readonly group = new Group();
  private columns: FlameBorder[] = [];
  private veils: Mesh<PlaneGeometry, MeshBasicMaterial>[] = [];
  private active = -1;
  /** Teasing reel the dragon has not hit yet. */
  private waiting = -1;

  constructor() {
    for (let i = 0; i < grid.cols; i++) {
      const x = X + i * RW + symbol.width / 2;
      const veil = new Mesh(new PlaneGeometry(RW, H), new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false }));
      veil.position.set(x, -CY, 6);
      veil.renderOrder = 20;
      const flame = new FlameBorder(symbol.width, H - 4, 26, 30);
      flame.position.set(x, -CY, 8);
      this.veils.push(veil);
      this.columns.push(flame);
      this.group.add(veil, flame);
    }
  }

  start(reel: number): void { this.waiting = reel; }

  /** The fire has arrived; ignored when the reel has landed meanwhile. */
  ignite(reel: number): void {
    if (this.waiting !== reel) return;
    this.waiting = -1;
    this.columns[reel].on = true;
    this.active = reel;
  }

  stop(reel: number): void {
    if (this.waiting === reel) this.waiting = -1;
    this.columns[reel].on = false;
    if (this.active === reel) this.active = -1;
  }
  stopAll(): void { this.columns.forEach((_, i) => this.stop(i)); }

  update(dt: number): void {
    const max = config.tease?.veil ?? 0;
    this.columns.forEach(c => c.update(dt));
    this.veils.forEach((v, i) => {
      const goal = this.active >= 0 && i !== this.active ? max : 0;
      v.material.opacity += (goal - v.material.opacity) * Math.min(1, dt * 0.12);
      v.visible = v.material.opacity > 0.005;
    });
  }
}
