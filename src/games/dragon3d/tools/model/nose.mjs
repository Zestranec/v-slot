import { fill, holes, smooth, spot } from './mesh.mjs';

/** The horn: vertices of the snout above this line of its profile (model units: y up, z forward). */
const inHorn = ([x, y, z]) => Math.abs(x) < 0.6 && z > 15.9 && (z - 16.9) * 0.55 + (y - 5.95) * 0.83 > 0.19;
/** The stump is pressed down to this ball: a rounded nose. */
const BALL = { y: 4.85, z: 14.82, r: 1.62 };

/** Cuts the horn off the nose and closes the scales over it. */
export function removeNoseHorn(mesh) {
  const { verts } = mesh;
  mesh.tris = mesh.tris.filter(t => !t.some(i => inHorn(verts[i].p)));
  const near = ([, y, z]) => z > 15.8 && y > 4.5;
  const loop = holes(verts, mesh.tris).filter(l => l.every(i => near(verts[i].p))).sort((a, b) => b.length - a.length)[0];
  if (!loop) throw new Error('nose horn: no stump found');
  const mid = fill(mesh, loop);
  verts[mid].p[0] = 0;
  const used = new Set(mesh.tris.flat());
  const places = new Set();
  for (const i of used) {
    const v = verts[i];
    if (!near(v.p) || Math.abs(v.p[0]) > 0.75) continue;
    const dy = v.p[1] - BALL.y, dz = v.p[2] - BALL.z, l = Math.hypot(dy, dz, v.p[0]);
    if (l > BALL.r || i === mid) { v.p[1] = BALL.y + (dy * BALL.r) / l; v.p[2] = BALL.z + (dz * BALL.r) / l; }
    places.add(spot(v));
  }
  smooth(mesh, places);
}
