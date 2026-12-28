/** Plain-array view of the dragon's skinned mesh: read, edit, write back. */
export function readMesh(doc) {
  const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const get = (name) => prim.getAttribute(name);
  const verts = [];
  for (let i = 0; i < get('POSITION').getCount(); i++) {
    verts.push({
      p: get('POSITION').getElement(i, []), n: get('NORMAL').getElement(i, []), uv: get('TEXCOORD_0').getElement(i, []),
      j: get('JOINTS_0').getElement(i, []), w: get('WEIGHTS_0').getElement(i, []),
    });
  }
  const idx = prim.getIndices().getArray();
  const tris = [];
  for (let t = 0; t < idx.length; t += 3) tris.push([idx[t], idx[t + 1], idx[t + 2]]);
  return { prim, verts, tris };
}

/** Unused vertices are dropped; tangents too (three.js derives them from the UVs). */
export function writeMesh(doc, { prim, verts, tris }) {
  const at = new Map();
  const kept = [];
  for (const i of tris.flat()) if (!at.has(i)) { at.set(i, kept.length); kept.push(verts[i]); }
  const buffer = doc.getRoot().listBuffers()[0];
  const put = (name, type, Type, key) => prim.setAttribute(name, doc.createAccessor().setType(type).setBuffer(buffer).setArray(new Type(kept.flatMap(v => v[key]))));
  put('POSITION', 'VEC3', Float32Array, 'p');
  put('NORMAL', 'VEC3', Float32Array, 'n');
  put('TEXCOORD_0', 'VEC2', Float32Array, 'uv');
  put('JOINTS_0', 'VEC4', Uint16Array, 'j');
  put('WEIGHTS_0', 'VEC4', Float32Array, 'w');
  prim.setAttribute('TANGENT', null);
  prim.setIndices(doc.createAccessor().setType('SCALAR').setBuffer(buffer).setArray(new Uint32Array(tris.flat().map(i => at.get(i)))));
}

/** Same place = same point, whatever the UV seams do. */
export const spot = (v) => v.p.map(x => (Math.abs(x) < 5e-4 ? 0 : x).toFixed(3)).join();

/** UV islands: lists of triangles that share vertices. */
export function islands({ verts, tris }) {
  const parent = verts.map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  for (const [a, b, c] of tris) { parent[find(a)] = find(b); parent[find(b)] = find(c); }
  const out = new Map();
  for (const t of tris) { const k = find(t[0]); if (!out.has(k)) out.set(k, []); out.get(k).push(t); }
  return [...out.values()];
}

/** Closed loops of open edges (vertex indices, in the direction a filling triangle needs). */
export function holes(verts, tris) {
  const open = new Map();
  for (const t of tris) for (let k = 0; k < 3; k++) open.set(`${spot(verts[t[k]])}|${spot(verts[t[(k + 1) % 3]])}`, [t[k], t[(k + 1) % 3]]);
  const next = new Map();
  for (const [k, [a, b]] of open) if (!open.has(k.split('|').reverse().join('|'))) next.set(spot(verts[b]), a);
  const from = new Map([...next].map(([k, a]) => [k, { to: a }]));
  const loops = [];
  while (from.size) {
    const loop = [];
    let k = from.keys().next().value;
    while (from.has(k)) { const { to } = from.get(k); from.delete(k); loop.push(to); k = spot(verts[to]); }
    if (loop.length > 2) loops.push(loop);
  }
  return loops;
}

/** Fan over a hole; returns the index of its middle vertex. */
export function fill({ verts, tris }, loop) {
  const ring = loop.map(i => verts[i]);
  const mean = (key) => ring[0][key].map((_, k) => ring.reduce((s, v) => s + v[key][k], 0) / ring.length);
  const mid = verts.push({ p: mean('p'), n: mean('n'), uv: mean('uv'), j: [...ring[0].j], w: [...ring[0].w] }) - 1;
  loop.forEach((a, i) => tris.push([a, loop[(i + 1) % loop.length], mid]));
  return mid;
}

/**
 * Closes a hole with a patch of its own: skin painted like the round spot
 * `uv` (centre, radius) of the texture. The ragged rim is first drawn in by `pull`.
 */
export function patch(mesh, loop, { uv: [u, v, r], pull }) {
  const { verts } = mesh;
  const mean = [0, 1, 2].map(k => loop.reduce((s, i) => s + verts[i].p[k], 0) / loop.length);
  const rim = new Set(loop.map(i => spot(verts[i])));
  for (const i of new Set(mesh.tris.flat())) if (rim.has(spot(verts[i]))) verts[i].p = verts[i].p.map((x, k) => x + (mean[k] - x) * pull);
  const ring = loop.map((i, k) => {
    const a = (k / loop.length) * Math.PI * 2;
    return verts.push({ ...verts[i], p: [...verts[i].p], uv: [u + r * Math.cos(a), v + r * Math.sin(a)] }) - 1;
  });
  verts[fill(mesh, ring)].uv = [u, v];
  return ring;
}

/** Smooth normals for the vertices at the given places. */
export function smooth({ verts, tris }, places) {
  const sum = new Map([...places].map(k => [k, [0, 0, 0]]));
  for (const t of tris) {
    const [a, b, c] = t.map(i => verts[i].p);
    const u = b.map((x, k) => x - a[k]), v = c.map((x, k) => x - a[k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const i of t) sum.get(spot(verts[i]))?.forEach((x, k, s) => { s[k] = x + n[k]; });
  }
  for (const v of verts) {
    const n = sum.get(spot(v));
    if (n) { const l = Math.hypot(...n) || 1; v.n = n.map(x => x / l); }
  }
}
