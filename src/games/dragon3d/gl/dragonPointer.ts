import { config } from '../config';
import type { DragonDirector } from '../creature/DragonDirector';

/** Observe a primary pointer without taking ownership away from GameInput
 * or Taps. The portrait uses a cropped window into the same projection. */
export function dragonPointer(canvas: HTMLCanvasElement, director: DragonDirector,
  view = { x: 0, y: 0, ...config.canvas }, blocked?: (x: number, y: number) => boolean): void {
  let held: number | undefined;
  const release = () => {
    held = undefined;
    director.release();
  };
  const end = (e: PointerEvent) => {
    if (e.pointerId === held || (held === undefined && e.isPrimary)) release();
  };
  const point = (e: PointerEvent) => {
    const press = e.type === 'pointerdown';
    if (!e.isPrimary || (press && e.button !== 0)) return;
    if (held !== undefined && held !== e.pointerId) return;
    if (!press && held === undefined && (e.buttons || e.pointerType === 'touch')) return;
    const r = canvas.getBoundingClientRect();
    const u = (e.clientX - r.left) / r.width, v = (e.clientY - r.top) / r.height;
    const x = view.x + view.width * u, y = view.y + view.height * v;
    if (u < 0 || u > 1 || v < 0 || v > 1 || blocked?.(x, y)) { release(); return; }
    if (press) held = e.pointerId;
    director.notice(x, y, press ? 'down' : 'hover');
  };
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', point);
  canvas.addEventListener('pointermove', point);
  canvas.addEventListener('pointerleave', end);
  canvas.addEventListener('lostpointercapture', end);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', release);
}
