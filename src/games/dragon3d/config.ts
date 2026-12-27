import raw from './config.json';
import strips from './strips.json';
import { detectPlayMode, resolveConfig, type RawSlotConfig } from '@/engine/headless';
import { buildProfile, type MathMode } from './math/respinConfig';

/** demo (default, generous RTP from config.demo) or real (`?mode=real`). */
export const MODE: MathMode = detectPlayMode();

/** Typed, resolved config; `rtp` and the feature-buy price are the active profile's (shown in the paytable). */
const merged = {
  ...raw,
  rtp: MODE === 'demo' ? raw.demo.rtp : raw.rtp,
  buyFeature: MODE === 'demo' ? raw.demo.buyFeature : raw.buyFeature,
};
const rawConfig: RawSlotConfig = merged;
export const config = resolveConfig(rawConfig);

/** 3D scene tuning: cameras, dragon, fire, reels (config.json → scene3d). */
export const scene3d = raw.scene3d;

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
