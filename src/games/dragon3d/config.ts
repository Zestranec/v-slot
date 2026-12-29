import raw from './config.json';
import strips from './strips.json';
import { detectShowcase, resolveConfig, type RawSlotConfig } from '@/engine/headless';
import { buildProfile, type MathMode } from './math/respinConfig';

/** The demo plays with the real odds; only `?mode=show` (presentations) uses the generous profile from config.show. */
export const MODE: MathMode = detectShowcase() ? 'show' : 'real';

/** Typed, resolved config; `rtp` and the feature-buy price are the active profile's (shown in the paytable). */
const merged = {
  ...raw,
  rtp: MODE === 'show' ? raw.show.rtp : raw.rtp,
  buyFeature: MODE === 'show' ? raw.show.buyFeature : raw.buyFeature,
};
const rawConfig: RawSlotConfig = merged;
export const config = resolveConfig(rawConfig);

/** 3D scene tuning: cameras, dragon, fire, reels (config.json → scene3d). */
export const scene3d = raw.scene3d;

/** Standalone interaction view for the public site, without the spin loop. */
export function touchView(): boolean {
  return new URLSearchParams(window.location.search).get('view') === 'touch';
}

export type UiAnchorName = keyof typeof raw.skin.ui;
/** Game px per px of the original mockup. */
export const SKIN_SCALE = config.canvas.width / raw.skin.sourceWidth;

/** HUD anchor (config.json → skin.ui, px of the original mockup) in game px. */
export function uiAnchor(name: UiAnchorName): { x: number; y: number; r: number; w: number; h: number } {
  const a: { x: number; y: number; r?: number; w?: number; h?: number } = raw.skin.ui[name];
  const k = SKIN_SCALE;
  return { x: a.x * k, y: a.y * k, r: (a.r ?? 0) * k, w: (a.w ?? 0) * k, h: (a.h ?? 0) * k };
}

/** Base + nest strips and Dragon's Nest settings for the active mode (see math/DragonMath.ts, GAME.md). */
export const MATH = buildProfile(raw, strips, MODE);
