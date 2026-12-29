import { Quaternion } from 'three';
import { bake, clipReader } from './pose.mjs';

/** Share of the trunk's own movement that stays: the dragon hangs by its paws, only neck and head act freely. */
const KEEP = { idle: 0.3, roar: 0.25 };

/** The chest and everything it hangs on, from the root down. */
export function trunkOf(chest) {
  const line = [];
  for (let n = chest; n?.getRotation; n = n.getParentNode()) line.unshift(n);
  return line;
}

/** Calms the trunk in the clips of the perch: closer to its mean pose in idle. */
export function calmTrunk(doc, clips, chest) {
  const idle = clipReader(clips.idle);
  const samples = Array.from({ length: 32 }, (_, i) => (idle.end * i) / 32);
  for (const node of trunkOf(chest)) {
    const poses = samples.map(t => idle.at(node, t));
    const mean = (key) => poses[0][key].map((_, k) => poses.reduce((s, p) => s + p[key][k] * (key === 'r' && dot(p.r, poses[0].r) < 0 ? -1 : 1), 0) / poses.length);
    const [t0, r0] = [mean('t'), new Quaternion(...mean('r')).normalize()];
    for (const [name, keep] of Object.entries(KEEP)) {
      const read = clipReader(clips[name]);
      bake(doc, clips[name], node, read.end, (time) => {
        const p = read.at(node, time);
        return { ...p, t: p.t.map((x, k) => t0[k] + (x - t0[k]) * keep), r: r0.clone().slerp(new Quaternion(...p.r), keep).toArray() };
      });
    }
  }
}

const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
