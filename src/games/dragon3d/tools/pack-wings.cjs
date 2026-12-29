/**
 * Generate the linear material maps for the wing and the horn sheaths.
 * Run with Node and sharp installed. All dimensions below are in the
 * 1024 x 1536 rig atlas, measured along the four mirrored UV islands.
 */
const { resolve } = require('node:path');
const sharp = require('sharp');
const output = resolve(__dirname, '../../../../public/games/dragon3d/art');
const clamp = t => Math.max(0, Math.min(1, t));
const mix = (a, b, t) => a + (b - a) * t;
const fade = t => t * t * (3 - 2 * t);
let seed = 5599;
const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const grid = Float32Array.from({ length: 65536 }, () => rand() * 2 - 1);
const sample = (x, y) => grid[(x & 255) + (y & 255) * 256];
function noise(u, v, period = 256) {
  const x = Math.floor(u), y = Math.floor(v), a = fade(u - x), b = fade(v - y);
  const i = x % period, j = (x + 1) % period;
  return mix(mix(sample(i, y), sample(j, y), a), mix(sample(i, y + 1), sample(j, y + 1), a), b);
}

const scale = 3, width = 368 * scale, height = 224 * scale;
const vessels = new Float32Array(width * height), rim = new Float32Array(width * height);
// Sweep a soft tapered vessel or tendon through the thickness field.
function segment(data, x, y, u, v, r, end, strength) {
  const dx = u - x, dy = v - y;
  const pad = 2.3 * r;
  const x0 = Math.max(0, Math.floor((Math.min(x, u) - pad - 464) * scale));
  const y0 = Math.max(0, Math.floor((Math.min(y, v) - pad - 440) * scale));
  const x1 = Math.min(width, Math.ceil((Math.max(x, u) + pad - 464) * scale));
  const y1 = Math.min(height, Math.ceil((Math.max(y, v) + pad - 440) * scale));
  for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
    const a = (i + .5) / scale + 464 - x, b = (j + .5) / scale + 440 - y;
    const t = clamp((a * dx + b * dy) / (dx * dx + dy * dy));
    const q = ((a - t * dx) ** 2 + (b - t * dy) ** 2) / mix(r, end, t) ** 2;
    const k = j * width + i;
    data[k] = Math.max(data[k], strength * (.76 * Math.exp(-q) + .24 * Math.exp(-.32 * q)));
  }
}

// Reduce both calibre and branch length after a fork. Keep the parent
// direction dominant so the capillaries run towards the trailing edge.
function branch(x, y, angle, length, radius, depth) {
  const n = Math.ceil(length / 1.65), drift = (rand() - .5) * .75;
  let a = angle, fork = 2 + Math.floor(rand() * 5), side = rand() > .5 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    a = mix(a, angle + t * drift, .34) + (rand() - .5) * .42;
    const u = x + Math.cos(a) * length / n, v = y + Math.sin(a) * length / n;
    const r = mix(radius, .16, t);
    segment(vessels, x, y, u, v, r, mix(radius, .16, (i + 1) / n), (.50 + depth * .154) * (1 - t ** 4));
    if (depth && i === fork) {
      branch(u, v, a + side * (.32 + rand() * .65), length * (.22 + .26 * rand()) * (1 - .5 * t), .63 * r, depth - 1);
      fork += 4 + Math.floor(rand() * 7);
      side *= -1;
    }
    x = u; y = v;
  }
}

function panel(contour, roots) {
  for (let i = 0; i < contour.length; i++) {
    const [x, y] = contour[i], [u, v] = contour[(i + 1) % contour.length];
    segment(rim, x, y, u, v, 6, 6, .77);
    segment(rim, x, y, u, v, 1.55, 1.55, 1);
  }
  for (const [x, y, u, v, r] of roots) branch(x, y, Math.atan2(v - y, u - x), Math.hypot(u - x, v - y), r * .75, 3);
}
panel([[600,658],[570,629],[540,597],[512,559],[496,532],[480,502],[470,476],[495,482],[520,476],
  [543,461],[557,447],[562,499],[568,532],[582,600],[593,638]],
  [[591,640,518,496,1.62],[573,558,549,477,1.25],[561,487,548,455,.84],[535,592,501,488,1.15],
   [494,530,497,479,1],[478,500,482,477,.76],[564,517,540,470,.92],[552,611,536,551,1],[506,553,509,503,.63],[562,491,530,465,.67],[568,610,521,493,.72],[564,514,520,477,.55]]);
panel([[651,649],[631,613],[616,575],[601,533],[591,504],[585,479],[584,455],[603,468],[630,472],
  [658,474],[676,471],[666,512],[660,536],[654,575],[650,613]],
  [[648,636,627,480,1.55],[652,589,638,510,1.08],[614,571,614,477,1.3],[593,511,601,468,.97],
   [659,544,652,474,1.24],[671,499,661,467,.81],[623,596,626,529,.92],[587,483,594,464,.68],[600,534,618,473,.71],[652,565,665,483,.73],[642,624,638,516,.72]]);
panel([[686,653],[682,629],[682,601],[685,565],[691,519],[696,499],[704,480],[705,500],[715,515],
  [734,532],[743,536],[744,636],[722,640]],
  [[689,650,713,534,1.45],[722,642,730,536,1.13],[684,592,700,501,1.25],[689,536,705,498,.8],
   [745,610,720,520,1.09],[745,560,733,529,.82],[681,620,696,574,.8],[716,647,714,548,.72],[686,553,712,508,.73],[736,638,729,588,.79]]);
panel([[768,613],[765,591],[764,560],[764,520],[766,508],[776,526],[787,536],[810,556],
  [829,565],[821,583],[820,604],[821,611],[817,615],[800,616],[788,613]],
  [[769,616,786,535,1.38],[800,616,801,549,1.12],[821,603,791,550,1.25],[762,573,774,517,.99],
   [826,576,809,554,.78],[810,616,807,587,.89],[764,586,778,536,.59],[817,611,795,561,.68],[781,615,797,547,.73]]);

function save(name, w, h, pixel) {
  const bytes = Buffer.alloc(w * h * 3);
  for (let k = 0; k < w * h; k++) {
    const rgb = pixel((k % w + .5) / w, (Math.floor(k / w) + .5) / h, k);
    for (let i = 0; i < 3; i++) bytes[3 * k + i] = Math.round(31 * clamp(rgb[i])) * 8;
  }
  const raw = { width: w, height: h, channels: 3 };
  return sharp(bytes, { raw }).webp({ lossless: true }).toFile(resolve(output, name + '.webp'));
}

save('webbing', width, height, (u, v, i) => {
  const x = u * 368, y = v * 224;
  const mottling = noise(.053 * x, .053 * y) + .57 * noise(x * .11, y * .11) + .28 * noise(x * .39, y * .39);
  const arc = x - Math.max(0, 205 - x) * .0024 * y + 2.3 * noise(x * .044, y * .041) + .4 * mottling;
  const cord = noise(arc * .37, y * .045) + .6 * noise(arc * 1.31, y * .21);
  const fibre = .51 + .235 * cord + .13 * noise(x, y) + .085 * mottling;
  return [vessels[i], .28 + .16 * mottling + .068 * cord + .73 * rim[i], fibre];
});

// Unroll a keratin sheath around the local axis. The first and last columns
// meet. Fine splits follow the long fibres across successive growth rings.
save('sheath', 256, 512, (u, v) => {
  const warp = .014 * noise(u * 5, v * 3, 5) + .005 * noise(u * 12, v * 6, 12);
  const strand = (u + 1 + warp) % 1;
  const grain = noise(strand * 54, v * 4, 54) + .56 * noise(strand * 127, v * 18, 127);
  const split = Math.max(0, grain - .66) * (.55 + .45 * noise(u * 12, v * 14, 12));
  const age = v * 10 + .14 * noise(u * 8, v * 7, 8) + .05 * grain + .05 * noise(u * 46, v * 66, 46);
  const lip = Math.pow(.5 + .5 * Math.cos(age * Math.PI * 2), 5);
  const pit = noise(u * 124, v * 244, 124);
  return [.53 + .24 * grain - 1.28 * split + .102 * pit, lip, .5 + .23 * noise(strand * 24, v * 3, 24) + .22 * pit];
});
