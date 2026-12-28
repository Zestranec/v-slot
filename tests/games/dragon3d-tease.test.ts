import { describe, expect, it, vi } from 'vitest';
import type { TeaseFX as Fx } from '../../src/games/dragon3d/reels/TeaseFX';

// the game config reads the play mode from the address bar when it is imported
vi.stubGlobal('window', { location: { search: '' } });
const { TeaseFX } = await import('../../src/games/dragon3d/reels/TeaseFX');

/** Is any flame border / dark veil visible after a second of game time? */
function lit(fx: Fx): boolean {
  for (let i = 0; i < 60; i++) fx.update(1);
  return fx.group.children.some(c => c.visible);
}

describe('Dragon 3D anticipation', () => {
  it('stays dark until the dragon’s fire reaches the reel', () => {
    const fx = new TeaseFX();
    fx.start(2);
    expect(lit(fx)).toBe(false);
    fx.ignite(2);
    expect(lit(fx)).toBe(true);
    fx.stop(2);
    expect(lit(fx)).toBe(false);
  });

  it('never lights a reel that has landed before the fire arrived', () => {
    const fx = new TeaseFX();
    fx.start(2);
    fx.stop(2);
    fx.ignite(2);
    expect(lit(fx)).toBe(false);
    fx.start(3);
    fx.stopAll();
    fx.ignite(3);
    expect(lit(fx)).toBe(false);
  });
});
