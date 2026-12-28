/**
 * art/dragon-model.glb (Sketchfab "Red Dragon" by absol, CC BY 4.0) →
 * public/games/dragon3d/dragon.glb (≈2 MB): `npm run dragon3d:model`.
 *  - front legs apart from the wings, no horn on the nose (model/);
 *  - spec/gloss material → plain PBR (base colour, normal, emissive);
 *  - repaint: teal scales → dark crimson, green tips → molten gold, wing holes → alpha;
 *  - emissive map from the glowing yellow parts (belly, membranes, eyes);
 *  - keeps only the clips the game plays; resample + quantize + meshopt, WebP textures.
 * Offline tool, its packages are not project dependencies:
 *   npm i --no-save @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4 meshoptimizer sharp
 */
import { statSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP, KHRMaterialsPBRSpecularGlossiness } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, resample } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { fourLegs } from './model/four-legs.mjs';
import { readMesh, writeMesh } from './model/mesh.mjs';
import { removeNoseHorn } from './model/nose.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, '../art/dragon-model.glb');
const OUT = process.argv[2] ?? resolve(HERE, '../../../../public/games/dragon3d/dragon.glb');
const CLIPS = ['idle', 'roar', 'fly'];
/** Wing membrane in the 1024 px atlas: near-black paint there is a hole. */
const MEMBRANE = { x0: 455, x1: 840, y0: 430, y1: 660 };

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(SRC);
const root = doc.getRoot();

for (const clip of root.listAnimations()) if (!CLIPS.includes(clip.getName())) clip.dispose();

const mesh = readMesh(doc);
removeNoseHorn(mesh);
fourLegs(doc, mesh);
writeMesh(doc, mesh);

const clamp = (v) => Math.max(0, Math.min(255, v));
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

async function repaint(png) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const color = Buffer.alloc(w * h * 4);
  const glow = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    let [r, g, b] = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
    const lum = 0.3 * r + 0.59 * g + 0.11 * b;
    const teal = smooth(4, 30, b - r);
    const green = smooth(10, 70, g - r) * (1 - teal);
    r += (lum * 1.15 + 16 - r) * teal; g += (lum * 0.22 - g) * teal; b += (lum * 0.3 - b) * teal;
    r += (255 - r) * green; g += (lum * 1.05 - g) * green; b += (30 - b) * green;
    const x = i % w, y = (i / w) | 0;
    const inWing = x > MEMBRANE.x0 && x < MEMBRANE.x1 && y > MEMBRANE.y0 && y < MEMBRANE.y1;
    if (inWing) { r *= 0.9; g *= 0.42; b *= 0.35; } // blood-orange membranes
    const hole = inWing && Math.max(r, g, b) < 22;
    color.set([clamp(r), clamp(g), clamp(b), hole ? 0 : 255], i * 4);
    const hot = smooth(70, 175, g) * smooth(60, 130, r - b);
    glow.set([clamp(r * hot), clamp(g * hot * 0.72), clamp(b * hot * 0.3)], i * 3);
  }
  return {
    color: await sharp(color, { raw: { width: w, height: h, channels: 4 } }).webp({ quality: 88 }).toBuffer(),
    glow: await sharp(glow, { raw: { width: w, height: h, channels: 3 } }).resize(512).webp({ quality: 80 }).toBuffer(),
  };
}

doc.createExtension(EXTTextureWebP).setRequired(true);
for (const m of root.listMaterials()) {
  const sg = m.getExtension('KHR_materials_pbrSpecularGlossiness');
  const { color, glow } = await repaint(sg.getDiffuseTexture().getImage());
  m.setBaseColorTexture(doc.createTexture('color').setImage(color).setMimeType('image/webp'))
    .setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(0.5)
    .setEmissiveTexture(doc.createTexture('glow').setImage(glow).setMimeType('image/webp')).setEmissiveFactor([1, 1, 1])
    .setAlphaMode('MASK').setAlphaCutoff(0.5).setDoubleSided(true);
  const normal = m.getNormalTexture();
  normal.setImage(await sharp(normal.getImage()).webp({ quality: 90 }).toBuffer()).setMimeType('image/webp');
}
doc.createExtension(KHRMaterialsPBRSpecularGlossiness).dispose();

await MeshoptEncoder.ready;
await doc.transform(resample(), prune(), dedup(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(OUT, doc);
console.log(`${OUT}: ${(statSync(OUT).size / 1024).toFixed(0)} KB, clips ${CLIPS.join(', ')}`);
