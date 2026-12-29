import { type Bone, Matrix4, type Object3D, Quaternion, Vector3 } from 'three';
import { scene3d } from '../config';
import type { Contact } from './railPass';
import { towardsPlayer } from './headLift';

const { grip: G, rail: C } = scene3d.dragon;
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

/**
 * A bone the grip turns. The mixer writes only what changed since its last frame
 * (and nothing for bones without a track), so the clip's pose is kept here and
 * put back first — or the grip's turns would add up.
 */
class Held {
  private clip = { q: new Quaternion(), p: new Vector3() };
  private mine = { q: new Quaternion(), p: new Vector3() };

  constructor(readonly bone: Bone) { this.keep(this.mine); this.keep(this.clip); }

  private keep(to: Held['clip']): void { to.q.copy(this.bone.quaternion); to.p.copy(this.bone.position); }
  restore(): void {
    if (this.bone.quaternion.equals(this.mine.q)) this.bone.quaternion.copy(this.clip.q);
    if (this.bone.position.equals(this.mine.p)) this.bone.position.copy(this.clip.p);
    this.keep(this.clip);
  }
  done(): void { this.keep(this.mine); }
}

interface Paw { upper: Bone; fore: Bone; hand: Bone; fingers: { bone: Bone; curl: number }[]; hold: Vector3; pole: Vector3; palm: Quaternion }

/**
 * The dragon hangs on the reel frame by its front paws: whatever the clip does
 * with the body, both paws stay on their places at the top edge, claws over it.
 */
export class PawGrip {
  private paws: Paw[];
  private weight = 1;
  private held: Held[];

  constructor(model: Object3D) {
    const bones: Bone[] = [];
    model.traverse((o) => { if ((o as Bone).isBone) bones.push(o as Bone); });
    this.held = bones.filter(b => /^(arm|finger)\d+[LR]/.test(b.name)).map(b => new Held(b));
    this.paws = (['R', 'L'] as const).map((tag, i) => {
      const bone = (name: string): Bone => {
        const found = bones.find(b => b.name.startsWith(name + tag));
        if (!found) throw new Error(`dragon.glb: no bone ${name}${tag}`);
        return found;
      };
      const [upper, fore, hand] = [bone('arm1'), bone('arm2'), bone('arm3')];
      const side = tag === 'L' ? 1 : -1;
      const [x, y, z] = G.paws[i];
      const y3 = new Vector3(G.hand[0] * side, -G.hand[1], G.hand[2]).normalize(); // where the fingers go
      const x3 = y3.clone().cross(new Vector3(0, 1, 0)).normalize(); // back of the hand (+Z) looks up
      return {
        upper, fore, hand,
        fingers: ['001', '003', '005', '007', '009'].map(n => ({ bone: bone(`finger${n}`), curl: G.curl[0] }))
          .concat(['002', '004', '006', '008', '010'].map(n => ({ bone: bone(`finger${n}`), curl: G.curl[1] }))),
        hold: towardsPlayer(new Vector3(x, -y, 0), z),
        pole: new Vector3(G.elbow[0] * side, G.elbow[1], G.elbow[2]),
        palm: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x3, y3, x3.clone().cross(y3))),
      };
    });
  }

  /** After the clip has posed the body; `hanging` = on the perch. */
  update(dt: number, hanging: boolean, pressure = 0, shift = 0, rail: Contact | null = null): void {
    this.weight += ((hanging ? 1 : 0) - this.weight) * Math.min(1, dt * G.ease);
    if (rail) this.weight = rail.paws[0].grip;
    for (const h of this.held) h.restore();
    if (rail || this.weight >= .002) this.hold(pressure, shift, rail);
    for (const h of this.held) h.done();
  }

  private hold(pressure: number, shift: number, rail: Contact | null): void {
    for (const [i, { upper, fore, hand, fingers, hold, pole, palm }] of this.paws.entries()) {
      const paw = rail?.paws[i];
      const k = paw?.grip ?? this.weight;
      if (k < .002) continue;
      const side = Math.sign(pole.x);
      const lift = paw?.lift ?? 0;
      const open = paw?.open ?? 0;
      // The wrist clears the lip before retracting. Once planted, both
      // targets are stationary while the elbows absorb the impact.
      const tip = hold.clone();
      tip.x += side * lift * 16;
      tip.y += lift * C.wristPx;
      tip.z -= lift * 32;
      upper.updateWorldMatrix(true, true);
      const root = upper.getWorldPosition(new Vector3());
      // a body that leans back must not pull the paw off the frame: the arm gets a little longer
      const reach = root.distanceTo(fore.getWorldPosition(from)) + from.distanceTo(hand.getWorldPosition(to));
      const longer = 1 + (Math.min(G.stretch, Math.max(1, (root.distanceTo(tip) * 1.02) / reach)) - 1) * k;
      for (const bone of [fore, hand]) bone.position.multiplyScalar(longer);
      upper.updateWorldMatrix(false, true);
      const elbow = fore.getWorldPosition(new Vector3());
      const wrist = hand.getWorldPosition(new Vector3());
      const bend = elbowAt(root, tip, root.distanceTo(elbow), elbow.distanceTo(wrist), pole);
      point(upper, bend, k);
      point(fore, tip, k);
      rotate(hand, palm, k);
      hand.rotateX(.26 * open * k);
      const load = Math.max(0, pressure + side * shift * .65 + (paw?.press ?? 0) * 1.65);
      for (const [j, { bone, curl }] of fingers.entries()) {
        const flex = scene3d.dragon.life.gripCurl * load * (j >= 5 ? 1 : .46);
        const ray = [-.52, 0, .52, -1, 1][j % 5];
        if (j < 5) bone.rotateZ(side * C.splay * ray * open * k);
        bone.rotateX(-(curl * (1 - 1.32 * open) + flex) * k);
      }
    }
  }
}
