import { Matrix4, Quaternion, Vector3 } from 'three';
import { clipReader } from './pose.mjs';

/** Two more fingers a paw (the model has three): copies of the middle one on bones of their own. across, along, lift = shift of its root. */
const EXTRA = [
  { ids: ['007', '008'], angle: -0.8, across: 1.5, along: -0.75, size: 0.86 }, // thumb
  { ids: ['009', '010'], angle: 0.75, across: -2, along: 0.3, lift: 0.5, size: 0.72 }, // little finger
];
/** Front paws are bigger than on the wyvern. */
const PAW = 1.08;

export function fiveFingers(doc, mesh) {
  const skin = doc.getRoot().listSkins()[0];
  const joints = skin.listJoints();
  const names = joints.map(j => j.getName());
  const ibm = joints.map((_, i) => skin.getInverseBindMatrices().getElement(i, []));
  const idle = clipReader(doc.getRoot().listAnimations().find(a => a.getName() === 'idle'));
  const { verts } = mesh;
  const share = (t, re) => t.reduce((s, i) => s + verts[i].j.reduce((q, j, k) => q + (re.test(names[j]) ? verts[i].w[k] : 0), 0), 0) / 3;

  for (const tag of ['L', 'R']) {
    const wrist = new Vector3().setFromMatrixPosition(new Matrix4().fromArray(ibm[names.findIndex(n => n.startsWith(`arm3.${tag}`))]).invert());
    const paw = new RegExp(`^(arm3|finger\\.\\d+)\\.${tag}`);
    for (const i of new Set(mesh.tris.filter(t => share(t, paw) > 0).flat())) {
      const k = share([i, i, i], paw) * (PAW - 1);
      verts[i].p = verts[i].p.map((x, n) => x + (x - wrist.getComponent(n)) * k);
    }
    for (const [kind, front] of [['finger', true], ['leg_finger', false]]) {
      const middle = ['003', '004'].map(n => names.findIndex(x => x.startsWith(`${kind}.${n}.${tag}`)));
      const own = mesh.tris.filter(t => share(t, new RegExp(`^${kind}\\.00[34]\\.${tag}`)) > 0.5);
      for (const { ids, angle, across, along, lift = 0, size } of EXTRA) {
        const side = tag === 'L' ? 1 : -1;
        const [base, tip] = middle.map(i => idle.at(joints[i], 0));
        // the front paw spreads round its back (Z), the foot round X
        const turn = new Quaternion().setFromAxisAngle(front ? new Vector3(0, 0, side) : new Vector3(1, 0, 0), angle);
        const shift = front ? [across * side, along, lift] : [0, along, -across * 0.85];
        const nodes = [
          doc.createNode(`${kind}.${ids[0]}.${tag}`).setTranslation(base.t.map((x, k) => x + shift[k])).setRotation(turn.multiply(new Quaternion(...base.r)).toArray()).setScale([size, size, size]),
          doc.createNode(`${kind}.${ids[1]}.${tag}`).setTranslation(tip.t).setRotation(tip.r),
        ];
        joints[middle[0]].getParentNode().addChild(nodes[0]);
        nodes[0].addChild(nodes[1]);
        const first = ibm.length;
        nodes.forEach((n, k) => { skin.addJoint(n); ibm.push(ibm[middle[k]]); });
        const at = new Map();
        mesh.tris.push(...own.map(t => t.map((i) => {
          // what is not finger skin follows the finger's root
          if (!at.has(i)) at.set(i, verts.push({ ...verts[i], j: verts[i].j.map(j => (j === middle[1] ? first + 1 : first)) }) - 1);
          return at.get(i);
        })));
      }
    }
  }
  skin.setInverseBindMatrices(doc.createAccessor().setType('MAT4').setBuffer(doc.getRoot().listBuffers()[0]).setArray(new Float32Array(ibm.flat())));
}
