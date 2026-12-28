import type { StandaloneGame } from '@/engine/headless';
import { config } from './config';
import { loadAssets } from './assets';
import { Stage } from './gl/Stage';
import { DragonGame } from './DragonGame';

/** Dragon Hoard 3D renders itself with three.js, on the engine's Pixi-free core. */
const dragon: StandaloneGame = {
  config,
  async launch(onProgress) {
    const stage = new Stage();
    await loadAssets(Math.min(4, stage.renderer.capabilities.getMaxAnisotropy()), onProgress);
    new DragonGame(stage).start();
  },
};

export default dragon;
