import {
  type BufferGeometry, BoxGeometry, ConeGeometry, CylinderGeometry, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ridges } from './terrain';

interface Tower { x: number; z: number; r: number; h: number; roof: number }

const TOWERS: Tower[] = [
  { x: 0, z: 0, r: 1.5, h: 15.5, roof: 6 },
  { x: -2.5, z: 1.2, r: 0.95, h: 10.5, roof: 3.8 },
  { x: 2.7, z: 0.9, r: 1.05, h: 11.6, roof: 4.2 },
  { x: -4.9, z: 2, r: 1.1, h: 7.2, roof: 3.2 },
  { x: 5.1, z: 2, r: 1.15, h: 7.8, roof: 3.4 },
  { x: -1.2, z: 3.2, r: 0.7, h: 8.4, roof: 3 },
  { x: 1.5, z: 3.4, r: 0.65, h: 7.4, roof: 2.8 },
  { x: -7.2, z: 0.8, r: 0.8, h: 4.8, roof: 2.6 },
  { x: 7.4, z: 0.6, r: 0.8, h: 5.2, roof: 2.6 },
];

const at = (g: BufferGeometry, x: number, y: number, z: number) => g.translate(x, y, z);

/** Gothic castle on a crag: merged stone + roofs (2 draw calls) and one instanced mesh of lit windows. */
export class Castle {
  readonly group = new Group();
  private windows: InstancedMesh;
  private glow: MeshBasicMaterial;

  constructor() {
    const stone: BufferGeometry[] = [];
    const roofs: BufferGeometry[] = [];
    const lights: Matrix4[] = [];
    const light = (x: number, y: number, z: number, w = 0.42, h = 0.95) =>
      lights.push(new Matrix4().compose(new Vector3(x, y, z), new Quaternion(), new Vector3(w, h, 1)));

    for (const { x, z, r, h, roof } of TOWERS) {
      stone.push(at(new CylinderGeometry(r * 0.92, r * 1.12, h, 10), x, h / 2, z));
      stone.push(at(new CylinderGeometry(r * 1.24, r * 0.95, 0.7, 10), x, h, z));
      roofs.push(at(new ConeGeometry(r * 1.32, roof, 10), x, h + 0.35 + roof / 2, z));
      for (let y = h - 1.3, i = 0; y > 2.4; y -= 1.7, i++) if ((i + Math.round(x + 9)) % 3 !== 1) light(x + (i % 2 ? 0.28 : -0.24) * r, y, z + r * 1.06);
    }
    stone.push(at(new BoxGeometry(5.6, 7.2, 3), 0, 3.6, 0.6), at(new BoxGeometry(10.4, 4.4, 1.2), 0, 2.2, 2), at(new BoxGeometry(15, 2.8, 1), 0, 1.4, 1));
    for (let x = -5; x <= 5; x += 0.8) stone.push(at(new BoxGeometry(0.42, 0.5, 1.3), x, 4.6, 2));
    for (let x = -2; x <= 2; x += 1) light(x, 5.6, 2.15, 0.5, 1.2);
    for (let x = -4; x <= 4; x += 1.6) light(x, 2.9, 2.65, 0.5, 0.9);
    light(0, 1.1, 2.7, 1.1, 1.8); // the gate

    const rock = new IcosahedronGeometry(1, 5);
    const p = rock.attributes.position;
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const k = 0.72 + 0.75 * ridges(v.x * 1.7 + 5 + v.z, v.y * 1.4 + 8);
      const flat = v.y > 0.35 ? 0.35 + (v.y - 0.35) * 0.12 : v.y;
      p.setXYZ(i, v.x * 11 * k, flat * 13 * (v.y > 0.3 ? 1 : k) - 4.6, v.z * 8 * k);
    }
    rock.computeVertexNormals();

    const wall = new MeshStandardMaterial({ color: 0x5a4a6e, roughness: 0.9, flatShading: true });
    const slate = new MeshStandardMaterial({ color: 0x2c2350, roughness: 0.55, metalness: 0.25, flatShading: true });
    const cliff = new MeshStandardMaterial({ color: 0x3a2838, roughness: 1, flatShading: true });
    this.glow = new MeshBasicMaterial({ color: 0xffa340, toneMapped: false });
    this.windows = new InstancedMesh(new PlaneGeometry(1, 1), this.glow, lights.length);
    lights.forEach((m, i) => this.windows.setMatrixAt(i, m));
    this.group.add(new Mesh(mergeGeometries(stone), wall), new Mesh(mergeGeometries(roofs), slate), new Mesh(rock, cliff), this.windows);
  }

  update(time: number): void {
    const k = 1.05 + 0.1 * Math.sin(time * 7.3) * Math.sin(time * 3.1);
    this.glow.color.setRGB(1.25 * k, 0.52 * k, 0.12 * k);
  }
}
