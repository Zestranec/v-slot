import {
  formatMoney, gameEvents, planRespinStep, type FeatureRound, type SpinResult, type WinResult,
} from '@/engine/headless';
import { config } from './config';
import type { DragonDirector } from './creature/DragonDirector';
import { cellCenter } from './creature/DragonDirector';
import type { FireBreath } from './creature/FireBreath';
import type { Reels3D } from './reels/Reels3D';
import type { NestMeter } from './ui/NestMeter';
import type { HatchShow } from './HatchShow';
import type { NestShow } from './NestShow';

const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

export interface NestStage { reels: Reels3D; meter: NestMeter; show: NestShow; hatch: HatchShow; director: DragonDirector; fire: FireBreath }

/** What the free-spin reels show when they ride in: nest symbols without a win (reels 1 and 2 share no symbol, no wilds). */
export function nestGrid(f: FeatureRound): string[][] {
  const pool = [...new Set(f.reelSymbols ?? [])].filter(s => s !== config.wild);
  return Array.from({ length: config.grid.cols }, (_, reel) => {
    const own = pool.filter((_s, i) => reel > 1 || i % 2 === reel);
    const from = Math.floor(Math.random() * own.length);
    return Array.from({ length: config.grid.rows }, (_r, row) => own[(from + row) % own.length]);
  });
}

/**
 * Plays the Dragon's Nest round decided by DragonMath (same script as the
 * engine RespinPlayer): the eggs pulse → hatch, each with its number
 * of free spins (HatchShow) → NestShow.intro (night, the dragon breaks
 * the field) → free spins; every new WILD is set on fire by the dragon, sticks and
 * shoots a comet into the counter → NestShow.outro ("TOTAL WIN", dawn, base grid).
 */
export class NestPlayer {
  constructor(private s: NestStage) {}

  async play(f: FeatureRound, baseGrid: string[][], lineBet: number, fast: boolean): Promise<void> {
    const { reels, meter, show, hatch, director, fire } = this.s;
    const ft = config.featureTiming;
    const ms = (normal: number) => (fast ? normal * ft.fastFactor : normal);
    const money = (v: number) => formatMoney(config, v * lineBet);

    gameEvents.emit('featureStart', { feature: f });
    const trigger: WinResult = { paylineIndex: -1, symbol: '', count: f.trigger.length, multiplier: 0, positions: f.trigger };
    reels.showWins({ grid: baseGrid, wins: [trigger], totalWin: 0 }, 700);
    await wait(ms(ft.triggerMs));
    reels.clearWins();
    reels.setBlurPool(f.reelSymbols ?? null);
    await hatch.play(f.trigger, f.triggerSpins ?? [], fast);
    await show.intro(f.initialRespins, nestGrid(f), fast);

    let respins = f.initialRespins;
    let running = 0;
    meter.show(respins, money(0));
    for (const [index, step] of f.steps.entries()) {
      const plan = planRespinStep(respins, step);
      meter.setRespins(plan.during);
      await this.spin(step.grid, fast);
      for (const c of step.newSticky) {
        director.burn(c.reel, c.row, ms(ft.newStickyMs));
        fire.burst(cellCenter(c.reel, c.row, 24), 16, 74, 62);
        reels.addSticky(c);
        await wait(ms(ft.newStickyMs));
      }
      running += step.lineWin;
      meter.setTotal(money(running));
      if (plan.fly.length) {
        await Promise.all(plan.fly.map(c => meter.fly(cellCenter(c.reel, c.row, 30), ms(ft.flyMs))));
        if (plan.pop) meter.pop();
      }
      respins = plan.after;
      meter.setRespins(respins);
      if (step.wins.length) {
        reels.showWins({ grid: step.grid, wins: step.wins, totalWin: step.lineWin }, 900);
        await wait(ms(ft.stepWinMs));
        reels.clearWins();
      }
      gameEvents.emit('featureStep', { index, newSticky: step.newSticky.length, respinsLeft: respins });
      await wait(ms(ft.stepPauseMs));
    }

    meter.hide();
    reels.setBlurPool(null);
    await show.outro(f.totalWin * lineBet, baseGrid, fast);
    gameEvents.emit('featureEnd', { totalWin: f.totalWin * lineBet });
  }

  private spin(grid: string[][], fast: boolean): Promise<void> {
    return new Promise((resolve) => {
      const result: SpinResult = { grid, wins: [], totalWin: 0 };
      if (fast) this.s.reels.startTurboSpin(result, resolve);
      else this.s.reels.startSpin(result, resolve);
    });
  }
}
