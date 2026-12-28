import { evaluateLines, type SlotConfig, type SymbolTransform } from '@/engine/math';
import type { BreathConfig } from './respinConfig';

/** Draws per number of cells; if none pays enough, one more letter burns. */
const MAX_DRAWS = 200;

function pickCount(weights: BreathConfig['wilds'], rng: () => number): number {
  const entries = Object.entries(weights);
  let r = rng() * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [n, w] of entries) {
    r -= w;
    if (r < 0) return Number(n);
  }
  return Number(entries[entries.length - 1][0]);
}

/**
 * The dragon burns a few letters of the landed base screen into wilds. Eggs
 * never burn. The cells are drawn again until the new screen pays at least
 * `minWin` × total bet: the fire is never wasted.
 */
export function drawBreath(cfg: SlotConfig, breath: BreathConfig, wild: string, letters: string[], grid: string[][], rng: () => number): SymbolTransform {
  const burnable = grid.flatMap((col, reel) => col.flatMap((s, row): [number, number][] => (letters.includes(s) ? [[reel, row]] : [])));
  const enough = breath.minWin * cfg.paylines.length; // × line bet
  let count = pickCount(breath.wilds, rng);
  for (let draw = 1; ; draw++) {
    const left = [...burnable];
    const cells = Array.from({ length: Math.min(count, left.length) }, () => left.splice(Math.floor(rng() * left.length), 1)[0]);
    const burnt = grid.map(col => [...col]);
    for (const [reel, row] of cells) burnt[reel][row] = wild;
    const win = evaluateLines(cfg, burnt).reduce((sum, w) => sum + w.multiplier, 0);
    if (win >= enough || !left.length) return { cells, symbol: wild, grid: burnt };
    if (draw % MAX_DRAWS === 0) count++;
  }
}
