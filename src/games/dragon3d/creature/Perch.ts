import { type Bone } from 'three';
import { scene3d } from '../config';
import type { DragonLife } from './DragonLife';

const L = scene3d.dragon.life;

/** Overlay on the animation clips. Always restore the unmodified pose before
 * the mixer runs: constant tracks are deliberately not rewritten by three.js. */
export class Perch {
  private chest: Bone;
  private wings: { side: number; shoulder: Bone; wrist: Bone }[];
  private saved;

  constructor(find: (name: string) => Bone, private head: Bone, jaw: Bone, private neck: Bone[]) {
    this.chest = find('spine2');
    this.wings = ['R', 'L'].map((tag, i) => ({
      side: i ? 1 : -1,
      shoulder: find('flyshoulder' + tag),
      wrist: find('flyarm2' + tag),
    }));
    const bones = [head, jaw, ...neck, this.chest, ...this.wings.flatMap(w => [w.shoulder, w.wrist])];
    this.saved = bones.map(bone => ({ bone, q: bone.quaternion.clone(), s: bone.scale.clone() }));
  }

  restore(): void {
    for (const { bone, q, s } of this.saved) {
      bone.quaternion.copy(q);
      bone.scale.copy(s);
    }
  }

  pose(life: DragonLife, heave = 0): void {
    for (const { bone, q, s } of this.saved) {
      q.copy(bone.quaternion);
      s.copy(bone.scale);
    }
    // Uniform expansion avoids shearing the shoulder sockets used by arm IK.
    this.chest.scale.multiplyScalar(1 + L.ribExpansion * (life.inhale + .58 * heave));
    this.chest.rotateY(life.shift * L.neckPitch * 0.42);
    this.neck[0].rotateX(L.neckPitch * (life.inhale + life.flinch + heave));
    this.neck[1].rotateX(-L.neckPitch * (life.exhale - life.flinch));
    this.head.scale.multiplyScalar(L.headSize);
    for (const { shoulder, wrist, side } of this.wings) {
      shoulder.rotateX((life.wing + .8 * heave + side * life.shift * 0.35) * L.wingLift);
      wrist.rotateX(life.tip * L.wingLift);
    }
  }
}
