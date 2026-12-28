import { type Path, Shape } from 'three';

/** Rounded rectangles for the win ring. */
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
