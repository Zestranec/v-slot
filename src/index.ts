import { applySeed, detectLanguage, detectPlayMode, i18n, loadingScreen } from '@/engine/headless';
import { GAMES } from './games/registry';

/** Shares of the loading bar: this script is here, texts + game code are here; the rest is the game's own assets. */
const SCRIPT_DONE = 0.05;
const CODE_DONE = 0.2;

/**
 * Router: `?game=<id>` launches that game, anything else shows the lobby.
 * Switching games reloads the page, so every game starts from a clean slate.
 * Pixi is loaded only when needed (lobby + engine games, not StandaloneGames).
 */
async function boot(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const manifest = GAMES.find(g => g.id === params.get('game'));
  const lang = detectLanguage();
  document.documentElement.lang = lang;
  loadingScreen.setGame(manifest?.title ?? '', manifest?.loadingArt);
  loadingScreen.progress(SCRIPT_DONE);
  applySeed(detectPlayMode() === 'real');
  const code = manifest?.load();
  code?.catch(() => { /* reported by the await below */ });
  // Translations come from the content CDN: common + the game's own namespace.
  await i18n.load(lang, manifest ? ['common', manifest.id] : ['common']);

  if (!manifest || !code) {
    const { Lobby } = await import('./lobby/Lobby');
    await new Lobby(GAMES, (pick) => {
      const next = new URLSearchParams(params);
      next.set('game', pick);
      window.location.search = `?${next}`;
    }).mount();
    return;
  }

  const title = i18n.t('game.title', {}, manifest.title);
  document.title = `${title} — V-Slot`;
  loadingScreen.setGame(title);
  const def = await code;
  loadingScreen.progress(CODE_DONE);
  const onProgress = (p: number) => loadingScreen.progress(CODE_DONE + p * (1 - CODE_DONE));
  if ('launch' in def) {
    await def.launch(onProgress);
    return;
  }
  const { SlotGame } = await import('@/engine');
  await def.loadAssets?.(onProgress);
  await new SlotGame(def).init();
}

boot().then(() => loadingScreen.hide()).catch((e) => {
  console.error(e);
  loadingScreen.fail(i18n.t('status.loadFailed'), i18n.t('status.retry'));
});
