import {
  type BufferGeometry, CapsuleGeometry, CatmullRomCurve3, ConeGeometry, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, OctahedronGeometry,
  Path, PlaneGeometry, SphereGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { config } from '../config';
import { darkGold, gold, ruby } from '../gl/materials';
import { hornGeometry, rect, roundRectPath } from '../gl/shapes';

const X = config.reelOffsetX, Y = config.reelOffsetY!, W = config.reelAreaWidth - config.symbol.gap, H = config.reelAreaHeight - config.symbol.gap;

const plain = (g: BufferGeometry): BufferGeometry => {
  const out = g.index ? g.toNonIndexed() : g;
  out.deleteAttribute('uv');
  return out;
};

/** Hollow rectangle around the reels, `a` px outside … `b` px inside the window edge. */
function border(a: number, b: number, depth: number, bevel: number, z: number): BufferGeometry {
  const s = rect(X - a, -(Y + H) - a, W + a * 2, H + a * 2, 12 + a);
  s.holes.push(roundRectPath(new Path(), X + b, -(Y + H) + b, W - b * 2, H - b * 2, 5));
  const g = new ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 8 });
  g.translate(0, 0, z);
  return plain(g);
}

/** Horned scroll for a corner (drawn for the top left; mirrored by `sx`, `sy`). */
function cornerPiece(sx: number, sy: number): BufferGeometry[] {
  const cx = sx > 0 ? X - 6 : X + W + 6;
  const cy = sy > 0 ? -(Y - 6) : -(Y + H + 6);
  const curve = (pts: [number, number, number][]) => new CatmullRomCurve3(pts.map(([x, y, z]) => new Vector3(cx + x * sx, cy + y * sy, z)));
  const tube = (pts: [number, number, number][], r: number) => plain(hornGeometry(curve(pts), r));
  return [
    tube([[2, 0, 8], [22, 10, 16], [48, 9, 18], [64, 20, 14], [58, 31, 10]], 7),
    tube([[0, -2, 8], [-9, -22, 14], [-6, -50, 14], [-15, -68, 10]], 6.5),
    tube([[4, 2, 12], [-6, 14, 22], [2, 28, 24], [16, 33, 18]], 6),
    plain(new SphereGeometry(10.5, 18, 12).translate(cx, cy, 14)),
  ];
}

/** 3D gold frame with horned corners, rubies, drum separators and the dark well behind the reels. */
export function buildReelFrame(): Group {
  const g = new Group();
  const back = new Mesh(new PlaneGeometry(W + 10, H + 10), new MeshStandardMaterial({ color: 0x0b0409, roughness: 0.9 }));
  back.position.set(X + W / 2, -(Y + H / 2), -58);

  const shine: BufferGeometry[] = [border(13, 0, 7, 3, -4), ...cornerPiece(1, 1), ...cornerPiece(-1, 1), ...cornerPiece(1, -1), ...cornerPiece(-1, -1)];
  for (let i = 1; i < config.grid.cols; i++) {
    shine.push(plain(new CapsuleGeometry(1.7, H - 8, 4, 8).translate(X + i * config.reelWidth - config.symbol.gap / 2, -(Y + H / 2), 1)));
  }
  // beading along the border
  const bead = (x: number, y: number) => shine.push(plain(new SphereGeometry(2.6, 8, 6).translate(x, -y, 7)));
  for (let k = 1; k < 24; k++) if (k < 10 || k > 14) { bead(X + (W * k) / 24, Y - 7); bead(X + (W * k) / 24, Y + H + 7); }
  for (let k = 1; k < 24; k++) if (k % 6) { bead(X - 7, Y + (H * k) / 24); bead(X + W + 7, Y + (H * k) / 24); }
  // spikes along the top edge around the middle stone
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const c = new ConeGeometry(5 - i * 0.7, 26 - i * 4, 8).rotateZ(-s * (0.5 + i * 0.32));
      shine.push(plain(c.translate(X + W / 2 + s * (20 + i * 11), -(Y - 16) + 5 - i * 2.5, 8)));
    }
  }
  const stones = [
    new OctahedronGeometry(12).scale(1, 1.25, 0.8).translate(X + W / 2, -(Y - 9), 14),
    new OctahedronGeometry(9).scale(1.3, 0.8, 0.7).translate(X + W / 2, -(Y + H + 7), 10),
    ...[0.25, 0.5, 0.75].flatMap(k => [X - 7, X + W + 7].map(x => new OctahedronGeometry(6).scale(0.7, 1.5, 0.8).translate(x, -(Y + H * k), 9))),
  ].map(plain);
  g.add(back, new Mesh(border(17, -7, 6, 3, -14), darkGold), new Mesh(mergeGeometries(shine), gold), new Mesh(mergeGeometries(stones), ruby));
  return g;
}
