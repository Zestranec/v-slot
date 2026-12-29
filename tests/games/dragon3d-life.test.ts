import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import {
  type DirectionalLight, Group, type Matrix3, type Mesh, MeshStandardMaterial, Scene, ShaderLib, type SkinnedMesh, Vector3, type WebGLRenderer,
} from 'three';
import { orbitPose } from '../../src/games/dragon3d/creature/flight';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

vi.stubGlobal('window', { location: { search: '' } });
const { config, scene3d } = await import('../../src/games/dragon3d/config');
const { DragonLife, Attention, blinkAt } = await import('../../src/games/dragon3d/creature/DragonLife');
const { Dragon } = await import('../../src/games/dragon3d/creature/Dragon');
const { DragonDirector, cellCenter } = await import('../../src/games/dragon3d/creature/DragonDirector');
const { FireBreath } = await import('../../src/games/dragon3d/creature/FireBreath');
const { lightPerch } = await import('../../src/games/dragon3d/creature/dragonLight');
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

async function loadDragon() {
  // The real quantized skin and animation tracks, with only image decoding skipped in Node.
  const fs: { readFileSync(p: string): Uint8Array } = await import('node:' + 'fs');
  const bytes = fs.readFileSync('public/games/dragon3d/dragon.glb');
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .register(() => ({ name: 'testMaterial', loadMaterial: async () => new MeshStandardMaterial() }));
  const model = await loader.parseAsync(new Uint8Array(bytes).buffer, '');
  const fire = new FireBreath();
  const dragon = new Dragon(model, fire);
  return { dragon, model, fire };
}

describe('Dragon 3D production skeleton', () => {
  it('aligns the moving reflection with the two corneas on the packed mesh', async () => {
    const { dragon, model, fire } = await loadDragon();
    const mesh = model.scene.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh;
    const skin = mesh.material as MeshStandardMaterial;
    const shader = { ...ShaderLib.standard, uniforms: {} } as Parameters<typeof skin.onBeforeCompile>[0];
    skin.onBeforeCompile(shader, {} as WebGLRenderer);
    const { uSculpt, uEyeToWorld, uFlame, uEyes } = shader.uniforms;
    const basis: Matrix3 = uEyeToWorld.value;
    const position = mesh.geometry.attributes.position;
    const p = new Vector3();
    const eyes = [-1, 1].map(side => {
      const centre = new Vector3(2.24 * side, 2.83, 2.14);
      let index = 0, distance = Infinity;
      for (let i = 0; i < position.count; i++) {
        const d = p.fromBufferAttribute(position, i).applyMatrix4(uSculpt.value).distanceTo(centre);
        if (d < distance) { index = i; distance = d; }
      }
      expect(distance).toBeLessThan(.16);
      return index;
    });
    const check = () => {
      const world = eyes.map(i => mesh.localToWorld(mesh.getVertexPosition(i, new Vector3())));
      const local = eyes.map(i => new Vector3().fromBufferAttribute(position, i).applyMatrix4(uSculpt.value));
      const predicted = local[1].sub(local[0]).applyMatrix3(basis);
      expect(predicted.distanceTo(world[1].sub(world[0]))).toBeLessThan(.05);
    };
    dragon.update(1);
    check();
    const initial = basis.clone();
    dragon.lookAt(new Vector3(40, -280, 320));
    fire.glow = .8;
    for (let i = 0; i < 40; i++) dragon.update(1);
    check();
    expect(basis.equals(initial)).toBe(false);
    expect(uFlame.value).toBeCloseTo(.8);
    expect(uEyes.value.z).toBe(0);
    expect(mesh.castShadow && mesh.receiveShadow).toBe(true);
  });

  it('lights the moving jaw before ignition, then cools after an interrupted breath', async () => {
    const { dragon, fire } = await loadDragon();
    const jet = vi.spyOn(fire, 'jet');
    const tick = () => { fire.update(1); dragon.update(1); };
    const cell = cellCenter(3, 3, 24);
    const opening = Math.floor(scene3d.dragon.jawMs * .06);
    dragon.breathe(() => cell, 1500);
    for (let i = 0; i < opening; i++) tick();
    expect(jet).not.toHaveBeenCalled();
    expect(fire.mouthLight.intensity).toBeGreaterThan(0);
    const initial = fire.mouthLight.position.clone();
    for (let i = 0; i < 10; i++) tick();
    expect(jet).toHaveBeenCalledTimes(10);
    expect(fire.mouthLight.position.distanceTo(initial)).toBeGreaterThan(.01);
    dragon.interruptIdle();
    for (let i = 0; i < 100; i++) tick();
    expect(jet).toHaveBeenCalledTimes(10);
    expect(fire.mouthLight.intensity).toBeLessThan(.001);
  });

  it('holds the frame through repeated breaths, interrupts idle fire, and leaves scripted fire alone', async () => {
    const { dragon, model, fire } = await loadDragon();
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
    dragon.play('idle', .6);
    dragon.fly(null);
    for (let i = 0; i < 70; i++) tick();
    expect(paw.getWorldPosition(new Vector3()).distanceTo(grip)).toBeLessThan(1);
  });

  it('keeps the jet on the moving mouth across a victory turn', async () => {
    const { dragon, model, fire } = await loadDragon();
    const director = new DragonDirector(dragon, fire);
    const head = model.scene.getObjectByName('head1_14')!;
    const jet = vi.spyOn(fire, 'jet').mockImplementation(from => {
      const expected = new Vector3().fromArray(scene3d.dragon.mouth).applyMatrix4(head.matrixWorld);
      expect(from.distanceTo(expected)).toBeLessThan(.001);
    });
    director.take();
    director.blow(() => new Vector3(270, -450, 0), 700, 80);
    for (let frame = 0; frame < 70; frame++) {
      director.steer(orbitPose(scene3d.victory, .6 + frame / 156));
      director.update(1);
    }
    expect(jet.mock.calls.length).toBeGreaterThan(35);
  });

  it('leads with the elbow, lets the tip follow and lifts the hips after the power stroke', async () => {
    const { dragon, model } = await loadDragon();
    const at = (name: string) => model.scene.getObjectByName(name)!.getWorldPosition(new Vector3()).y;
    dragon.play('fly', 0);
    dragon.fly([270, 180, 0, 4, 0, 0]);
    const frames = Array.from({ length: 75 }, () => {
      dragon.update(1);
      return [at('flyarm2L_26'), at('flyarm3L_25'), at('flywing003L_30'), at('rootupper_109')];
    });
    const extreme = (channel: number, fn: typeof Math.min) => {
      const values = frames.map(row => row[channel]);
      return values.indexOf(fn(...values));
    };
    const wrist = extreme(1, Math.min), tip = extreme(2, Math.min);
    expect(extreme(0, Math.min)).toBeLessThan(wrist);
    expect(tip).toBeGreaterThanOrEqual(wrist);
    expect(extreme(3, Math.max)).toBeGreaterThan(tip + 8);
    expect(frames[0][2] - frames[tip][2]).toBeGreaterThan(240);
  });

  it('keeps both finger fans attached during a fast glide without moving the route or stretching the tail', async () => {
    const { dragon, model } = await loadDragon();
    const mesh = model.scene.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh;
    const find = (name: string) => mesh.skeleton.bones.find(b => b.name.startsWith(name))!;
    const tips = ['L', 'R'].map(tag => [find('flyarm3' + tag), find('flyIKhand' + tag)]);
    const tail = Array.from({ length: 7 }, (_, i) => find('tail00' + (i + 1)));
    const lengths = tail.map(b => b.position.length());
    const a = new Vector3(), b = new Vector3();
    dragon.play('fly', 0);
    for (let i = 0; i < 120; i++) {
      dragon.fly([270, 50 + 14 * i, 0, 4, .1, .24]);
      dragon.update(1);
      expect(dragon.group.position.toArray()).toEqual([270, -50 - 14 * i, 0]);
      for (const [wrist, anchor] of tips) {
        expect(wrist.getWorldPosition(a).distanceTo(anchor.getWorldPosition(b))).toBeLessThan(1.3);
      }
      tail.forEach((joint, j) => {
        expect(joint.position.length()).toBeCloseTo(lengths[j], 3);
        expect(joint.quaternion.length()).toBeCloseTo(1, 3);
      });
    }
  });
});

describe('Dragon 3D shadow coverage', () => {
  it.each([320, 1080])('keeps a single active shadow camera for a %i px canvas', width => {
    const main = new Scene(), over = new Scene(), body = new Group();
    const renderer = { domElement: { width }, shadowMap: {} } as WebGLRenderer;
    const follow = lightPerch(main, renderer, over);
    const sun = main.children.find(o => o.castShadow) as DirectionalLight;
    const show = over.children.find(o => o.castShadow) as DirectionalLight;
    const lip = main.children.find(o => o.receiveShadow) as Mesh;
    const { x, y, z, light, grip } = scene3d.dragon;
    const { resolution, compactBelow } = light.shadow;
    expect(renderer.shadowMap.enabled).toBe(true);
    expect(sun.shadow.mapSize.x).toBe(width < compactBelow ? resolution / 2 : resolution);
    main.add(body);
    body.position.set(x, -y, z);
    follow(body);
    main.updateMatrixWorld(true);
    sun.shadow.updateMatrices(sun);
    for (const [px, py, pz] of grip.paws) {
      expect(sun.shadow.getFrustum().containsPoint(new Vector3(px, -py, pz))).toBe(true);
    }
    expect(lip.visible && sun.shadow.autoUpdate).toBe(true);
    expect(show.shadow.autoUpdate).toBe(false);
    const setSize = vi.fn();
    sun.shadow.map = { setSize } as unknown as NonNullable<typeof sun.shadow.map>;
    renderer.domElement.width = width < compactBelow ? 1080 : 320;
    follow(body);
    follow(body);
    const resized = renderer.domElement.width < compactBelow ? resolution / 2 : resolution;
    expect(sun.shadow.mapSize.x).toBe(resized);
    expect(setSize).toHaveBeenCalledTimes(1);
    expect(setSize).toHaveBeenCalledWith(resized, resized);
    over.add(body);
    body.position.set(260, -600, 800);
    follow(body);
    over.updateMatrixWorld(true);
    show.shadow.updateMatrices(show);
    expect(show.shadow.getFrustum().containsPoint(body.position)).toBe(true);
    expect(show.shadow.autoUpdate).toBe(true);
    expect(lip.visible || sun.shadow.autoUpdate).toBe(false);
    body.visible = false;
    follow(body);
    expect(show.shadow.autoUpdate || sun.shadow.autoUpdate).toBe(false);
  });
});
