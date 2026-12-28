import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import { crackAt, EGG, eggShell } from '../../src/games/dragon3d/creature/eggShell';

const points = (g: BufferGeometry) => {
  const p = g.attributes.position;
  return Array.from({ length: p.count }, (_, i) => [p.getX(i), p.getY(i), p.getZ(i)]);
};

describe('Dragon 3D egg shell', () => {
  const { cup, shards } = eggShell();

  it('the zigzag crack closes around the egg', () => {
    expect(crackAt(0)).toBeCloseTo(crackAt(Math.PI * 2));
  });

  it('cup and shards make one whole egg, the shards above the cup', () => {
    const low = points(cup).map(p => p[1]), high = shards.flatMap(points).map(p => p[1]);
    expect(Math.min(...low)).toBeCloseTo(-EGG.ry);
    expect(Math.max(...high)).toBeCloseTo(EGG.ry);
    // the crack runs around the middle and both sides share its zigzag
    expect(Math.max(...low)).toBeLessThan(EGG.ry * 0.5);
    expect(Math.min(...high)).toBeGreaterThan(-EGG.ry * 0.5);
  });

  it('takes its picture from inside the symbol art', () => {
    for (const g of [cup, ...shards]) for (const v of g.attributes.uv.array) { expect(v).toBeGreaterThan(0); expect(v).toBeLessThan(1); }
  });
});
