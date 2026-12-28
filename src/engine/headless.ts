/**
 * Pixi-free engine entry ('@/engine/headless'): contracts, math, spin
 * pipeline, wallet, spin loop, input, i18n, HTML paytable, events. For games
 * that bring their own renderer (StandaloneGame) and for the router — nothing
 * here may import pixi.js at runtime (npm run check enforces it).
 */
export * from './contracts';
export * from './math';
export * from './core/ports';
export type { LandingConfig } from './config/SlotConfig';
export { Wallet } from './core/Wallet';
export { SpinLoop } from './core/SpinLoop';
export { WinCycle } from './core/WinCycle';
export { GameInput } from './core/GameInput';
export { fitCanvas, goToLobby } from './core/fitCanvas';
export { keepScreenAwake } from './core/wakeLock';
export { installQaHooks } from './core/qaHooks';
export { loadingScreen, trackProgress } from './ui/loadingScreen';
export { detectPlayMode, detectShowcase, type PlayMode } from './core/playMode';
export { forced, debugging, applySeed } from './core/devFlags';
export { gameEvents, type GameEventMap } from './core/GameEvents';
export type { SpinPipeline, SpinContext } from './pipeline/SpinPipeline';
export { buildSpinPipeline } from './pipeline/buildSpinPipeline';
export { AnticipationDirector } from './reels/AnticipationDirector';
export { HtmlPaytable } from './ui/HtmlPaytable';
export { planWinTicks, WIN_TIERS, type TickSegment } from './ui/winTicks';
export { getWinCategory, type WinCategory } from './ui/winCategory';
export { i18n, t, detectLanguage, FALLBACK_LANG } from './i18n/I18n';
export { soundSettings } from './audio/soundSettings';
export { formatMoney, assetUrl } from './utils/Money';
export { createSymbolPicker } from './utils/Random';
