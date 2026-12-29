import type { Vector3 } from 'three';
import { scene3d } from '../config';
import type { Dragon } from './Dragon';
import type { DragonVoice } from './DragonVoice';

const E = scene3d.dragon.expression, S = E.streak;

/** Session-local history of settled spins only. Events within a bonus,
 * counting tiers and repeated notifications cannot extend a run. */
export class ResultStreak {
  private run = 0;
  private pending = false;

  begin(): void { this.pending = true; }

  settle(won: boolean): number {
    if (!this.pending) return 0;
    this.pending = false;
    this.run = won ? Math.max(this.run, 0) + 1 : Math.min(this.run, 0) - 1;
    return Math.abs(this.run);
  }
}

export const lossStage = (count: number) => count >= S.cackleAt ? 3 : count >= S.laughAt ? 2 : count > 1 ? 1 : 0;

/** Presentation only. Preview shots can request a particular run length
 * without changing session history or sending events to the game. */
export class Reactions {
  private variation = 0;
  private echoAt = Infinity;
  private echoLevel = 0;
  private fast = false;

  constructor(private dragon: Dragon, private voice?: DragonVoice) {}

  stop(): void {
    this.echoAt = Infinity;
    this.dragon.interaction.reset();
    this.dragon.cancelSpit();
    this.dragon.expression.reset();
    this.voice?.stop();
  }

  lose(count: number): void {
    this.stop();
    const stage = lossStage(count);
    const rates = stage === 3 ? E.cackle.rates : E.laugh.rates;
    const rate = stage ? rates[this.variation++ % rates.length] : 1;
    this.dragon.expression.laugh(rate, stage);
    if (stage === 1) void this.voice?.play('laugh', rate, .59, S.snortClipMs);
    if (stage === 2) void this.voice?.play('laugh', rate);
    if (stage === 3) void this.voice?.play('cackle', rate);
  }

  win(level: number, count: number, focus: Vector3, fast: boolean): void {
    this.stop();
    this.fast = fast;
    // Keep the payout category separate from the strength of the breath.
    const extra = Math.min(count - 1, S.repeatAt - 1);
    const power = Math.min(E.spit.power.length, level + extra);
    this.dragon.expression.win(level === 1 && count > 1 ? 2 : level, focus);
    this.spit(power, false);
    if (count >= S.repeatAt && level < 3) {
      this.echoAt = (fast ? E.spit.fastJawMs : scene3d.dragon.jawMs) + E.spit.durationMs[power - 1] + S.echoGapMs;
      this.echoLevel = Math.min(power + 1, E.spit.power.length);
    }
  }

  private spit(level: number, echo: boolean): void {
    this.dragon.spit(level, this.fast, echo);
    void this.voice?.play('spit', this.fast ? 1.26 : echo ? .89 : 1, E.spit.power[level - 1]);
  }

  jackpot(): void {
    void this.voice?.play('jackpot', 1);
  }

  roar(): void {
    this.echoAt = Infinity;
    this.dragon.expression.roar();
    void this.voice?.play('roar', 1);
  }

  update(ms: number): void {
    if ((this.echoAt -= ms) > 0) return;
    this.echoAt = Infinity;
    if (this.dragon.flying || this.dragon.breathing || this.dragon.roaring) return;
    this.spit(this.echoLevel, true);
  }
}
