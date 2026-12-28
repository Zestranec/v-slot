import { CatmullRomCurve3, Vector3 } from 'three';

/** Texture rectangle of a part: x, y, w, h in px of the 1024 px wide atlas (`skin.mjs` paints them). */
export const PATCH_AT = { horn: [4, 1032, 256, 56], spike: [268, 1032, 128, 56], scute: [4, 1096, 256, 56], dark: [404, 1032, 40, 40], scales: [520, 1032, 240, 240] };
export const at = ([x, y, w, h], u, v) => [(x + 2 + u * (w - 4)) / 1024, (y + 2 + v * (h - 4)) / 1024];

/** Where a ray from inside the body leaves it: place, and the bones of the skin there. */
export function surface({ verts }, tris, from, dir) {
  const d = dir.clone().normalize();
  const [a, e1, e2, p, s, q] = Array.from({ length: 6 }, () => new Vector3());
  let best = null;
  for (const t of tris) {
    a.fromArray(verts[t[0]].p); e1.fromArray(verts[t[1]].p).sub(a); e2.fromArray(verts[t[2]].p).sub(a);
    const det = e1.dot(p.crossVectors(d, e2));
    if (Math.abs(det) < 1e-9) continue;
    s.copy(from).sub(a);
    const u = s.dot(p) / det, v = d.dot(q.crossVectors(s, e1)) / det, k = e2.dot(q) / det;
    if (u < -1e-4 || v < -1e-4 || u + v > 1.0001 || k <= 0 || (best && k <= best.k)) continue;
    const near = verts[t[u > 0.5 ? 1 : v > 0.5 ? 2 : 0]];
    best = { k, j: near.j, w: near.w };
  }
  return best && { p: from.clone().addScaledVector(d, best.k), j: best.j, w: best.w };
}

/** A horn or a spike: a round tube along a curve. `points`: [x, y, z, radius]; `rings` > 0 = ridges around it. */
export function tube({ verts, tris }, { points, skin, patch, sides = 6, steps = 5, ridges = 0, flat = 1 }) {
  const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)));
  const { tangents, normals, binormals } = curve.computeFrenetFrames(steps);
  const first = verts.length;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, c = curve.getPoint(t);
    const k = t * (points.length - 1), n = Math.min(points.length - 2, Math.floor(k));
    const swell = ridges ? 1 + 0.13 * (1 - ((t * ridges) % 1)) * (1 - t) : 1;
    const r = (points[n][3] + (points[n + 1][3] - points[n][3]) * (k - n)) * swell;
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const out = normals[i].clone().multiplyScalar(Math.cos(a) * flat).addScaledVector(binormals[i], Math.sin(a));
      verts.push({
        p: c.clone().addScaledVector(out, r).toArray(), n: out.clone().addScaledVector(tangents[i], 0.15).normalize().toArray(),
        uv: at(PATCH_AT[patch], t, Math.abs(1 - (2 * s) / sides)), j: [...skin.j], w: [...skin.w],
      });
    }
  }
  for (let i = 0; i < steps; i++) {
    for (let s = 0; s < sides; s++) {
      const a = first + i * (sides + 1) + s, b = a + sides + 1;
      tris.push([a, a + 1, b], [a + 1, b + 1, b]);
    }
  }
}

/** Overlapping plates along the underside of the neck; `point` = how far their middles reach ahead (V shape). `line`: axis points from the chin to the chest. */
export function scutes(mesh, body, { line, plates, arc, lift, point = 0, sides = 10 }) {
  const { verts, tris } = mesh;
  const axis = new CatmullRomCurve3(line.map(p => new Vector3(...p)));
  const row = (t0, raise) => {
    return Array.from({ length: sides + 1 }, (_, s) => {
      const k = s / sides, a = (k * 2 - 1) * arc, t = Math.min(1, t0 + (point * (1 - Math.abs(k * 2 - 1))) / plates);
      const from = axis.getPoint(t), along = axis.getTangent(t);
      const right = new Vector3(1, 0, 0), down = right.clone().cross(along).normalize();
      if (down.y > 0) down.negate();
      const dir = down.clone().multiplyScalar(Math.cos(a)).addScaledVector(right, Math.sin(a));
      const hit = surface(mesh, body, from, dir);
      if (!hit) return null;
      const edge = Math.sin(k * Math.PI) ** 0.5; // the plates sink into the scales at their sides
      return { ...hit, p: hit.p.addScaledVector(dir, raise * edge - 0.12 * (1 - edge)), n: dir, k };
    });
  };
  for (let i = 0; i < plates; i++) {
    const rows = [row(i / plates, lift), row((i + 0.5) / plates, lift * 0.75), row((i + 1.15) / plates, lift * 0.2)];
    if (rows.flat().includes(null)) { console.log('no skin for throat plate', i, rows.map(r => r.filter(h => !h).length)); continue; }
    const first = verts.length;
    rows.forEach((r, v) => r.forEach(h => verts.push({ p: h.p.toArray(), n: h.n.toArray(), uv: at(PATCH_AT.scute, h.k, v / 2), j: [...h.j], w: [...h.w] })));
    for (let v = 0; v < 2; v++) {
      for (let s = 0; s < sides; s++) {
        const a = first + v * (sides + 1) + s, b = a + sides + 1;
        tris.push([a, b, a + 1], [a + 1, b, b + 1]);
      }
    }
  }
}

/** Triangles added since `from` whose winding disagrees with their normals are turned round. */
export function faceOut({ verts, tris }, from) {
  for (const t of tris.slice(from)) {
    const [a, b, c] = t.map(i => new Vector3(...verts[i].p));
    const n = b.sub(a).cross(c.sub(a));
    if (n.dot(new Vector3(...verts[t[0]].n)) < 0) t.reverse();
  }
}
