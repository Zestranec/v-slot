import { Matrix3, Matrix4, Vector3, Vector4, type Bone, type MeshStandardMaterial, type SkinnedMesh } from 'three';
import { scene3d } from '../config';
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

// Fold the two sides onto the same socket, but keep the corneal reflection
// in world space. Filtering for small eyes uses derivatives outside the branch.
const eyeUniforms = /* glsl */ `
  uniform mat3 uEyeToWorld;
  uniform vec3 uSun;
  uniform float uFlame;
`;
const eyes = /* glsl */ `
  vec3 face = vec3(abs(vSculpt.x), vSculpt.yz);
  // Sheltered inner wall of the flared nostril. The ellipsoid is NOSTRIL
  // from shape.py, rotated 0.75 radians back to its principal axes.
  vec3 nose = face - vec3(1.5, 7.15, 1.28);
  if (dot(nose, nose) < .64) {
    nose.yz = mat2(.73169, .68164, -.68164, .73169) * nose.yz;
    float cavity = 1. - smoothstep(1.01, 1.34, length(nose / vec3(.5, .5, .27)));
    outgoingLight = mix(outgoingLight, outgoingLight * .12 + vec3(.021, .002, .001) * (1. + uFlame), cavity);
  }
  vec3 socket = face - vec3(1.66, 2.62, 2.14);
  float aa = clamp(.36 * length(fwidth(vSculpt)), .009, .085);
  if (dot(socket, socket) < .64 && socket.x > -.09) {
    float side = sign(vSculpt.x);
    vec2 p = vec2(.91 * (socket.y - .21) - .42 * (socket.x - .56), socket.z - .01 + .115 * socket.y);
    float edge = 1. - smoothstep(.645, .745, length(socket));
    float shut = uEyes.z;
    float arc = sqrt(max(0., 1. - p.x * p.x * 2.32));
    float seam = p.y + .067 * shut;
    float gap = arc * .35 * (1. - shut);
    float aperture = gap - abs(seam);
    float opening = smoothstep(-aa, aa, aperture) * smoothstep(-.075, .13, socket.x) * (1. - smoothstep(.72, .86, shut));

    // Spokes, a copper collarette around the pupil, then a dark limbal ring.
    vec2 gaze = vec2(-side * uEyes.x * .24, uEyes.y * .136);
    vec2 q = p - gaze;
    float r = length(q);
    float a = atan(q.y, q.x + .00001);
    float filament = sin(27. * a + 1.8 * sin(11. * a) + 2.3 * sin(15. * r));
    float fine = sin(79. * a + 2.8 * filament + 16. * r) * (1. - smoothstep(.01, .032, aa));
    float rays = .23 * filament + .15 * fine + .16 * sin(13. * a - r * 9.);
    float slit = abs(q.x) + .64 * q.y * q.y - (.095 + .036 * uEyes.w);
    vec3 iris = mix(vec3(1.86, .73, .048), vec3(.37, .061, .004), smoothstep(.12, .43, r - rays * .12));
    iris *= (1. + rays) * (.42 + .58 * smoothstep(.0, .079, slit));
    iris *= 1. - .94 * smoothstep(.356, .49, r);
    iris *= .14 + .86 * smoothstep(-.02, .26, gap - seam);
    iris *= .48 + .52 * smoothstep(.0, .068, aperture);
    iris = mix(vec3(.006, .0014, .001), iris, smoothstep(-aa, aa, slit));

    // The sky and key slide across a clear convex surface as the head turns.
    // The camera is axis aligned, so view and world directions coincide.
    vec3 eyeN = normalize(uEyeToWorld * vec3(side * socket.x, socket.yz - .27 * gaze));
    vec3 eyeV = normalize(vViewPosition);
    vec3 ray = reflect(-eyeV, eyeN);
    float sky = smoothstep(.08, .58, ray.y);
    float key = max(0., dot(ray, uSun));
    float frost = pow(1. - saturate(dot(eyeN, eyeV)), 3.);
    iris += vec3(.16, .28, .52) * sky * (.14 + .65 * frost);
    iris += vec3(1., .94, .8) * (3.8 * pow(key, 240.) + .14 * pow(key, 32.));
    iris += vec3(1., .23, .025) * (.08 + .58 * uFlame) * smoothstep(.22, .82, -ray.y);
    #if defined(USE_ENVMAP) && defined(USE_CLEARCOAT)
      // The room used by the keratin coat also reflects on the smooth
      // cornea. Preserve the slit and shade the iris below the upper lid.
      float pupil = 1. - smoothstep(-aa, aa, slit);
      iris *= mix(.70, 1., pupil) * (.48 + .52 * smoothstep(.0, .25, gap - seam));
      iris += getIBLRadiance(eyeV, eyeN, .085) * (.066 + .16 * frost);
      float glint = max(0., dot(ray, normalize(vec3(.64,.65,-.42))));
      iris += vec3(.41,.69,1.) * 2.2 * pow(glint, 95.);
    #endif
    float wet = 1. - smoothstep(.0, .048 + aa, abs(seam + gap - .022));
    iris += vec3(.55, .28, .12) * wet * arc * max(0., eyeN.z);

    // Replace both pigment and baked emission under a shut lid. Keep the
    // shaded scales of the actual mesh beyond the margin of the eyeball.
    float fold = smoothstep(.003, .095, abs(seam) - gap);
    vec3 lid = vec3(.19, .026, .016) * (.26 + .74 * saturate(dot(normal, uSun)));
    lid *= .16 + .84 * fold;
    float lidArea = 1. - smoothstep(.30, .44, abs(p.y));
    lid = mix(outgoingLight, lid, lidArea);
    outgoingLight = mix(outgoingLight, mix(lid, iris, opening), edge);
  }
`;

export class DragonFace {
  readonly sculpt: Matrix4;
  private eyes = new Vector4(0, 0, 0, 0);
  private eyeToWorld = new Matrix3();
  private world = new Matrix4();
  private flame = { value: 0 };
  private flare = { value: 0 };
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
        uEyes: { value: this.eyes }, uFlare: this.flare,
        uEyeToWorld: { value: this.eyeToWorld }, uFlame: this.flame,
        uSun: { value: new Vector3().fromArray(scene3d.dragon.light.key.from).normalize() },
      });
      const declarations = 'uniform mat4 uSculpt; uniform mat3 uPacked; uniform float uFlare;\n';
      shader.vertexShader = declarations + faceUniforms + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\n' + shape,
      );
      shader.fragmentShader = faceUniforms + eyeUniforms + shader.fragmentShader.replace(
        '#include <opaque_fragment>', eyes + '\n#include <opaque_fragment>',
      );
    };
  }

  update(target: Vector3, life: DragonLife, tracking: number, flame: number): void {
    // The target moves ahead of the neck. As the head catches up, the eyes
    // naturally recentre. Mirror the horizontal offset on the opposite cheek.
    const gaze = this.head.worldToLocal(this.local.copy(target)).applyMatrix4(headToSculpt);
    gaze.y -= 2.62;
    gaze.z -= 2.14;
    gaze.normalize();
    this.eyes.set(Math.tanh(gaze.x * 2.6) * tracking, Math.tanh(gaze.z * 2.2) * tracking, life.lid, life.dilation);
    this.eyeToWorld.setFromMatrix4(this.world.multiplyMatrices(this.head.matrixWorld, sculptToHead));
    this.flame.value = flame;
    this.flare.value = life.inhale + life.flinch;
  }

  nostril(side: number, out: Vector3): Vector3 {
    return out.set(1.5 * side, 7.15, 1.28).applyMatrix4(sculptToHead).applyMatrix4(this.head.matrixWorld);
  }
}
