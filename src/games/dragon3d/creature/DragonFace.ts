import { Matrix3, Matrix4, Vector2, Vector3, Vector4, type Bone, type MeshStandardMaterial, type SkinnedMesh } from 'three';
import { scene3d } from '../config';
import type { Expression } from './Expression';
import { eyes, faceUniforms, shape } from './faceShader';
import type { DragonLife } from './DragonLife';

/**
 * tools/head/shape.py FRAMES.head expressed in head1's local frame.
 * Columns = outward, forward, up and origin. The GLB may be quantized:
 * use its inverse bind matrix to undo packing before measuring the face.
 */
const sculptToHead = new Matrix4().set(
  -1.13998, -0.00690,  0.00093, -0.01617,
  -0.00695,  1.11513, -0.23670,  2.72831,
  -0.00052,  0.23670,  1.11516, -0.99252,
  0, 0, 0, 1,
);
const headToSculpt = sculptToHead.clone().invert();
const eyeUniforms = /* glsl */ `
  uniform mat3 uEyeToWorld;
  uniform vec3 uSun;
  uniform float uFlame, uCharge;
`;
export class DragonFace {
  readonly sculpt: Matrix4;
  private eyes = new Vector4(0, 0, 0, 0);
  private eyeToWorld = new Matrix3();
  private world = new Matrix4();
  private charge = { value: 0 };
  private flame = { value: 0 };
  private other = new Vector4(0, 0, 0, 0);
  private flare = new Vector4(0, 0, 0, 0);
  private expression = new Vector4(0, 0, 0, 0);
  private local = new Vector3();

  constructor(body: SkinnedMesh, private head: Bone) {
    const skin = body.material as MeshStandardMaterial;
    const before = skin.onBeforeCompile;
    const inverse = body.skeleton.boneInverses[body.skeleton.bones.indexOf(head)];
    const toSculpt = this.sculpt = headToSculpt.clone().multiply(inverse).multiply(body.bindMatrix);
    const packed = new Matrix3().setFromMatrix4(toSculpt).invert();
    skin.onBeforeCompile = (shader, renderer) => {
      before.call(skin, shader, renderer);
      Object.assign(shader.uniforms, {
        uSculpt: { value: toSculpt }, uPacked: { value: packed },
        uEyes: { value: this.eyes }, uOtherEye: { value: this.other },
        uFlare: { value: this.flare }, uExpression: { value: this.expression },
        uFaceShape: { value: new Vector2(scene3d.dragon.expression.brow, scene3d.dragon.expression.curl) },
        uEyeToWorld: { value: this.eyeToWorld }, uFlame: this.flame, uCharge: this.charge,
        uSun: { value: new Vector3().fromArray(scene3d.dragon.light.key.from).normalize() },
      });
      const declarations = 'uniform mat4 uSculpt; uniform mat3 uPacked; uniform vec2 uFaceShape;\n';
      shader.vertexShader = declarations + faceUniforms + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\n' + shape,
      );
      shader.fragmentShader = faceUniforms + eyeUniforms + shader.fragmentShader.replace(
        '#include <opaque_fragment>', eyes + '\n#include <opaque_fragment>',
      );
    };
  }

  update(target: Vector3, life: DragonLife, motion: Expression, tracking: number, flame: number, charge = 0): void {
    // The target moves ahead of the neck. As the head catches up, the eyes
    // naturally recentre. Mirror the horizontal offset on the opposite cheek.
    const gaze = this.head.worldToLocal(this.local.copy(target)).applyMatrix4(headToSculpt);
    gaze.y -= 2.62;
    gaze.z -= 2.14;
    const fine = (1 - life.lid) * (1 - Math.min(1, flame));
    for (const side of [1, -1]) {
      const dx = gaze.x - side * 1.66;
      const distance = Math.max(4, Math.hypot(dx, gaze.y, gaze.z));
      const x = Math.tanh(dx / distance * 2.6) * tracking + motion.offset.x * fine;
      const y = Math.tanh(gaze.z / distance * 1.86) * tracking + motion.offset.y * fine;
      const eye = side > 0 ? this.eyes : this.other;
      eye.set(x, y, side > 0 ? life.lid : life.otherLid, motion.pupil);
    }
    this.expression.set(motion.brow, motion.squint, motion.sneer, motion.veil);
    this.flare.set(motion.left, motion.right, motion.lip, motion.jaw);
    this.eyeToWorld.setFromMatrix4(this.world.multiplyMatrices(this.head.matrixWorld, sculptToHead));
    this.flame.value = flame;
    this.charge.value = charge;
  }

  nostril(side: number, out: Vector3): Vector3 {
    const lift = side > 0 ? this.flare.x : this.flare.y;
    return out.set((1.5 + .113 * lift) * side, 7.15 + .014 * lift, 1.28 + .078 * lift)
      .applyMatrix4(sculptToHead).applyMatrix4(this.head.matrixWorld);
  }
}
