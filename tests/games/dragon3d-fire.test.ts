import { afterAll, describe, expect, it, vi } from 'vitest';
import { type Mesh, PerspectiveCamera, Vector2, Vector3, type WebGLRenderer } from 'three';

vi.stubGlobal('window', { location: { search: '' } });
const { config, scene3d } = await import('../../src/games/dragon3d/config');
const { FlameJet } = await import('../../src/games/dragon3d/creature/FlameJet');
const { FireBreath } = await import('../../src/games/dragon3d/creature/FireBreath');
const { HeatRefraction } = await import('../../src/games/dragon3d/creature/HeatRefraction');
afterAll(() => vi.unstubAllGlobals());

const f = scene3d.fire;
const flight = f.life * f.reach;
const mouth = new Vector3(270, -115, 370);
const cell = new Vector3(435, -680, 40);

describe('Dragon fire in flight', () => {
  it.each([10, 30, 60])('keeps emitted flame on course when the head turns at %i fps', fps => {
    const jet = new FlameJet();
    const strip = jet.mesh.geometry.getAttribute('position');
    const centre = (section: number) => new Vector3().fromBufferAttribute(strip, section * 2)
      .lerp(new Vector3().fromBufferAttribute(strip, section * 2 + 1), .5);
    const target = cell.clone();
    const from = mouth.clone();
    const step = 1 / fps;
    // Run past the end of the history buffer, then reuse the same input vectors.
    for (let i = 1; i <= 105; i++) jet.emit(i * step, step, from, target, f, 1);
    const front = centre(f.jet.sections);
    target.x = 35;
    from.x -= 50;
    const stop = 106 * step;
    jet.emit(stop, step, from, target, f, 1);
    expect(centre(0).distanceTo(from)).toBeLessThan(.001);
    expect(centre(f.jet.sections).distanceTo(front)).toBeLessThan(.001);
    const end = stop + flight * (1 + f.jet.afterglow);
    jet.update(end + f.jet.hazeSeconds / 2);
    expect(jet.mesh.visible).toBe(true);
    const [tail, tip] = jet.mesh.material.uniforms.uBounds.value;
    expect(tail).toBeGreaterThan(tip); // only the heat haze remains
    jet.update(end + f.jet.hazeSeconds + .01);
    expect(jet.mesh.visible).toBe(false);
    jet.emit(end + 1, step, from, target, f, 1);
    expect(centre(f.jet.sections).x).toBeLessThan(from.x);
  });

  it('reaches the target plane at the same time as the game hit', () => {
    const jet = new FlameJet();
    jet.emit(.01, .01, mouth, cell, f, 1);
    jet.emit(flight, flight - .01, mouth, cell, f, 1);
    const strip = jet.mesh.geometry.getAttribute('position');
    expect(strip.getZ(strip.count - 1)).toBeCloseTo(cell.z);
    expect((strip.getX(strip.count - 1) + strip.getX(strip.count - 2)) / 2).toBeCloseTo(cell.x);
  });

  it('spreads births through a slow frame, leaves smoke and shuts down unused draws', () => {
    const fire = new FireBreath();
    const [gas, jet, sparks] = fire.mesh.children as Mesh[];
    fire.order = 17;
    expect(gas.renderOrder).toBeLessThan(jet.renderOrder);
    expect(jet.renderOrder).toBeLessThan(sparks.renderOrder);
    fire.update(6);
    fire.jet(mouth, cell, 1, 6, f);
    const life = gas.geometry.getAttribute('aLife');
    const active = Array.from({ length: life.count }, (_, i) => i).filter(i => life.getX(i) > 0);
    expect(active.some(i => life.getW(i) === 0)).toBe(true);
    expect(active.some(i => life.getW(i) === 1)).toBe(true);
    const born = sparks.geometry.getAttribute('aBorn');
    expect(born.getW(0)).toBeGreaterThan(0);
    expect(born.getW(1)).toBeGreaterThan(born.getW(0));
    for (let i = 0; i < 10; i++) fire.update(6);
    expect(jet.visible).toBe(false);
    expect(gas.visible).toBe(true);
    for (let i = 0; i < 20; i++) fire.update(6);
    expect([gas, jet, sparks].some(m => m.visible)).toBe(false);
    expect(fire.glow).toBeLessThan(.001);
    fire.burst(cell, 12, 36, 80);
    expect([gas.visible, jet.visible, sparks.visible]).toEqual([true, false, true]);
  });

  it('keeps the refraction copy inside a cropped drawing buffer, even after a resize', () => {
    const { width, height } = config.canvas;
    const d = scene3d.cameraDistance;
    const camera = new PerspectiveCamera(360 * Math.atan(height / (2 * d)) / Math.PI, width / height, 100, d * 2.5);
    camera.position.set(width / 2, -height / 2, d);
    camera.setViewOffset(width, height, 112, 0, 428, 198);
    camera.updateMatrixWorld();
    const heat = new HeatRefraction();
    const size = new Vector2(856, 396);
    const copy = vi.fn();
    const renderer = { getDrawingBufferSize: () => size, copyFramebufferToTexture: copy } as unknown as WebGLRenderer;
    const strip = new Float32Array([460, -35, 0, 610, -125, 0]);
    heat.capture(renderer, camera, strip);
    expect(heat.pixels.value).toBeCloseTo(2);
    const image = heat.image.value;
    heat.capture(renderer, camera, strip);
    expect(heat.image.value).toBe(image);
    size.set(214, 99);
    heat.capture(renderer, camera, strip);
    expect(heat.pixels.value).toBeCloseTo(.5);
    expect(heat.rect.value.toArray()).toEqual([0, 0, 214, 99]);
    expect(copy).toHaveBeenLastCalledWith(heat.image.value, new Vector2(0, 0));
  });
});
