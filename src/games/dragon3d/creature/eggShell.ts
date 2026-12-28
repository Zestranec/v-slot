import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';

/** Egg of the symbol art, px: half width, half height, its centre above the centre of the cell; the art is projected onto it from the front. */
export const EGG = { rx: 31, ry: 34.5, y: 7 };
/** Where the painted egg sits in the symbol art (0..1 of its width / height, from the bottom left). */
const ART = { x: 0.508, y: 0.58, rx: 0.254, ry: 0.385 };
const TEETH = 9;
const SHARDS = 6;

/** Height of the crack around the egg (angle from the bottom, 0..PI): a zigzag. */
export function crackAt(phi: number): number {
  const x = (((phi / (Math.PI * 2)) * TEETH) % 1 + 1) % 1;
  return Math.PI * (0.5 + 0.09 * (Math.abs(x * 2 - 1) * 2 - 1));
}

/** Piece of the shell between two angles around the axis and two heights. */
function piece(from: number, to: number, low: (phi: number) => number, high: (phi: number) => number): BufferGeometry {
  const nx = Math.max(6, Math.round(((to - from) / (Math.PI * 2)) * TEETH * 6)), ny = 10;
  const pos: number[] = [], normal: number[] = [], uv: number[] = [], index: number[] = [];
  for (let i = 0; i <= nx; i++) {
    const phi = from + ((to - from) * i) / nx;
    for (let j = 0; j <= ny; j++) {
      const k = low(phi) + ((high(phi) - low(phi)) * j) / ny;
      const r = Math.sin(k) * (1 + 0.13 * Math.cos(k)); // wide below, narrow on top
      const x = Math.sin(phi) * r, z = Math.cos(phi) * r, y = -Math.cos(k);
      pos.push(x * EGG.rx, y * EGG.ry, z * EGG.rx);
      const n = new Vector3(x / EGG.rx, y / EGG.ry, z / EGG.rx).normalize();
      normal.push(n.x, n.y, n.z);
      uv.push(ART.x + x * ART.rx, ART.y + y * ART.ry);
      if (i < nx && j < ny) {
        const a = i * (ny + 1) + j, b = a + ny + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const g = new BufferGeometry().setIndex(index);
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return g;
}

/** The egg cut along its crack: a cup below, shards on top (together they close without a gap). */
export function eggShell(): { cup: BufferGeometry; shards: BufferGeometry[] } {
  const turn = Math.PI * 2;
  return {
    cup: piece(0, turn, () => 0, crackAt),
    shards: Array.from({ length: SHARDS }, (_, i) => piece((i / SHARDS) * turn, ((i + 1) / SHARDS) * turn, crackAt, () => Math.PI)),
  };
}
