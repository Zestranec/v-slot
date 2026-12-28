import { Group } from 'three';
import { t } from '@/engine/headless';
import { config } from '../config';
import { FONT_TITLE, Label, Plate, type LabelStyle } from '../gl/Label';
import type { Taps } from '../gl/Taps';
import { sprite } from './Button3D';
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

/** Feature-buy confirmation: name, "BUY FEATURE", price, BUY / CANCEL. */
export class BuyDialog {
  readonly group = new Group();
  private price = new Label({ ...SUB, size: 34 }, ORDER.dialog + 2).at(CX, CY + 4);
  private resolve: ((ok: boolean) => void) | null = null;

  constructor(taps: Taps) {
    const shade = buildShade(ORDER.dialog);
    shade.visible = true;
    shade.material.opacity = 0.65;
    const [bw, bh, by] = [162, 53, CY + 88];
    this.group.add(
      shade, new Plate(ORDER.dialog + 1, PANEL).size(PW, 290).at(CX, CY),
      new Label(HEADER, ORDER.dialog + 2, t('feature.title')).at(CX, CY - 108),
      new Label({ ...TITLE, size: 34, strokeWidth: 6 }, ORDER.dialog + 2, t('buy.title')).at(CX, CY - 58),
      this.price,
    );
    this.group.visible = false;
    const inside = (cx: number, cy: number, w: number, h: number) => (x: number, y: number) =>
      this.isOpen && Math.abs(x - cx) <= w / 2 && Math.abs(y - cy) <= h / 2;
    const button = (x: number, key: string, art: 'confirm' | 'cancel', ok: boolean) => {
      const plate = sprite(art, ORDER.dialog + 2, bw, bh);
      plate.position.set(x, -by, 0);
      this.group.add(
        plate,
        new Label({ size: 22, fill: '#FFFFFF', stroke: '#2A0A00', strokeWidth: 3, maxWidth: bw - 34 }, ORDER.dialog + 3, t(key)).at(x, by),
      );
      taps.add({ layer: 82, hit: inside(x, by, bw, bh), onTap: () => this.close(ok) });
    };
    button(CX - 87, 'buy.cancel', 'cancel', false);
    button(CX + 87, 'buy.confirm', 'confirm', true);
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
