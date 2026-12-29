import { config } from './config';
import { dragonModel } from './assets';
import { Dragon } from './creature/Dragon';
import { DragonDirector } from './creature/DragonDirector';
import { FireBreath } from './creature/FireBreath';
import { lightPerch } from './creature/dragonLight';
import type { Stage } from './gl/Stage';
import { buildEnvironment } from './gl/materials';
import { World } from './world/World';

export const crop = { x: 110, y: 0, width: 320, height: 180, maxResolution: 6 };

/** Dev-only close-up of the actual perch, with the same gestures and lighting. */
export function showPortrait(stage: Stage): void {
  const { main, renderer, canvas } = stage;
  const { width, height } = config.canvas;
  const { x, y, width: w, height: h } = crop;
  // Build scenery with the full camera frustum before cropping both passes.
  const world = new World(stage);
  for (const camera of [stage.camera, stage.worldCamera]) camera.setViewOffset(width, height, x, y, w, h);
  const fire = new FireBreath();
  const director = new DragonDirector(new Dragon(dragonModel(), fire), fire);
  main.environment = buildEnvironment(renderer);
  const trackLight = lightPerch(main, renderer);
  main.add(fire.light, director.body, director.mist, fire.mesh, world.embers);
  canvas.addEventListener('pointerdown', e => {
    const rect = canvas.getBoundingClientRect();
    director.notice(x + w * (e.clientX - rect.left) / rect.width, y + h * (e.clientY - rect.top) / rect.height);
  });
  stage.start(dt => {
    fire.update(dt);
    director.update(dt);
    trackLight(director.body);
    world.update(dt, fire.glow);
  });
}
