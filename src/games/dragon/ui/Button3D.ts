import {
  type BufferGeometry, CatmullRomCurve3, CylinderGeometry, Group, Mesh, type MeshStandardMaterial, TorusGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { gold, lacquer, steel } from '../gl/materials';
import { hornGeometry, iconGeometry, type IconName } from '../gl/shapes';

const cache = new Map<string, BufferGeometry>();
const cached = (key: string, make: () => BufferGeometry) => {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = make()));
  return g;
};

/** Dragon horns hugging the SPIN button: long ones at the sides, shorter towards the ends. */
function crown(r: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    [[0.62, 0.5], [0.22, 0.66], [-0.2, 0.62], [-0.62, 0.42]].forEach(([a, len]) => {
      const at = (radius: number, angle: number, z: number) => new Vector3(side * Math.cos(angle) * radius * r, Math.sin(angle) * radius * r, z * r);
      parts.push(hornGeometry(new CatmullRomCurve3([
        at(0.9, a - 0.14, 0), at(1.02 + len * 0.42, a - 0.1, 0.08), at(1.02 + len * 0.8, a + 0.05, 0.12), at(1.02 + len, a + 0.26, 0.1),
      ]), r * 0.12, 18));
    });
  }
  return mergeGeometries(parts);
}

/** Solid 3D button: metal ring, lacquered disc, extruded gold icon. Sinks when pressed, glows when active. */
export class Button3D {
  readonly group = new Group();
  enabled = true;
  private icons = new Map<IconName, Mesh>();
  private disc: Mesh;
  private pressGoal = 0;
  private press = 0;
  private lit = 0;
  private litGoal = 0;
  private shade = 1;
  private spinSpeed = 0;
  private icon: IconName | null = null;

  constructor(readonly x: number, readonly y: number, readonly r: number, icons: IconName[], opts: { hero?: boolean; iconY?: number; iconR?: number } = {}) {
    this.group.position.set(x, -y, 0);
    this.disc = new Mesh(
      cached(`disc${r}`, () => new CylinderGeometry(r * 0.88, r * 0.9, r * 0.16, 48).rotateX(Math.PI / 2)),
      lacquer.clone(),
    );
    const ring = new Mesh(cached(`ring${r}`, () => new TorusGeometry(r * 0.92, r * 0.09, 14, 56)), opts.hero ? gold : steel);
    ring.position.z = r * 0.08;
    const inner = new Mesh(cached(`inner${r}`, () => new TorusGeometry(r * 0.8, r * 0.022, 8, 56)), gold);
    inner.position.z = r * 0.1;
    this.group.add(this.disc, ring, inner);
    if (opts.hero) this.group.add(new Mesh(crown(r), gold));
    const iconR = r * (opts.iconR ?? 0.78);
    for (const name of icons) {
      const mat = gold.clone();
      const mesh = new Mesh(iconGeometry(name, iconR), mat);
      mesh.position.set(0, (opts.iconY ?? 0) * r, r * 0.08);
      mesh.visible = false;
      this.icons.set(name, mesh);
      this.group.add(mesh);
    }
    if (icons.length) this.show(icons[0]);
  }

  hit(px: number, py: number): boolean { return (px - this.x) ** 2 + (py - this.y) ** 2 <= (this.r * 1.08) ** 2; }

  show(icon: IconName): void {
    this.icon = icon;
    this.icons.forEach((m, n) => { m.visible = n === icon; });
  }

  set pressed(v: boolean) { this.pressGoal = v ? 1 : 0; }
  set active(v: boolean) { this.litGoal = v ? 1 : 0; }
  /** Icon rotation, turns per second (clockwise). */
  set spin(v: number) { this.spinSpeed = v; }

  update(dt: number): void {
    const ease = (a: number, b: number, k: number) => a + (b - a) * Math.min(1, dt * k);
    this.press = ease(this.press, this.pressGoal, 0.4);
    this.lit = ease(this.lit, this.litGoal, 0.12);
    this.shade = ease(this.shade, this.enabled ? 1 : 0.38, 0.2);
    this.group.position.z = -this.press * this.r * 0.25;
    this.group.scale.setScalar(1 - this.press * 0.06);
    const d = this.disc.material as MeshStandardMaterial;
    d.emissive.setRGB(0.55, 0.1, 0.01);
    d.emissiveIntensity = this.lit * 0.7 + this.press * 0.25;
    const icon = this.icon && this.icons.get(this.icon);
    if (!icon) return;
    if (this.spinSpeed) icon.rotation.z -= (this.spinSpeed * dt * Math.PI * 2) / 60;
    else icon.rotation.z = ease(icon.rotation.z % (Math.PI * 2), 0, 0.2);
    const m = icon.material as MeshStandardMaterial;
    m.color.copy(gold.color).multiplyScalar(this.shade);
    m.emissive.setRGB(1, 0.42, 0.05);
    m.emissiveIntensity = 0.12 * this.shade + this.lit * 0.75;
  }
}
