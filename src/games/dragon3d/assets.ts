import { type AnimationClip, type Object3D, SRGBColorSpace, type Texture, TextureLoader } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { assetUrl, trackProgress } from '@/engine/headless';
import { config, scene3d } from './config';

export interface DragonModel { scene: Object3D; animations: AnimationClip[] }

const symbols = new Map<string, Texture>();
/** Painted parts of the original skin (tools/art). */
const ART = { scene: 'scene.jpg', depth: 'depth.png', frame: 'frame.webp', spin: 'spin.webp' };
/** Painted controls (tools/art/atlas.py). */
const UI = [
  'base', 'base_on', 'step', 'info', 'auto', 'turbo', 'cart', 'minus', 'plus', 'home', 'sound', 'muted', 'fullscreen', 'windowed',
  'spin', 'stop', 'coin', 'confirm', 'cancel',
] as const;
export type UiSprite = typeof UI[number];
const ui = new Map<UiSprite, Texture>();
let cell: Texture | null = null;
const art = new Map<keyof typeof ART, Texture>();
let model: DragonModel | null = null;

/** Symbols and controls (tools/art/atlas.py), scenery and the rigged dragon (tools/prepare-model.mjs). */
export async function loadAssets(anisotropy: number, onProgress: (value: number) => void): Promise<void> {
  const { dragon, scene, sprites } = scene3d.loadWeights;
  const track = trackProgress({ dragon, scene, sprites }, onProgress);
  const spriteCount = config.symbolIds.length + UI.length;
  let spritesDone = 0;
  const textures = new TextureLoader();
  const load = async (file: string) => {
    const tex = await textures.loadAsync(assetUrl(config.id, file));
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = anisotropy;
    track('sprites', ++spritesDone / spriteCount);
    return tex;
  };
  const loadArt = async (name: keyof typeof ART) => {
    const tex = await textures.loadAsync(assetUrl(config.id, `art/${ART[name]}`));
    tex.colorSpace = SRGBColorSpace;
    art.set(name, tex);
    if (name === 'scene') track('scene');
  };
  const [gltf] = await Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(assetUrl(config.id, 'dragon.glb'), e => { if (e.lengthComputable) track('dragon', e.loaded / e.total); })
      .then((g) => { track('dragon'); return g; }),
    ...config.symbolIds.map(async (id) => { symbols.set(id, await load(`symbols/${id}.webp`)); }),
    ...UI.map(async (name) => { ui.set(name, await load(`ui/${name}.webp`)); }),
    load('symbols/_cell.jpg').then((t) => { cell = t; }),
    ...(Object.keys(ART) as (keyof typeof ART)[]).map(loadArt),
  ]);
  model = gltf;
}

export function symbolTexture(id: string): Texture {
  const tex = symbols.get(id);
  if (!tex) throw new Error(`no art for symbol "${id}"`);
  return tex;
}

/** The stone behind every symbol. */
export function cellTexture(): Texture {
  if (!cell) throw new Error('no art for the reel cell');
  return cell;
}

export function uiTexture(name: UiSprite): Texture {
  const tex = ui.get(name);
  if (!tex) throw new Error(`no ui art "${name}"`);
  return tex;
}

export function artTexture(name: keyof typeof ART): Texture {
  const tex = art.get(name);
  if (!tex) throw new Error(`no art "${name}"`);
  return tex;
}

export function dragonModel(): DragonModel {
  if (!model) throw new Error('dragon.glb is not loaded');
  return model;
}
