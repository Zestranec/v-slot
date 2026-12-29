import sharp from 'sharp';
import { both, clamp, dent, mix, pixel, ramp, raw, smooth } from './paint.mjs';
import { PATCH_AT } from './parts.mjs';

/** Rows below 1024 hold the sculpted head (px of the 1024 px wide atlas). */
export const SIZE = { w: 2048, h: 3072 };
export const HEAD_AT = { head: [0, 1024, 512], jaw: [512, 1024, 512] }; // x, y, size
/** Wing membrane: near-black paint there is a hole. */
const inWing = (x, y) => x > 455 && x < 840 && y > 430 && y < 660;
const onJaw = (x, y) => x > 340 && x < 480 && y > 300 && y < 556;
/** Neck and body: the 2D dragon has small round scales there; rows run along x, the back is at the bottom. */
const onNeck = (x, y) => x < 392 && y > 392 && y < 592;
const onBody = (x, y) => x < 470 && y < 392 && !(x > 340 && y > 296);
const inPaws = (x, y) => (x > 470 && x < 810 && y > 180 && y < 440) || (x > 775 && y < 105) || (x > 820 && y > 780 && y < 925);

const HORN = [[46, 16, 12], [112, 48, 26], [176, 98, 48], [232, 172, 98]];
const CLAW = [[47, 21, 17], [107, 62, 42], [173, 120, 73], [225, 194, 147]];
const FIRE = [[150, 26, 4], [240, 96, 10], [255, 190, 50], [255, 244, 170]];
const BACK = [[56, 14, 28], [114, 24, 21], [157, 41, 22]];

/** Scales deepen the colour between them and catch light on top. */
const shade = (c, s, k = 1) => c.map((v, i) => v * (1 - k + k * ([0.5, 0.34, 0.4][i] + [0.85, 0.95, 0.9][i] * s)));

/** teal model → the 2D game's dragon: colour, glow, normal and roughness map of the bigger atlas. */
export async function paintSkin(diffusePng, normalPng, reliefPath, headPath) {
  const [src, nrm, relief, ...head] = await Promise.all([raw(diffusePng, 4), raw(normalPng, 3), raw(reliefPath, 1), ...['color', 'glow', 'normal', 'rough'].map(k => raw(`${headPath}-${k}.webp`, k === 'rough' ? 1 : 3))]);
  const { w, h } = SIZE, K = w / 1024;
  const color = Buffer.alloc(w * h * 4), glow = Buffer.alloc(w * h * 3), bump = Buffer.alloc(w * h * 3), gloss = Buffer.alloc(w * h * 3);
  const put = (x, y, c, a, g, n, rough) => {
    const i = y * w + x;
    color.set([...c.map(clamp), a], i * 4); glow.set(g.map(clamp), i * 3); bump.set(n.map(clamp), i * 3); gloss.set([255, clamp(rough * 255), 0], i * 3);
  };
  const layer = (n) => (x, y) => relief.data[((n * w + Math.min(w - 1, Math.max(0, y))) * w + Math.min(w - 1, Math.max(0, x))) * relief.c] / 255;
  const [big, small, light] = [0, 1, 2].map(layer); // see relief.py
  const flat = [128, 128, 255];

  /** One place of the original atlas (x, y in its px; X, Y in ours). */
  const body = (x, y, X, Y) => {
    const old = pixel(src, x * src.w / 1024, y * src.h / 1024);
    let [r, g, b] = old;
    const lum = 0.3 * r + 0.59 * g + 0.11 * b, lit = lum / 255;
    const teal = smooth(4, 30, b - r), spine = smooth(10, 70, g - r) * (1 - teal);
    r += (lum * 1.15 + 16 - r) * teal; g += (lum * 0.22 - g) * teal; b += (lum * 0.3 - b) * teal;
    let c = [r, g, b];
    const own = pixel(nrm, x * nrm.w / 1024, y * nrm.h / 1024);
    const pits = Math.sin(X * 1.83 + Y * 1.13) * Math.sin(X * 0.78 - Y * 1.77);
    const marbling = Math.sin(x * 0.17 + Math.cos(y * 0.21)) * Math.cos(y * 0.42 + Math.sin(x * 0.31));
    if (inWing(x, y)) {
      c = [c[0] + (255 - c[0]) * spine, c[1] + (lum * 1.05 - c[1]) * spine, c[2] + (30 - c[2]) * spine];
      const hot = smooth(70, 175, c[1] * 0.42) * smooth(60, 130, c[0] - c[2]);
      const vein = 0.3 + 0.75 * smooth(0.05, 0.8, lit); // darker crimson between the lit veins
      c = [c[0] * 0.82 * vein, c[1] * 0.27 * vein, c[2] * 0.3 * vein];
      const alpha = Math.max(...c) < 14 ? 0 : 255;
      // Threaded, thin membrane. Alpha stays independent of pigment for shadow casting.
      const fibre = Math.sin(2.1 * x + 0.56 * y + 2.4 * marbling);
      const membrane = c.map((v, i) => v * [0.71, 0.75, 0.70][i] * (0.92 + 0.067 * marbling + 0.046 * fibre + 0.028 * pits));
      const n = both(own, [128 + 9 * fibre, 128 + 5 * pits, 255]);
      return [membrane, alpha, [c[0] * hot * 0.18, c[1] * hot * 0.24, c[2] * hot * 0.09], n, 0.59 + 0.07 * pits];
    }
    const yellow = Math.max(spine, smooth(40, 90, old[1] - old[2]));
    const shadow = 0.4 + 0.6 * light(X, Y) ** 1.3;
    let scaly = 1 - yellow, size = small, claw = 0;
    if (onNeck(x, y) || onBody(x, y)) {
      size = big;
      const back = onNeck(x, y) ? smooth(430, 560, y) : smooth(120, 260, y);
      c = mix(ramp(BACK, 1 - back).map(v => v * (0.95 + 0.4 * Math.min(1, lit * 2))), c, 0.1);
    } else if (inPaws(x, y)) {
      claw = 1 - smooth(14, 40, Math.max(...old) - Math.min(...old));
      c = mix(c.map(v => v * 0.91), ramp(CLAW, 0.12 + lit * 1.7), claw);
      scaly *= (1 - claw) * 0.7;
    } else if (onJaw(x, y)) c = mix(c, ramp([[96, 14, 8], [214, 70, 14], [255, 176, 60]], lit * 3.4), 0.75).map(v => v * 1.25);
    else { // grey patches of the limbs: dark crimson
      const grey = 1 - smooth(14, 44, Math.max(...c) - Math.min(...c));
      c = mix(c, ramp(BACK, 0.3).map(v => v * (0.25 + lit * 1.7)), grey * (1 - yellow)).map((v, i) => v * [0.89, 0.88, 0.81][i] + [10, 0, 2][i]);
      scaly *= 0.8;
      size = big;
    }
    c = mix(c, ramp(HORN, 0.05 + lit * 0.95), yellow);
    const s = size(X, Y);
    c = c.map(v => v * (1 + 0.088 * marbling + 0.033 * pits));
    c = mix(shade(c, s, scaly), [227, 155, 91], smooth(0.8, 1, s) * 0.19 * scaly);
    c = c.map((v, i) => v * mix([shadow, shadow, shadow], [1, 1, 1], [0.12, 0, 0.06][i])[0]); // folds stay warm
    const n = both(size === big ? flat : own, dent(size, X, Y, (size === big ? 4.2 : 2.6) * scaly));
    const polish = 0.68 - 0.33 * s * scaly - 0.31 * claw - 0.19 * yellow;
    return [c, 255, [0, 0, 0], n, Math.max(0.26, polish + 0.045 * pits + 0.055 * marbling)];
  };
  for (let Y = 0; Y < 1024 * K; Y++) for (let X = 0; X < w; X++) put(X, Y, ...body((X + 0.5) / K, (Y + 0.5) / K, X, Y));

  for (const at of Object.values(PATCH_AT)) {
    const [x0, y0, pw, ph] = at.map(v => v * K);
    for (let y = y0; y < y0 + ph; y++) {
      for (let x = x0; x < x0 + pw; x++) {
        const u = (x - x0) / pw, v = (y - y0) / ph;
        // a plate of the throat: gold in the middle, a dark seam at its edge
        const side = Math.abs(u * 2 - 1), ridge = 1 - smooth(0, 0.1, side) * 0.12;
        const f = ramp(FIRE, 0.98 - side * 0.72 - v * 0.28).map(k => k * ridge * (0.35 + 0.65 * smooth(0, 0.14, v)));
        const dome = (X, Y) => smooth(0, 0.22, (Y - y0) / ph) * (1 - 0.5 * ((Y - y0) / ph)) - Math.abs(((X - x0) / pw) * 2 - 1) * 0.6;
        const grain = Math.sin(.39 * x + 6 * v) * Math.sin(y * 1.13 + x * .65);
        const bands = Math.sin(37 * v + 3 * side + grain * .5);
        const scale = f.map((k, i) => k * [.64, .48, .34][i] * (1 + grain * .08 + bands * .07));
        put(x, y, scale, 255, f.map(k => k * .44 * (1 - side * .6)), dent(dome, x, y, 6), .46 + .044 * grain + .085 * bands);
      }
    }
  }
  const [color3, glow3, normal3, rough1] = head;
  for (let y = w; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const at = [x, y - w];
      put(x, y, pixel(color3, ...at), 255, pixel(glow3, ...at), pixel(normal3, ...at), pixel(rough1, ...at)[0] / 255);
    }
  }
  const out = (buf, channels) => sharp(buf, { raw: { width: w, height: h, channels } });
  return {
    color: await out(color, 4).webp({ quality: 82 }).toBuffer(),
    glow: await out(glow, 3).resize(512).webp({ quality: 80 }).toBuffer(),
    normal: await out(bump, 3).webp({ quality: 89 }).toBuffer(),
    gloss: await out(gloss, 3).resize(1024).webp({ quality: 75 }).toBuffer(),
  };
}
