import { Group, Vector3 } from 'three';
import { config, scene3d } from './config';
import { cellCenter, type DragonDirector } from './creature/DragonDirector';
import type { FireBreath } from './creature/FireBreath';
import { Hatchling } from './creature/Hatchling';
import { towardsPlayer } from './creature/headLift';
import { Timeline, easeInOut, easeOutBack } from './gl/Timeline';
import { FONT_TITLE, Label } from './gl/Label';
import type { Reels3D } from './reels/Reels3D';

const H = scene3d.hatch;
const CENTER = { x: config.reelOffsetX + config.reelAreaWidth / 2, y: config.reelOffsetY! + config.reelAreaHeight / 2 };
const number = (size: number) => new Label({
  size, font: FONT_TITLE, fill: ['#FFFBE0', '#FFD84A', '#FF8A14'], stroke: '#4A1200', strokeWidth: size * 0.16, shadow: 4, zoom: 1.4,
}, 70);

interface Egg { baby: Hatchling; holder: Group; at: Vector3; cell: Vector3; label: Label; spins: number }

/**
 * Eggs hatch one after the other: each one shakes, cracks and lets a baby dragon
 * out, and only then shows how many free spins it is worth (drawn by the math:
 * FeatureRound.triggerSpins, FeatureStep.retrigger).
 */
export class HatchShow {
  readonly group = new Group();
  private time = new Timeline();
  private babies: Hatchling[] = [];

  constructor(private p: { reels: Reels3D; director: DragonDirector; fire: FireBreath }) {}

  /** The triggering eggs: hatch, then their numbers add up in the middle. */
  async play(cells: [number, number][], spins: number[], fast: boolean): Promise<void> {
    const k = fast ? H.fast : 1;
    const eggs = await this.hatchAll(cells, spins, k);
    await this.sum(eggs, k);
    this.clear(eggs);
  }

  /** Eggs on the free-spin reels: hatch, then every number flies into the spin counter (`fly`). */
  async playInNest(found: { reel: number; row: number; spins: number }[], fast: boolean, fly: (from: Vector3) => Promise<void>): Promise<void> {
    const k = fast ? H.fast : 1;
    const eggs = await this.hatchAll(found.map(e => [e.reel, e.row]), found.map(e => e.spins), k);
    await Promise.all([
      ...eggs.map(e => fly(e.label.position.clone().setZ(e.at.z))),
      this.time.run(H.sumMs * k, p => eggs.forEach(({ baby, label }) => {
        baby.leave(p);
        label.scale.setScalar(1 + 0.4 * p);
        label.alpha = 1 - p;
      })),
    ]);
    this.clear(eggs);
    this.p.reels.clearWins(); // the field lights up again
  }

  private async hatchAll(cells: [number, number][], spins: number[], k: number): Promise<Egg[]> {
    this.p.reels.shade(cells, H.fieldLight);
    // hung closer to the player than the big dragon's head, same place and size on the screen
    const eggs = cells.map(([reel, row], i) => {
      const at = towardsPlayer(cellCenter(reel, row), H.lift);
      const baby = new Hatchling(reel < config.grid.cols / 2 ? 0.55 : -0.55);
      const holder = new Group();
      holder.position.copy(at);
      holder.scale.setScalar(1 - H.lift / scene3d.cameraDistance);
      holder.add(baby);
      this.group.add(holder);
      this.babies.push(baby);
      return { baby, holder, at, cell: cellCenter(reel, row), label: number(H.number), spins: spins[i] };
    });
    await Promise.all(eggs.map((e, i) => this.hatch(e, i, k)));
    await this.time.run(H.holdMs * k);
    return eggs;
  }

  private clear(eggs: Egg[]): void {
    eggs.forEach(({ baby, holder, label }) => { baby.dispose(); holder.removeFromParent(); label.dispose(); });
    this.babies = [];
  }

  private async hatch(e: Egg, index: number, k: number): Promise<void> {
    const { fire, director } = this.p;
    const { baby, at, cell, label } = e;
    await this.time.run(index * H.staggerMs * k);
    director.watch(cell);
    await this.time.run(H.crackMs * k, p => baby.crack(p));
    fire.burst(at.clone().setZ(at.z + 20), 14, 60, 62);
    label.set(`+${e.spins}`);
    label.at(cell.x + H.numberAt[0], -cell.y - H.numberAt[1]);
    this.group.add(label);
    await this.time.run(H.hatchMs * k, (p) => {
      baby.hatch(p);
      label.visible = p > 0.3;
      label.scale.setScalar(Math.max(0.01, easeOutBack(Math.min(1, Math.max(0, p - 0.3) / 0.4), 2.2)));
    });
  }

  /** The babies fly off, their numbers meet in the middle and become the total. */
  private async sum(eggs: Egg[], k: number): Promise<void> {
    const from = eggs.map(e => e.label.position.clone());
    const middle = new Vector3(CENTER.x, -CENTER.y, 0);
    await this.time.run(H.sumMs * k, (p) => {
      eggs.forEach(({ baby, label }, i) => {
        baby.leave(p);
        label.position.lerpVectors(from[i], middle, easeInOut(p));
        label.scale.setScalar(1 - 0.3 * p);
      });
    });
    eggs.forEach(({ label }) => { label.visible = false; });
    const total = number(H.total);
    total.set(`+${eggs.reduce((n, e) => n + e.spins, 0)}`);
    total.at(CENTER.x, CENTER.y);
    this.group.add(total);
    this.p.fire.burst(middle.clone().setZ(60), 40, 110, 170);
    await this.time.run(H.totalMs * k, (p) => {
      total.scale.setScalar(Math.max(0.01, easeOutBack(Math.min(1, p * 3.5), 2)));
      total.alpha = Math.min(1, (1 - p) * 6);
    });
    total.dispose();
  }

  update(dt: number): void {
    this.time.update(dt);
    this.babies.forEach(b => b.update(dt));
  }
}
