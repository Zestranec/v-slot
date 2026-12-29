import { afterAll, describe, expect, it, vi } from 'vitest';
import raw from '../../src/games/dragon3d/config.json';
import { flightPose, orbitPose, type Pose } from '../../src/games/dragon3d/creature/flight';
import { Timeline } from '../../src/games/dragon3d/gl/Timeline';

vi.stubGlobal('window', { location: { search: '' } });
const { FlightDynamics, strokeTime } = await import('../../src/games/dragon3d/creature/FlightDynamics');
afterAll(() => vi.unstubAllGlobals());

describe('Dragon 3D flights', () => {
  it.each(Object.entries(raw.scene3d.flights))('%s: complete poses, starts and ends on its keys', (_name, path) => {
    for (const key of path) expect(key).toHaveLength(6);
    const keys = [...path, [1, 2, 3, 4, 5, 6]] as Pose[];
    flightPose(keys, 0).forEach((v, i) => expect(v).toBeCloseTo(keys[0][i]!));
    flightPose(keys, 1).forEach((v, i) => expect(v).toBeCloseTo(keys[keys.length - 1][i]!));
    flightPose(keys, 1 / (keys.length - 1)).forEach((v, i) => expect(v).toBeCloseTo(keys[1][i]!));
    for (let p = 0; p <= 1; p += 0.05) expect(flightPose(keys, p)[3]).toBeGreaterThan(0); // never turned inside out
  });
});

describe('Dragon 3D victory circle', () => {
  const o = raw.scene3d.victory;

  it('runs behind the words up high and in front of them down low', () => {
    const [, farY, farZ] = orbitPose(o, 0);
    const [, nearY, nearZ] = orbitPose(o, 0.5);
    expect(farZ).toBeLessThan(0);
    expect(nearZ).toBeGreaterThan(0);
    expect(farY).toBeLessThan(nearY); // y points down
  });

  it('looks where it flies', () => {
    for (let turn = 0; turn < 1; turn += 0.1) {
      const [x, , z, , yaw] = orbitPose(o, turn);
      const [x2, , z2] = orbitPose(o, turn + 0.001);
      const way = Math.hypot(x2 - x, z2 - z);
      expect(Math.sin(yaw)).toBeCloseTo((x2 - x) / way, 1);
      expect(Math.cos(yaw)).toBeCloseTo((z2 - z) / way, 1);
    }
  });

  it('is above the screen before and after the circles', () => {
    for (let turn = 0; turn < 1; turn += 0.1) expect(orbitPose(o, turn, 1)[1]).toBeLessThan(-100);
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

describe('Flight dynamics', () => {
  const level: Pose = [270, 240, 0, 4, 0, 0];

  it('lengthens the power stroke and keeps the animation clock increasing through loop boundaries', () => {
    expect(strokeTime(.33)).toBeLessThan(.25);
    expect(strokeTime(.4)).toBeGreaterThan(.25);
    for (let i = 0; i < 500; i++) {
      const t = i / 100;
      expect(strokeTime(t + .01)).toBeGreaterThan(strokeTime(t));
      expect(strokeTime(t + 1) - strokeTime(t)).toBeCloseTo(1, 9);
    }
  });

  it('beats faster in a climb and spreads the wings at speed', () => {
    const hover = new FlightDynamics(), climb = new FlightDynamics(), dive = new FlightDynamics();
    for (let i = 0; i <= 90; i++) {
      hover.advance(level, 1 / 60);
      climb.advance([270, 240 - i * 14, 0, 4, 0, -.5], 1 / 60);
      dive.advance([270, 240 + i * 14, 0, 4, 0, .5], 1 / 60);
    }
    expect(climb.angle).toBeGreaterThan(hover.angle);
    expect(dive.angle).toBeLessThan(hover.angle);
    expect(climb.glide).toBeLessThan(.05);
    expect(dive.glide).toBeGreaterThan(.65);
  });

  it('passes a turn from the base to the tip with progressive delay', () => {
    const left = new FlightDynamics(), right = new FlightDynamics();
    const seen = left.tail.map(() => -1);
    for (let i = 0; i < 90; i++) {
      const yaw = i * .04;
      left.advance([0, 0, 0, 4, -yaw, 0], 1 / 60);
      right.advance([0, 0, 0, 4, yaw, 0], 1 / 60);
      left.tail.forEach(({ lateral }, j) => {
        if (seen[j] < 0 && right.tail[j].lateral.value - lateral.value > .36) seen[j] = i;
      });
    }
    expect(seen).toHaveLength(7);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThan(seen[i - 1]);
    expect(seen[6] - seen[0]).toBeGreaterThan(16);
    expect(left.roll).toBeGreaterThan(0);
    expect(right.roll).toBeLessThan(0);
  });

  it('handles wrapped headings and ignores a cut between distant paths', () => {
    const m = new FlightDynamics();
    m.advance([0, 0, 0, 4, 3.13, 0], .01);
    m.advance([0, 0, 0, 4, -3.13, 0], .01);
    expect(m.steering).toBeGreaterThan(0);
    const previous = m.steering;
    m.advance([760, 130, -1100, 5, -1.3, -.1], .1);
    expect(m.steering).toBeLessThan(previous);
    expect(m.glide).toBe(0);
  });

  it('keeps phase, body motion and the tail consistent from 10 to 120 fps', () => {
    const simulate = (fps: number) => {
      const m = new FlightDynamics();
      m.advance(level, 1 / 60);
      for (let i = 1; i <= fps * 3; i++) {
        const t = i / fps;
        m.advance([270, 240 - 75 * t, 80 * t, 4, t * 1.6, -.04 * t], 1 / fps);
      }
      return [m.angle, m.roll, m.height, m.pitch, ...m.tail.map(s => s.vertical.value)];
    };
    const reference = simulate(120);
    for (const fps of [10, 30, 60]) simulate(fps).forEach((value, i) => expect(value).toBeCloseTo(reference[i], 4));
  });
});
