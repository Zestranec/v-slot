import { MeshStandardMaterial } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Dragon } from '../../src/games/dragon3d/creature/Dragon';
import { FireBreath } from '../../src/games/dragon3d/creature/FireBreath';

export async function loadDragon() {
  // The real quantized skin and animation tracks, with only image decoding skipped in Node.
  const fs: { readFileSync(p: string): Uint8Array } = await import('node:' + 'fs');
  const bytes = fs.readFileSync('public/games/dragon3d/dragon.glb');
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .register(() => ({ name: 'testMaterial', loadMaterial: async () => new MeshStandardMaterial() }));
  const model = await loader.parseAsync(new Uint8Array(bytes).buffer, '');
  const fire = new FireBreath();
  const dragon = new Dragon(model, fire);
  return { dragon, model, fire };
}
