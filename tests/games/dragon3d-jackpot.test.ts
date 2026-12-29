import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { Group, InstancedMesh, Mesh, PerspectiveCamera, Scene, Texture, Vector3 } from 'three';
import type { Stage } from '../../src/games/dragon3d/gl/Stage';
import type { DragonVoice } from '../../src/games/dragon3d/creature/DragonVoice';

vi.stubGlobal('window', { location: { search: '' } });
// The text canvas and painted coin are the only browser assets in this shot.
vi.mock('../../src/games/dragon3d/ui/JackpotTitle', () => ({
  JackpotTitle: class extends Group { alpha = 0; },
}));
const { gameEvents, getWinCategory, planWinTicks } = await import('../../src/engine/headless');
const { config, scene3d } = await import('../../src/games/dragon3d/config');
const { DragonDirector } = await import('../../src/games/dragon3d/creature/DragonDirector');
const { VictoryFlight } = await import('../../src/games/dragon3d/creature/VictoryFlight');
const { jackpotFrame } = await import('../../src/games/dragon3d/creature/Jackpot');
const { frameCamera } = await import('../../src/games/dragon3d/creature/JackpotScreen');
const { ORDER } = await import('../../src/games/dragon3d/ui/order');
const { loadDragon } = await import('./dragon3d-fixture');
const art = await import('../../src/games/dragon3d/assets');
const J = scene3d.victory.jackpot;
const D = scene3d.cameraDistance;
const { width: W, height: H } = config.canvas;
const max = config.celebration.max * 100;
const arrival = J.exhaleMs + J.travelMs;
const unsubscribe: (() => void)[] = [];

afterAll(() => vi.unstubAllGlobals());
afterEach(() => {
  for (const off of unsubscribe.splice(0)) off();
  vi.restoreAllMocks();
});

const spin = (quick = false) => gameEvents.emit('spinStart', {
  totalBet: 100, stake: 100, buy: false, turbo: false, quick,
});
const tier = (category: string) => gameEvents.emit('winTier', { category });
function result(amount = max, quick = false) {
  spin(quick);
  gameEvents.emit('reelsStopped', { result: { totalWin: amount, grid: [], wins: [] } });
  gameEvents.emit('win', { totalBet: 100, amount, category: getWinCategory(config, amount, 100) });
}

function cameras() {
  const camera = new PerspectiveCamera(360 / Math.PI * Math.atan(H / 2 / D), W / H, 100, D * 2.5);
  camera.position.set(W / 2, -H / 2, D);
  camera.updateMatrixWorld();
  const worldCamera = new PerspectiveCamera(60, W / H, 1, 900);
  return { camera, worldCamera };
}

async function scene(fps: number) {
  const { dragon, fire } = await loadDragon();
  const voice = { play: vi.fn(), stop: vi.fn() };
  const main = new Scene(), over = new Scene(), dim = new Scene();
  const projection = cameras();
  const stage = { main, dim, over, ...projection, renderer: { compile: vi.fn() } } as unknown as Stage;
  vi.spyOn(art, 'uiTexture').mockReturnValue(new Texture());
  const subscribe = vi.spyOn(gameEvents, 'on');
  const director = new DragonDirector(dragon, fire, voice as unknown as DragonVoice);
  const flight = new VictoryFlight(director, fire, stage);
  unsubscribe.push(...subscribe.mock.results.map(r => r.value));
  flight.warmUp();
  const { jackpot } = flight;
  const coins = over.children.find(c => c instanceof InstancedMesh && c.renderOrder === ORDER.coins + 1) as InstancedMesh;
  const burn = over.children.find(c => c.renderOrder > ORDER.words) as Mesh;
  const tick = async (ms: number, on = false) => {
    const dt = ms * .06;
    fire.update(dt);
    flight.update(dt, on);
    director.update(dt);
    await Promise.resolve();
  };
  const run = async (ms: number, on = false) => {
    const n = Math.ceil(fps * ms / 1000);
    for (let i = 0; i < n; i++) await tick(ms / n, on);
  };
  return { dragon, fire, voice, flight, jackpot, stage, coins, burn, run };
}

describe('Dragon 3D MAX close-up', () => {
  it.each([10, 60])('turns the live orbit into one head-on attack on the MAX beat at %i fps', async fps => {
    const { dragon, fire, voice, flight, jackpot, stage, coins, burn, run } = await scene(fps);
    const plan = planWinTicks(max, 100, config.celebration, config.winBox);
    result();
    for (const step of plan) {
      if (step.tier === 'max') break;
      if (step.tier) tier(step.tier);
      await run(step.ms, !!step.tier);
      expect(jackpot.active).toBe(false);
    }
    const jet = vi.spyOn(fire, 'jet');
    tier('max');
    await run(820, true);
    expect(jackpot.flying && jackpot.hiding).toBe(true);
    expect(dragon.group.parent).toBe(stage.over);
    expect(dragon.expression.bellow).toBeGreaterThan(.78);
    const far = dragon.mouth().z;
    expect(far).toBeLessThan(D * .4);
    expect(burn.visible).toBe(false);
    tier('max'); // duplicate notification during the rush
    await run(820, true);
    const near = dragon.mouth().clone();
    expect(near.z).toBeGreaterThan(D * .59);
    expect(near.z).toBeLessThan(D - J.targetGap);
    expect(near.project(stage.camera).length()).toBeLessThan(1.05);
    expect(Math.abs(near.x)).toBeLessThan(.18);
    expect(Math.abs(near.y)).toBeLessThan(.23);
    expect(dragon.expression.jaw).toBeGreaterThan(.85);
    expect(burn.visible).toBe(true);
    expect(jet).toHaveBeenCalled();
    const target = jet.mock.calls[0][1] as Vector3;
    expect(target.z).toBeGreaterThan(D - 2 * J.targetGap);
    expect(stage.camera.view?.enabled).toBe(true);
    await run(450, true);
    expect(jackpot.coveringLens).toBe(true);
    expect(jackpot.hiding).toBe(false);
    await run(1050, true);
    expect(burn.visible).toBe(false);
    expect(coins.visible && coins.count > 15).toBe(true);
    expect(coins.renderOrder).toBeLessThan(ORDER.title);
    expect(stage.camera.view?.enabled).toBe(false);
    expect(stage.worldCamera.view?.enabled).toBe(false);
    await run(2300);
    expect(flight.active || dragon.flying || coins.visible || burn.visible).toBe(false);
    expect(dragon.group.parent).toBe(stage.main);
    expect(dragon.cameraAim).toBe(0);
    expect(voice.play.mock.calls.map(c => c[0])).toEqual(['spit', 'roar', 'jackpot']);
  });

  it('keeps the EPIC flight below the MAX threshold', async () => {
    const { flight, voice, run } = await scene(20);
    result(max - 1);
    tier('big');
    await run(2100, true);
    tier('epic');
    await run(7300, true);
    await run(3200);
    expect(voice.play.mock.calls.map(c => c[0])).toEqual(['spit', 'roar']);
    expect(flight.active).toBe(false);
  });

  it.each([false, true])('handles a static MAX banner with no tier events (quick at spin start = %s)', async quick => {
    const { flight, jackpot, voice, run } = await scene(30);
    result(max, quick);
    await run(2450);
    expect(jackpot.flying).toBe(true);
    await run(5600);
    expect(flight.active).toBe(false);
    expect(voice.play.mock.calls.filter(c => c[0] === 'jackpot')).toHaveLength(1);
  });

  it.each([1600, 3180])('clears the camera, near particles and coins if interrupted at %i ms', async ms => {
    const { flight, stage, fire, dragon, voice, coins, burn, run } = await scene(60);
    result();
    tier('max'); // jumped straight to the last tier
    await run(1600, true);
    await run(ms, true);
    expect(flight.jackpot.active && (burn.visible || coins.visible)).toBe(true);
    const before = voice.stop.mock.calls.length;
    spin();
    expect(voice.stop.mock.calls.length).toBeGreaterThan(before);
    expect(burn.visible || coins.visible || flight.jackpot.active).toBe(false);
    expect(stage.camera.view?.enabled || stage.worldCamera.view?.enabled).toBe(false);
    expect(fire.mesh.children.filter(c => c instanceof Mesh && c.visible)).toHaveLength(0);
    await run(1350);
    expect(dragon.cameraAim).toBe(0);
    expect(dragon.flying || dragon.breathing || flight.active).toBe(false);
    expect(dragon.group.parent).toBe(stage.main);
  });
});

describe('Dragon 3D lens timing', () => {
  it('covers the cut and clears before the final count leaves the reels', () => {
    const cut = jackpotFrame(arrival + J.spreadMs + J.coverMs / 2);
    expect([cut.impact, cut.reveal]).toEqual([1, 0]);
    expect(jackpotFrame(config.winBox.stageMs + config.winBox.holdMs - 750).reveal).toBe(1);
    expect(jackpotFrame(J.durationMs).out).toBe(1);
  });
  it('restores both projections exactly and honours reduced motion on every frame', () => {
    const stage = cameras() as Stage;
    const home = [stage.camera, stage.worldCamera].map(c => c.projectionMatrix.clone());
    let peak = 0;
    for (let t = 0; t < J.durationMs; t += 13) {
      const shot = jackpotFrame(t);
      peak = Math.max(peak, Math.hypot(shot.x, shot.y));
      frameCamera(stage, shot);
      const calm = jackpotFrame(t, true);
      expect(Math.hypot(calm.x, calm.y)).toBe(0);
      expect(calm.zoom).toBe(1);
      frameCamera(stage, calm);
      expect(stage.camera.projectionMatrix.equals(home[0])).toBe(true);
      expect(stage.worldCamera.projectionMatrix.equals(home[1])).toBe(true);
    }
    expect(peak).toBeGreaterThan(J.rumblePx);
    expect(peak).toBeLessThan(J.cameraKickPx * 1.5);
  });
});
