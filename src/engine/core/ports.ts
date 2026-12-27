import type { GameView } from '../contracts';
import type { SpinResult, WinResult } from '../math/types';
import type { WinCategory } from '../ui/winCategory';

/**
 * What the renderer-agnostic core (spin pipeline, SpinLoop, WinCycle,
 * AnticipationDirector) needs from the visuals. The Pixi classes satisfy
 * these ports; a game with its own renderer (StandaloneGame, e.g. dragon on
 * three.js) implements them itself and reuses the core via '@/engine/headless'.
 */
export interface ReelsPort {
  readonly isSpinning: boolean;
  startSpin(result: SpinResult, onComplete: () => void, anticipate?: boolean[] | null, suppressed?: () => boolean): void;
  startTurboSpin(result: SpinResult, onComplete: () => void): void;
  /** STOP: every reel lands together. */
  forceStop(): void;
  showWins(result: SpinResult, cycleMs?: number): void;
  showWinsTurbo(result: SpinResult): void;
  showWinLine(win: WinResult, cycleMs?: number): void;
  clearWins(): void;
}

export interface WinBoxPort {
  setStatus(text: string): void;
  showWin(amount: number): void;
  /** Resolves when the count-up (and the BIG+ show) is over. */
  countUp(amount: number, totalBet: number): Promise<void>;
  /** True = the input was consumed by a running BIG+ show. */
  skip(): boolean;
  finish(): void;
}

export interface CelebrationPort {
  playStatic(category: WinCategory, durationMs: number): void;
  play(category: WinCategory): void;
  stop(): void;
}

export interface LineInfoPort {
  show(text: string): void;
  hide(): void;
}

export type LoopViewPort = Pick<GameView, 'spinButton' | 'setAutoplay' | 'setQuickSpin'>;

export interface TeasedReel {
  readonly isSpinning: boolean;
  boost(multiplier: number): void;
}

export interface AnticipationFXPort {
  start(reel: number): void;
  stop(reel: number): void;
  stopAll(): void;
  update(dt: number): void;
}
