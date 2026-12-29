import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { MeshStandardMaterial, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

vi.stubGlobal('window', { location: { search: '' } });
const { config, scene3d } = await import('../../src/games/dragon3d/config');
const { DragonLife, Attention, blinkAt } = await import('../../src/games/dragon3d/creature/DragonLife');
const { Dragon } = await import('../../src/games/dragon3d/creature/Dragon');
const { DragonDirector, cellCenter } = await import('../../src/games/dragon3d/creature/DragonDirector');
const { FireBreath } = await import('../../src/games/dragon3d/creature/FireBreath');
const L = scene3d.dragon.life;

afterAll(() => vi.unstubAllGlobals());
afterEach(() => vi.restoreAllMocks());

describe('Dragon 3D attention and breathing', () => {
  it('closes, holds briefly and reopens without overshooting', () => {
    const [shut, hold, open] = L.blinkMs;
    expect(blinkAt(-1)).toBe(0);
    expect(blinkAt(shut)).toBe(1);
    expect(blinkAt(shut + hold)).toBe(1);
    expect(blinkAt(shut + hold + open / 2)).toBeCloseTo(0.5);
    expect(blinkAt(shut + hold + open)).toBe(0);
  });

  it.each([60, 30, 10])('eyes lead, neck eases in, fire still reaches the precise cell at %i fps', fps => {
    const look = new Attention(new Vector3(30, -220, 500));
    const cell = cellCenter(3, 4, 40);
    look.update(1000 / fps, cell, false, 0);
    expect(look.eyes.x).toBeGreaterThan(look.head.x);
    for (let i = 0; i < fps * 2; i++) look.update(1000 / fps, cell, false, 0);
    expect(look.eyes.distanceTo(cell)).toBeLessThan(0.01);
    expect(look.head.z).toBeGreaterThan(cell.z);
    for (let i = 0; i < fps; i++) look.update(1000 / fps, cell, true, 1);
    expect(look.head.distanceTo(cell)).toBeLessThan(0.03);
  });

  it('lets the chest lead the wing and the breath, then relaxes in flight', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const life = new DragonLife();
    const period = L.breathMs[0];
    for (let t = 0; t < period * L.inhale; t += 10) life.update(10, true, false, false);
    expect(life.inhale).toBeGreaterThan(0.99);
    expect(life.exhale).toBeLessThan(0.01);
    expect(life.tip).toBeLessThan(0);
    for (let t = 0; t < period * 0.18; t += 10) life.update(10, true, false, false);
    expect(life.exhale).toBeGreaterThan(0.95);
    for (let t = 0; t < 1200; t += 20) life.update(20, false, false, true);
    for (const v of [life.lift, life.shift, life.lean, life.squeeze, life.wing, life.jawRelax]) {
      expect(Math.abs(v)).toBeLessThan(0.005);
    }
  });

  it('settles when left alone, wakes on touch and keeps the response bounded on repeated taps', () => {
    const life = new DragonLife();
    for (let t = 0; t < L.settleAfterMs + L.settleMs / 2; t += 50) life.update(50, true, false, false);
    expect(life.resting).toBe(true);
    expect(life.lid).toBeGreaterThan(0.8);
    life.wake(true);
    life.update(95, true, false, false);
    expect(life.resting).toBe(false);
    expect(life.lid).toBe(1);
    expect(life.flinch).toBeGreaterThan(0.98);
    expect(life.lean).toBeLessThan(0);
    for (let i = 0; i < 12; i++) { life.wake(true); life.update(20, true, false, false); }
    expect(life.flinch).toBeLessThan(0.1);
    expect(life.lid).toBeLessThan(0.1);
    expect(life.lean).toBeGreaterThan(0);
  });
});

describe('Dragon 3D production skeleton', () => {
  it('holds the frame through repeated breaths, interrupts idle fire, and leaves scripted fire alone', async () => {
    // The real quantized skin and animation tracks, with only image decoding skipped in Node.
    const fs: { readFileSync(p: string): Uint8Array } = await import('node:' + 'fs');
    const bytes = fs.readFileSync('public/games/dragon3d/dragon.glb');
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
      .register(() => ({ name: 'testMaterial', loadMaterial: async () => new MeshStandardMaterial() }));
    const model = await loader.parseAsync(new Uint8Array(bytes).buffer, '');
    const fire = new FireBreath();
    const dragon = new Dragon(model, fire);
    const director = new DragonDirector(dragon, fire);
    const head = model.scene.getObjectByName('head1_14')!;
    const paw = model.scene.getObjectByName('arm3R_50')!;
    const tick = () => { fire.update(2); director.update(2); };
    tick();
    const grip = paw.getWorldPosition(new Vector3());
    for (let i = 0; i < Math.ceil(scene3d.idle.firstMs * 0.03); i++) tick();
    expect(dragon.breathing).toBe(true);
    director.notice(240, 100);
    expect(dragon.breathing).toBe(false);
    const hit = vi.fn();
    const cell = cellCenter(2, 1, 24);
    dragon.breathe(() => cell, 900, 1, {}, hit);
    director.notice(35, 290);
    expect(dragon.breathing).toBe(true);
    for (let i = 0; i < 90; i++) tick();
    expect(hit).toHaveBeenCalledTimes(1);
    expect(dragon.breathing).toBe(false);
    dragon.lookAt(cellCenter(1, 4, 40));
    let lowest = 0;
    for (let i = 0; i < 240; i++) {
      dragon.update(2, true);
      const nose = head.localToWorld(new Vector3(0, 12.7, 1.12));
      const cy = config.canvas.height / 2;
      const d = scene3d.cameraDistance;
      lowest = Math.max(lowest, cy - (nose.y + cy) * d / (d - nose.z));
    }
    expect(lowest).toBeLessThan(config.reelOffsetY!);
    expect(paw.getWorldPosition(new Vector3()).distanceTo(grip)).toBeLessThan(1);
    expect(head.scale.x).toBeCloseTo(L.headSize, 3);
    dragon.play('fly');
    dragon.fly([200, 190, 25, 6, 0, 0]);
    for (let i = 0; i < 60; i++) tick();
    expect(dragon.mist.mesh.visible).toBe(false);
    expect(paw.getWorldPosition(new Vector3()).distanceTo(grip)).toBeGreaterThan(50);
  });
});
