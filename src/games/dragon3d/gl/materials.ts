import {
  BackSide, BoxGeometry, FrontSide, type Material, Mesh, MeshBasicMaterial, MeshStandardMaterial, PMREMGenerator, Scene, type Texture,
  type WebGLRenderer,
} from 'three';

const std = (color: number, metalness: number, roughness: number, extra = {}) =>
  new MeshStandardMaterial({ color, metalness, roughness, ...extra });

/** Painted gold: shows the art in its own colours, lights and reflections only add to it. */
export const paintedGold = (map: Texture, light: number) => new MeshStandardMaterial({
  map, color: 0x6a5a48, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: light, bumpMap: map, bumpScale: 1.6,
  metalness: 0.25, roughness: 0.42, envMapIntensity: 0.35, transparent: true, depthWrite: false, toneMapped: false,
});

/** Shared materials: one program / uniform set for every gold part of the game. */
export const gold = std(0xffb437, 1, 0.27, { emissive: 0x6a2c00, emissiveIntensity: 0.22 });
/** Win rings: readable even where nothing bright reflects in them. */
export const glowGold = std(0xffc24a, 0.9, 0.3, { emissive: 0xffa41c, emissiveIntensity: 0.65 });
export const lacquer = std(0x1a0b12, 0.35, 0.34);
export const steel = std(0x6d6470, 0.95, 0.38);
export const obsidian = std(0x130a12, 0.2, 0.5);

/**
 * Reflections for the metals: a tiny room lit like the scene — lava glow from
 * below, cold moon from above, a few hot strips for crisp highlights.
 */
export function buildEnvironment(renderer: WebGLRenderer): Texture {
  const room = new Scene();
  const used: Material[] = [];
  const box = new BoxGeometry(1, 1, 1);
  const add = (color: number, power: number, size: [number, number, number], pos: [number, number, number], inside = false) => {
    const m = new MeshBasicMaterial({ color, side: inside ? BackSide : FrontSide });
    m.color.multiplyScalar(power);
    used.push(m);
    const mesh = new Mesh(box, m);
    mesh.scale.set(...size);
    mesh.position.set(...pos);
    room.add(mesh);
  };
  add(0x2a1a38, 0.7, [20, 20, 20], [0, 0, 0], true);
  add(0xff5a10, 3.2, [16, 0.2, 16], [0, -8, 0]);
  add(0x6f8cff, 2.4, [9, 0.2, 9], [3, 9, 0]);
  add(0xfff2d0, 9, [8, 1.2, 0.2], [0, 4, 9]);
  add(0xffd9a0, 6, [0.4, 9, 0.6], [-8, 1, 5]);
  add(0xffb060, 5, [0.4, 7, 0.6], [8, 0, 4]);
  const pmrem = new PMREMGenerator(renderer);
  const { texture } = pmrem.fromScene(room, 0.03);
  pmrem.dispose();
  used.forEach(m => m.dispose());
  box.dispose();
  return texture;
}
