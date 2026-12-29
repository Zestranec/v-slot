import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { Scene, Vector3 } from 'three';
import type { Stage } from '../../src/games/dragon3d/gl/Stage';
import type { DragonVoice } from '../../src/games/dragon3d/creature/DragonVoice';

vi.stubGlobal('window', { location: { search: '' } });
const { gameEvents } = await import('../../src/engine/headless');
const { config, scene3d } = await import('../../src/games/dragon3d/config');
const { ResultStreak, lossStage } = await import('../../src/games/dragon3d/creature/Reactions');
const { DragonLife } = await import('../../src/games/dragon3d/creature/DragonLife');
const { Expression } = await import('../../src/games/dragon3d/creature/Expression');
const { DragonDirector } = await import('../../src/games/dragon3d/creature/DragonDirector');
const { VictoryFlight } = await import('../../src/games/dragon3d/creature/VictoryFlight');
const { Inferno, ignitionMs } = await import('../../src/games/dragon3d/creature/Inferno');
const { loadDragon } = await import('./dragon3d-fixture');
const E = scene3d.dragon.expression, I = scene3d.victory.inferno;
afterAll(() => vi.unstubAllGlobals());
afterEach(() => vi.restoreAllMocks());

const spin = (quick = false) => gameEvents.emit('spinStart', {
  totalBet: 100, stake: 100, buy: false, turbo: false, quick,
});
const stopped = (totalWin: number) => gameEvents.emit('reelsStopped', { result: { totalWin, grid: [], wins: [] } });
const award = (category: string | null = null) =>
  gameEvents.emit('win', { totalBet: 100, amount: category ? 1000 : 100, category });

async function scene() {
  const { dragon, fire } = await loadDragon();
  const voice = { play: vi.fn(), stop: vi.fn() };
  const director = new DragonDirector(dragon, fire, voice as unknown as DragonVoice);
  const main = new Scene(), over = new Scene();
  main.add(dragon.group, fire.mesh);
  const flight = new VictoryFlight(director, fire, { main, over } as Stage);
  const tick = async (ms: number, on = false) => {
    const dt = ms * .06;
    fire.update(dt);
    flight.update(dt, on);
    director.update(dt);
    await Promise.resolve();
  };
  return { dragon, fire, voice, director, flight, main, over, tick };
}

describe('Dragon 3D settled results', () => {
  it('counts only the first settlement per accepted spin, even across a skipped round', () => {
    const r = new ResultStreak();
    expect(r.settle(true)).toBe(0);
    const settle = (win: boolean) => {
      r.begin();
      const n = r.settle(win);
      expect(r.settle(!win)).toBe(0);
      return n;
    };
    expect([false, false, false, true, true, false].map(settle)).toEqual([1, 2, 3, 1, 2, 1]);
    r.begin();
    expect(settle(false)).toBe(2);
    expect([1, 2, 3, 4, 5, 6, 20].map(lossStage)).toEqual([0, 1, 2, 2, 3, 3, 3]);
  });

  it('gives a smirk, a two-beat chuckle, a laugh and a six-beat cackle distinct jaw shapes', () => {
    const peaks: number[] = [];
    const movement: number[] = [];
    for (const stage of [0, 1, 2, 3]) {
      const face = new Expression(), life = new DragonLife();
      face.laugh(.87, stage);
      const jaw: number[] = [];
      let lift = 0, curl = 0;
      for (let t = 0; t < 3400; t += 10) {
        face.update(10, life, true, 0, false, false);
        jaw.push(face.hinge(10, 0, false));
        lift = Math.max(lift, face.heave);
        curl = Math.max(curl, Math.abs(face.sneer));
      }
      expect(face.active).toBe(false);
      expect(jaw.every(v => Number.isFinite(v) && v >= 0 && v <= 1)).toBe(true);
      expect(curl).toBeGreaterThan(.8);
      peaks.push(jaw.filter((v, i) => v > .29 && v > jaw[i - 1] && v >= jaw[i + 1]).length);
      movement.push(lift);
      expect(face.jaw).toBeLessThan(.001);
    }
    expect(peaks).toEqual([0, 2, 4, 6]);
    expect(movement[0]).toBe(0);
    expect(movement.slice(1).every((v, i) => v > movement[i])).toBe(true);
  });

  it('escalates voice and expression once per loss and resets after a single winning bonus', async () => {
    const { director, voice, dragon } = await scene();
    const laugh = vi.spyOn(dragon.expression, 'laugh');
    const win = vi.spyOn(director, 'celebrate');
    for (let i = 0; i < 5; i++) {
      spin();
      stopped(0);
      stopped(0); // repeated notification
      if (i === 0) expect(voice.play).not.toHaveBeenCalled();
    }
    expect(laugh.mock.calls.map(args => args[1])).toEqual([0, 1, 2, 2, 3]);
    expect(voice.play.mock.calls.map(args => args[0])).toEqual(['laugh', 'laugh', 'laugh', 'cackle']);
    expect(voice.play.mock.calls[0][3]).toBe(E.streak.snortClipMs);
    spin();
    const feature = {
      kind: 'respins' as const, trigger: [], initialSticky: [], initialRespins: 2,
      steps: [], collect: 10, fullBonus: 0, totalWin: 10,
    };
    gameEvents.emit('reelsStopped', { result: { totalWin: 0, grid: [], wins: [], feature } });
    gameEvents.emit('featureStart', { feature });
    gameEvents.emit('featureStep', { index: 0, newSticky: 0, respinsLeft: 1 });
    gameEvents.emit('featureEnd', { totalWin: 1000 });
    award('big');
    gameEvents.emit('winTier', { category: 'big' });
    award('big');
    expect(win).toHaveBeenCalledOnce();
    expect(win).toHaveBeenCalledWith(3, 1);
    spin();
    stopped(0);
    expect(laugh).toHaveBeenCalledTimes(6);
    expect(laugh.mock.calls[5][1]).toBe(0);
  });

  it.each([10, 60])('strengthens a second win and splits a third into two jets at %i fps', async fps => {
    const { dragon, fire, tick } = await scene();
    const spit = vi.spyOn(dragon, 'spit');
    const jet = vi.spyOn(fire, 'jet');
    const episodes: number[] = [];
    for (let round = 0; round < 3; round++) {
      spin();
      stopped(20);
      award();
      let bursts = 0, active = false;
      for (let i = 0; i < fps * 2; i++) {
        const before = jet.mock.calls.length;
        await tick(1000 / fps);
        const burning = jet.mock.calls.length > before;
        if (!active && burning) bursts++;
        active = burning;
      }
      episodes.push(bursts);
    }
    expect(episodes).toEqual([1, 1, 2]);
    expect(spit.mock.calls.map(a => a[0])).toEqual([1, 2, 3, 4]);
    expect(spit.mock.calls[3][2]).toBe(true);
    spin();
    stopped(0);
    spin();
    stopped(20);
    award();
    expect(spit.mock.calls[4][0]).toBe(1);
  });

  it('cancels the queued echo when the player starts again', async () => {
    const { dragon, director, tick } = await scene();
    const spit = vi.spyOn(dragon, 'spit');
    director.celebrate(1, 3);
    await tick(80);
    spin();
    for (let i = 0; i < 20; i++) await tick(100);
    expect(spit).toHaveBeenCalledOnce();
    expect(dragon.breathing).toBe(false);
  });
});

describe('Dragon 3D fire pass', () => {
  it.each([10, 60])('roars, sweeps all twenty cells once and rejoins the orbit at %i fps', async fps => {
    const { director, dragon, voice, fire, main, over, flight, tick } = await scene();
    const hits: Vector3[] = [];
    vi.spyOn(fire, 'burst').mockImplementation(p => { hits.push(p.clone()); });
    const pass = vi.spyOn(director, 'blow');
    const grid = new Set<string>();
    const round = 1000 / fps;
    spin();
    stopped(200);
    award('big');
    let maxRoar = 0, airborne = false;
    for (let i = 0; i < fps * 8; i++) {
      const t = i * round;
      if (i === Math.round(fps * .6)) gameEvents.emit('winTier', { category: 'big' });
      await tick(round, t > 600 && t < 3500);
      if (t < 1100) maxRoar = Math.max(maxRoar, dragon.expression.bellow);
      if (t < 1500) expect(hits.length).toBe(0);
      if (dragon.group.parent === over) airborne = true;
    }
    expect(voice.play.mock.calls.map(a => a[0])).toEqual(['spit', 'roar']);
    expect(maxRoar).toBeGreaterThan(.75);
    expect(airborne).toBe(true);
    expect(pass).toHaveBeenCalledWith(expect.any(Function), I.sweepMs, I.width, I.life);
    expect(hits).toHaveLength(config.grid.cols * config.grid.rows);
    for (const p of hits) {
      const col = Math.floor((p.x - config.reelOffsetX) / config.reelWidth);
      const row = Math.floor((-p.y - config.reelOffsetY!) / config.cellHeight);
      expect(col >= 0 && col < config.grid.cols && row >= 0 && row < config.grid.rows).toBe(true);
      grid.add(col + '/' + row);
    }
    expect(grid.size).toBe(20);
    expect(hits[0].x).toBeLessThan(hits[19].x);
    expect(hits[0].y).toBeLessThan(hits[19].y);
    expect(dragon.group.parent === main && fire.mesh.parent === main).toBe(true);
    expect(flight.active || dragon.flying || dragon.breathing).toBe(false);
  });

  it('lets the fire reach the rail first and keeps the mesh behind the far wing and text', async () => {
    const { fire } = await loadDragon();
    const fx = new Inferno();
    const first = scene3d.dragon.jawMs + I.life * scene3d.fire.reach * 1000;
    expect(ignitionMs(0, 0)).toEqual(first);
    expect(ignitionMs(1, 1)).toEqual(first + I.sweepMs + I.spreadMs);
    fx.start();
    fx.update(100, fire);
    expect(fx.mesh.visible).toBe(false);
    fx.update(600, fire);
    expect(fx.mesh.visible).toBe(true);
    expect(fx.mesh.position.z).toBeLessThan(-scene3d.victory.rz);
    expect(fx.mesh.renderOrder).toBeLessThan(17);
    fx.stop();
    expect(fx.mesh.visible).toBe(false);
  });

  it('drops the fire and any remaining impacts when a quick spin interrupts the pass', async () => {
    const { dragon, flight, fire, tick, main } = await scene();
    const bursts = vi.spyOn(fire, 'burst');
    spin(true);
    stopped(200);
    award('big');
    for (let i = 0; i < 30 && !bursts.mock.calls.length; i++) await tick(100);
    expect(flight.active).toBe(true);
    const before = bursts.mock.calls.length;
    expect(before).toBeGreaterThan(0);
    expect(before).toBeLessThan(20);
    spin(true);
    for (let i = 0; i < 12; i++) await tick(100);
    expect(flight.active || dragon.breathing || dragon.flying).toBe(false);
    expect(dragon.group.parent === main).toBe(true);
    expect(bursts).toHaveBeenCalledTimes(before);
  });
});
