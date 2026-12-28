import { describe, expect, it } from 'vitest';
import { trackProgress } from '../../src/engine/ui/loadingScreen';

describe('trackProgress', () => {
  it('weighs the downloads and ends at exactly 1', () => {
    const seen: number[] = [];
    const track = trackProgress({ big: 3, small: 1 }, v => seen.push(v));
    track('big', 0.5);
    track('small');
    track('big');
    expect(seen).toEqual([0.375, 0.625, 1]);
  });

  it('never goes back or over 1', () => {
    const seen: number[] = [];
    const track = trackProgress({ a: 1 }, v => seen.push(v));
    track('a', 0.8);
    track('a', 0.2);
    track('a', 7); // compressed transfer: more bytes than announced
    expect(seen).toEqual([0.8, 0.8, 1]);
  });
});
