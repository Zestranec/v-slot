import { type Bone, Quaternion, Vector3 } from 'three';

const pos = new Vector3(), cur = new Vector3(), want = new Vector3();
const world = new Quaternion(), parent = new Quaternion(), turn = new Quaternion(), none = new Quaternion();

/**
 * Bends a chain of bones (each pointing along its local +Y) towards a world
 * point, on top of the pose the animation clip has just written. Each bone
 * takes `share` of the angle that is still missing.
 */
export function aimChain(chain: { bone: Bone; share: number }[], target: Vector3, weight: number): void {
  if (weight <= 0.001) return;
  for (const { bone, share } of chain) {
    bone.updateWorldMatrix(true, false);
    bone.getWorldPosition(pos);
    bone.getWorldQuaternion(world);
    cur.set(0, 1, 0).applyQuaternion(world);
    want.copy(target).sub(pos).normalize();
    turn.setFromUnitVectors(cur, want);
    turn.slerp(none, 1 - share * weight);
    bone.parent!.getWorldQuaternion(parent).invert();
    bone.quaternion.copy(parent.multiply(turn).multiply(world));
  }
}
