/** Shape of config.json → "respin" (Dragon's Nest feature).  */
export interface RespinConfig {
  /** The egg: starts the nest from the base reels, adds spins on the nest reels. */
  scatter: string;
  /** Every triggering egg, and every egg landing in the nest, hatches min…max free spins, each number equally likely. */
  hatch: { min: number; max: number };
  /** Pay symbols of the base reels; every other pay symbol (the treasures) lives in the nest only. */
  letters: string[];
  /** Symbol that sticks during the respins and substitutes on lines (the wild); no cash value of its own. */
  sticky: string;
  /** Scatters needed anywhere on screen. */
  trigger: number;
  /** Symbol counts per nest reel (input of tools/build-reels.mjs). */
  composition: Record<string, number | undefined>[];
}

/** Everything DragonMath needs for one play mode (real / show). */
export interface MathProfile {
  /** Base reel strips (strips.json → <mode>.reels). */
  reels: string[][];
  /** Nest reel strips used during respins (strips.json → <mode>.nest). */
  nest: string[][];
  respin: RespinConfig;
}

export type MathMode = 'real' | 'show';

/** Merge the real profile with the overrides of the showcase from config.json → show. */
export function buildProfile(
  raw: { respin: RespinConfig; show?: { respin?: Partial<RespinConfig> } },
  strips: Record<MathMode, { reels: string[][]; nest: string[][] }>,
  mode: MathMode,
): MathProfile {
  const respin = mode === 'show' ? { ...raw.respin, ...raw.show?.respin } : raw.respin;
  return { reels: strips[mode].reels, nest: strips[mode].nest, respin };
}
