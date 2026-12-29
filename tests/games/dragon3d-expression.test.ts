import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { type MeshStandardMaterial, Scene, ShaderLib, type SkinnedMesh, Vector3, type WebGLRenderer } from 'three';
import type { Stage } from '../../src/games/dragon3d/gl/Stage';

vi.stubGlobal('window', { location: { search: '' } });
const { gameEvents, getWinCategory } = await import('../../src/engine/headless');
const { config, scene3d: { dragon: D } } = await import('../../src/games/dragon3d/config');
const { DragonLife } = await import('../../src/games/dragon3d/creature/DragonLife');
const { DragonDirector, cellCenter } = await import('../../src/games/dragon3d/creature/DragonDirector');
const { VictoryFlight } = await import('../../src/games/dragon3d/creature/VictoryFlight');
const { Expression, winLevel } = await import('../../src/games/dragon3d/creature/Expression');
const { loadDragon } = await import('./dragon3d-fixture');
const E = D.expression;
afterAll(() => vi.unstubAllGlobals());
afterEach(() => vi.restoreAllMocks());

describe('Dragon 3D facial performance', () => {
  it('sweeps the inner membrane before the lids meet and staggers the two eyes', () => {
    const life = new DragonLife();
    life.wake(true);
    life.update(40, true, false, false);
    expect(life.veil).toBeGreaterThan(life.lid);
    expect(life.lid).toBeGreaterThan(life.otherLid);
    life.update(55, true, false, false);
    expect([life.lid, life.otherLid]).toEqual([1, 1]);
    life.update(70, true, false, false);
    expect(life.veil).toBeLessThan(life.lid);
    expect(life.otherLid).toBeGreaterThan(life.lid);
    life.update(118, true, false, false);
    expect([life.veil, life.lid, life.otherLid]).toEqual([0, 0, 0]);
  });

  it('holds a fixation between saccades and recovers from glare more slowly than it constricts', () => {
    const face = new Expression(), life = new DragonLife();
    const update = (ms: number, heat: number) => face.update(ms, life, true, heat, !!heat, false);
    update(65, 0);
    const first = face.offset.clone();
    update(100, 0);
    expect(first.length()).toBeGreaterThan(0);
    expect(face.offset.equals(first)).toBe(true);
    for (let i = 0; i < 10; i++) update(80, 1);
    expect(face.offset.equals(first)).toBe(false);
    expect(face.pupil).toBeLessThan(-.88);
    update(80, 0);
    expect(face.pupil).toBeLessThan(-.6);
    for (let i = 0; i < 12; i++) update(80, 0);
    expect(Math.abs(face.pupil)).toBeLessThan(.1);
  });

  it('keeps the physical jaw step independent of the frame interval', () => {
    const advance = (dt: number) => {
      const face = new Expression();
      for (let t = 0; t < 200; t += dt) face.hinge(dt, 1, true);
      const open = face.jaw;
      for (let t = 0; t < 100; t += dt) face.hinge(dt, 0, true);
      return [open, face.jaw];
    };
    const reference = advance(10);
    expect(reference[0]).toBeGreaterThan(.95);
    expect(reference[1]).toBeGreaterThan(.4);
    advance(100).forEach((value, i) => expect(value).toBeCloseTo(reference[i], 9));
  });

  it.each(E.laugh.rates)('laughs in four distinct pulses at playback rate %s, then relaxes', rate => {
    const face = new Expression(), life = new DragonLife();
    face.laugh(rate);
    const jaw: number[] = [];
    let lift = 0, dip = 0, tight = 0, nostrils = 0;
    for (let ms = 0; ms < 2800; ms += 10) {
      face.update(10, life, true, 0, false, false);
      jaw.push(face.hinge(10, 0, false));
      lift = Math.max(lift, face.heave);
      dip = Math.min(dip, face.heave);
      tight = Math.max(tight, face.squint);
      nostrils = Math.max(nostrils, Math.abs(face.left - face.right));
    }
    const peaks = jaw.flatMap((v, i) => v > .41 && v > jaw[i - 1] && v >= jaw[i + 1] ? [i] : []);
    expect(peaks).toHaveLength(4);
    peaks.forEach((frame, i) => {
      const [, attack, end] = E.laugh.beats[i];
      const at = (frame + 1) * 10 * rate;
      expect(at).toBeGreaterThan(attack);
      expect(at).toBeLessThan(end + 10);
    });
    expect(jaw[peaks[3]]).toBeLessThan(jaw[peaks[0]]);
    expect(lift).toBeGreaterThan(.68);
    expect(dip).toBeLessThan(-.3);
    expect(tight).toBeGreaterThan(.8);
    expect(nostrils).toBeGreaterThan(.02);
    expect(face.active).toBe(false);
    expect(face.jaw).toBeLessThan(.01);
    expect(Math.abs(face.pitch)).toBeLessThan(.001);
  });

  it('uses the game categories and increases jet size, duration and power at each boundary', () => {
    const levels = [1, 4, 10, 25, 50, 175].map(x => winLevel(getWinCategory(config, x * 100, 100), x));
    expect(levels).toEqual([1, 2, 3, 4, 5, 6]);
    for (const list of [E.spit.size, E.spit.durationMs, E.spit.power]) {
      expect(list).toHaveLength(levels.length);
      expect(list.slice(1).every((v, i) => v > list[i])).toBe(true);
    }
  });

  it('feeds separate gaze, lid, nostril and cheek controls to the production mesh', async () => {
    const { dragon, model } = await loadDragon();
    const mesh = model.scene.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh;
    const skin = mesh.material as MeshStandardMaterial;
    const shader = { ...ShaderLib.standard, uniforms: {} } as Parameters<typeof skin.onBeforeCompile>[0];
    skin.onBeforeCompile(shader, {} as WebGLRenderer);
    const { uEyes, uOtherEye, uFlare, uExpression } = shader.uniforms;
    dragon.expression.laugh(E.laugh.rates[0]);
    for (let i = 0; i < 15; i++) dragon.update(1);
    expect(uEyes.value.x).not.toEqual(uOtherEye.value.x);
    expect(uEyes.value.w).toBeGreaterThan(0);
    expect(uFlare.value.x).not.toBe(uFlare.value.y);
    expect(uFlare.value.z).toBeGreaterThan(.7);
    expect(uFlare.value.w).toBeGreaterThan(.5);
    expect(uExpression.value.y).toBeGreaterThan(.75);
    expect(Math.abs(uExpression.value.z)).toBeGreaterThan(.6);
    expect(shader.vertexShader).toContain('uPacked * delta');
    expect(shader.fragmentShader).toContain('uOtherEye');
  });
});

describe('Dragon 3D result events', () => {
  const start = (quick = false) => gameEvents.emit('spinStart', {
    totalBet: 100, stake: 100, buy: false, turbo: false, quick,
  });
  const loss = { grid: [], wins: [], totalWin: 0 };

  it('cancels a tease on a loss, respects a pending transform or nest and clears laughter on a new spin', async () => {
    const { dragon, fire } = await loadDragon();
    const director = new DragonDirector(dragon, fire);
    const laugh = vi.spyOn(director, 'laugh');
    const jet = vi.spyOn(fire, 'jet');
    director.onTeaseHit = vi.fn();
    start();
    gameEvents.emit('anticipationStart', { reel: 3 });
    gameEvents.emit('reelsStopped', { result: loss });
    for (let i = 0; i < 50; i++) director.update(1);
    expect(laugh).toHaveBeenCalledOnce();
    expect(dragon.expression.active).toBe(true);
    expect(director.onTeaseHit).not.toHaveBeenCalled();
    expect(jet).not.toHaveBeenCalled();
    start();
    expect(dragon.expression.active).toBe(false);
    gameEvents.emit('reelsStopped', { result: { ...loss, transform: { cells: [], grid: [], symbol: 'wild' } } });
    expect(laugh).toHaveBeenCalledOnce();
    gameEvents.emit('transform', { symbol: 'wild', cells: [] });
    expect(laugh).toHaveBeenCalledTimes(2);
    start();
    gameEvents.emit('reelsStopped', { result: { ...loss, feature: {
      kind: 'respins', trigger: [], initialSticky: [], initialRespins: 1, steps: [], collect: 10, fullBonus: 0, totalWin: 10,
    } } });
    expect(laugh).toHaveBeenCalledTimes(2);
    expect(dragon.expression.active).toBe(false);
  });

  it('fixates the highest paying line, preheats, spits once and yields to the next spin', async () => {
    const { dragon, fire } = await loadDragon();
    const director = new DragonDirector(dragon, fire);
    const line = { symbol: 'A', count: 3, paylineIndex: 0 };
    const jet = vi.spyOn(fire, 'jet');
    const tick = () => { fire.update(1); director.update(1); };
    start();
    gameEvents.emit('reelsStopped', { result: { grid: [], totalWin: 20, wins: [
      { ...line, positions: [[0, 2], [1, 2], [2, 2]], multiplier: 5 },
      { ...line, paylineIndex: 1, positions: [[0, 1], [1, 1], [2, 1]], multiplier: 15 },
    ] } });
    expect(dragon.expression.active || dragon.breathing).toBe(false);
    gameEvents.emit('win', { amount: 100, totalBet: 100, category: null });
    for (let i = 0; i < 10; i++) tick();
    expect(dragon.expression.target(new Vector3(), true)).toEqual(cellCenter(1, 1, 90));
    expect(fire.mouthLight.intensity).toBeGreaterThan(0);
    expect(jet).not.toHaveBeenCalled();
    for (let i = 0; i < 10; i++) tick();
    expect(jet).toHaveBeenCalled();
    expect(jet.mock.calls[0][2]).toEqual(E.spit.power[0]);
    const calls = jet.mock.calls.length;
    start();
    for (let i = 0; i < 20; i++) tick();
    expect(jet.mock.calls).toHaveLength(calls);
    expect(dragon.spitting || dragon.expression.active).toBe(false);
  });

  it('accents each tier without restarting the reaction and lands with a single quiet gesture', async () => {
    const { dragon, fire } = await loadDragon();
    const director = new DragonDirector(dragon, fire);
    const flight = new VictoryFlight(director, fire, { main: new Scene(), over: new Scene() } as Stage);
    const gestures = vi.spyOn(dragon.expression, 'win');
    const accent = vi.spyOn(dragon.expression, 'tier');
    const spit = vi.spyOn(dragon, 'spit');
    const advance = async (ms: number, on: boolean) => {
      for (let t = 0; t < ms; t += 50) {
        fire.update(3);
        flight.update(3, on);
        director.update(3);
        await Promise.resolve();
      }
    };
    start();
    gameEvents.emit('reelsStopped', { result: { grid: [], wins: [], totalWin: 500 } });
    gameEvents.emit('win', { amount: 2500, totalBet: 100, category: 'huge' });
    await advance(600, false);
    gameEvents.emit('winTier', { category: 'big' });
    await advance(2200, true);
    gameEvents.emit('winTier', { category: 'huge' });
    await advance(1200, true);
    expect(accent.mock.calls).toEqual([[3], [4]]);
    expect(gestures).toHaveBeenCalledOnce();
    await advance(2800, false);
    expect(dragon.flying).toBe(false);
    expect(gestures).toHaveBeenCalledTimes(2);
    expect(gestures).toHaveBeenLastCalledWith(4, expect.any(Vector3), true);
    expect(spit).toHaveBeenCalledOnce();
  });

  it('gets the quick BIG+ burst out before the victory flight, even at 10 fps', async () => {
    const { dragon, fire } = await loadDragon();
    const director = new DragonDirector(dragon, fire);
    const victory = new VictoryFlight(director, fire, { main: new Scene(), over: new Scene() } as Stage);
    const jet = vi.spyOn(fire, 'jet');
    start(true);
    gameEvents.emit('reelsStopped', { result: { grid: [], wins: [], totalWin: 3500 } });
    gameEvents.emit('win', { amount: 17500, totalBet: 100, category: 'max' });
    for (let i = 0; i < 9; i++) {
      fire.update(6);
      victory.update(6, true);
      director.update(6);
      if (i === 1) {
        expect(dragon.flying).toBe(false);
        expect(jet).toHaveBeenCalled();
      }
    }
    expect(jet.mock.calls[0][2]).toEqual(E.spit.power[5]);
    expect(dragon.flying).toBe(true);
    expect(dragon.spitting).toBe(false);
  });
});

it('unlocks audio on input, discards stale decodes and fades the only live cue on mute', async () => {
  const { soundSettings } = await import('../../src/engine/headless');
  const { DragonVoice } = await import('../../src/games/dragon3d/creature/DragonVoice');
  const start = vi.fn(), stop = vi.fn(), fade = vi.fn(), unlock = vi.fn();
  const playbackRate = { value: 0 };
  const attack = vi.fn(), sources: { loop: boolean }[] = [];
  class Context {
    currentTime = 0;
    state = 'running';
    constructor() { unlock(); }
    async decodeAudioData() { return { duration: 1.5 }; }
    createGain() {
      return { context: this, gain: { setTargetAtTime: fade, setValueAtTime: vi.fn(), linearRampToValueAtTime: attack }, connect: vi.fn() };
    }
    createBufferSource() {
      const source = { start, stop, playbackRate, loop: false, connect: (node: unknown) => node };
      sources.push(source);
      return source;
    }
  }
  const input = Object.assign(new EventTarget(), { AudioContext: Context });
  const doc = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('AudioContext', Context);
  vi.stubGlobal('window', input);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('fetch', vi.fn(async () => ({ arrayBuffer: async () => new ArrayBuffer(16) })));
  const voice = new DragonVoice();
  await voice.play('laugh', 1);
  expect(unlock).not.toHaveBeenCalled();
  input.dispatchEvent(new Event('pointerdown'));
  input.dispatchEvent(new Event('pointerup'));
  expect(unlock).toHaveBeenCalledOnce();
  const stale = voice.play('laugh', .8);
  voice.stop();
  await stale;
  expect(start).not.toHaveBeenCalled();
  await voice.play('spit', 1.26);
  expect(playbackRate.value).toBe(1.26);
  expect(start).toHaveBeenCalledOnce();
  soundSettings.muted = true;
  expect(fade).toHaveBeenCalledOnce();
  expect(stop).toHaveBeenCalledOnce();
  await voice.play('laugh', .8);
  expect(start).toHaveBeenCalledOnce();
  soundSettings.muted = false;
  await voice.play('laugh', .9);
  expect(start).toHaveBeenCalledTimes(2);
  doc.hidden = true;
  doc.dispatchEvent(new Event('visibilitychange'));
  expect(stop).toHaveBeenCalledTimes(2);
  doc.hidden = false;
  await voice.play('purr', 1);
  expect(sources.map(s => s.loop)).toEqual([false, false, true]);
  expect(start).toHaveBeenLastCalledWith(0);
  expect(attack).toHaveBeenCalledWith(E.purr.gain, E.purr.fadeInMs / 1000);
  voice.stop(E.purr.fadeOutMs);
  expect(stop).toHaveBeenLastCalledWith(E.purr.fadeOutMs / 1000);
});
