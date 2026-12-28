import { describe, expect, it, vi } from 'vitest';
import { Bone, Group, Vector3 } from 'three';

vi.stubGlobal('window', { location: { search: '' } }); // config.ts reads the play mode from the URL
const { elbowAt, PawGrip } = await import('../../src/games/dragon3d/creature/PawGrip');

describe('elbowAt', () => {
  it('keeps both bone lengths and bends towards the pole', () => {
    const root = new Vector3(10, 5, -100), tip = new Vector3(60, 20, 40);
    const goal = tip.clone();
    const elbow = elbowAt(root, tip, 98, 158, new Vector3(0, 1, 0));
    expect(tip.distanceTo(goal)).toBeLessThan(1e-6);
    expect(elbow.distanceTo(root)).toBeCloseTo(98);
    expect(elbow.distanceTo(tip)).toBeCloseTo(158);
    expect(elbow.y).toBeGreaterThan(root.y);
  });

  it('stretches towards a place that is too far', () => {
    const root = new Vector3(), tip = new Vector3(1000, 0, 0);
    elbowAt(root, tip, 98, 158, new Vector3(0, 1, 0));
    expect(tip.x).toBeGreaterThan(255);
    expect(tip.x).toBeLessThanOrEqual(256);
  });
});

describe('PawGrip', () => {
  /** A body with two arms, sized like dragon.glb. */
  function body() {
    const group = new Group();
    const hands: Bone[] = [];
    for (const [tag, x] of [['R', -6], ['L', 6]] as const) {
      const add = (name: string, parent: Group | Bone, y: number) => {
        const b = new Bone();
        b.name = `${name}${tag}_1`;
        b.position.y = y;
        parent.add(b);
        return b;
      };
      const upper = add('arm1', group, 15);
      upper.position.x = x;
      const hand = add('arm3', add('arm2', upper, 9.35), 15);
      for (const n of [1, 3, 5, 7, 9]) add(`finger${String(n + 1).padStart(3, '0')}`, add(`finger00${n}`, hand, 1), 2);
      hands.push(hand);
    }
    group.scale.setScalar(10.5);
    return { group, hands };
  }

  it('holds the paws still while the body sways and lets go in flight', () => {
    const { group, hands } = body();
    const grip = new PawGrip(group);
    const at = (x: number, hanging: boolean) => {
      group.position.set(x, -330, -80);
      for (const h of hands) { h.rotation.set(0, 0, 0); h.parent!.rotation.set(0, 0, 0); h.parent!.parent!.rotation.set(0, 0, 0); } // the clip
      group.updateMatrixWorld(true);
      grip.update(1, hanging);
      group.updateMatrixWorld(true);
      return hands.map(h => h.getWorldPosition(new Vector3()));
    };
    const [a, b] = [at(250, true), at(275, true)];
    a.forEach((p, i) => expect(p.distanceTo(b[i])).toBeLessThan(0.5));
    let free = b;
    for (let i = 0; i < 120; i++) free = at(275, false);
    expect(free[0].distanceTo(b[0])).toBeGreaterThan(50);
  });

  it('reaches the frame from a body that leans back, and its curls do not add up', () => {
    const { group, hands } = body();
    const grip = new PawGrip(group);
    const finger = hands[1].children[0];
    const frame = (z: number) => { // a mixer that writes nothing: the clip stands still
      group.position.set(260, -330, z);
      grip.update(1, true);
      group.updateMatrixWorld(true);
      return hands.map(h => h.getWorldPosition(new Vector3()));
    };
    const near = frame(-60), turn = finger.quaternion.clone();
    let far = near;
    for (let i = 0; i < 50; i++) far = frame(-190);
    near.forEach((p, i) => expect(p.distanceTo(far[i])).toBeLessThan(0.5));
    expect(finger.quaternion.angleTo(turn)).toBeLessThan(1e-3);
  });
});
