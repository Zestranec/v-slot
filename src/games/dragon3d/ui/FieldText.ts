import { Group } from 'three';
import { config } from '../config';
import { FONT_TITLE, Label, type LabelStyle } from '../gl/Label';
import type { Taps } from '../gl/Taps';
import { clamp01, easeOutBack } from '../gl/Timeline';
import { ORDER } from './order';

const CX = config.reelOffsetX + config.reelAreaWidth / 2;
const CY = config.reelOffsetY! + config.reelAreaHeight / 2;
const maxWidth = config.reelAreaWidth - 34;
const GOLD = ['#FFF8D0', '#FFD34A', '#FF8A00', '#C2410C'];
const TITLE: LabelStyle = { size: 50, font: FONT_TITLE, fill: GOLD, stroke: '#3A0A00', strokeWidth: 9, shadow: 7, maxWidth };
const TEXT: LabelStyle = { size: 30, font: FONT_TITLE, fill: ['#FFFFFF', '#FFE08A'], stroke: '#3A0A00', strokeWidth: 7, shadow: 5, maxWidth };
const HUGE: LabelStyle = { ...TITLE, size: 150, strokeWidth: 14, shadow: 10 };
const MONEY: LabelStyle = { ...TITLE, size: 62, strokeWidth: 10 };
/** Lines slam in one after the other. */
const STAGGER_MS = 190, SLAM_MS = 420, LEAVE_MS = 380;

export type LineKind = 'title' | 'text' | 'huge' | 'money';
export interface FieldLine { kind: LineKind; text: string; y: number }
const STYLES: Record<LineKind, LabelStyle> = { title: TITLE, text: TEXT, huge: HUGE, money: MONEY };

/** Big words in the place of the symbols: "CONGRATULATIONS! YOU WON 7 FREE SPINS", "TOTAL WIN 120.00". */
export class FieldText {
  readonly group = new Group();
  private pool = new Map<string, Label>();
  private lines: Label[] = [];
  private age = 0;
  private ms = 0;
  private count: { label: Label; ms: number; text: (p: number) => string; shown: number } | null = null;
  private done: (() => void) | null = null;
  private onSlam: ((line: number) => void) | null = null;
  private slammed = 0;

  constructor(taps: Taps) {
    this.group.position.set(CX, -CY, 0);
    this.group.visible = false;
    // a tap: first the final amount, then the end
    taps.add({ layer: 60, hit: () => this.done !== null, onTap: () => this.skip() });
  }

  /** Resolves when the words are gone. `counter`: the last line counts up. */
  show(lines: FieldLine[], ms: number, onSlam: (line: number) => void, counter?: { ms: number; text: (p: number) => string }): Promise<void> {
    this.lines.forEach((l) => { l.visible = false; });
    this.lines = lines.map(({ kind, text, y }, i) => {
      const key = `${kind}${i}`;
      const label = this.pool.get(key) ?? new Label(STYLES[kind], ORDER.banner + i);
      if (!this.pool.has(key)) { this.pool.set(key, label); this.group.add(label); }
      label.set(text);
      return label.at(0, y);
    });
    this.count = counter ? { ...counter, label: this.lines[this.lines.length - 1], shown: 0 } : null;
    this.age = this.slammed = 0;
    this.ms = ms;
    this.onSlam = onSlam;
    this.group.visible = true;
    this.pose();
    return new Promise((resolve) => { this.done = resolve; });
  }

  private skip(): void {
    const ready = this.lines.length * STAGGER_MS + SLAM_MS;
    if (this.age < ready) return;
    if (this.count && this.age < ready + this.count.ms) this.age = ready + this.count.ms;
    else this.age = Math.max(this.age, this.ms - LEAVE_MS);
  }

  update(dt: number): void {
    if (!this.done) return;
    this.age += (dt * 1000) / 60;
    this.pose();
    if (this.age < this.ms) return;
    this.group.visible = false;
    const cb = this.done;
    this.done = null;
    cb();
  }

  private pose(): void {
    const leave = clamp01((this.age - this.ms + LEAVE_MS) / LEAVE_MS);
    this.lines.forEach((l, i) => {
      const p = clamp01((this.age - i * STAGGER_MS) / SLAM_MS);
      if (p > 0.45 && this.slammed === i) { this.slammed++; this.onSlam?.(i); }
      const breathe = 1 + Math.sin(this.age / 240 + i) * 0.014;
      l.visible = p > 0;
      l.alpha = Math.min(1, p * 2.5) * (1 - leave);
      l.scale.setScalar((2.6 - 1.6 * easeOutBack(p)) * breathe * (1 + leave * 0.5));
    });
    this.group.rotation.set(0, Math.sin(this.age / 700) * 0.08, 0);
    const c = this.count;
    if (!c) return;
    const p = clamp01((this.age - this.lines.length * STAGGER_MS - SLAM_MS) / c.ms);
    if (p === c.shown || (p < 1 && p - c.shown < 0.025)) return; // redrawing text is expensive
    c.shown = p;
    c.label.set(c.text(p));
  }
}
