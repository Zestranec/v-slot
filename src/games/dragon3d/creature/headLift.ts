import { BufferAttribute, type Bone, type Group, type Material, type SkinnedMesh, Vector3 } from 'three';
import { config, scene3d } from '../config';

const eye = new Vector3(config.canvas.width / 2, -config.canvas.height / 2, scene3d.cameraDistance);

/** Pull the projected jaw gently towards the lens axis while leaving
 * a little sway from the actual stroke and recoil of the neck. */
export function frameMouth(group: Group, mouth: Vector3, weight: number): void {
  const scale = 1 - mouth.z / eye.z;
  const height = -eye.y - scene3d.victory.jackpot.centreY;
  group.position.x += (eye.x - mouth.x) * weight * .91;
  group.position.y += (eye.y + height * scale - mouth.y) * weight * .91;
  group.updateMatrixWorld(true);
}

/** Same place on the screen, `px` closer to the player. */
export function towardsPlayer(p: Vector3, px: number): Vector3 {
  return p.lerp(eye, px / (eye.z - p.z));
}

/**
 * The dragon stands behind the frame but its head hangs over the reels. Head
 * and neck are therefore depth-tested as if they were `lift` px closer to the
 * player (the picture itself does not change): no more muzzle inside a tile.
 * `share`: how much of the lift a bone takes; its children inherit it.
 */
export function liftHead(mesh: SkinnedMesh, share: Map<Bone, number>): { value: number } {
  const lift = { value: 0 };
  const bones = mesh.skeleton.bones.map((b) => {
    for (let o: Bone | null = b; o; o = o.parent as Bone | null) if (share.has(o)) return share.get(o)!;
    return 0;
  });
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  const k = new Float32Array(skinIndex.count);
  for (let i = 0; i < k.length; i++) {
    for (let j = 0; j < 4; j++) k[i] += bones[skinIndex.getComponent(i, j)] * skinWeight.getComponent(i, j);
  }
  mesh.geometry.setAttribute('aLift', new BufferAttribute(k, 1));
  (mesh.material as Material).onBeforeCompile = (shader) => {
    shader.uniforms.uLift = lift;
    shader.vertexShader = `attribute float aLift;\nuniform float uLift;\n${shader.vertexShader}`.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 lifted = projectionMatrix * vec4(mvPosition.xyz * (1.0 + uLift * aLift / mvPosition.z), 1.0);
      gl_Position.z = lifted.z / lifted.w * gl_Position.w;`);
  };
  return lift;
}
