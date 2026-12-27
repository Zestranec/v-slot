import type { SlotConfig } from '../config/SlotConfig';

export type WinCategory = 'big' | 'huge' | 'epic' | 'max';

/** Maps win ÷ total bet to a banner category using cfg.celebration thresholds. */
export function getWinCategory(cfg: SlotConfig, winAmount: number, totalBet: number): WinCategory | null {
  const x = winAmount / totalBet;
  const t = cfg.celebration;
  if (x >= t.max)  return 'max';
  if (x >= t.epic) return 'epic';
  if (x >= t.huge) return 'huge';
  if (x >= t.big)  return 'big';
  return null;
}
