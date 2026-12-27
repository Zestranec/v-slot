import { CylinderGeometry, Group, IcosahedronGeometry, InstancedMesh, MeshStandardMaterial, Object3D, OctahedronGeometry } from 'three';
import { darkGold, gold } from '../gl/materials';

export const coinGeometry = (r: number) => new CylinderGeometry(r, r, r * 0.26, 18).rotateX(Math.PI / 2);

const GEMS = [0xe01428, 0x1c6cff, 0x18c060, 0xb030ff];

/** Heaps of real coins and gems in the bottom corners, in front of the lava (game px space). */
export function buildTreasure(width: number, bottom: number): Group {
  const g = new Group();
  const heap = 230;
  const coins = new InstancedMesh(coinGeometry(12), gold, heap * 2);
  const gems = new InstancedMesh(new OctahedronGeometry(10), new MeshStandardMaterial({ roughness: 0.06, metalness: 0.35, flatShading: true }), 14);
  const o = new Object3D();
  let n = 0;
  const place = (side: 0 | 1, i: number, total: number, lift: number) => {
    // uniform over a mound: denser and higher in the corner
    const d = Math.sqrt((i + 0.5) / total);
    const across = d * 176 * Math.random() ** 0.8;
    const h = 62 * Math.max(0, 1 - across / 176) ** 1.5;
    const y = bottom + 10 - h * Math.random() ** 0.35 - lift;
    const x = side ? width + 6 - across : across - 6;
    o.position.set(x, -y, -34 + (1 - (bottom - y) / 80) * 46 + Math.random() * 6);
    o.rotation.set(-0.75 + (Math.random() - 0.5) * 1.1, (Math.random() - 0.5) * 1.1, Math.random() * 6);
    o.updateMatrix();
  };
  for (const side of [0, 1] as const) {
    for (let i = 0; i < heap; i++) {
      place(side, i, heap, 0);
      coins.setMatrixAt(n++, o.matrix);
    }
  }
  const tint = gems.material as MeshStandardMaterial;
  for (let i = 0; i < gems.count; i++) {
    place((i % 2) as 0 | 1, i, gems.count, 5);
    gems.setMatrixAt(i, o.matrix);
    gems.setColorAt(i, tint.color.clone().set(GEMS[i % GEMS.length]));
  }
  // a dark core so no background shows between the coins
  const core = new InstancedMesh(new IcosahedronGeometry(1, 2), darkGold, 2);
  [0, width].forEach((x, i) => {
    o.position.set(x, -bottom - 8, -52);
    o.rotation.set(0, 0, 0);
    o.scale.set(120, 34, 24);
    o.updateMatrix();
    core.setMatrixAt(i, o.matrix);
  });
  for (const m of [coins, gems, core]) m.frustumCulled = false;
  g.add(core, coins, gems);
  return g;
}
