import { afterAll, describe, expect, it, vi } from 'vitest';
import type { Stage } from '../../src/games/dragon3d/gl/Stage';
import { Scene, type ShaderMaterial, type SkinnedMesh, Vector3, type Vector4 } from 'three';
import { easeInOut, Timeline } from '../../src/games/dragon3d/gl/Timeline';
import { flightPose, type Pose } from '../../src/games/dragon3d/creature/flight';

vi.stubGlobal('window', { location: { search: '' } });
const { loadDragon } = await import('./dragon3d-fixture');
const { railPass } = await import('../../src/games/dragon3d/creature/railPass');
const { VictoryFlight } = await import('../../src/games/dragon3d/creature/VictoryFlight');
const { DragonDirector } = await import('../../src/games/dragon3d/creature/DragonDirector');
const { scene3d: { dragon: D, flights, show, victory } } = await import('../../src/games/dragon3d/config');
afterAll(() => vi.unstubAllGlobals());

const perch: Pose = [D.x, D.y, D.z, D.scale, D.yaw, D.pitch];
const takeoff = [perch, ...flights.takeoff] as Pose[];
const approach = [...flights.return, perch] as Pose[];

describe('Dragon 3D rail contact', () => {
  it('crouches with the hands pinned, lifts the leading wrist, then folds both arms', () => {
    const sample = (p: number) => railPass('takeoff', takeoff, victory.takeoffMs, p, true);
    expect(sample(0).pose).toEqual(perch);
    const load = sample(.2);
    expect(load.pose[1]).toBeGreaterThan(D.y + D.rail.loadPx * .9);
    expect(load.rail!.paws.every(p => p.planted && p.press > .8)).toBe(true);
    const lift = sample(.38);
    expect(lift.pose[1]).toBeLessThan(D.y);
    expect(lift.rail!.paws.map(p => p.planted)).toEqual([false, true]);
    expect(lift.rail!.paws[0].lift).toBeGreaterThan(0);
    expect(lift.rail!.paws[1].lift).toBe(0);
    expect(sample(.8).rail!.paws.every(p => p.grip < .06)).toBe(true);
    sample(1).pose.forEach((v, i) => expect(v).toBeCloseTo(flights.takeoff[1][i], 9));
  });

  it('flares before catching, transfers weight and compresses after contact, then settles', () => {
    const sample = (relativeMs: number) => railPass('return', approach, victory.returnMs,
      1 + (relativeMs - D.rail.settleMs) / victory.returnMs, false);
    const flare = sample(-140).rail!;
    expect(flare.brake).toBeGreaterThan(.9);
    expect(flare.paws.every(p => !p.planted && p.open > .65 && p.lift > .65)).toBe(true);
    const catchAt = sample(10);
    expect(catchAt.rail!.paws.map(p => p.planted)).toEqual([true, false]);
    const loaded = sample(140);
    expect(loaded.rail!.paws.every(p => p.planted && p.lift === 0)).toBe(true);
    expect(loaded.pose[1] - catchAt.pose[1]).toBeGreaterThan(D.rail.landPx);
    expect(sample(360).pose[1]).toBeLessThan(D.y);
    sample(D.rail.settleMs).pose.forEach((v, i) => expect(v).toBeCloseTo(perch[i]!, 9));
  });

  it('preserves both scripted hits and skips the push when diverted in midair', () => {
    const dive = [perch, ...flights.dive] as Pose[];
    const burst = flights.burst as Pose[];
    for (const pace of [1, show.minFast]) {
      const hit = railPass('dive', dive, show.diveMs * pace, show.diveHit, true);
      expect(hit.pose).toEqual(flightPose(dive, easeInOut(show.diveHit)));
      expect(hit.rail).toBeNull();
      expect(railPass('burst', burst, show.burstMs * pace, show.burstHit, false).pose)
        .toEqual(flightPose(burst, show.burstHit ** 1.25));
    }
    expect(railPass('takeoff', takeoff, victory.takeoffMs, .19, false).rail).toBeNull();
  });

  it.each([60, 10])('pins the GLB wrists through impact, blows dust once per side and clears it at %i fps', async fps => {
    const { dragon, model, fire } = await loadDragon();
    const director = new DragonDirector(dragon, fire);
    const clock = new Timeline();
    const dt = 60 / fps;
    const tick = () => { clock.update(dt); director.update(dt); };
    const mesh = model.scene.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh;
    const bone = (name: string) => mesh.skeleton.bones.find(b => b.name.startsWith(name))!;
    const hands = ['R', 'L'].map(tag => bone('arm3' + tag));
    const { mesh: dust, wind } = dragon.downwash;
    const events: Vector4[] = (dust.material as ShaderMaterial).uniforms.uEvent.value;
    tick();
    const pinned = hands.map(hand => hand.getWorldPosition(new Vector3()));
    expect(dust.visible).toBe(false);
    const pace = fps === 10 ? show.minFast : 1;
    const routes = [
      ['takeoff', victory.takeoffMs], ['return', victory.returnMs],
      ['hide', show.hideMs * pace], ['rise', show.riseMs * pace],
      ['dive', show.diveMs * pace], ['return', show.returnMs * pace],
    ] as const;
    for (const [name, ms] of routes) {
      const home = name === 'rise' || name === 'return';
      const path = flights[name] as Pose[];
      const keys = home ? [...path, perch] : [perch, ...path];
      const last = events.map(e => e.z);
      const bursts = events.map(() => 0);
      let gust = 0, locked = 0;
      const anim = director.fly(name, ms, clock);
      for (let frame = 1; frame <= Math.ceil(ms * fps / 1000) + 1; frame++) {
        tick();
        const p = Math.min(1, frame * 1000 / fps / ms);
        const rail = railPass(name, keys, ms, p, !home).rail;
        for (const [i, hand] of hands.entries()) {
          if (!rail?.paws[i].planted) continue;
          expect(hand.getWorldPosition(new Vector3()).distanceTo(pinned[i])).toBeLessThan(.01);
          locked++;
        }
        events.forEach((evt, i) => {
          if (evt.z !== last[i]) {
            if (i < 2) expect(rail!.paws[i].planted).toBe(home);
            bursts[i]++;
            last[i] = evt.z;
          }
        });
        gust = Math.max(gust, Math.min(wind.x, wind.y));
      }
      await anim;
      expect(locked).toBeGreaterThan(1);
      expect(bursts).toEqual([1, 1, 1, 1]);
      expect(gust).toBeGreaterThan(12);
      expect(dragon.flying).toBe(!home);
    }
    for (let frame = 0; frame < 2 * fps; frame++) tick();
    expect(dust.visible).toBe(false);
    expect(wind.length()).toBeLessThan(.1);
  });

  it('sends the dragon up to the win layer and back while the wake stays on the rail', async () => {
    const { dragon, fire } = await loadDragon();
    const director = new DragonDirector(dragon, fire);
    const main = new Scene(), over = new Scene();
    const flight = new VictoryFlight(director, fire, { main, over } as Stage);
    main.add(dragon.group, fire.mesh, director.downwash.mesh);
    const advance = async (ms: number, on: boolean) => {
      for (let t = 0; t < ms; t += 50) {
        flight.update(3, on);
        director.update(3);
        await Promise.resolve();
      }
    };
    await advance(victory.takeoffMs + 110, true);
    expect(dragon.group.parent === over).toBe(true);
    expect(director.downwash.mesh.parent === main).toBe(true);
    expect(director.downwash.mesh.visible).toBe(true);
    await advance(victory.enterMs, true);
    await advance(victory.leaveMs + victory.returnMs + 200, false);
    expect(dragon.group.parent === main && fire.mesh.parent === main).toBe(true);
    expect(dragon.flying).toBe(false);
    expect(director.downwash.mesh.visible).toBe(true);
  });

  it('leaves control with the new route when an approach is interrupted', async () => {
    const { dragon, fire } = await loadDragon();
    const director = new DragonDirector(dragon, fire);
    const clock = new Timeline();
    const home = director.fly('return', victory.returnMs, clock);
    clock.update(20);
    director.update(1);
    director.take();
    const pose: Pose = [260, 121, -110, 4, .45, -.1];
    director.steer(pose);
    clock.update(240);
    await home;
    director.update(1);
    expect(dragon.at).toEqual(pose);
    expect(dragon.downwash.mesh.visible).toBe(false);
  });
});
