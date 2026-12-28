import { type Bone, Matrix4, type Object3D, Quaternion, Vector3 } from 'three';
import { scene3d } from '../config';
import { towardsPlayer } from './headLift';

const G = scene3d.dragon.grip;
const world = new Quaternion(), parent = new Quaternion(), turn = new Quaternion();
const from = new Vector3(), to = new Vector3();

/**
 * Elbow of a two-bone limb (lengths `a`, `b`) from `root` to `tip`, bent
 * towards `pole`. A tip out of reach is pulled in to the longest stretch.
 */
export function elbowAt(root: Vector3, tip: Vector3, a: number, b: number, pole: Vector3): Vector3 {
  const way = tip.clone().sub(root);
  const d = Math.min(Math.max(way.length(), Math.abs(a - b) * 1.001), (a + b) * 0.999);
  way.normalize();
  tip.copy(root).addScaledVector(way, d);
  const along = (a * a - b * b + d * d) / (2 * d);
  const side = pole.clone().addScaledVector(way, -pole.dot(way)).normalize();
  return root.clone().addScaledVector(way, along).addScaledVector(side, Math.sqrt(Math.max(0, a * a - along * along)));
}

/** Turns a bone in the world, `weight` of the way. */
function rotate(bone: Bone, goal: Quaternion, weight: number): void {
  bone.getWorldQuaternion(world).slerp(goal, weight);
  bone.quaternion.copy(bone.parent!.getWorldQuaternion(parent).invert().multiply(world));
  bone.updateWorldMatrix(false, true);
}

/** Points a bone (+Y) from its joint to a place. */
function point(bone: Bone, at: Vector3, weight: number): void {
  bone.getWorldQuaternion(world);
  turn.setFromUnitVectors(from.set(0, 1, 0).applyQuaternion(world), to.copy(at).sub(bone.getWorldPosition(new Vector3())).normalize());
  rotate(bone, turn.clone().multiply(world), weight);
}

interface Paw { upper: Bone; fore: Bone; hand: Bone; fingers: { bone: Bone; curl: number }[]; hold: Vector3; pole: Vector3; palm: Quaternion }

/**
 * The dragon hangs on the reel frame by its front paws: whatever the clip does
 * with the body, both paws stay on their places at the top edge, claws over it.
 */
export class PawGrip {
  private paws: Paw[];
  private weight = 1;

  constructor(model: Object3D) {
    const bones: Bone[] = [];
    model.traverse((o) => { if ((o as Bone).isBone) bones.push(o as Bone); });
    this.paws = (['R', 'L'] as const).map((tag, i) => {
      const bone = (name: string): Bone => {
        const found = bones.find(b => b.name.startsWith(name + tag));
        if (!found) throw new Error(`dragon.glb: no bone ${name}${tag}`);
        return found;
      };
      const side = tag === 'L' ? 1 : -1;
      const [x, y, z] = G.paws[i];
      const y3 = new Vector3(G.hand[0] * side, -G.hand[1], G.hand[2]).normalize(); // where the fingers go
      const x3 = y3.clone().cross(new Vector3(0, 1, 0)).normalize(); // back of the hand (+Z) looks up
      return {
        upper: bone('arm1'), fore: bone('arm2'), hand: bone('arm3'),
        fingers: ['001', '003', '005'].map(n => ({ bone: bone(`finger${n}`), curl: G.curl[0] }))
          .concat(['002', '004', '006'].map(n => ({ bone: bone(`finger${n}`), curl: G.curl[1] }))),
        hold: towardsPlayer(new Vector3(x, -y, 0), z),
        pole: new Vector3(G.elbow[0] * side, G.elbow[1], G.elbow[2]),
        palm: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x3, y3, x3.clone().cross(y3))),
      };
    });
  }

  /** After the clip has posed the body; `hanging` = on the perch. */
  update(dt: number, hanging: boolean): void {
    this.weight += ((hanging ? 1 : 0) - this.weight) * Math.min(1, dt * G.ease);
    const k = this.weight;
    if (k < 0.002) return;
    for (const { upper, fore, hand, fingers, hold, pole, palm } of this.paws) {
      upper.updateWorldMatrix(true, true);
      const root = upper.getWorldPosition(new Vector3());
      const elbow = fore.getWorldPosition(new Vector3());
      const wrist = hand.getWorldPosition(new Vector3());
      const tip = hold.clone();
      const bend = elbowAt(root, tip, root.distanceTo(elbow), elbow.distanceTo(wrist), pole);
      point(upper, bend, k);
      point(fore, tip, k);
      rotate(hand, palm, k);
      for (const { bone, curl } of fingers) bone.rotateX(-curl * k);
    }
  }
}
