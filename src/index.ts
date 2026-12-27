import { applySeed, detectLanguage, detectPlayMode, i18n } from '@/engine/headless';
import { GAMES } from './games/registry';

/**
 * Router: `?game=<id>` launches that game, anything else shows the lobby.
 * Switching games reloads the page, so every game starts from a clean slate.
 * Pixi is loaded only when needed (lobby + engine games, not StandaloneGames).
 */
async function boot(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const manifest = GAMES.find(g => g.id === params.get('game'));
  const lang = detectLanguage();
  applySeed(detectPlayMode() === 'real');
  // Translations come from the content CDN: common + the game's own namespace.
  await i18n.load(lang, manifest ? ['common', manifest.id] : ['common']);

  if (!manifest) {
    const { Lobby } = await import('./lobby/Lobby');
    new Lobby(GAMES, (pick) => {
      const next = new URLSearchParams(params);
      next.set('game', pick);
      window.location.search = `?${next}`;
    }).mount().catch(console.error);
    return;
  }

  document.title = `${i18n.t('game.title', {}, manifest.title)} — V-Slot`;
  const def = await manifest.load();
  if ('launch' in def) {
    await def.launch();
    return;
  }
  const { SlotGame } = await import('@/engine');
  await def.loadAssets?.();
  await new SlotGame(def).init();
}

boot().catch(console.error);
