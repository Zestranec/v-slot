import { withValue } from '@/engine/math';

/** Random key of a "number → weight" table from the config. */
export function pickWeighted(weights: Record<string, number | undefined>, rng: () => number): number {
  const entries = Object.entries(weights).map(([k, w]): [number, number] => [Number(k), w ?? 0]);
  let r = rng() * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [value, w] of entries) {
    r -= w;
    if (r < 0) return value;
  }
  return entries[entries.length - 1][0];
}

/** A wild fresh from the fire: plain ("wild") or with a multiplier ("wild:3"). */
export function hotWild(wild: string, multipliers: Record<string, number | undefined>, rng: () => number): string {
  const by = pickWeighted(multipliers, rng);
  return by > 1 ? withValue(wild, by) : wild;
}
