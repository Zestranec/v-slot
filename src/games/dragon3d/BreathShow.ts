import { Vector3 } from 'three';
import { gameEvents, t, type SymbolTransform, type WinBoxPort } from '@/engine/headless';
import { MATH, scene3d } from './config';
import { cellCenter, type DragonDirector } from './creature/DragonDirector';
import type { FireBreath } from './creature/FireBreath';
import { Timeline } from './gl/Timeline';
import type { Reels3D } from './reels/Reels3D';

const B = scene3d.breath;

/**
 * Dragon's breath in the base game: once the reels stand, the dragon sweeps
 * its fire over them from right to left, and the letters chosen by the math
 * flare up into wilds as the jet passes. They burn until the next spin.
 */
export class BreathShow {
  private time = new Timeline();

  constructor(private s: { reels: Reels3D; director: DragonDirector; fire: FireBreath; winBox: WinBoxPort }) {
    gameEvents.on('spinStart', () => s.reels.clearSticky());
  }

  async play({ cells, symbol, grid }: SymbolTransform, fast: boolean): Promise<void> {
    const { reels, director, fire, winBox } = this.s;
    const ms = B.sweepMs * (fast ? B.fast : 1);
    winBox.setStatus(t(cells.length >= MATH.breath.great ? 'breath.great' : 'breath.title'));
    director.watch(cellCenter(1, 2, 60));
    director.sweep(ms, 1);
    // the jet needs a moment to leave the mouth and reach the reels
    await this.time.run(scene3d.dragon.jawMs + B.reachMs * (fast ? B.fast : 1));
    const order = [...cells].sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    const gap = ms / order.length;
    for (const [reel, row] of order) {
      fire.burst(cellCenter(reel, row, 24).add(new Vector3(0, 0, 6)), B.sparks, 74, 62);
      reels.burnInto(reel, row, grid[reel][row]); // may carry a multiplier
      await this.time.run(gap);
    }
    gameEvents.emit('transform', { cells, symbol });
    await this.time.run(B.holdMs * (fast ? B.fast : 1));
  }

  update(dt: number): void { this.time.update(dt); }
}
