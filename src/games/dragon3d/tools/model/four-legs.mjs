import { Quaternion, Vector3 } from 'three';
import { holes, islands, patch, smooth, spot } from './mesh.mjs';
import { bake, clipReader, intoBind, pointChain } from './pose.mjs';
import { wingPoser } from './wing-pose.mjs';

/** Where a wing grows out of the back, against the shoulder of the front leg (model units, x = outwards). */
const WING_AT = [0, 3.5, -4];
/** The hand of the arm is a small claw on the wing. */
const CLAW = 0.45;
/** Front legs in flight: upper arm, forearm, paw (model space, x = outwards, y up, z forward). */
const TUCK = [[0.35, -0.75, -0.55], [0.05, -0.62, 0.78], [0, -0.95, -0.3]];

/** Skin over the holes the wing leaves in the leg: scales of the arm. */
const PATCH = { uv: [0.7, 0.73, 0.02], pull: 0.22 };

const isWing = /^(wing|CON\.wing)/;
const isArm = /^(shoulder|arm|finger)/;

/**
 * The model is a wyvern: it walks on its wings. Its arm is used twice here:
 * once as a front leg (own clips, no membrane) and once as the arm of a wing
 * that hangs on its own copy of the shoulder bones, higher on the back.
 */
export function fourLegs(doc, mesh) {
  const skin = doc.getRoot().listSkins()[0];
  const joints = skin.listJoints();
  const names = joints.map(j => j.getName());
  const clips = Object.fromEntries(doc.getRoot().listAnimations().map(c => [c.getName(), c]));
  const read = Object.fromEntries(Object.entries(clips).map(([k, c]) => [k, clipReader(c)]));

  const twin = new Map(); // node → its copy for the wing
  const ibm = joints.map((_, i) => skin.getInverseBindMatrices().getElement(i, []));
  const copy = (node) => {
    const c = doc.createNode(`fly.${node.getName()}`).setTranslation(node.getTranslation()).setRotation(node.getRotation()).setScale(node.getScale());
    twin.set(node, c);
    const i = joints.indexOf(node);
    if (i >= 0) { skin.addJoint(c); ibm.push(ibm[i]); }
    for (const child of node.listChildren()) c.addChild(copy(child));
    return c;
  };
  const chest = joints.find(j => j.getName().startsWith('spine3'));
  const toChest = intoBind(ibm[joints.indexOf(chest)]);
  const inChest = ([x, y, z], side) => new Vector3(x * side, y, z).applyQuaternion(toChest);

  for (const [side, tag] of [[1, 'L'], [-1, 'R']]) {
    const bone = (name) => joints.find(j => j.getName().startsWith(`${name}.${tag}`));
    const shoulder = bone('shoulder');
    shoulder.getParentNode().addChild(copy(shoulder));
    const move = inChest(WING_AT, side).toArray();
    const inner = (name) => [...twin.keys()].find(n => n.getName().startsWith(`${name}.${tag}`));
    const leg = ['shoulder', 'arm1', 'arm2', 'arm3'].map(bone);
    const wingPose = wingPoser({ read, tag, arm: leg, hand: ['FK.arm', 'IK.hand'].map(inner), inChest: (d) => inChest(d, side) });
    for (const [name, clip] of Object.entries(clips)) {
      const { end } = read[name];
      for (const [node, wing] of twin) {
        if (!node.getName().includes(`.${tag}`)) continue;
        bake(doc, clip, wing, end, (time) => {
          const p = wingPose(name, node, time);
          if (node === shoulder) p.t = p.t.map((x, k) => x + move[k]);
          if (node === bone('arm3')) p.s = p.s.map(x => x * CLAW);
          return p;
        });
      }
    }
    const rest = leg.map(b => read.idle.at(b, 0));
    bake(doc, clips.fly, leg[0], read.fly.end, () => rest[0]);
    const bones = leg.map((_, i) => i).slice(1);
    const base = new Quaternion(...rest[0].r);
    const swing = (time) => {
      const a = 0.12 * Math.sin((time / read.fly.end) * Math.PI * 4 + side * 0.5);
      const dirs = TUCK.map(d => inChest([d[0], d[1], d[2] + a], side).applyQuaternion(base.clone().invert()));
      return pointChain(bones.map(i => rest[i].r), dirs);
    };
    for (const i of bones) bake(doc, clips.fly, leg[i], read.fly.end, (time) => ({ ...rest[i], r: swing(time)[i - 1] }));
  }
  skin.setInverseBindMatrices(doc.createAccessor().setType('MAT4').setBuffer(doc.getRoot().listBuffers()[0]).setArray(new Float32Array(ibm.flat())));

  split(mesh, names, (i) => skin.listJoints().indexOf(twin.get(joints[i])));
}

/** Arm triangles stay with the leg bones, a copy of them and the membrane go to the wing bones. */
function split(mesh, names, twinOf) {
  const { verts } = mesh;
  const share = (tris, re) => {
    let s = 0;
    for (const i of tris.flat()) verts[i].j.forEach((j, k) => { if (re.test(names[j])) s += verts[i].w[k]; });
    return s / (tris.length * 3);
  };
  const leg = [], wing = [], body = [];
  for (const tris of islands(mesh)) {
    const w = share(tris, isWing), a = share(tris, isArm);
    (a > 0.5 && w < 0.2 ? leg : w > 0.2 ? wing : body).push(...tris);
  }
  const clone = (tris, joint) => {
    const at = new Map();
    return tris.map(t => t.map((i) => {
      if (!at.has(i)) at.set(i, verts.push({ ...verts[i], p: [...verts[i].p], n: [...verts[i].n], j: verts[i].j.map(joint) }) - 1);
      return at.get(i);
    }));
  };
  const moved = (j) => (isWing.test(names[j]) || isArm.test(names[j]) ? twinOf(j) : j);
  // leftovers of the wing on the arm: its elbow spike follows the forearm, its fingers the paw
  const onLeg = (j) => {
    if (!isWing.test(names[j])) return j;
    const [tag] = /\.[LR]/.exec(names[j]);
    return names.findIndex(n => n.startsWith(`${/^wing\.01/.test(names[j]) ? 'arm2' : 'arm3'}${tag}`));
  };
  const legs = { verts, tris: clone(leg, onLeg) };
  const places = new Set();
  for (const loop of holes(verts, legs.tris)) {
    for (const i of patch(legs, loop, PATCH)) places.add(spot(verts[i]));
  }
  smooth(legs, places);
  mesh.tris = [...body, ...legs.tris, ...clone([...leg, ...wing], moved)];
  console.log(`split: body ${body.length}, legs ${legs.tris.length}, wings ${wing.length + leg.length} triangles`);
}
