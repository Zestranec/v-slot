import { evaluateLines, type SlotConfig, type SymbolTransform } from '@/engine/math';
import type { MathProfile } from './respinConfig';
import { hotWild, pickWeighted } from './wilds';

/** Draws per number of cells; if none pays enough, one more letter burns. */
const MAX_DRAWS = 200;

/**
 * The dragon burns letters of the landed base screen into wilds, some with a
 * multiplier. Eggs and treasures never burn. Cells and multipliers are drawn
 * again until the new screen pays at least `minWin` × total bet: the fire is
 * never wasted.
 */
export function drawBreath(cfg: SlotConfig, profile: MathProfile, grid: string[][], rng: () => number): SymbolTransform {
  const { breath, wildMultipliers, respin: { letters, sticky: symbol } } = profile;
  const burnable = grid.flatMap((col, reel) => col.flatMap((s, row): [number, number][] => (letters.includes(s) ? [[reel, row]] : [])));
  const enough = breath.minWin * cfg.paylines.length; // × line bet
  let count = pickWeighted(breath.wilds, rng);
  for (let draw = 1; ; draw++) {
    const left = [...burnable];
    const cells = Array.from({ length: Math.min(count, left.length) }, () => left.splice(Math.floor(rng() * left.length), 1)[0]);
    const burnt = grid.map(col => [...col]);
    for (const [reel, row] of cells) burnt[reel][row] = hotWild(symbol, wildMultipliers, rng);
    const win = evaluateLines(cfg, burnt).reduce((sum, w) => sum + w.multiplier, 0);
    if (win >= enough || (!left.length && draw > MAX_DRAWS)) return { cells, symbol, grid: burnt };
    if (draw % MAX_DRAWS === 0) count++;
  }
}
