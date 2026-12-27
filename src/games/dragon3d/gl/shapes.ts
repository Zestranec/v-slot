import { type BufferGeometry, type Curve, ExtrudeGeometry, Path, Shape, TubeGeometry, Vector3 } from 'three';

/** Icon outlines (unit radius ≈ 1, y up) and extrusion helpers for the 3D buttons and the reel frame. */
export function roundRectPath<T extends Path>(p: T, x: number, y: number, w: number, h: number, r: number): T {
  p.moveTo(x + r, y);
  p.lineTo(x + w - r, y);
  p.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  p.lineTo(x + w, y + h - r);
  p.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  p.lineTo(x + r, y + h);
  p.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  p.lineTo(x, y + r);
  p.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return p;
}

export const rect = (x: number, y: number, w: number, h: number, r = 0.06) => roundRectPath(new Shape(), x, y, w, h, r);

const poly = (pts: [number, number][]): Shape => {
  const s = new Shape();
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  return s;
};

const circle = (x: number, y: number, r: number): Shape => {
  const s = new Shape();
  s.absarc(x, y, r, 0, Math.PI * 2, false);
  return s;
};

/** Clockwise arc arrow from angle a0 down to a1 (radians). */
function arcArrow(r: number, w: number, a0: number, a1: number, head: number): Shape[] {
  const s = new Shape();
  s.absarc(0, 0, r + w / 2, a0, a1, true);
  s.absarc(0, 0, r - w / 2, a1, a0, false);
  s.closePath();
  const [c, n] = [Math.cos(a1), Math.sin(a1)];
  const dir: [number, number] = [n, -c]; // clockwise tangent
  const tip = poly([
    [(r + head) * c, (r + head) * n], [(r - head) * c, (r - head) * n],
    [r * c + dir[0] * head * 1.45, r * n + dir[1] * head * 1.45],
  ]);
  return [s, tip];
}

function speaker(): Shape {
  return poly([[-0.62, -0.24], [-0.28, -0.24], [0.1, -0.6], [0.1, 0.6], [-0.28, 0.24], [-0.62, 0.24]]);
}

function wave(r: number, a: number): Shape {
  const s = new Shape();
  s.absarc(0.08, 0, r + 0.07, -a, a, false);
  s.absarc(0.08, 0, r - 0.07, a, -a, true);
  s.closePath();
  return s;
}

const corner = (sx: number, sy: number): Shape => poly(([
  [0.6, 0.6], [0.6, 0.16], [0.43, 0.16], [0.43, 0.43], [0.16, 0.43], [0.16, 0.6],
] as [number, number][]).map(([x, y]) => [x * sx, y * sy]));

export const ICONS = {
  spin: () => arcArrow(0.56, 0.24, Math.PI * 1.95, Math.PI * 0.32, 0.3),
  stop: () => [rect(-0.44, -0.44, 0.88, 0.88, 0.12)],
  auto: () => [...arcArrow(0.5, 0.13, Math.PI * 0.98, Math.PI * 0.18, 0.2), ...arcArrow(0.5, 0.13, Math.PI * 1.98, Math.PI * 1.18, 0.2)],
  turbo: () => [poly([[0.1, 0.72], [-0.42, -0.08], [-0.06, -0.08], [-0.2, -0.72], [0.42, 0.16], [0.05, 0.16], [0.34, 0.72]])],
  info: () => [circle(0, 0.5, 0.17), poly([[-0.26, 0.22], [0.14, 0.22], [0.14, -0.46], [0.28, -0.46], [0.28, -0.62], [-0.28, -0.62], [-0.28, -0.46], [-0.14, -0.46], [-0.14, 0.06], [-0.26, 0.06]])],
  minus: () => [rect(-0.5, -0.11, 1, 0.22)],
  plus: () => [poly([[-0.1, 0.5], [0.1, 0.5], [0.1, 0.1], [0.5, 0.1], [0.5, -0.1], [0.1, -0.1], [0.1, -0.5], [-0.1, -0.5], [-0.1, -0.1], [-0.5, -0.1], [-0.5, 0.1], [-0.1, 0.1]])],
  home: () => [poly([[-0.62, 0.02], [0, 0.6], [0.62, 0.02], [0.42, 0.02], [0.42, -0.5], [0.13, -0.5], [0.13, -0.12], [-0.13, -0.12], [-0.13, -0.5], [-0.42, -0.5], [-0.42, 0.02]])],
  sound: () => [speaker(), wave(0.36, 0.75), wave(0.62, 0.85)],
  muted: () => [speaker(), poly([[0.28, 0.24], [0.38, 0.34], [0.74, -0.02], [0.64, -0.12]]), poly([[0.28, -0.02], [0.38, -0.12], [0.74, 0.24], [0.64, 0.34]])],
  fullscreen: () => [corner(1, 1), corner(-1, 1), corner(1, -1), corner(-1, -1)],
};
export type IconName = keyof typeof ICONS;

/** Bevelled 3D icon of radius `r` px, standing on z = 0. */
export function iconGeometry(name: IconName, r: number, depth = 0.16): BufferGeometry {
  const g = new ExtrudeGeometry(ICONS[name](), {
    depth, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.035, bevelSegments: 2, curveSegments: 20,
  });
  g.scale(r, r, r);
  return g;
}

/** Horn along a curve: thick at the root, pointed at the tip. */
export function hornGeometry(curve: Curve<Vector3>, r: number, segments = 26): BufferGeometry {
  const g = new TubeGeometry(curve, segments, r, 8, false);
  const p = g.attributes.position, at = new Vector3();
  for (let i = 0; i <= segments; i++) {
    curve.getPointAt(i / segments, at);
    const k = 1 - (i / segments) ** 1.6 * 0.96;
    for (let v = i * 9; v < i * 9 + 9; v++) {
      p.setXYZ(v, at.x + (p.getX(v) - at.x) * k, at.y + (p.getY(v) - at.y) * k, at.z + (p.getZ(v) - at.z) * k);
    }
  }
  g.computeVertexNormals();
  return g;
}
