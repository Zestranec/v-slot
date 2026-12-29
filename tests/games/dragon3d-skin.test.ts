import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  ClampToEdgeWrapping, DoubleSide, MeshPhysicalMaterial, MeshStandardMaterial, NoColorSpace, RepeatWrapping, ShaderLib,
  type SkinnedMesh, Texture, TextureLoader, type WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

vi.stubGlobal('window', { location: { search: '' } });
const { dragonModel, loadAssets } = await import('../../src/games/dragon3d/assets');
const { Dragon } = await import('../../src/games/dragon3d/creature/Dragon');
const { WING } = await import('../../src/games/dragon3d/creature/wingMembrane');
const { Hatchling } = await import('../../src/games/dragon3d/creature/Hatchling');
const { FireBreath } = await import('../../src/games/dragon3d/creature/FireBreath');
const fs: { readFileSync(p: string): Uint8Array } = await import('node:' + 'fs');
const base = new MeshStandardMaterial({
  map: new Texture(), emissiveMap: new Texture(), normalMap: new Texture(), roughnessMap: new Texture(),
  side: DoubleSide, alphaTest: .5,
});
const progress: number[] = [];
let mesh: SkinnedMesh, wing: SkinnedMesh;
let original: number[];
let dragon: InstanceType<typeof Dragon>;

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
  original = Array.from(mesh.geometry.index!.array);
  dragon = new Dragon(dragonModel(), new FireBreath());
  dragon.update(1);
  wing = mesh.getObjectByName(WING) as SkinnedMesh;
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
    expect(shader.uniforms.uSheath.value).toBe(dragonModel().sheath);
    expect(uScutes.value).toBe(dragonModel().scales!.scutes);
    expect(uKeels.value).toBe(dragonModel().scales!.keels);
    expect(uEyes.value.z).toBe(0);
    expect(uFlame.value).toBe(0);
    expect(uLift.value).toBeGreaterThan(0);
    expect(shader.vertexShader.indexOf('vSculpt =')).toBeLessThan(shader.vertexShader.indexOf('vPlateUv ='));
    expect(shader.fragmentShader).toContain('clearcoatNormal = normalize');
  });
});

describe('Wing membranes and horn sheaths', () => {
  it('loads the data maps in atlas orientation and only wraps around the shaft', () => {
    const { webbing, sheath } = dragonModel();
    for (const map of [webbing!, sheath!]) {
      expect(map.flipY).toBe(false);
      expect(map.colorSpace).toBe(NoColorSpace);
      expect(map.anisotropy).toBe(4);
      expect(map.wrapT).toBe(ClampToEdgeWrapping);
      const file = fs.readFileSync('public/games/dragon3d/art/' + map.name);
      expect(String.fromCharCode(...file.slice(8, 16))).toBe('WEBPVP8L');
    }
    expect(webbing!.name).toBe('webbing.webp');
    expect(webbing!.wrapS).toBe(ClampToEdgeWrapping);
    expect(sheath!.name).toBe('sheath.webp');
    expect(sheath!.wrapS).toBe(RepeatWrapping);
  });

  it('moves exactly eight panels to the translucent pass without losing or doubling any triangles', () => {
    const skin = mesh.material as MeshPhysicalMaterial;
    const film = wing.material as MeshStandardMaterial;
    expect(wing.skeleton).toBe(mesh.skeleton);
    expect(wing.bindMatrix.equals(mesh.bindMatrix)).toBe(true);
    for (const a of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight']) {
      expect(wing.geometry.getAttribute(a)).toBe(mesh.geometry.getAttribute(a));
    }
    expect(skin.transparent).toBe(false);
    expect(film.transparent).toBe(true);
    expect(film.depthWrite).toBe(false);
    expect(film.side).toBe(DoubleSide);
    expect(film.alphaTest).toBe(skin.alphaTest);
    expect(film.map).toBe(skin.map);
    const cloth = Array.from(wing.geometry.index!.array);
    expect(cloth.length).toBe(2 * (70 + 70 + 93 + 92) * 3);
    const solid = Array.from(mesh.geometry.index!.array);
    const triangles = (values: number[]) =>
      Array.from({ length: values.length / 3 }, (_, i) => values.slice(3 * i, 3 * i + 3).join()).sort();
    expect(triangles(solid.concat(cloth))).toEqual(triangles(original));
  });

  it('pins every boundary to the skeleton and allows the interior to flex', () => {
    const slack = wing.geometry.getAttribute('aSlack');
    const indices = wing.geometry.index!.array;
    const edges = new Map<number, number>();
    for (let i = 0; i < indices.length; i += 3) {
      for (let j = 0; j < 3; j++) {
        const a = indices[i + j], b = indices[i + (j + 1) % 3];
        const key = Math.min(a, b) * slack.count + Math.max(a, b);
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    for (const [key, count] of edges) if (count === 1) {
      expect(slack.getX(Math.floor(key / slack.count))).toBe(0);
      expect(slack.getX(key % slack.count)).toBe(0);
    }
    expect(indices.some(i => slack.getX(i) === 1)).toBe(true);
  });

  it('keeps the sheath on the upper head and the terminal joints of all 26 digits', () => {
    const { aGrowth, uv, skinIndex } = mesh.geometry.attributes;
    const tips = new Set<string>();
    let horns = 0;
    for (let i = 0; i < aGrowth.count; i++) {
      if (aGrowth.getW(i) > .5) {
        expect(uv.getY(i)).toBeGreaterThan(2 / 3);
        expect(uv.getX(i)).toBeLessThan(.5);
        horns++;
      } else if (aGrowth.getW(i) < 0) {
        const bone = mesh.skeleton.bones[skinIndex.getX(i)].name;
        expect(bone).toMatch(/finger0(02|04|06|08|10)[LR]/);
        if (aGrowth.getX(i) > .99) tips.add(bone);
      }
    }
    expect(horns).toBeGreaterThan(100);
    expect(tips.size).toBe(26);
  });

  it('binds the hatchling membranes to its own skeleton', () => {
    const baby = new Hatchling(0);
    const film = baby.getObjectByName(WING) as SkinnedMesh;
    const body = film.parent as SkinnedMesh;
    expect(film.skeleton.bones[0]).toBe(body.skeleton.bones[0]);
    expect(film.skeleton.bones[0]).not.toBe(mesh.skeleton.bones[0]);
    expect(film.material).toBe(wing.material);
    expect(body.material).not.toBe(mesh.material);
    baby.dispose();
  });

  it('drives both sides from the actual wing stroke and preserves the alpha cutouts', () => {
    const film = wing.material as MeshStandardMaterial;
    const shader = { ...ShaderLib.standard, uniforms: {} } as Parameters<typeof film.onBeforeCompile>[0];
    film.onBeforeCompile(shader, {} as WebGLRenderer);
    const { uAir, uWebbing } = shader.uniforms;
    expect(uWebbing.value).toBe(dragonModel().webbing);
    expect(shader.fragmentShader.indexOf('<alphatest_fragment>')).toBeLessThan(shader.fragmentShader.indexOf('diffuseColor.a = mix'));
    dragon.play('fly', 0);
    dragon.fly([270, 175, 0, 3.51, .16, -.46, -.05]);
    const start = uAir.value.x;
    for (let i = 0; i < 15; i++) dragon.update(1);
    expect(uAir.value.x - start).toBeCloseTo(.25);
    for (const pressure of [uAir.value.y, uAir.value.z]) {
      expect(pressure).toBeGreaterThan(.1);
      expect(pressure).toBeLessThanOrEqual(1);
    }
  });
});
