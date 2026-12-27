import {
  type BufferGeometry, CylinderGeometry, Group, Mesh, type MeshStandardMaterial, PlaneGeometry, TorusGeometry,
} from 'three';
import { artTexture } from '../assets';
import { SKIN_SCALE } from '../config';
import { gold, lacquer, paintedGold, steel } from '../gl/materials';
import { iconGeometry, type IconName } from '../gl/shapes';

const cache = new Map<string, BufferGeometry>();
const cached = (key: string, make: () => BufferGeometry) => {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = make()));
  return g;
};

/** The painted SPIN: winged gold ring around a dark disc (its centre is the centre of the ring). */
function paintedDisc(): Mesh<PlaneGeometry, MeshStandardMaterial> {
  const map = artTexture('spin');
  const { width: w, height: h } = map.image as HTMLImageElement;
  const m = new Mesh(new PlaneGeometry(w * SKIN_SCALE, h * SKIN_SCALE), paintedGold(map, 1));
  m.renderOrder = 1;
  return m;
}

/** Solid 3D button (`hero` = the painted SPIN ring): metal ring, lacquered disc, extruded gold icon. Sinks when pressed, glows when active. */
export class Button3D {
  readonly group = new Group();
  enabled = true;
  private icons = new Map<IconName, Mesh>();
  private disc: Mesh;
  private hero: boolean;
  private pressGoal = 0;
  private press = 0;
  private lit = 0;
  private litGoal = 0;
  private shade = 1;
  private spinSpeed = 0;
  private icon: IconName | null = null;

  constructor(readonly x: number, readonly y: number, readonly r: number, icons: IconName[], opts: { hero?: boolean; iconY?: number; iconR?: number } = {}) {
    this.group.position.set(x, -y, 0);
    this.hero = !!opts.hero;
    if (opts.hero) {
      this.disc = paintedDisc();
      this.group.add(this.disc);
    } else {
      this.disc = new Mesh(cached(`disc${r}`, () => new CylinderGeometry(r * 0.88, r * 0.9, r * 0.16, 48).rotateX(Math.PI / 2)), lacquer.clone());
      const ring = new Mesh(cached(`ring${r}`, () => new TorusGeometry(r * 0.92, r * 0.09, 14, 56)), steel);
      ring.position.z = r * 0.08;
      const inner = new Mesh(cached(`inner${r}`, () => new TorusGeometry(r * 0.8, r * 0.022, 8, 56)), gold);
      inner.position.z = r * 0.1;
      this.group.add(this.disc, ring, inner);
    }
    const iconR = r * (opts.iconR ?? 0.78);
    for (const name of icons) {
      const mat = gold.clone();
      mat.toneMapped = false; // bright yellow, like the original art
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
    if (this.hero) d.emissive.setScalar(0.72 + this.lit * 0.35 + this.press * 0.3);
    else d.emissive.setRGB(0.55, 0.1, 0.01).multiplyScalar(this.lit * 0.7 + this.press * 0.25);
    const icon = this.icon && this.icons.get(this.icon);
    if (!icon) return;
    if (this.spinSpeed) icon.rotation.z -= (this.spinSpeed * dt * Math.PI * 2) / 60;
    else icon.rotation.z = ease(icon.rotation.z % (Math.PI * 2), 0, 0.2);
    const m = icon.material as MeshStandardMaterial;
    m.color.copy(gold.color).multiplyScalar(this.shade);
    m.emissive.setRGB(1, 0.52, 0.05);
    m.emissiveIntensity = 0.55 * this.shade + this.lit * 0.5;
  }
}
