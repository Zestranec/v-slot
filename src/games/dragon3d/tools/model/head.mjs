import { Matrix4, Vector3 } from 'three';
import { holes, islands, patch, smooth as soften, spot } from './mesh.mjs';
import { faceOut, scutes, surface, tube } from './parts.mjs';

/** The head of the 2D game's dragon (src/games/dragon/art/source.png). Model units: x = outwards, y up, z forward. */
const HORNS = [
  { points: [[1.4, 8.6, 9.9, 1.35], [2.1, 10.6, 7.8, 1.2], [2.9, 12.1, 5.2, 0.98], [3.6, 13.8, 2.8, 0.62], [3.9, 16.2, 1.3, 0.03]], ridges: 11, steps: 33, sides: 10 },
  { points: [[2.1, 7.6, 9.4, 0.98], [3.4, 8.3, 7.3, 0.86], [4.6, 9.2, 5.2, 0.56], [5.3, 10.9, 3.8, 0.03]], ridges: 8, steps: 24, sides: 9 },
  { points: [[0.8, 9, 10.9, 0.6], [1.1, 11, 9.8, 0.48], [1.3, 13.2, 9.2, 0.03]], ridges: 6, steps: 12, sides: 7 },
];
/** Spikes: [from inside the skull], direction, length, radius. */
const CREST = [
  [[0.6, 7, 9], [0.95, 0.75, -0.35], 2, 0.42], [[0.6, 6.8, 9], [1, 0.35, -0.45], 2.6, 0.45], [[0.6, 6.4, 9], [1, -0.05, -0.5], 2.8, 0.48],
  [[0.6, 6.6, 10.4], [1, 0.1, -0.35], 1.4, 0.34], [[0.6, 6.4, 10.2], [1, -0.4, -0.3], 1.3, 0.32],
  [[0.5, 6.5, 11], [0.75, 1, -0.25], 1.5, 0.36], [[0.5, 6.5, 12.1], [0.75, 1, -0.2], 1.3, 0.32], [[0.4, 6.3, 13.2], [0.7, 1, -0.15], 1, 0.27],
  [[0.2, 6.2, 14.6], [0.25, 1, -0.2], 0.6, 0.2],
];
const JAW = [
  [[0.5, 5.2, 9.6], [0.9, -0.75, -0.6], 1.6, 0.36], [[0.5, 5, 10.8], [0.85, -0.85, -0.5], 1.4, 0.32],
  [[0.4, 4.8, 12], [0.8, -0.9, -0.45], 1.2, 0.28], [[0.3, 4.6, 13.1], [0.65, -1, -0.35], 1, 0.24],
];
/** The muzzle gets longer and heavier from here on. */
const MUZZLE = { from: 11.6, longer: 0.3, wider: 0.28, nose: 0.7 };
/** Girth of the neck by bone. */
const GIRTH = { neck1: 1.18, neck2: 1.42, nodo: 1.35, head1: 1.1 }; // nodo = the throat
const THROAT = { plates: 16, arc: 1.12, lift: 0.38, point: 0.9, sides: 12 };
const NOSTRIL = { at: [0.35, 5.6, 16], r: 0.55 };

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function paintedHead(doc, mesh) {
  const skin = doc.getRoot().listSkins()[0];
  const names = skin.listJoints().map(j => j.getName());
  const joint = (name) => names.findIndex(n => n.startsWith(name));
  const place = (name) => new Vector3().setFromMatrixPosition(new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(joint(name), [])).invert());
  const { verts } = mesh;
  const share = (v, re) => v.j.reduce((s, j, k) => s + (re.test(names[j]) ? v.w[k] : 0), 0);

  // the four yellow horns go
  const horn = (tris) => { const u = tris.flat().map(i => verts[i].uv); return u.every(([x, y]) => y > 0.785 && ((x > 0.262 && x < 0.4) || (x > 0.155 && x < 0.262 && y > 0.83))); };
  mesh.tris = islands(mesh).filter(t => !horn(t)).flat();

  // and the skull closes over their sockets
  const top = new Set();
  for (const loop of holes(verts, mesh.tris)) {
    const [y, z] = [1, 2].map(k => loop.reduce((s, i) => s + verts[i].p[k], 0) / loop.length);
    if (z < 5 || z > 13 || y < 6.5) continue;
    for (const i of patch(mesh, loop, { uv: [0.625, 1.125, 0.04], pull: 0 })) top.add(spot(verts[i]));
  }
  soften(mesh, top);

  const [chest, nape, skull] = ['neck1', 'neck2', 'head1'].map(place);
  const axis = (z) => { // centre line of the neck at a depth
    const [a, b] = z < nape.z ? [chest, nape] : [nape, skull];
    return a.clone().lerp(b, Math.max(0, Math.min(1.3, (z - a.z) / (b.z - a.z))));
  };
  for (const v of verts) {
    const [x, y, z] = v.p;
    const girth = Object.entries(GIRTH).reduce((s, [n, k]) => s + (k - 1) * share(v, new RegExp(`^${n}`)), 0);
    const headed = share(v, /^(head|ago|eye)/);
    const neck = girth * (1 - smooth(8.5, 11, z));
    if (neck > 0) {
      const c = axis(z);
      v.p[0] = x * (1 + neck);
      v.p[1] = c.y + (y - c.y) * (1 + neck);
    }
    if (headed > 0.5 && z > MUZZLE.from) {
      const k = z - MUZZLE.from;
      v.p[2] = z + k * MUZZLE.longer;
      v.p[0] *= 1 + MUZZLE.wider * smooth(0, 3, k);
      v.p[1] += MUZZLE.nose * smooth(0.6, 3, k) * smooth(4.7, 5.8, y);
    }
  }

  const body = mesh.tris.filter(t => t.every(i => share(verts[i], /^(head|ago|nodo|neck|spine)/) > 0.5));
  const from = mesh.tris.length;
  const line = [[skull.x, skull.y - 0.6, skull.z - 0.4], nape.toArray(), chest.toArray(), place('spine3').toArray()];
  for (const p of line) p[0] = 0;
  scutes(mesh, mesh.tris.slice(), { line, ...THROAT });
  const only = (name) => ({ j: [joint(name), 0, 0, 0], w: [1, 0, 0, 0] });
  for (const side of [1, -1]) {
    const flip = ([x, ...rest]) => [x * side, ...rest];
    for (const h of HORNS) tube(mesh, { ...h, points: h.points.map(flip), skin: only('head1'), patch: 'horn' });
    for (const [list, bone] of [[CREST, 'head1'], [JAW, 'ago1']]) {
      const skinned = body.filter(t => t.some(i => share(verts[i], bone === 'ago1' ? /^ago/ : /^(head|neck2)/) > 0.4));
      for (const [o, d, length, r] of list) {
        const dir = new Vector3(...flip(d)).normalize();
        const hit = surface(mesh, skinned, new Vector3(...flip(o)), dir);
        if (!hit) { console.log('no skin for a spike', o); continue; }
        const back = new Vector3(0, 0.12, -0.35);
        const p = [-0.25, 0.45, 1].map((k, i) => hit.p.clone().addScaledVector(dir, k * length).addScaledVector(back, Math.max(0, k) ** 2 * length).toArray().concat([r, r * 0.62, 0.02][i]));
        tube(mesh, { points: p, skin: only(bone), patch: 'spike', sides: 5, steps: 4, flat: 0.6 });
      }
    }
    const [nx, ny, nz] = NOSTRIL.at, r = NOSTRIL.r;
    const hit = surface(mesh, body, new Vector3(nx * side * 0.3, ny, nz - 0.4), new Vector3(side, 0.45, 0.35));
    if (hit) {
      const c = hit.p.toArray(), o = [side * 0.8, 0.5, 0.35];
      const ring = (k, rr) => [...c.map((x, i) => x + o[i] * k), rr];
      tube(mesh, { points: [ring(-0.3, r * 1.25), ring(0.05, r * 1.1), ring(0.18, r * 0.72)], skin: only('head2'), patch: 'scales', sides: 9, steps: 4, flat: 0.8 });
      tube(mesh, { points: [ring(0.15, r * 0.74), ring(0.1, r * 0.3), ring(0.08, 0.01)], skin: only('head2'), patch: 'dark', sides: 9, steps: 2, flat: 0.8 });
    }
  }
  faceOut(mesh, from);
}
