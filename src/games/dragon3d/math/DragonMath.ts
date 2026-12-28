import {
  evaluateLines, random, ReelStripMath, toSpinResult,
  type FeatureRound, type FeatureStep, type MathModel, type SlotConfig, type SpinOptions, type SpinResult, type StickyCell,
} from '@/engine/math';
import { drawBreath } from './dragonBreath';
import type { BreathConfig, MathProfile, RespinConfig } from './respinConfig';

type Rng = () => number;

/**
 * Dragon Hoard 3D math: base reel strips + "Dragon's Nest" sticky respins.
 * Pure (no Pixi/DOM) so tools/simulate.ts can run it in Node.
 *
 * The base reels hold letters and eggs only. On some spins that do not start
 * the nest the dragon burns a few letters into wilds (dragonBreath.ts). 3+ eggs anywhere (rc.scatter)
 * start the nest: every egg hatches rc.hatch.min…max respins, drawn evenly.
 * The eggs only start the feature (they do not stay). Respins run on the nest
 * strips (wild + treasures + rare eggs, no letters): every egg that lands there
 * hatches the same way and adds its respins (no 3 needed); every WILD (rc.sticky)
 * sticks and substitutes on lines, but adds no respins and pays nothing on its
 * own. Line wins pay on every respin. The round ends
 * when the respins run out or every cell holds a wild.
 * The whole round is decided here, the engine only replays it.
 */
export class DragonMath implements MathModel {
  private base: ReelStripMath;
  private readonly rc: RespinConfig;
  private readonly breath: BreathConfig;
  private readonly nest: string[][];

  constructor(private cfg: SlotConfig, profile: MathProfile,
              private rng: Rng = random, private forceFeature = false, private forceBreath = false) {
    this.base = new ReelStripMath(cfg, profile.reels, rng);
    this.rc = profile.respin;
    this.breath = profile.breath;
    this.nest = profile.nest;
  }

  /** `buyFeature`: bought feature — base spins are redrawn until they trigger the nest (3+ eggs). */
  spin(opts?: SpinOptions): SpinResult {
    const force = this.forceFeature || !!opts?.buyFeature;
    let result = this.base.spin();
    for (let i = 0; force && this.scatters(result.grid).length < this.rc.trigger && i < 1_000_000; i++) {
      result = this.base.spin();
    }
    const trigger = this.scatters(result.grid);
    if (trigger.length >= this.rc.trigger) {
      result.feature = this.playRespins(trigger, trigger.map(() => this.hatch()));
    } else if (this.forceBreath || this.rng() < this.breath.chance) {
      const { grid } = result;
      const transform = drawBreath(this.cfg, this.breath, this.rc.sticky, this.rc.letters, grid, this.rng);
      return { ...toSpinResult(this.cfg, transform.grid), grid, transform };
    }
    return result;
  }

  /** First screen: a real base-strip stop with no line win and no nest trigger. */
  initialGrid(): string[][] {
    let grid = this.base.spin().grid;
    for (let i = 0; i < 1000; i++) {
      if (evaluateLines(this.cfg, grid).length === 0 && this.scatters(grid).length < this.rc.trigger) break;
      grid = this.base.spin().grid;
    }
    return grid;
  }

  private scatters(grid: string[][]): [number, number][] {
    const out: [number, number][] = [];
    grid.forEach((col, reel) => col.forEach((s, row) => { if (s === this.rc.scatter) out.push([reel, row]); }));
    return out;
  }

  /** Free spins inside one egg. */
  private hatch(): number {
    const { min, max } = this.rc.hatch;
    return min + Math.floor(this.rng() * (max - min + 1));
  }

  /** A sticky wild: no cash value of its own. */
  private stick(reel: number, row: number): StickyCell {
    return { reel, row, symbol: this.rc.sticky, value: 0 };
  }

  private playRespins(trigger: [number, number][], hatched: number[]): FeatureRound {
    const initialRespins = hatched.reduce((a, b) => a + b, 0);
    const { cols, rows } = this.cfg.grid;
    const cells = cols * rows;
    const sticky = new Map<string, StickyCell>();

    const steps: FeatureStep[] = [];
    let respins = initialRespins;
    let lineWins = 0;
    while (respins > 0 && sticky.size < cells) {
      const grid = this.nest.map(strip => {
        const stop = Math.floor(this.rng() * strip.length);
        return Array.from({ length: rows }, (_, r) => strip[(stop + r) % strip.length]);
      });
      for (const c of sticky.values()) grid[c.reel][c.row] = c.symbol;

      const newSticky: StickyCell[] = [];
      grid.forEach((col, reel) => col.forEach((s, row) => {
        if (s === this.rc.sticky && !sticky.has(`${reel},${row}`)) newSticky.push(this.stick(reel, row));
      }));
      newSticky.forEach(c => sticky.set(`${c.reel},${c.row}`, c));
      const retrigger = this.scatters(grid).map(([reel, row]) => ({ reel, row, spins: this.hatch() }));
      respins = respins - 1 + retrigger.reduce((n, e) => n + e.spins, 0);

      const wins = evaluateLines(this.cfg, grid);
      const lineWin = wins.reduce((s, w) => s + w.multiplier, 0);
      lineWins += lineWin;
      steps.push({ grid, wins, lineWin, newSticky, retrigger, respinsLeft: sticky.size < cells ? respins : 0 });
    }

    return {
      kind: 'respins', trigger, triggerSpins: hatched, initialSticky: [], initialRespins, steps,
      reelSymbols: this.nest.flat(), // spinning reels show wilds and eggs as often as the strips hold them
      collect: 0, fullBonus: 0, totalWin: lineWins,
    };
  }
}
