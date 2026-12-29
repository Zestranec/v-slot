import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  DoubleSide, MeshPhysicalMaterial, MeshStandardMaterial, NoColorSpace, RepeatWrapping, ShaderLib,
  type SkinnedMesh, Texture, TextureLoader, type WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

vi.stubGlobal('window', { location: { search: '' } });
const { dragonModel, loadAssets } = await import('../../src/games/dragon3d/assets');
const { Dragon } = await import('../../src/games/dragon3d/creature/Dragon');
const { FireBreath } = await import('../../src/games/dragon3d/creature/FireBreath');
const fs: { readFileSync(p: string): Uint8Array } = await import('node:' + 'fs');
const base = new MeshStandardMaterial({
  map: new Texture(), emissiveMap: new Texture(), normalMap: new Texture(), roughnessMap: new Texture(),
  side: DoubleSide, alphaTest: .5,
});
const progress: number[] = [];
let mesh: SkinnedMesh;

beforeAll(async () => {
  // Use the production rig. Skip browser image decoding but check the actual
  // material files instead of replacing their paths in the loader.
  const bytes = fs.readFileSync('public/games/dragon3d/dragon.glb');
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .register(() => ({ name: 'testMaterial', loadMaterial: async () => base }));
  const gltf = await loader.parseAsync(new Uint8Array(bytes).buffer, '');
  vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockResolvedValue(gltf);
  vi.spyOn(TextureLoader.prototype, 'loadAsync').mockImplementation(async path => {
    const t = new Texture();
    t.name = path.slice(path.lastIndexOf('/') + 1);
    return t;
  });
  await loadAssets(4, value => progress.push(value));
  mesh = dragonModel().scene.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh;
  new Dragon(dragonModel(), new FireBreath()).update(1);
});

afterAll(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('Dragon keratin', () => {
  it('loads the two linear repeating data textures without sRGB conversion', () => {
    const maps = dragonModel().scales!;
    for (const [key, map] of Object.entries(maps)) {
      expect(map.name).toBe(key + '.webp');
      expect(map.colorSpace).toBe(NoColorSpace);
      expect(map.wrapS).toBe(RepeatWrapping);
      expect(map.wrapT).toBe(RepeatWrapping);
      expect(map.anisotropy).toBe(4);
      const file = fs.readFileSync('public/games/dragon3d/art/' + map.name);
      expect(String.fromCharCode(...file.slice(8, 16))).toBe('WEBPVP8L');
    }
    expect(progress[progress.length - 1]).toBe(1);
    expect(progress.every((p, i) => !i || p >= progress[i - 1])).toBe(true);
  });

  it('preserves the cutout, baked maps, skeleton and the V3 material for comparison', () => {
    const skin = mesh.material as MeshPhysicalMaterial;
    expect(skin).toBeInstanceOf(MeshPhysicalMaterial);
    expect(skin.clearcoat).toBeGreaterThan(0);
    expect(skin.metalness).toBe(0);
    expect(skin.alphaTest).toBe(.5);
    expect(skin.side).toBe(DoubleSide);
    expect(mesh.geometry.hasAttribute('aLift')).toBe(true);
    for (const map of ['map', 'emissiveMap', 'normalMap', 'roughnessMap'] as const) {
      expect(skin[map]).toBe(base[map]);
    }
    expect(skin.onBeforeCompile).not.toBe(base.onBeforeCompile);
  });

  it('binds both layers alongside the eyelid, flame and head lift uniforms', () => {
    const skin = mesh.material as MeshPhysicalMaterial;
    const shader = { ...ShaderLib.physical, uniforms: {} } as Parameters<typeof skin.onBeforeCompile>[0];
    skin.onBeforeCompile(shader, {} as WebGLRenderer);
    const { uScutes, uKeels, uEyes, uFlame, uLift } = shader.uniforms;
    expect(uScutes.value).toBe(dragonModel().scales!.scutes);
    expect(uKeels.value).toBe(dragonModel().scales!.keels);
    expect(uEyes.value.z).toBe(0);
    expect(uFlame.value).toBe(0);
    expect(uLift.value).toBeGreaterThan(0);
    expect(shader.vertexShader.indexOf('vSculpt =')).toBeLessThan(shader.vertexShader.indexOf('vPlateUv ='));
    expect(shader.fragmentShader).toContain('clearcoatNormal = normalize');
  });
});
