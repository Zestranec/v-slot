import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SpinLoop } from '../../src/engine/core/SpinLoop';
import { Wallet } from '../../src/engine/core/Wallet';
import { SpinPipeline } from '../../src/engine/pipeline/SpinPipeline';
import { testConfig } from '../helpers';

const cfg = testConfig();
const T = cfg.timing;

/** A loop whose spins take no time and win `win` × bet; `starts` = when each spin began. */
function setup(win: number) {
  const starts: number[] = [];
  const pipeline = new SpinPipeline();
  pipeline.add('pre', { name: 'spin', execute: (c) => { starts.push(Date.now()); c.winAmount = win * c.totalBet; } });
  const reels = { isSpinning: false, forceStop: vi.fn() };
  const view = { spinButton: { setStopMode: vi.fn(), enabled: false } };
  const winBox = { setStatus: vi.fn() };
  const loop = new SpinLoop(cfg, new Wallet(cfg), view as never, winBox as never, reels as never, () => pipeline, () => false, vi.fn());
  return { loop, starts, reels, view };
}

describe('SpinLoop autoplay', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it.each([
    ['normal, lost', false, 0, T.autoplayPauseMs],
    ['normal, won', false, 1, T.autoplayWinPauseMs],
    ['turbo, lost', true, 0, T.quickPauseMs],
    ['turbo, won', true, 1, T.quickWinPauseMs],
    ['turbo, BIG win stays on screen', true, 2, T.autoplayWinPauseMs],
  ])('pause between spins: %s', async (_name, quick, win, pause) => {
    const { loop, starts } = setup(win);
    if (quick) loop.toggleQuickSpin();
    loop.setAutoplay(true);
    await vi.advanceTimersByTimeAsync(pause * 3 + 1);
    loop.setAutoplay(false);
    await vi.runAllTimersAsync();
    expect(starts[1] - starts[0]).toBe(pause);
    expect(starts[2] - starts[1]).toBe(pause);
  });

  it('STOP ends turbo autoplay, but only slams the reels in a normal one', async () => {
    const { loop, reels, view } = setup(0);
    loop.setAutoplay(true);
    loop.onStopPressed();
    expect(loop.autoplay).toBe(true);
    loop.toggleQuickSpin();
    loop.onStopPressed();
    expect(loop.autoplay).toBe(false);
    expect(reels.forceStop).toHaveBeenCalledTimes(2);
    await vi.runAllTimersAsync();
    expect(loop.active).toBe(false);
    expect(view.spinButton.setStopMode).toHaveBeenLastCalledWith(false);
    expect(view.spinButton.enabled).toBe(true);
  });
});
