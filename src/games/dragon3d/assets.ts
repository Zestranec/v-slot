import { type AnimationClip, type Object3D, SRGBColorSpace, type Texture, TextureLoader } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { assetUrl } from '@/engine/headless';
import { config } from './config';

export interface DragonModel { scene: Object3D; animations: AnimationClip[] }

const symbols = new Map<string, Texture>();
let model: DragonModel | null = null;

/** Symbol art (npm run dragon:slice) and the rigged dragon (tools/prepare-model.mjs). */
export async function loadAssets(anisotropy: number): Promise<void> {
  const textures = new TextureLoader();
  const load = async (id: string) => {
    const tex = await textures.loadAsync(assetUrl(config.id, `symbols/${id}.jpg`));
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = anisotropy;
    symbols.set(id, tex);
  };
  const [gltf] = await Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(assetUrl(config.id, 'dragon.glb')),
    ...config.symbolIds.map(load),
  ]);
  model = gltf;
}

export function symbolTexture(id: string): Texture {
  const tex = symbols.get(id);
  if (!tex) throw new Error(`no art for symbol "${id}"`);
  return tex;
}

export function dragonModel(): DragonModel {
  if (!model) throw new Error('dragon.glb is not loaded');
  return model;
}
