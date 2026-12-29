import { type Bone, Vector3 } from 'three';
import { debugging, t, WIN_TIERS } from '@/engine/headless';
import { config, scene3d } from './config';
import type { Dragon } from './creature/Dragon';
import type { DragonDirector } from './creature/DragonDirector';
import type { DragonVoice } from './creature/DragonVoice';
import type { FireBreath } from './creature/FireBreath';
import type { Stage } from './gl/Stage';
import { Label, Plate } from './gl/Label';

const { width: W, height: H } = config.canvas;
const E = scene3d.dragon.expression;
const project = (point: Vector3) => {
  const scale = scene3d.cameraDistance / (scene3d.cameraDistance - point.z);
  point.set(W / 2 + (point.x - W / 2) * scale, H / 2 - (point.y + H / 2) * scale, 0);
  return point;
};

/** Keep the near socket in frame as the head follows the pointer.
 * Use the real eye/contact response, without the idle fire timer. */
export function eyePreview(stage: Stage, dragon: Dragon, head: Bone, w: number, h: number) {
  const { canvas, camera } = stage;
  const point = new Vector3();
  const target = new Vector3(680, -215, 260);
  let hold = 0, time = 0;
  canvas.style.touchAction = 'none';
  const follow = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    target.set(360 + 500 * (e.clientX - r.left) / r.width, -40 - 470 * (e.clientY - r.top) / r.height, 240);
    hold = 1900;
  };
  canvas.addEventListener('pointermove', follow);
  canvas.addEventListener('pointerdown', e => {
    follow(e);
    const p = project(point.set(0, 6, 1).applyMatrix4(head.matrixWorld));
    dragon.notice(p.x, p.y);
  });
  return (dt: number) => {
    time += dt / 60;
    hold -= dt * 1000 / 60;
    if (hold <= 0) target.set(663 + 108 * Math.sin(time * 1.6), -243 - 110 * Math.cos(time * 1.13), 260);
    dragon.lookAt(target);
    dragon.update(dt);
    const p = project(point.set(2.48, 5.41, 2.06).applyMatrix4(head.matrixWorld));
    camera.setViewOffset(W, H, p.x - w * .36, p.y - h * .46, w, h);
  };
}

/** A dev-only shot on the perch. Each selector repeats a real expression
 * without starting a spin, announcing money or taking off during the close-up. */
export function expressionPreview(stage: Stage, dragon: Dragon, director: DragonDirector,
  voice: DragonVoice, fire: FireBreath, view: { x: number; y: number; width: number; height: number }) {
  const { canvas, hud } = stage;
  const { x, y, width, height } = view;
  const runs = debugging('streaks');
  const losses = [1, 2, E.streak.laughAt, E.streak.cackleAt];
  const options = runs
    ? [...losses.map(n => t('preview.loss', { n })), ...[1, 2, E.streak.repeatAt].map(n => t('preview.win', { n }))]
    : ['0×', '1×', E.noticeAt + '×', ...WIN_TIERS.map(tier => t('celebration.' + tier))];
  const step = (width - 32) / options.length;
  const cy = y + height - 19;
  const cx = (i: number) => x + 16 + (i + .5) * step;
  const backdrop = new Plate(1, { inner: false, radius: 5, rimWidth: .6,
    fill: ['rgba(29,15,20,.91)', 'rgba(12,6,13,.95)'], rim: ['#C89753', '#733C26'] });
  const selected = new Plate(2, { inner: false, radius: 3, rimWidth: .7,
    fill: ['#8B3218', '#421117'], rim: ['#FFE6A5', '#D16A26'] });
  hud.add(backdrop.size(width - 29, 22).at(x + width / 2, cy), selected.size(step - 1, 18));
  const labels = options.map((text, i) => new Label({
    size: 7.8, fill: '#FFE7AC', maxWidth: step - 6, zoom: 4,
  }, 3, text).at(cx(i), cy));
  hud.add(...labels);
  const target = new Vector3(644, -246, 275);
  dragon.lookAt(target);
  let index = 0, age = -500, paused = false, auto = true;
  const select = (i: number) => {
    index = i;
    age = 0;
    paused = false;
    selected.at(cx(i), cy);
    labels.forEach((label, j) => { label.alpha = i === j ? 1 : .73; });
    selected.visible = true;
    if (runs && i < losses.length) director.laugh(losses[i]);
    else if (runs) director.celebrate(1, i - losses.length + 1);
    else if (i === 0) director.laugh();
    else director.celebrate(i);
  };
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', e => {
    const r = canvas.getBoundingClientRect();
    const tx = (e.clientX - r.left) / r.width * width;
    const ty = (e.clientY - r.top) / r.height * height;
    const i = Math.floor((tx - 16) / step);
    auto = false;
    if (i >= 0 && i < options.length && ty >= height - 35) select(i);
    else {
      paused = !paused;
      if (paused) voice.stop();
    }
  });
  selected.visible = false;
  return (dt: number) => {
    if (paused) return false;
    age += dt * 1000 / 60;
    if (age >= 0 && !selected.visible) {
      select(index);
    } else if (auto && age > 950 && !dragon.expression.active && !dragon.breathing) {
      select((index + 1) % options.length);
    }
    fire.update(dt);
    director.reactions.update(dt * 1000 / 60);
    dragon.lookAt(target);
    dragon.update(dt);
    return true;
  };
}
