import sharp from 'sharp';
import { both, clamp, dent, mix, pixel, ramp, raw, smooth } from './paint.mjs';
import { PATCH_AT } from './parts.mjs';

/** The atlas gets extra rows below for the new parts. */
export const SIZE = { w: 2048, h: 2560 };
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

const HORN = [[46, 16, 12], [112, 48, 26], [176, 98, 48], [232, 172, 98]];
const CLAW = [[84, 38, 18], [176, 104, 44], [236, 184, 96], [255, 232, 170]];
const FIRE = [[150, 26, 4], [240, 96, 10], [255, 190, 50], [255, 244, 170]];
const BACK = [[92, 14, 74], [158, 14, 34], [204, 34, 14]];

/** Colour of the painting at (t along, s across −1..1) of a cut. */
function cut(art, points, t, s) {
  const k = Math.min(0.999, t) * (points.length - 1), i = k | 0, f = k - i;
  const [a, b] = [points[i], points[i + 1]];
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), hw = (a[2] + (b[2] - a[2]) * f) * 0.7 * s;
  return pixel(art, a[0] + dx * f - (dy / l) * hw, a[1] + dy * f + (dx / l) * hw);
}

/** Scales deepen the colour between them and catch light on top. */
const shade = (c, s, k = 1) => c.map((v, i) => v * (1 - k + k * ([0.5, 0.34, 0.4][i] + [0.85, 0.95, 0.9][i] * s)));

/** teal model → the 2D game's dragon: colour, glow, normal and roughness map of the bigger atlas. */
export async function paintSkin(diffusePng, normalPng, artPath, reliefPath) {
  const [src, nrm, art, relief] = await Promise.all([raw(diffusePng, 4), raw(normalPng, 3), raw(artPath, 3), raw(reliefPath, 1)]);
  const { w, h } = SIZE, K = w / 1024;
  const color = Buffer.alloc(w * h * 4), glow = Buffer.alloc(w * h * 3), bump = Buffer.alloc(w * h * 3), gloss = Buffer.alloc(w * h * 3);
  const put = (x, y, c, a, g, n, rough) => {
    const i = y * w + x;
    color.set([...c.map(clamp), a], i * 4); glow.set(g.map(clamp), i * 3); bump.set(n.map(clamp), i * 3); gloss.set([255, clamp(rough * 255), 0], i * 3);
  };
  const layer = (n) => (x, y) => relief.data[((n * h + Math.min(h - 1, Math.max(0, y))) * w + Math.min(w - 1, Math.max(0, x))) * relief.c] / 255;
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
    if (inWing(x, y)) {
      c = [c[0] + (255 - c[0]) * spine, c[1] + (lum * 1.05 - c[1]) * spine, c[2] + (30 - c[2]) * spine];
      const hot = smooth(70, 175, c[1] * 0.42) * smooth(60, 130, c[0] - c[2]);
      const vein = 0.3 + 0.75 * smooth(0.05, 0.8, lit); // darker crimson between the lit veins
      c = [c[0] * 0.82 * vein, c[1] * 0.27 * vein, c[2] * 0.3 * vein];
      return [c, Math.max(...c) < 14 ? 0 : 255, [c[0] * hot * 0.38, c[1] * hot * 0.42, c[2] * hot * 0.15], own, 0.62];
    }
    if (inMouth(x, y)) {
      const tooth = smooth(130, 190, Math.min(...old));
      const f = ramp(FIRE, 0.3 + smooth(0, 90, lum) * 0.6);
      c = mix(f.map((v, i) => v * [0.75, 0.5, 0.3][i]), [255, 236, 190], tooth); // its own light does the rest
      return [c, 255, f.map((v, i) => v * [1, 0.8, 0.5][i] * (1 - tooth)), own, 0.3];
    }
    if (x < 70 && y > 480 && y < 570) { // eye
      c = mix(c, ramp(FIRE, 0.45 + lit), 0.8);
      return [c, 255, c.map(v => v * smooth(0.12, 0.4, lit) * 1.2), own, 0.15];
    }
    const yellow = Math.max(spine, smooth(40, 90, old[1] - old[2]));
    const shadow = 0.4 + 0.6 * light(X, Y) ** 1.3;
    let scaly = 1 - yellow, size = small;
    if (onNeck(x, y) || onBody(x, y)) {
      size = big;
      const back = onNeck(x, y) ? smooth(430, 560, y) : smooth(120, 260, y);
      c = mix(ramp(BACK, 1 - back).map(v => v * (0.95 + 0.4 * Math.min(1, lit * 2))), c, 0.1);
    } else if (inPaws(x, y)) {
      const claw = 1 - smooth(14, 40, Math.max(...old) - Math.min(...old));
      c = mix(c.map(v => v * 1.25), ramp(CLAW, 0.12 + lit * 1.7), claw);
      scaly *= (1 - claw) * 0.7;
    } else if (onJaw(x, y)) c = mix(c, ramp([[96, 14, 8], [214, 70, 14], [255, 176, 60]], lit * 3.4), 0.75).map(v => v * 1.25);
    else if (y < 590 || y > 815 || x > 392) { // grey patches of the limbs: dark crimson
      const grey = 1 - smooth(14, 44, Math.max(...c) - Math.min(...c));
      c = mix(c, ramp(BACK, 0.3).map(v => v * (0.25 + lit * 1.7)), grey * (1 - yellow)).map((v, i) => v * [1.3, 1.05, 1][i] + [18, 0, 2][i]);
      scaly *= 0.8;
      size = big;
    } else {
      const grey = 1 - smooth(14, 60, Math.max(...c) - Math.min(...c));
      c = mix(c, ramp(BACK, 0.7).map(v => v * (0.45 + lit * 2.2)), grey * 0.85 * (1 - yellow)).map((v, i) => v * [1.55, 1.25, 1.1][i] + [24, 3, 2][i]); // the face: lighter scales
      scaly *= 0.85;
    }
    c = mix(c, ramp(HORN, 0.05 + lit * 0.95), yellow);
    const s = size(X, Y);
    c = mix(shade(c, s, scaly), [255, 150, 110], smooth(0.8, 1, s) * 0.16 * scaly);
    c = c.map((v, i) => v * mix([shadow, shadow, shadow], [1, 1, 1], [0.12, 0, 0.06][i])[0]); // folds stay warm
    const n = both(size === big ? flat : own, dent(size, X, Y, (size === big ? 4.2 : 2.6) * scaly));
    return [c, 255, [0, 0, 0], n, 0.72 - 0.34 * s * scaly];
  };
  for (let Y = 0; Y < 1024 * K; Y++) for (let X = 0; X < w; X++) put(X, Y, ...body((X + 0.5) / K, (Y + 0.5) / K, X, Y));

  for (const [name, at] of Object.entries(PATCH_AT)) {
    const [x0, y0, pw, ph] = at.map(v => v * K);
    const grain = (x, y) => { const p = cut(art, CUTS[name], Math.max(0, (x - x0) / pw), ((y - y0) / ph) * 2 - 1); return (p[0] + p[1] + p[2]) / 765; };
    for (let y = y0; y < y0 + ph; y++) {
      for (let x = x0; x < x0 + pw; x++) {
        const u = (x - x0) / pw, v = (y - y0) / ph;
        if (CUTS[name]) put(x, y, cut(art, CUTS[name], u, v * 2 - 1).map((k, i) => k * [0.78, 0.56, 0.42][i]), 255, [0, 0, 0], dent(grain, x, y, 2.5), 0.42);
        else if (name === 'dark') put(x, y, [30, 5, 4], 255, [30, 6, 0], flat, 0.8);
        else if (name === 'scales') { // a piece of the neck
          const [X, Y] = [x - x0 + 60 * K, y - y0 + 420 * K].map(Math.round);
          put(x, y, shade(ramp(BACK, 0.8), small(X, Y)), 255, [0, 0, 0], dent(small, X, Y, 2.6), 0.5);
        } else { // a plate of the throat: gold in the middle, a dark seam at its edge
          const side = Math.abs(u * 2 - 1), ridge = 1 - smooth(0, 0.1, side) * 0.12;
          const f = ramp(FIRE, 0.98 - side * 0.72 - v * 0.28).map(k => k * ridge * (0.35 + 0.65 * smooth(0, 0.14, v)));
          const dome = (X, Y) => smooth(0, 0.22, (Y - y0) / ph) * (1 - 0.5 * ((Y - y0) / ph)) - Math.abs(((X - x0) / pw) * 2 - 1) * 0.6;
          put(x, y, f.map((k, i) => k * [0.8, 0.62, 0.4][i]), 255, f.map(k => k * 0.95 * (1 - side * 0.55)), dent(dome, x, y, 6), 0.4);
        }
      }
    }
  }
  const out = (buf, channels) => sharp(buf, { raw: { width: w, height: h, channels } });
  return {
    color: await out(color, 4).webp({ quality: 82 }).toBuffer(),
    glow: await out(glow, 3).resize(512).webp({ quality: 80 }).toBuffer(),
    normal: await out(bump, 3).webp({ quality: 80 }).toBuffer(),
    gloss: await out(gloss, 3).resize(1024).webp({ quality: 75 }).toBuffer(),
  };
}
