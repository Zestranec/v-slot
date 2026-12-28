import { describe, expect, it } from 'vitest';
import raw from '../../src/games/dragon3d/config.json';
import { flightPose, type Pose } from '../../src/games/dragon3d/creature/flight';
import { Timeline } from '../../src/games/dragon3d/gl/Timeline';

describe('Dragon 3D flights', () => {
  it.each(Object.entries(raw.scene3d.flights))('%s: complete poses, starts and ends on its keys', (_name, path) => {
    for (const key of path) expect(key).toHaveLength(6);
    const keys = [...path, [1, 2, 3, 4, 5, 6]] as Pose[];
    flightPose(keys, 0).forEach((v, i) => expect(v).toBeCloseTo(keys[0][i]));
    flightPose(keys, 1).forEach((v, i) => expect(v).toBeCloseTo(keys[keys.length - 1][i]));
    flightPose(keys, 1 / (keys.length - 1)).forEach((v, i) => expect(v).toBeCloseTo(keys[1][i]));
    for (let p = 0; p <= 1; p += 0.05) expect(flightPose(keys, p)[3]).toBeGreaterThan(0); // never turned inside out
  });
});

describe('Timeline', () => {
  it('runs from 0 to exactly 1 on the game clock, then resolves', async () => {
    const time = new Timeline();
    const seen: number[] = [];
    let done = false;
    const run = time.run(100, p => seen.push(p)).then(() => { done = true; });
    time.update(3);
    await Promise.resolve();
    expect(done).toBe(false);
    time.update(60); // a long frame does not overshoot
    await run;
    expect(seen).toEqual([0, 0.5, 1]);
  });

  it('keeps actions started by a finishing one', async () => {
    const time = new Timeline();
    const chain = time.run(10).then(() => time.run(10));
    time.update(1);
    await new Promise(r => setTimeout(r));
    time.update(1);
    await chain;
  });
});
