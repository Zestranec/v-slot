import { describe, expect, it } from 'vitest';
import { Bone, Group, Quaternion, Vector3 } from 'three';
import { aimChain } from '../../src/games/dragon3d/creature/aim';

/** Neck of three bones along +Y inside a rotated, scaled body (like dragon.glb in the scene). */
function neck() {
  const body = new Group();
  body.scale.setScalar(10);
  body.rotation.set(0.2, 0.55, 0);
  const bones = [new Bone(), new Bone(), new Bone()];
  body.add(bones[0]);
  bones[0].add(bones[1]);
  bones[1].add(bones[2]);
  bones[1].position.y = bones[2].position.y = 5;
  return { body, chain: bones.map((bone, i) => ({ bone, share: [0.2, 0.35, 0.85][i] })), head: bones[2] };
}

/** Angle between the head direction and the target. */
function miss(head: Bone, target: Vector3): number {
  head.updateWorldMatrix(true, false);
  const dir = new Vector3(0, 1, 0).applyQuaternion(head.getWorldQuaternion(new Quaternion()));
  return dir.angleTo(target.clone().sub(head.getWorldPosition(new Vector3())));
}

describe('aimChain (dragon neck)', () => {
  it.each([[300, -200, 400], [-250, 100, 300], [40, 500, 20]])('turns the head towards (%d, %d, %d)', (x, y, z) => {
    const { chain, head } = neck();
    const target = new Vector3(x, y, z);
    const before = miss(head, target);
    aimChain(chain, target, 1);
    expect(miss(head, target)).toBeLessThan(Math.max(0.2, before * 0.2));
  });

  it('weight 0 leaves the animated pose alone', () => {
    const { chain, head } = neck();
    aimChain(chain, new Vector3(300, 0, 300), 0);
    expect(head.quaternion.angleTo(new Quaternion())).toBe(0);
  });
});
