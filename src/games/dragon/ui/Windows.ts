import { Group, type Mesh, type MeshBasicMaterial } from 'three';
import { t } from '@/engine/headless';
import { config } from '../config';
import { FONT_TITLE, Label, Plate, type LabelStyle } from '../gl/Label';
import type { Taps } from '../gl/Taps';
import { ORDER } from './order';
import { buildShade } from './WinBox3D';

const CX = config.reelOffsetX + config.reelAreaWidth / 2;
const CY = config.reelOffsetY! + config.reelAreaHeight / 2;
const PW = Math.min(config.reelAreaWidth * 0.96, config.canvas.width - 20);
const INNER = PW - 40;

const HEADER: LabelStyle = { size: 18, fill: '#FFC94A', spacing: 4, maxWidth: INNER };
const TITLE: LabelStyle = { size: 44, font: FONT_TITLE, fill: ['#FFF8D0', '#FFD34A', '#FF8A00'], stroke: '#3A0A00', strokeWidth: 7, shadow: 4, maxWidth: INNER };
const SUB: LabelStyle = { size: 30, fill: '#FFFFFF', stroke: '#2A0A00', strokeWidth: 5, maxWidth: INNER };
const PANEL = { radius: 20, fill: ['rgba(74,20,34,.98)', 'rgba(30,8,28,.98)', 'rgba(12,3,12,.98)'], rimWidth: 4 };

/** Modal window "DRAGON'S NEST / CONGRATULATIONS! / YOU WON 5 RESPINS"; resolves after `ms` or on a tap. */
export class Banner {
  readonly group = new Group();
  private shade = buildShade(ORDER.banner);
  private panel = new Group();
  private header = new Label(HEADER, ORDER.banner + 2).at(0, -84);
  private title = new Label(TITLE, ORDER.banner + 2).at(0, -12);
  private sub = new Label(SUB, ORDER.banner + 2).at(0, 64);
  private age = 0;
  private ms = 0;
  private done: (() => void) | null = null;

  constructor(taps: Taps) {
    this.panel.position.set(CX, -CY, 0);
    this.panel.add(new Plate(ORDER.banner + 1, PANEL).size(PW, 250), this.header, this.title, this.sub);
    this.shade.visible = true;
    this.group.add(this.shade, this.panel);
    this.group.visible = false;
    taps.add({
      layer: 60, hit: () => this.done !== null,
      onTap: () => { if (this.age > this.ms * 0.25) this.age = Math.max(this.age, this.ms * 0.88); },
    });
  }

  show(header: string, title: string, sub: string, ms: number): Promise<void> {
    this.header.set(header);
    this.title.set(title);
    this.sub.set(sub);
    this.age = 0;
    this.ms = ms;
    this.group.visible = true;
    this.fade(0);
    return new Promise((resolve) => { this.done = resolve; });
  }

  update(dt: number): void {
    if (!this.done) return;
    this.age += (dt * 1000) / 60;
    const p = this.age / this.ms;
    const edge = 0.12;
    this.fade(p < edge ? p / edge : p > 1 - edge ? Math.max(0, (1 - p) / edge) : 1);
    // the panel swings in like a door
    const open = Math.min(1, p / edge);
    this.panel.scale.setScalar(0.7 + 0.3 * open);
    this.panel.rotation.set((1 - open) * -0.9, Math.sin(this.age / 700) * 0.07, 0);
    this.title.scale.setScalar(1 + Math.sin(this.age / 260) * 0.03);
    if (p < 1) return;
    this.group.visible = false;
    const cb = this.done;
    this.done = null;
    cb();
  }

  private fade(a: number): void {
    this.shade.material.opacity = a * 0.6;
    for (const o of this.panel.children) ((o as Mesh).material as MeshBasicMaterial).opacity = a;
  }
}

/** Feature-buy confirmation: name, "BUY FEATURE", price, BUY / CANCEL. */
export class BuyDialog {
  readonly group = new Group();
  private price = new Label({ ...SUB, size: 34 }, ORDER.dialog + 2).at(CX, CY + 4);
  private resolve: ((ok: boolean) => void) | null = null;

  constructor(taps: Taps) {
    const shade = buildShade(ORDER.dialog);
    shade.visible = true;
    shade.material.opacity = 0.65;
    const [bw, bh, by] = [150, 54, CY + 88];
    this.group.add(
      shade, new Plate(ORDER.dialog + 1, PANEL).size(PW, 290).at(CX, CY),
      new Label(HEADER, ORDER.dialog + 2, t('feature.title')).at(CX, CY - 108),
      new Label({ ...TITLE, size: 34, strokeWidth: 6 }, ORDER.dialog + 2, t('buy.title')).at(CX, CY - 58),
      this.price,
    );
    this.group.visible = false;
    const inside = (cx: number, cy: number, w: number, h: number) => (x: number, y: number) =>
      this.isOpen && Math.abs(x - cx) <= w / 2 && Math.abs(y - cy) <= h / 2;
    const button = (x: number, key: string, fill: string[], ok: boolean) => {
      this.group.add(
        new Plate(ORDER.dialog + 2, { fill, inner: false }).size(bw, bh).at(x, by),
        new Label({ size: 22, fill: '#FFFFFF', stroke: '#2A0A00', strokeWidth: 3, maxWidth: bw - 16 }, ORDER.dialog + 3, t(key)).at(x, by),
      );
      taps.add({ layer: 82, hit: inside(x, by, bw, bh), onTap: () => this.close(ok) });
    };
    button(CX - 83, 'buy.cancel', ['#5A3A62', '#2A1630'], false);
    button(CX + 83, 'buy.confirm', ['#FFC64A', '#E8890C', '#A84A04'], true);
    taps.add({ layer: 81, hit: inside(CX, CY, PW, 290), onTap: () => undefined });
    taps.add({ layer: 80, hit: () => this.isOpen, onTap: () => this.close(false) });
  }

  get isOpen(): boolean { return this.group.visible; }

  ask(price: string): Promise<boolean> {
    this.close(false);
    this.price.set(price);
    this.group.visible = true;
    return new Promise((resolve) => { this.resolve = resolve; });
  }

  private close(ok: boolean): void {
    this.group.visible = false;
    const r = this.resolve;
    this.resolve = null;
    r?.(ok);
  }
}
