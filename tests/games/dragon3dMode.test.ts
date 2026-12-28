import { afterEach, describe, expect, it, vi } from 'vitest';

/** The game config for an address bar ending in `search`. */
async function open(search: string) {
  vi.resetModules();
  vi.stubGlobal('window', { location: { search } });
  return import('../../src/games/dragon3d/config');
}

afterEach(() => vi.unstubAllGlobals());

describe('Dragon 3D play modes', () => {
  it('the demo has exactly the odds and the RTP of the real game', async () => {
    const real = await open('?mode=real');
    const demo = await open('');
    expect(demo.MATH).toEqual(real.MATH);
    expect(demo.config.rtp).toBe(real.config.rtp);
    expect(demo.config.rtp).toBeLessThan(1);
  });

  it('only ?mode=show has boosted odds, and its paytable says so', async () => {
    const show = await open('?mode=show');
    expect(show.MODE).toBe('show');
    expect(show.config.rtp).toBeGreaterThan(1);
  });
});
