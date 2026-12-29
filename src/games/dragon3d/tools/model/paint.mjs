import sharp from 'sharp';

/** Small tools of the skin painter: colours are [r, g, b] 0..255. */
export const clamp = (v) => Math.max(0, Math.min(255, v));
export const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const mix = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);
export const ramp = (stops, k) => { const p = Math.max(0, Math.min(0.9999, k)) * (stops.length - 1); return mix(stops[p | 0], stops[(p | 0) + 1], p % 1); };


export async function raw(image, channels) {
  const s = sharp(image, { limitInputPixels: false });
  const { data, info } = await (channels === 4 ? s.ensureAlpha() : channels === 1 ? s.greyscale() : s.removeAlpha()).raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height, c: info.channels };
}

/** Colour at a place between the pixels. */
export function pixel({ data, w, h, c }, x, y) {
  const px = Math.min(w - 1.001, Math.max(0, x)), py = Math.min(h - 1.001, Math.max(0, y));
  const i = ((py | 0) * w + (px | 0)) * c, u = px % 1, v = py % 1, down = w * c;
  return [0, 1, 2].slice(0, c).map(k => (data[i + k] * (1 - u) + data[i + c + k] * u) * (1 - v) + (data[i + down + k] * (1 - u) + data[i + down + c + k] * u) * v);
}

/** Normal of a height field (0..1) at a pixel, `k` = how steep. */
export function dent(height, x, y, k) {
  const u = (height(x - 1, y) - height(x + 1, y)) * k, v = (height(x, y + 1) - height(x, y - 1)) * k, l = Math.hypot(u, v, 1);
  return [128 + (127 * u) / l, 128 + (127 * v) / l, 128 + 127 / l];
}

/** Two normal maps on top of each other. */
export function both(a, b) {
  const [x, y, z] = [a[0] + b[0] - 256, a[1] + b[1] - 256, Math.max(1, (a[2] - 128) * (b[2] - 128) / 127)], l = Math.hypot(x, y, z);
  return [128 + (127 * x) / l, 128 + (127 * y) / l, 128 + (127 * z) / l];
}
