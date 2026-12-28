import type { SlotConfig } from '../config/SlotConfig';
import type { SpinResult, WinResult } from './types';
import { cellSymbol, cellValue } from './cells';
import { linePayout } from './Paytable';

/**
 * Evaluate every payline left-to-right, the best win per line. The optional
 * wild (cfg.wild) substitutes for any symbol; it pays on its own only when the
 * paytable has an entry for it (e.g. a line of only wilds). A wild may carry a
 * multiplier ("wild:3"): all of them in a win are multiplied together.
 */
export function evaluateLines(cfg: SlotConfig, grid: string[][]): WinResult[] {
  const wild = cfg.wild ?? null;
  const wins: WinResult[] = [];

  cfg.paylines.forEach((line, paylineIndex) => {
    let symbol: string | null = null;
    let count = 0, factor = 1;
    let wilds = 0, wildFactor = 1; // the line's leading wilds alone

    for (; count < cfg.grid.cols; count++) {
      const cell = grid[count][line[count]];
      if (wild !== null && cellSymbol(cell) === wild) {
        factor *= cellValue(cell) ?? 1;
        if (symbol === null) { wilds++; wildFactor = factor; }
        continue;
      }
      symbol ??= cell;
      if (cell !== symbol) break;
    }

    const win = (id: string, n: number, by: number): WinResult => ({
      paylineIndex, symbol: id, count: n, multiplier: linePayout(cfg, id, n) * by,
      positions: line.slice(0, n).map((row, reel): [number, number] => [reel, row]),
    });
    let best = symbol === null ? null : win(symbol, count, factor);
    if (wild !== null && wilds > 0) {
      const own = win(wild, wilds, wildFactor);
      if (!best || own.multiplier > best.multiplier) best = own;
    }
    if (best && best.multiplier > 0) wins.push(best);
  });

  return wins;
}

export function toSpinResult(cfg: SlotConfig, grid: string[][]): SpinResult {
  const wins = evaluateLines(cfg, grid);
  return { grid, wins, totalWin: wins.reduce((s, w) => s + w.multiplier, 0) };
}
