import { type MeshStandardMaterial, type SkinnedMesh, Vector3 } from 'three';
import { debugging, t } from '@/engine/headless';
import { config, scene3d, touchView } from './config';
import { dragonModel } from './assets';
import { Dragon } from './creature/Dragon';
import { DragonVoice } from './creature/DragonVoice';
import { DragonDirector } from './creature/DragonDirector';
import { FireBreath } from './creature/FireBreath';
import { lightPerch } from './creature/dragonLight';
import { dragonPointer } from './gl/dragonPointer';
import type { Stage } from './gl/Stage';
import { Label, Plate } from './gl/Label';
import { ORDER } from './ui/order';
import { towardsPlayer } from './creature/headLift';
import { buildEnvironment } from './gl/materials';
import { HeatBar } from './ui/HeatBar';
import { ReelFrame } from './reels/ReelFrame';
import { eyePreview, expressionPreview } from './facePreview';
import { railPreview } from './railPreview';
import { World } from './world/World';

const touch = touchView() || debugging('touch');
const eyes = debugging('eyes');
const emotions = !eyes && (debugging('emotions') || debugging('streaks'));
const paws = debugging('paws');
const landing = paws || debugging('landing');
const flight = debugging('flight');
const wings = flight || debugging('wings');
const claws = !wings && debugging('claws');
const compare = !wings && !claws && debugging('scales');
const breathe = !wings && !claws && !compare && debugging('fire');

function framing() {
  if (touch) return { x: 0, y: -59, width: 540, height: 304, maxResolution: 4 };
  if (eyes) return { x: 208, y: 33, width: 79, height: 45, maxResolution: 16 };
  if (emotions) return { x: 108, y: -7, width: 407, height: 240, maxResolution: 5 };
  if (paws) return { x: 72, y: 42, width: 378, height: 213, maxResolution: 5 };
  if (landing) return { x: 0, y: -51, width: 540, height: 304, maxResolution: 4 };
  if (flight) return { x: 0, y: -20, width: 540, height: 364, maxResolution: 4 };
  if (wings) return { x: 0, y: 0, width: 540, height: 306, maxResolution: 4 };
  if (claws) return { x: 146, y: 136, width: 230, height: 129, maxResolution: 6 };
  if (compare) return { x: 130, y: 8, width: 274, height: 154, maxResolution: 6 };
  if (breathe) return { x: 112, y: 0, width: 428, height: 198, maxResolution: 4 };
  return { x: 110, y: 0, width: 320, height: 180, maxResolution: 6 };
}
export const crop = framing();

/** Close-up of the actual perch, with the same gestures and lighting. */
export function showPortrait(stage: Stage): void {
  const { main, renderer, canvas } = stage;
  const { width, height } = config.canvas;
  const { x, y, width: w, height: h } = crop;
  // Build scenery with the full camera frustum before cropping both passes.
  const world = new World(stage);
  for (const camera of [stage.camera, stage.worldCamera]) camera.setViewOffset(width, height, x, y, w, h);
  // Frame the flight against the upper valley, clear of the depth mask
  // normally hidden by the reels. Keep the aspect of the moon.
  if (touch || (landing && !paws)) stage.worldCamera.setViewOffset(width, height, 85, 0, w * .77, h * .77);
  if (wings && !flight) stage.worldCamera.setViewOffset(width, height, 104, 0, w * .68, h * .68);
  const fire = new FireBreath();
  const model = dragonModel();
  const mesh = model.scene.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh;
  const before = mesh.material as MeshStandardMaterial;
  const dragon = new Dragon(model, fire);
  const after = mesh.material as MeshStandardMaterial;
  const voice = emotions || touch ? new DragonVoice() : undefined;
  const director = eyes || wings || claws || breathe || compare ? null : new DragonDirector(dragon, fire, voice);
  const eye = eyes && eyePreview(stage, dragon, mesh.skeleton.bones.find(b => b.name.startsWith('head1'))!, w, h);
  const show = emotions && voice && director && expressionPreview(stage, dragon, director, voice, fire, crop);
  const replay = landing && director ? railPreview(director) : null;
  const { aim, firstMs, pauseMs } = scene3d.fire.preview;
  let next = firstMs;
  const target = new Vector3(aim[0], -aim[1], aim[2]);
  main.environment = buildEnvironment(renderer);
  const trackLight = lightPerch(main, renderer);
  main.add(fire.light, dragon.group, dragon.mist.mesh, dragon.downwash.mesh, fire.mesh, world.embers);
  const hint = touch && touchRail(stage);
  let paused = false;
  let time = 0;
  if (!eyes && !emotions && (wings || claws || landing || touch)) {
    if (wings) {
      dragon.fly([270, 175, 0, 3.51, .16, -.46, -.05]);
      dragon.play('fly', 0);
    } else if (paws || touch) {
      // Preserve the rail shadow and leave the centre clear for the claws.
      const m = scene3d.nestMeter;
      const board = new Plate(ORDER.meter, { inner: false }).size(m.w, m.h).at(m.x + m.w / 2, m.y);
      board.material.depthTest = true;
      towardsPlayer(board.position, m.z);
      board.scale.setScalar(1 - m.z / scene3d.cameraDistance);
      main.add(new ReelFrame().group, board);
    } else {
      const rail = new HeatBar();
      rail.set(0, 0, true);
      main.add(new ReelFrame().group, rail.group);
    }
    if (touch && director) dragonPointer(canvas, director, crop);
    else canvas.addEventListener('pointerdown', () => { paused = !paused; });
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
  } else if (!eyes && !emotions) canvas.addEventListener('pointerdown', e => {
    if (!director) { next = 0; return; }
    const rect = canvas.getBoundingClientRect();
    director.notice(x + w * (e.clientX - rect.left) / rect.width, y + h * (e.clientY - rect.top) / rect.height);
  });
  stage.start(dt => {
    if (paused || (compare && mesh.material === before)) return;
    if (eye || show) {
      if (eye) dt *= .62;
      if (eye) eye(dt);
      else if (show && !show(dt)) return;
      trackLight(dragon.group, false);
      world.update(dt, fire.glow, dragon.downwash.wind);
      return;
    }
    if (replay) {
      dt *= paws ? .33 : .78;
      replay(dt);
    } else if (flight) {
      // Track the hips through a long bank. The profile exposes all seven
      // tail joints and the head-on pass shows the full loaded stroke.
      time += dt / 60;
      const turn = time * .62 + .91;
      const yaw = 1.33 * Math.sin(turn);
      const pitch = -.085 - .14 * Math.sin(time * 1.24 + .7);
      const travel = -840 * Math.cos(turn);
      // Move the camera with the pass, retaining the actual airspeed on
      // the rig. The background moves a shorter distance for parallax.
      stage.camera.position.x = width / 2 + travel;
      const x = stage.camera.position.x + Math.sin(yaw) * 81;
      dragon.fly([x, 225 + 9 * Math.cos(time * 1.24 + .7), 0, 3.03, yaw, pitch]);
      stage.worldCamera.setViewOffset(width, height, 134 + .047 * travel, 0, w * .575, h * .575);
    } else if (wings) dt *= .38;
    fire.update(dt);
    if (replay || wings || claws || compare) dragon.update(dt);
    else if (director) director.update(dt);
    else {
      next -= dt * 1000 / 60;
      if (next <= 0 && !dragon.breathing) {
        dragon.breathe(() => target, scene3d.idle.fireMs);
        next = scene3d.dragon.jawMs + scene3d.idle.fireMs + pauseMs;
      }
      dragon.update(dt);
    }
    if (hint) hint(dragon.interaction.anger > .25, dragon.interaction.pet.purring);
    trackLight(dragon.group, claws || landing || touch);
    world.update(dt, fire.glow, dragon.downwash.wind);
  });
}

/** In the close-up the two ends of the nest rail carry the gesture hints. */
function touchRail(stage: Stage) {
  const { x, y, w } = scene3d.nestMeter;
  const style = { size: 15, fill: ['#fff8d4', '#ffcc67'], maxWidth: 113, zoom: 3, shadow: 1.2 };
  const left = new Label(style, ORDER.meter + 2).at(x + 69, y);
  const right = new Label(style, ORDER.meter + 2).at(x + w - 80, y);
  stage.main.add(left, right);
  return (angry: boolean, purring: boolean) => {
    left.set(t(angry ? 'preview.careful' : purring ? 'preview.purr' : 'preview.touch'));
    right.set(t(angry ? 'preview.dodge' : purring ? 'preview.more' : 'preview.hold'));
  };
}
