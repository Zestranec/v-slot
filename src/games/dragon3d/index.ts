import { debugging, type StandaloneGame } from '@/engine/headless';
import { config } from './config';
import { loadAssets } from './assets';
import { Stage } from './gl/Stage';
import { DragonGame } from './DragonGame';

/** Dragon Hoard 3D renders itself with three.js, on the engine's Pixi-free core. */
const dragon: StandaloneGame = {
  config,
  async launch(onProgress) {
    const preview = import.meta.env.DEV && ['dragon', 'fire', 'scales', 'wings', 'claws', 'flight', 'landing', 'paws', 'emotions', 'eyes', 'streaks', 'touch'].some(debugging) ? await import('./portrait') : null;
    const stage = new Stage(preview?.crop);
    await loadAssets(Math.min(4, stage.renderer.capabilities.getMaxAnisotropy()), onProgress);
    if (import.meta.env.DEV && (debugging('inferno') || debugging('jackpot'))) {
      (await import('./infernoPreview')).showInferno(stage, debugging('jackpot'));
    } else if (preview) preview.showPortrait(stage);
    else new DragonGame(stage).start();
  },
};

export default dragon;
