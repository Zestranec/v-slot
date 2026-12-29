import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { type MeshStandardMaterial, ShaderLib, type SkinnedMesh, Vector2, Vector3, type WebGLRenderer } from 'three';
import type { DragonVoice } from '../../src/games/dragon3d/creature/DragonVoice';

vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { search: '' } }));
const { gameEvents } = await import('../../src/engine/headless');
const { config, scene3d } = await import('../../src/games/dragon3d/config');
const { DragonDirector } = await import('../../src/games/dragon3d/creature/DragonDirector');
const { dragonPointer } = await import('../../src/games/dragon3d/gl/dragonPointer');
const { loadDragon } = await import('./dragon3d-fixture');
const I = scene3d.dragon.interaction;
afterAll(() => vi.unstubAllGlobals());
afterEach(() => vi.restoreAllMocks());

async function scene(fps = 60) {
  const { dragon, model, fire } = await loadDragon();
  const voice = { play: vi.fn(), stop: vi.fn() };
  const director = new DragonDirector(dragon, fire, voice as unknown as DragonVoice);
  const tick = (frames: number) => {
    for (let i = 0; i < frames; i++) {
      fire.update(60 / fps);
      director.update(60 / fps);
    }
  };
  tick(fps);
  const head = model.scene.getObjectByName('head1_14')!;
  const project = (point: number[]) => {
    const p = head.localToWorld(new Vector3().fromArray(point));
    const { width, height } = config.canvas;
    const k = scene3d.cameraDistance / (scene3d.cameraDistance - p.z);
    return new Vector2(width / 2 + (p.x - width / 2) * k, height / 2 - (p.y + height / 2) * k);
  };
  const p = project([0, 6, 1]);
  const poke = () => director.notice(p.x, p.y);
  const cues = () => voice.play.mock.calls.map(args => args[0]);
  return { dragon, director, tick, project, voice, cues, poke, p, model };
}

describe('Dragon 3D player interaction', () => {
  it('turns the actual head across the perch, tracks the bottom safely and ignores distant taps', async () => {
    const { dragon, director, tick, project, cues } = await scene();
    const nose = () => project([0, 12.7, 1.12]);
    director.notice(10, 95, 'hover');
    tick(40);
    const left = nose().x;
    director.notice(510, 95, 'hover');
    tick(40);
    expect(nose().x - left).toBeGreaterThan(150);
    for (let i = 0; i < 6; i++) director.notice(260, 880);
    tick(55);
    expect(nose().y).toBeLessThan(config.reelOffsetY!);
    expect(cues()).toEqual([]);
    tick(100);
    expect(dragon.interaction.active).toBe(false);
  });

  it.each([10, 60])('warns, loads and snaps where the finger was, keeping wrists planted at %i fps', async fps => {
    const { dragon, director, tick, poke, project, p, cues, model } = await scene(fps);
    const skin = model.scene.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh;
    const wrists = ['R', 'L'].map(side => skin.skeleton.bones.find(b => b.name.startsWith('arm3' + side))!);
    const home = wrists.map(w => w.getWorldPosition(new Vector3()));
    poke();
    tick(fps * .3);
    expect(cues()).toEqual([]);
    poke();
    tick(fps * .5);
    expect(cues()).toEqual(['snarl']);
    expect(dragon.expression.brow).toBeLessThan(-.5);
    expect(dragon.expression.squint).toBeGreaterThan(.3);
    expect(dragon.expression.pupil).toBeLessThan(0);
    expect(dragon.expression.mist).toBeGreaterThan(.7);
    poke();
    tick(1);
    expect(cues()).toEqual(['snarl', 'snap']);
    director.notice(513, 641, 'hover');
    tick(fps * .2);
    expect(dragon.expression.jaw).toBeGreaterThan(.85);
    const coiled = dragon.group.position.z;
    tick(fps * .2);
    expect(dragon.group.position.z - coiled).toBeGreaterThan(95);
    expect(dragon.expression.jaw).toBeLessThan(.02);
    expect(project(I.fang).distanceTo(p)).toBeLessThan(5);
    wrists.forEach((w, i) => expect(w.getWorldPosition(new Vector3()).distanceTo(home[i])).toBeLessThan(1));
    expect(dragon.breathing).toBe(false);
    for (let i = 0; i < fps; i++) { poke(); tick(1); }
    expect(cues()).toEqual(['snarl', 'snap']);
    expect(dragon.interaction.biting).toBe(false);
    expect(dragon.interaction.anger).toBeLessThan(.03);
  });

  it('gives a burst of taps a real warning and forgets isolated taps', async () => {
    const { director, tick, cues, poke, p } = await scene();
    poke();
    tick(Math.ceil(I.teaseMs * .06) + 1);
    director.notice(p.x, p.y, 'down');
    tick(7);
    director.release();
    expect(cues()).toEqual([]);
    poke();
    poke();
    tick(Math.floor(I.warningMs * .06));
    expect(cues()).toEqual(['snarl']);
    tick(1);
    expect(cues()).toEqual(['snarl', 'snap']);
  });

  it('distinguishes a deliberate hold from lifting a finger at the growl', async () => {
    const { director, tick, p, cues, project } = await scene();
    const hold = Math.ceil(I.holdMs * .06);
    director.notice(p.x, p.y, 'down');
    tick(hold);
    director.release();
    tick(Math.ceil(I.teaseMs * .06) + 1);
    expect(cues()).toEqual(['snarl']);
    const face = project([0, 6, 1]);
    director.notice(face.x, face.y, 'down');
    tick(hold * 2);
    expect(cues()).toEqual(['snarl', 'snarl', 'snap']);
    tick(260);
    expect(cues()).toHaveLength(3);
  });

  it('counts quick reversals near the face, ignoring jitter and dense duplicate move events', async () => {
    const { director, tick, p, cues } = await scene();
    const move = (offset: number) => director.notice(p.x + offset, p.y, 'hover');
    for (let i = 0; i < 90; i++) move(i % 5);
    tick(35);
    expect(cues()).toEqual([]);
    for (const sign of [-1, 1, -1, 1, -1]) {
      for (let i = 0; i < 32; i++) move(sign * 31);
      tick(3);
    }
    tick(24);
    expect(cues()).toEqual(['snarl', 'snap']);
  });

  it('an accepted spin cancels a pending snap and keeps input out of result reactions and flights', async () => {
    const { dragon, director, tick, poke, cues, voice } = await scene();
    poke(); poke(); poke();
    gameEvents.emit('spinStart', { totalBet: 100, stake: 100, turbo: false, quick: false, buy: false });
    expect(voice.stop).toHaveBeenCalled();
    poke(); poke(); poke();
    tick(30);
    expect(cues()).toEqual(['snarl']);
    expect(dragon.interaction.active).toBe(false);
    gameEvents.emit('reelsStopped', { result: { totalWin: 0, grid: [], wins: [] } });
    poke();
    expect(dragon.expression.active).toBe(true);
    expect(dragon.interaction.active).toBe(false);
    director.stopShow();
    director.take();
    director.steer([170, 190, 25, 6, .3, -.3]);
    poke();
    expect(dragon.interaction.active).toBe(false);
  });

  it('leaves no delayed attack when a feature takes over during the wind-up', async () => {
    const { director, tick, poke, dragon, voice } = await scene();
    poke(); poke(); poke();
    tick(30);
    expect(dragon.interaction.biting).toBe(true);
    gameEvents.emit('featureStart', { feature: {
      kind: 'respins', trigger: [], initialSticky: [], initialRespins: 2,
      steps: [], collect: 10, fullBonus: 0, totalWin: 10,
    } });
    expect(voice.stop).toHaveBeenCalled();
    expect(dragon.interaction.jaw).toBeUndefined();
    director.notice(245, 100, 'down');
    tick(100);
    expect(dragon.interaction.active).toBe(false);
    expect(voice.play).toHaveBeenCalledTimes(2);
    gameEvents.emit('featureEnd', { totalWin: 10 });
  });

  it.each([10, 30, 60])('nuzzles under a continuous stroke, closes both lids and purrs once at %i fps', async fps => {
    const { dragon, director, tick, project, cues, voice, model } = await scene(fps);
    const skin = model.scene.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh;
    const material = skin.material as MeshStandardMaterial;
    const shader = { ...ShaderLib.standard, uniforms: {} } as Parameters<typeof material.onBeforeCompile>[0];
    material.onBeforeCompile(shader, {} as WebGLRenderer);
    const { uEyes, uOtherEye } = shader.uniforms;
    const paw = skin.skeleton.bones.find(b => b.name.startsWith('arm3R'))!;
    const home = paw.getWorldPosition(new Vector3());
    const z = dragon.group.position.z;
    director.notice(273, 96, 'down');
    let left = Infinity, right = -Infinity;
    for (let i = 1; i <= 4 * fps; i++) {
      const x = 245 + 28 * Math.cos(Math.PI * i / fps);
      director.notice(x, 96, 'hover');
      tick(1);
      if (i < fps) continue;
      const nose = project(I.pet.nose);
      left = Math.min(left, nose.x);
      right = Math.max(right, nose.x);
      expect(nose.distanceTo(new Vector2(x, 96))).toBeLessThan(31);
      expect(paw.getWorldPosition(new Vector3()).distanceTo(home)).toBeLessThan(1);
      expect(dragon.group.position.z - z).toBeGreaterThan(43);
      expect(Math.min(uEyes.value.z, uOtherEye.value.z)).toBeGreaterThan(.67);
      expect(dragon.expression.jaw).toBeLessThan(.11);
    }
    expect(right - left).toBeGreaterThan(35);
    expect(cues()).toEqual(['purr']);
    tick(fps * 2);
    expect(voice.stop).toHaveBeenCalledTimes(1);
    expect(voice.stop).toHaveBeenCalledWith(scene3d.dragon.expression.purr.fadeOutMs);
    expect(dragon.interaction.pet.warmth).toBeLessThan(.04);
    expect(cues()).toEqual(['purr']);
    director.release();
  });

  it('lets a slow stroke soothe a warning, then responds to sharp reversals on the same contact', async () => {
    const { director, dragon, tick, cues, voice, p } = await scene();
    director.notice(p.x, p.y);
    director.notice(p.x, p.y, 'down');
    tick(16);
    for (let i = 1; i <= 48; i++) {
      director.notice(p.x - i, p.y, 'hover');
      tick(1);
    }
    expect(cues()).toEqual(['snarl', 'purr']);
    expect(dragon.interaction.anger).toBeLessThan(.15);
    for (const x of [210, 277, 210, 277, 210, 277]) {
      director.notice(x, 94, 'hover');
      tick(3);
    }
    tick(24);
    expect(voice.stop).toHaveBeenCalled();
    expect(cues()).toEqual(['snarl', 'purr', 'snarl', 'snap']);
    expect(dragon.interaction.biting).toBe(true);
    expect(dragon.interaction.pet.purring).toBe(false);
  });

  it('ignores a hovering hand, a shaky contact, one jump and a slow stroke off the face', async () => {
    const { director, tick, p, cues } = await scene();
    for (const [press, y] of [[false, p.y], [true, 415]] as const) {
      if (press) director.notice(p.x, y, 'down');
      for (let i = 0; i < 50; i++) { director.notice(p.x - i, y, 'hover'); tick(1); }
      director.release();
    }
    director.notice(p.x, p.y, 'down');
    for (let i = 0; i < 15; i++) { director.notice(p.x + i % 3, p.y, 'hover'); tick(1); }
    director.notice(p.x - 26, p.y, 'hover');
    tick(2);
    director.release();
    expect(cues()).toEqual([]);
  });

  it('stops a live purr on spin and leaves no pose or loop behind', async () => {
    const { dragon, director, tick, p, cues, voice } = await scene();
    director.notice(p.x, p.y, 'down');
    for (let i = 1; i <= 40; i++) { director.notice(p.x - i, p.y, 'hover'); tick(1); }
    expect(cues()).toEqual(['purr']);
    gameEvents.emit('spinStart', { totalBet: 100, stake: 100, turbo: false, quick: false, buy: false });
    expect(voice.stop).toHaveBeenCalled();
    expect(dragon.interaction.pet.warmth).toBe(0);
    expect(dragon.interaction.pet.pitch).toBe(0);
    tick(65);
    expect(cues()).toEqual(['purr']);
  });

  it('maps strokes on a cropped canvas, excludes controls and releases a captured touch on cancellation', async () => {
    vi.stubGlobal('document', new EventTarget());
    const canvas = Object.assign(new EventTarget(), {
      style: {}, getBoundingClientRect: () => ({ left: 80, top: 20, width: 800, height: 400 }),
    });
    const { director, tick, cues, dragon } = await scene();
    const notice = vi.spyOn(director, 'notice');
    vi.spyOn(director, 'release');
    dragonPointer(canvas as HTMLCanvasElement, director,
      { x: 10, y: -20, width: 400, height: 200 }, x => x > 300);
    const point = (type: string, clientX = 480, isPrimary = true) => {
      const e = Object.assign(new Event(type, { cancelable: true }), {
        isPrimary, clientX, clientY: 260, pointerId: 7, button: 0, pointerType: 'touch', buttons: 1,
      });
      expect((type === 'pointercancel' ? window : canvas).dispatchEvent(e)).toBe(true);
    };
    point('pointerdown', 750);
    point('pointermove');
    point('pointerdown', 480, false);
    expect(director.notice).not.toHaveBeenCalled();
    point('pointerdown');
    point('pointermove', 512);
    expect(notice.mock.calls).toEqual([[210, 100, 'down'], [226, 100, 'hover']]);
    point('pointercancel');
    point('pointermove', 554);
    expect(director.release).toHaveBeenCalledTimes(2);
    expect(director.notice).toHaveBeenCalledTimes(2);
    tick(Math.ceil(I.teaseMs * .06) + 1);
    point('pointerdown', 562);
    for (let i = 0; i < 35; i++) {
      point('pointermove', 562 - i * 2);
      tick(1);
    }
    expect(cues()).toEqual(['purr']);
    point('pointercancel');
    tick(75);
    expect(dragon.interaction.pet.purring).toBe(false);
  });
});
