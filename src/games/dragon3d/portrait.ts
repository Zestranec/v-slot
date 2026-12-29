import { Vector3 } from 'three';
import { debugging } from '@/engine/headless';
import { config, scene3d } from './config';
import { dragonModel } from './assets';
import { Dragon } from './creature/Dragon';
import { DragonDirector } from './creature/DragonDirector';
import { FireBreath } from './creature/FireBreath';
import { lightPerch } from './creature/dragonLight';
import type { Stage } from './gl/Stage';
import { buildEnvironment } from './gl/materials';
import { World } from './world/World';

const breathe = debugging('fire');
export const crop = breathe
  ? { x: 112, y: 0, width: 428, height: 198, maxResolution: 4 }
  : { x: 110, y: 0, width: 320, height: 180, maxResolution: 6 };

/** Dev-only close-up of the actual perch, with the same gestures and lighting. */
export function showPortrait(stage: Stage): void {
  const { main, renderer, canvas } = stage;
  const { width, height } = config.canvas;
  const { x, y, width: w, height: h } = crop;
  // Build scenery with the full camera frustum before cropping both passes.
  const world = new World(stage);
  for (const camera of [stage.camera, stage.worldCamera]) camera.setViewOffset(width, height, x, y, w, h);
  const fire = new FireBreath();
  const dragon = new Dragon(dragonModel(), fire);
  const director = breathe ? null : new DragonDirector(dragon, fire);
  const { aim, firstMs, pauseMs } = scene3d.fire.preview;
  let next = firstMs;
  const target = new Vector3(aim[0], -aim[1], aim[2]);
  main.environment = buildEnvironment(renderer);
  const trackLight = lightPerch(main, renderer);
  main.add(fire.light, dragon.group, dragon.mist.mesh, fire.mesh, world.embers);
  canvas.addEventListener('pointerdown', e => {
    if (!director) { next = 0; return; }
    const rect = canvas.getBoundingClientRect();
    director.notice(x + w * (e.clientX - rect.left) / rect.width, y + h * (e.clientY - rect.top) / rect.height);
  });
  stage.start(dt => {
    fire.update(dt);
    if (director) director.update(dt);
    else {
      next -= dt * 1000 / 60;
      if (next <= 0 && !dragon.breathing) {
        dragon.breathe(() => target, scene3d.idle.fireMs);
        next = scene3d.dragon.jawMs + scene3d.idle.fireMs + pauseMs;
      }
      dragon.update(dt);
    }
    trackLight(dragon.group);
    world.update(dt, fire.glow);
  });
}
