import sharp from 'sharp';
import { PATCH_AT } from './parts.mjs';

/** The atlas gets extra rows below for the new parts. */
export const SIZE = { w: 1024, h: 1280 };
/** Wing membrane: near-black paint there is a hole (but not in the tip of the tongue, which lies in the same corner). */
const inWing = (x, y) => x > 455 && x < 840 && y > 430 && y < 660 && !(x > 676 && x < 738 && y < 474);
const inMouth = (x, y) => (x < 340 && y > 584 && y < 674) || (x > 684 && x < 738 && y > 312 && y < 474) || (x > 616 && x < 764 && y < 70);
const onJaw = (x, y) => x > 340 && x < 480 && y > 300 && y < 556;
/** Neck and body: the 2D dragon has small round scales there; rows run along x, the back is at the bottom. */
const onNeck = (x, y) => x < 392 && y > 392 && y < 592;
const onBody = (x, y) => x < 470 && y < 392 && !(x > 340 && y > 296);
const inPaws = (x, y) => (x > 470 && x < 810 && y > 180 && y < 440) || (x > 775 && y < 105) || (x > 820 && y > 780 && y < 925);

/** Strips cut out of the painting along a curve: [x, y, half width] in px of source.png, from the root to the tip. */
const CUTS = {
  horn: [[477, 114, 17], [455, 91, 16], [427, 71, 13], [402, 59, 10.5], [382, 45, 8], [367, 28, 5], [357, 5, 1]],
  spike: [[450, 186, 9], [441, 178, 8], [431, 169, 6], [420, 161, 3], [411, 155, 0.7]],
};

const clamp = (v) => Math.max(0, Math.min(255, v));
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);
const ramp = (stops, k) => { const p = Math.max(0, Math.min(0.9999, k)) * (stops.length - 1); return mix(stops[p | 0], stops[(p | 0) + 1], p % 1); };

const HORN = [[46, 16, 12], [112, 48, 26], [176, 98, 48], [232, 172, 98]];
const CLAW = [[84, 38, 18], [176, 104, 44], [236, 184, 96], [255, 232, 170]];
const FIRE = [[150, 26, 4], [240, 96, 10], [255, 190, 50], [255, 244, 170]];
const BACK = [[92, 14, 74], [158, 14, 34], [204, 34, 14]];

/** One rounded scale in a brick pattern: height 0..1. */
function scale(x, y, w, h) {
  let best = 0;
  for (const row of [1, 0]) {
    const r = Math.floor(y / h) + row, off = (r & 1) * 0.5;
    const u = ((x / w + off) % 1 + 1) % 1 - 0.5, v = y / h - r + 1;
    const d = Math.hypot(u * 1.75, Math.max(0, v - 0.35) * 1.1);
    if (d < 0.92 && v >= 0) { best = Math.max(best, (1 - d) * 0.5 + 0.5 * Math.min(1, v)); if (row) break; }
  }
  return best;
}

async function raw(png, channels) {
  const s = sharp(png);
  const { data, info } = await (channels === 4 ? s.ensureAlpha() : s.removeAlpha()).raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height, c: channels };
}
const pixel = ({ data, w, h, c }, x, y) => { const i = (Math.min(h - 1, Math.max(0, y | 0)) * w + Math.min(w - 1, Math.max(0, x | 0))) * c; return [data[i], data[i + 1], data[i + 2]]; };

/** Colour of the painting at (t along, s across −1..1) of a cut. */
function cut(art, points, t, s) {
  const k = Math.min(0.999, t) * (points.length - 1), i = k | 0, f = k - i;
  const [a, b] = [points[i], points[i + 1]];
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), hw = (a[2] + (b[2] - a[2]) * f) * 0.7 * s;
  return pixel(art, a[0] + dx * f - (dy / l) * hw, a[1] + dy * f + (dx / l) * hw);
}

/** teal model → the 2D game's dragon: colour, glow and normal map of the bigger atlas. */
export async function paintSkin(diffusePng, normalPng, artPath) {
  const src = await raw(diffusePng, 4), nrm = await raw(normalPng, 3), art = await raw(artPath, 3);
  const { w, h } = SIZE;
  const color = Buffer.alloc(w * h * 4), glow = Buffer.alloc(w * h * 3), bump = Buffer.alloc(w * h * 3);
  const put = (x, y, c, a, g, n) => { const i = y * w + x; color.set([...c.map(clamp), a], i * 4); glow.set(g.map(clamp), i * 3); bump.set(n.map(clamp), i * 3); };
  const dent = (height, x, y, k) => { const u = (height(x - 1, y) - height(x + 1, y)) * k, v = (height(x, y + 1) - height(x, y - 1)) * k, l = Math.hypot(u, v, 1); return [128 + (127 * u) / l, 128 + (127 * v) / l, 128 + 127 / l]; };
  const small = (x, y) => scale(y, x, 15, 12);
  const flat = [128, 128, 255];

  for (let y = 0; y < 1024; y++) {
    for (let x = 0; x < w; x++) {
      let [r, g, b] = pixel(src, x, y);
      const lum = 0.3 * r + 0.59 * g + 0.11 * b;
      const teal = smooth(4, 30, b - r), spine = smooth(10, 70, g - r) * (1 - teal), light = lum / 255;
      const old = [r, g, b];
      r += (lum * 1.15 + 16 - r) * teal; g += (lum * 0.22 - g) * teal; b += (lum * 0.3 - b) * teal;
      let c = [r, g, b], fire = [0, 0, 0], n = pixel(nrm, x * nrm.w / 1024, y * nrm.h / 1024);
      const wing = inWing(x, y), yellow = Math.max(spine, smooth(40, 90, old[1] - old[2]));
      if (wing) {
        c = [c[0] + (255 - c[0]) * spine, c[1] + (lum * 1.05 - c[1]) * spine, c[2] + (30 - c[2]) * spine];
        const hot = smooth(70, 175, c[1] * 0.42) * smooth(60, 130, c[0] - c[2]);
        const vein = 0.45 + 0.6 * smooth(0, 0.85, light); // darker crimson between the lit veins
        c = [c[0] * 0.82 * vein, c[1] * 0.27 * vein, c[2] * 0.3 * vein];
        fire = [c[0] * hot * 0.55, c[1] * hot * 0.5, c[2] * hot * 0.2];
      } else if (inMouth(x, y)) {
        const tooth = smooth(130, 190, Math.min(...old)), depth = smooth(0, 90, lum);
        const f = ramp(FIRE, 0.3 + depth * 0.6);
        c = mix(f.map((v, i) => v * [0.75, 0.5, 0.3][i]), [255, 236, 190], tooth); // its own light does the rest
        fire = f.map((v, i) => v * [1, 0.8, 0.5][i] * (1 - tooth));
      } else if (x < 70 && y > 480 && y < 570) { // eye
        c = mix(c, ramp(FIRE, 0.45 + light), 0.8);
        fire = c.map(v => v * smooth(0.12, 0.4, light) * 1.2);
      } else {
        if (onNeck(x, y) || onBody(x, y)) {
          const back = onNeck(x, y) ? smooth(430, 560, y) : smooth(120, 260, y);
          const s = small(x, y);
          const skin = ramp(BACK, 1 - back).map(v => v * (0.34 + 0.95 * s) * (0.8 + 0.5 * Math.min(1, light * 2)));
          c = mix(mix(skin, [255, 150, 120], smooth(0.86, 1, s) * 0.25), c, 0.12);
          n = dent(small, x, y, 1.1);
        } else if (inPaws(x, y)) {
          const claw = 1 - smooth(14, 40, Math.max(...old) - Math.min(...old));
          c = mix(c, ramp(CLAW, 0.12 + light * 1.7), claw);
        } else if (onJaw(x, y)) c = mix(c, ramp([[96, 14, 8], [214, 70, 14], [255, 176, 60]], light * 2.6), 0.6);
        else if (y < 590 || y > 815 || x > 392) { // grey patches of the limbs: dark crimson
          const grey = 1 - smooth(14, 44, Math.max(...c) - Math.min(...c));
          c = mix(c, ramp(BACK, 0.3).map(v => v * (0.25 + light * 1.7)), grey * (1 - yellow));
        } else {
          const grey = 1 - smooth(14, 60, Math.max(...c) - Math.min(...c));
          c = mix(c, ramp(BACK, 0.7).map(v => v * (0.45 + light * 2.2)), grey * 0.85 * (1 - yellow)).map((v, i) => v * [1.3, 1.25, 1.1][i] + [16, 4, 2][i]); // the face: lighter scales
        }
        c = mix(c, ramp(HORN, 0.05 + light * 0.95), yellow);
      }
      const hole = wing && Math.max(...c) < 14;
      put(x, y, c, hole ? 0 : 255, fire, n);
    }
  }
  for (const [name, [x0, y0, pw, ph]] of Object.entries(PATCH_AT)) {
    for (let y = y0; y < y0 + ph; y++) {
      for (let x = x0; x < x0 + pw; x++) {
        const u = (x - x0) / pw, v = (y - y0) / ph;
        if (CUTS[name]) put(x, y, cut(art, CUTS[name], u, v * 2 - 1).map((k, i) => k * [0.78, 0.56, 0.42][i]), 255, [0, 0, 0], flat);
        else if (name === 'dark') put(x, y, [30, 5, 4], 255, [30, 6, 0], flat);
        else if (name === 'scales') put(x, y, ramp(BACK, 0.8).map(k => k * (0.4 + 0.9 * small(x, y))), 255, [0, 0, 0], dent(small, x, y, 1.1));
        else { // a plate of the throat: gold in the middle, a dark seam at its edge
          const side = Math.abs(u * 2 - 1), ridge = 1 - smooth(0, 0.1, side) * 0.12;
          const f = ramp(FIRE, 0.98 - side * 0.72 - v * 0.28).map(k => k * ridge * (0.35 + 0.65 * smooth(0, 0.14, v)));
          put(x, y, f.map((k, i) => k * [0.8, 0.62, 0.4][i]), 255, f.map(k => k * 0.95 * (1 - side * 0.55)), flat);
        }
      }
    }
  }
  const out = (buf, channels) => sharp(buf, { raw: { width: w, height: h, channels } });
  return {
    color: await out(color, 4).webp({ quality: 88 }).toBuffer(),
    glow: await out(glow, 3).resize(512).webp({ quality: 80 }).toBuffer(),
    normal: await out(bump, 3).webp({ quality: 88 }).toBuffer(),
  };
}
