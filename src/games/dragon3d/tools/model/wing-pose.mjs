import { Matrix4, Quaternion, Vector3 } from 'three';
import { pointChain } from './pose.mjs';

/** Folded wing: upper arm, forearm, hand (x = outwards, y up, z forward); the fingers lie back along the forearm. */
export const FOLDED = [[0.55, 0.3, -0.78], [0.5, 0.5, 0.7], [0.3, 0.6, 0.75]];
/** Breathing of the folded wings: how far the directions sway. */
const SWAY = 0.07;
/** Roar: share of the clip where the wings start to open, are open, start to fold, are folded. */
const OPEN = [0.12, 0.34, 0.72, 0.98];
/** Moments of the flight clip (share) the open wings beat between. */
const BEAT = [0.5, 0.06];

const matrix = ({ t, r, s }) => new Matrix4().compose(new Vector3(...t), new Quaternion(...r), new Vector3(...s));
const ease = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const mix = (a, b, k) => ({
  t: a.t.map((x, i) => x + (b.t[i] - x) * k),
  r: new Quaternion(...a.r).slerp(new Quaternion(...b.r), k).toArray(),
  s: a.s.map((x, i) => x + (b.s[i] - x) * k),
});

/**
 * Pose of one wing bone in a clip. Flight keeps the authored wing beat, idle
 * folds the wings over the back, the roar throws them open.
 * `arm` = shoulder, arm1, arm2, arm3; `hand` = [FK.arm, IK.hand]: the fingers
 * hang on that second chain, so it has to follow the posed hand.
 */
export function wingPoser({ read, arm, hand, inChest }) {
  const rest = arm.map(b => read.idle.at(b, 0));
  const chain = (poses) => poses.reduce((m, p) => m.multiply(matrix(p)), new Matrix4());
  const [fk, ik] = hand.map(b => read.idle.at(b, 0));
  const grip = chain(rest).invert().multiply(chain([rest[0], fk, ik]));
  const toArm = new Quaternion(...rest[0].r).invert();

  const folded = (node, phase) => {
    const i = arm.indexOf(node);
    if (i === 0) return { ...rest[0] };
    if (i < 0 && node !== hand[1]) return read.idle.at(node, 0);
    const a = SWAY * Math.sin(phase);
    const dirs = FOLDED.map(([x, y, z], k) => inChest([x + a, y + a * (k ? 0.5 : 1), z]).applyQuaternion(toArm));
    const turns = pointChain(rest.slice(1).map(p => p.r), dirs);
    if (i > 0) return { ...rest[i], r: turns[i - 1] };
    const posed = [rest[0], ...turns.map((r, k) => ({ ...rest[k + 1], r }))];
    const [t, r, s] = [new Vector3(), new Quaternion(), new Vector3()];
    chain([rest[0], fk]).invert().multiply(chain(posed)).multiply(grip).decompose(t, r, s);
    return { t: t.toArray(), r: r.toArray(), s: s.toArray() };
  };

  return (clip, node, time) => {
    if (clip === 'fly') return read.fly.at(node, time);
    const x = time / read[clip].end;
    const rested = folded(node, x * Math.PI * 4);
    if (clip !== 'roar') return rested;
    const open = ease(OPEN[0], OPEN[1], x) * (1 - ease(OPEN[2], OPEN[3], x));
    return mix(rested, read.fly.at(node, read.fly.end * (BEAT[0] + BEAT[1] * Math.sin(x * Math.PI * 8))), open);
  };
}
