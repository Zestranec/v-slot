import { Matrix3, Matrix4, Vector3, Vector4, type Bone, type MeshStandardMaterial, type SkinnedMesh } from 'three';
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
const faceUniforms = /* glsl */ `
  varying vec3 vSculpt;
  uniform vec4 uEyes; // local look, lid closure, pupil dilation
`;

// Move the rim of each nostril and roll the eyelids out over the cornea.
// Work in bind space, before skinning, so the existing head lift also applies.
const shape = /* glsl */ `
  vSculpt = (uSculpt * vec4(position, 1.)).xyz;
  if (aLift > .99 && vSculpt.y > 1.) {
    vec3 face = vec3(abs(vSculpt.x), vSculpt.yz);
    vec3 nose = face - vec3(1.5, 7.15, 1.28);
    vec3 delta = nose * (.21 * uFlare * (1. - smoothstep(.44, .96, length(nose))));
    vec3 eye = face - vec3(1.66, 2.62, 2.14);
    float lid = smoothstep(.15, .41, abs(eye.z)) * (1. - smoothstep(.57, .92, length(eye)));
    lid *= smoothstep(.02, .38, eye.x) * uEyes.z;
    delta.z -= eye.z * .57 * lid;
    delta.x += .095 * lid;
    delta.x *= sign(vSculpt.x);
    transformed += uPacked * delta;
  }
`;

// Shade the eyeball on the actual sculpt. Replace the baked slit and its
// emission together so neither can shine through a closed lid, even in flight.
const eyes = /* glsl */ `
  vec3 socket = vec3(abs(vSculpt.x), vSculpt.yz) - vec3(1.66, 2.62, 2.14);
  if (dot(socket, socket) < .64 && socket.x > -.09) {
    vec2 p = vec2(socket.y - .21, socket.z - .01 + .115 * socket.y);
    float side = sign(vSculpt.x);
    // Horizontal length follows the curved eyeball, including the front edge.
    p.x = .91 * p.x - .42 * (socket.x - .56);
    float radius = length(socket);
    float edge = 1. - smoothstep(.65, .76, radius);
    float shut = uEyes.z;
    float arc = sqrt(max(0., 1. - p.x * p.x * 2.24));
    float seam = p.y + .065 * shut;
    float aperture = arc * .35 * (1. - shut) - abs(seam);
    float openEye = smoothstep(-.032, .03, aperture) * (1. - smoothstep(.89, 1., shut));

    vec2 g = vec2(-side * uEyes.x * .27, uEyes.y * .145);
    vec2 q = p - g;
    float r = length(q);
    float fibres = sin(atan(q.y, q.x) * 28. + 2.5 * sin(r * 18.));
    vec3 amber = mix(vec3(3.9, 1.85, .21), vec3(.9, .084, .003), smoothstep(.115, .49, r));
    amber *= (1. + .15 * fibres) * (.44 + .56 * smoothstep(.0, .165, aperture));
    float w = .094 + .035 * uEyes.w;
    float slit = abs(q.x) + .58 * q.y * q.y;
    float pupil = 1. - smoothstep(w - .03, w + .03, slit);
    vec3 iris = mix(amber, vec3(.013, .002, .001), pupil);
    vec2 glint = (p - g * .45 - vec2(.098, .105)) * vec2(.84, 1.);
    iris += vec3(5., 5., 4.3) * (1. - smoothstep(.018, .086, length(glint)));

    // Dark lash line and a warm, rounded fold when the lids meet.
    float fold = smoothstep(.008, .11, abs(seam));
    vec3 skin = mix(vec3(.045, .004, .002), vec3(.44, .049, .016), fold);
    skin *= .66 + .34 * max(dot(normal, normalize(vec3(-.4,.74,.5))), 0.);
    outgoingLight = mix(outgoingLight, mix(skin, iris, openEye), edge);
  }
`;

export class DragonFace {
  private eyes = new Vector4(0, 0, 0, 0);
  private flare = { value: 0 };
  private local = new Vector3();

  constructor(body: SkinnedMesh, private head: Bone) {
    const skin = body.material as MeshStandardMaterial;
    const before = skin.onBeforeCompile;
    const inverse = body.skeleton.boneInverses[body.skeleton.bones.indexOf(head)];
    const toSculpt = headToSculpt.clone().multiply(inverse).multiply(body.bindMatrix);
    const packed = new Matrix3().setFromMatrix4(toSculpt).invert();
    skin.onBeforeCompile = (shader, renderer) => {
      before.call(skin, shader, renderer);
      Object.assign(shader.uniforms, {
        uSculpt: { value: toSculpt }, uPacked: { value: packed },
        uEyes: { value: this.eyes }, uFlare: this.flare,
      });
      const declarations = 'uniform mat4 uSculpt; uniform mat3 uPacked; uniform float uFlare;\n';
      shader.vertexShader = declarations + faceUniforms + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\n' + shape,
      );
      shader.fragmentShader = faceUniforms + shader.fragmentShader.replace(
        '#include <opaque_fragment>', eyes + '\n#include <opaque_fragment>',
      );
    };
  }

  update(target: Vector3, life: DragonLife, tracking: number): void {
    // The target moves ahead of the neck. As the head catches up, the eyes
    // naturally recentre. Mirror the horizontal offset on the opposite cheek.
    const gaze = this.head.worldToLocal(this.local.copy(target)).applyMatrix4(headToSculpt);
    gaze.y -= 2.62;
    gaze.z -= 2.14;
    gaze.normalize();
    this.eyes.set(Math.tanh(gaze.x * 2.6) * tracking, Math.tanh(gaze.z * 2.2) * tracking, life.lid, life.dilation);
    this.flare.value = life.inhale + life.flinch;
  }

  nostril(side: number, out: Vector3): Vector3 {
    return out.set(1.5 * side, 7.15, 1.28).applyMatrix4(sculptToHead).applyMatrix4(this.head.matrixWorld);
  }
}
