import { Euler, Quaternion } from 'three';
import { trunkOf } from './calm.mjs';

/**
 * Wings of the hanging dragon, like in the 2D art: both open, so the membranes are
 * smooth. The shape is one moment of the flight clip; the whole wing is turned at the
 * shoulder (radians, model axes x = outwards, y up, z forward; order YXZ). R, on the
 * player's left, is raised; L is spread low, so the castle and the moon stay in sight.
 */
const HOLD = { R: [0.75, 0, 0.14], L: [0.52, 0.26, -0.34] };
/** The wings breathe: how far the shoulder sways. */
const SWAY = [0.02, 0.01, 0.015];
/** The same while the dragon roars: the wings beat. */
const ROAR_SWAY = [0.08, 0.05, 0.16];
/** How much of the chest's rocking the wings do not follow (1 = none of it turns them). */
const STEADY = 1;
/** Roar: share of the clip where the wings start to beat, beat, calm down, are still. */
const OPEN = [0.12, 0.34, 0.72, 0.98];
/** Moment of the flight clip (share) with the wings open, and how far around it they beat at rest / in the roar, beats per roar. */
const BEAT = { at: 0.5, rest: 0.005, roar: 0.06, count: 4 };

const ease = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

/**
 * Pose of one wing bone in a clip. Flight keeps the authored wing beat, idle holds the
 * wings open over the reels, the roar beats them. `toChest` = model axes → the chest's.
 */
export function wingPoser({ read, tag, shoulder, toChest, chest }) {
  const side = tag === 'L' ? 1 : -1;
  const back = toChest.clone().invert();
  const line = trunkOf(chest);
  const turned = (clip, time) => line.reduce((q, n) => q.multiply(new Quaternion(...read[clip].at(n, time).r)), new Quaternion());
  const still = turned('idle', 0);
  const hold = (clip, time, phase, beat) => {
    const [x, y, z] = HOLD[tag].map((a, i) => a + SWAY[i] * Math.sin(phase + i) + ROAR_SWAY[i] * beat);
    const follow = new Quaternion().slerp(turned(clip, time).invert().multiply(still), STEADY);
    return follow.multiply(toChest).multiply(new Quaternion().setFromEuler(new Euler(x, y * side, z * side, 'YXZ'))).multiply(back);
  };

  return (clip, node, time) => {
    if (clip === 'fly') return read.fly.at(node, time);
    const x = time / read[clip].end;
    const open = clip === 'roar' ? ease(OPEN[0], OPEN[1], x) * (1 - ease(OPEN[2], OPEN[3], x)) : 0;
    const beat = Math.sin(x * Math.PI * 2 * BEAT.count) * open;
    const p = read.fly.at(node, read.fly.end * (BEAT.at + BEAT.rest * Math.sin(x * Math.PI * 2) + BEAT.roar * beat));
    if (node === shoulder) p.r = hold(clip, time, x * Math.PI * 2, beat).multiply(new Quaternion(...p.r)).toArray();
    return p;
  };
}
