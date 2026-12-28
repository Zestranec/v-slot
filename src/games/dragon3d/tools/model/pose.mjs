import { Matrix4, Quaternion, Vector3 } from 'three';

const PATHS = { translation: 't', rotation: 'r', scale: 's' };

/** Reads local poses out of a clip: `at(node, time)` → { t, r, s }. */
export function clipReader(clip) {
  const tracks = new Map();
  for (const c of clip.listChannels()) {
    const s = c.getSampler();
    if (!tracks.has(c.getTargetNode())) tracks.set(c.getTargetNode(), {});
    tracks.get(c.getTargetNode())[PATHS[c.getTargetPath()]] = { times: s.getInput().getArray(), out: s.getOutput() };
  }
  const read = ({ times, out }, time) => {
    let i = 0;
    while (i < times.length - 1 && times[i + 1] <= time) i++;
    const a = out.getElement(i, []);
    if (i === times.length - 1 || time <= times[0]) return a;
    const b = out.getElement(i + 1, []), k = (time - times[i]) / (times[i + 1] - times[i]);
    if (a.length === 4) return new Quaternion(...a).slerp(new Quaternion(...b), k).toArray();
    return a.map((x, n) => x + (b[n] - x) * k);
  };
  let end = 0;
  for (const s of clip.listSamplers()) end = Math.max(end, s.getInput().getArray().at(-1));
  return {
    end,
    at(node, time) {
      const tr = tracks.get(node) ?? {};
      return {
        t: tr.t ? read(tr.t, time) : node.getTranslation(),
        r: tr.r ? read(tr.r, time) : node.getRotation(),
        s: tr.s ? read(tr.s, time) : node.getScale(),
      };
    },
  };
}

/** Replaces the tracks of `node` in `clip` by samples of `pose(time)` → { t, r, s }. */
export function bake(doc, clip, node, end, pose, fps = 15) {
  for (const c of clip.listChannels()) if (c.getTargetNode() === node) c.dispose();
  const n = Math.round(end * fps);
  const times = Array.from({ length: n + 1 }, (_, i) => (i * end) / n);
  const poses = times.map(pose);
  const buffer = doc.getRoot().listBuffers()[0];
  const input = doc.createAccessor().setType('SCALAR').setBuffer(buffer).setArray(new Float32Array(times));
  for (const [path, key] of Object.entries(PATHS)) {
    if (key === 'r') poses.forEach((p, i) => { if (i && p.r.reduce((s, x, k) => s + x * poses[i - 1].r[k], 0) < 0) p.r = p.r.map(x => -x); });
    const output = doc.createAccessor().setType(key === 'r' ? 'VEC4' : 'VEC3').setBuffer(buffer).setArray(new Float32Array(poses.flatMap(p => p[key])));
    const sampler = doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation('LINEAR');
    clip.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
  }
}

/**
 * Local rotations of a bone chain that make each bone (its +Y) point along a
 * direction given in the space of the chain's parent, with the least twist
 * against the rotations `from`.
 */
export function pointChain(from, dirs) {
  const world = new Quaternion();
  const was = new Quaternion();
  return from.map((q, i) => {
    was.multiply(new Quaternion(...q));
    const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0).applyQuaternion(was), dirs[i].clone().normalize());
    const goal = turn.multiply(was);
    const local = world.clone().invert().multiply(goal);
    world.copy(goal);
    return local.toArray();
  });
}

/** Rotation that takes model-space directions into a joint's bind space. */
export function intoBind(inverseBind) {
  const q = new Quaternion();
  new Matrix4().fromArray(inverseBind).decompose(new Vector3(), q, new Vector3());
  return q;
}
