import { type MeshStandardMaterial, type SkinnedMesh, Vector3 } from 'three';
import { debugging } from '@/engine/headless';
import { config, scene3d } from './config';
import { dragonModel } from './assets';
import { Dragon } from './creature/Dragon';
import { DragonDirector } from './creature/DragonDirector';
import { FireBreath } from './creature/FireBreath';
import { lightPerch } from './creature/dragonLight';
import type { Stage } from './gl/Stage';
import { buildEnvironment } from './gl/materials';
import { HeatBar } from './ui/HeatBar';
import { ReelFrame } from './reels/ReelFrame';
import { World } from './world/World';

const wings = debugging('wings');
const claws = !wings && debugging('claws');
const compare = !wings && !claws && debugging('scales');
const breathe = !wings && !claws && !compare && debugging('fire');

function framing() {
  if (wings) return { x: 0, y: 0, width: 540, height: 306, maxResolution: 4 };
  if (claws) return { x: 146, y: 136, width: 230, height: 129, maxResolution: 6 };
  if (compare) return { x: 130, y: 8, width: 274, height: 154, maxResolution: 6 };
  if (breathe) return { x: 112, y: 0, width: 428, height: 198, maxResolution: 4 };
  return { x: 110, y: 0, width: 320, height: 180, maxResolution: 6 };
}
export const crop = framing();

/** Dev-only close-up of the actual perch, with the same gestures and lighting. */
export function showPortrait(stage: Stage): void {
  const { main, renderer, canvas } = stage;
  const { width, height } = config.canvas;
  const { x, y, width: w, height: h } = crop;
  // Build scenery with the full camera frustum before cropping both passes.
  const world = new World(stage);
  for (const camera of [stage.camera, stage.worldCamera]) camera.setViewOffset(width, height, x, y, w, h);
  // Frame the flight against the upper valley, clear of the depth mask
  // normally hidden by the reels. Keep the aspect of the moon.
  if (wings) stage.worldCamera.setViewOffset(width, height, 104, 0, w * .68, h * .68);
  const fire = new FireBreath();
  const model = dragonModel();
  const mesh = model.scene.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh;
  const before = mesh.material as MeshStandardMaterial;
  const dragon = new Dragon(model, fire);
  const after = mesh.material as MeshStandardMaterial;
  const director = wings || claws || breathe || compare ? null : new DragonDirector(dragon, fire);
  const { aim, firstMs, pauseMs } = scene3d.fire.preview;
  let next = firstMs;
  const target = new Vector3(aim[0], -aim[1], aim[2]);
  main.environment = buildEnvironment(renderer);
  const trackLight = lightPerch(main, renderer);
  main.add(fire.light, dragon.group, dragon.mist.mesh, fire.mesh, world.embers);
  let paused = false;
  if (wings || claws) {
    if (wings) {
      dragon.fly([270, 175, 0, 3.51, .16, -.46, -.05]);
      dragon.play('fly', 0);
    } else {
      const rail = new HeatBar();
      rail.set(0, 0, true);
      main.add(new ReelFrame().group, rail.group);
    }
    canvas.addEventListener('pointerdown', () => { paused = !paused; });
  } else if (compare) {
    // Toggle the material on the exact same skinned pose. Capture keeps
    // release reliable even when the pointer leaves the crop.
    dragon.lookAt(new Vector3(650, -220, 258));
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', e => {
      if (!e.isPrimary) return;
      canvas.setPointerCapture(e.pointerId);
      before.emissiveIntensity = after.emissiveIntensity;
      mesh.material = before;
    });
    const restore = (e: PointerEvent) => { if (e.isPrimary) mesh.material = after; };
    canvas.addEventListener('pointerup', restore);
    canvas.addEventListener('pointercancel', restore);
    canvas.addEventListener('lostpointercapture', restore);
  } else canvas.addEventListener('pointerdown', e => {
    if (!director) { next = 0; return; }
    const rect = canvas.getBoundingClientRect();
    director.notice(x + w * (e.clientX - rect.left) / rect.width, y + h * (e.clientY - rect.top) / rect.height);
  });
  stage.start(dt => {
    if (paused || (compare && mesh.material === before)) return;
    if (wings) dt *= .38;
    fire.update(dt);
    if (wings || claws || compare) dragon.update(dt);
    else if (director) director.update(dt);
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
