/**
 * Compile LivePBR's CC0 1K packs into linear material data for dragonSkin.ts.
 * Unzip both archives into one directory and run with Node and sharp installed
 *   node src/games/dragon3d/tools/pack-scales.cjs /path/to/expanded/maps
 * Sources and licence in public/games/dragon3d/CREDITS.txt.
 */
const { resolve } = require('node:path');
const sharp = require('sharp');

const dir = process.argv[2];
if (!dir) throw new Error('Expected the directory containing the LivePBR PNGs');
const output = resolve(__dirname, '../../../../public/games/dragon3d/art');
async function pack(name, file, size) {
  const read = async channel => sharp(resolve(dir, name + '_' + channel + '.png'))
    .resize(size, size).removeAlpha().toColourspace('srgb').raw().toBuffer();
  const [normal, height, color, ao, coat, rough] = await Promise.all(
    ['NormalGL', 'Height', 'BaseColor', 'AO', 'CoatWeight', 'Roughness'].map(read),
  );
  const data = Buffer.alloc(size * size * 4);
  const average = color.reduce((sum, v, i) => i % 3 ? sum : sum + v, 0) / (size * size);
  for (let i = 0, j = 0; i < data.length; i += 4, j += 3) {
    // OpenGL tangent XY. Reconstruct the positive Z after mip filtering.
    data[i] = normal[j];
    data[i + 1] = normal[j + 1];
    // Integrate the red pigment into the height / occlusion signal without
    // importing the black or orange palette into the dragon's red skin.
    data[i + 2] = Math.min(255, .54 * height[j] + .31 * ao[j] + .15 * color[j] * 128 / average);
    // Reserve the bottom quarter so alpha unpremultiplication retains XY.
    data[i + 3] = Math.round(64 + .40 * coat[j] + .35 * (255 - rough[j]));
  }
  const raw = { width: size, height: size, channels: 4 };
  const out = await sharp(data, { raw }).webp({ lossless: true, effort: 6 }).toFile(resolve(output, file));
  console.log(file, out.size);
}
Promise.all([
  pack('obsidian-crocodilian-dragon-armor', 'scutes.webp', 320),
  pack('crimson-volcanic-fire-dragon-scales', 'keels.webp', 256),
]).catch(error => { console.error(error); process.exitCode = 1; });
