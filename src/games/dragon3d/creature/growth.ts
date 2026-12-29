import { BufferAttribute, CatmullRomCurve3, MathUtils, type Matrix4, type SkinnedMesh, Vector3 } from 'three';

// Same centre lines as HORNS in tools/head/shape.py. Each pair is symmetric
// about the skull. Use a frame perpendicular to the curve to unroll the sheath.
const horns = [
  [[1.15,-.7,3.4,1.05],[1.9,-3,4.8,1],[2.7,-5.4,5.7,.82],[3.3,-7.6,6.9,.5],[3.4,-8.9,9,.03]],
  [[2,-.9,2.3,.72],[3,-2.6,2.9,.68],[4,-4.3,3.7,.45],[4.4,-5.5,5.2,.03]],
  [[.7,.7,3.7,.5],[.95,-.3,5.3,.42],[1.15,-.9,7.3,.03]],
].flatMap(points => {
  const path = new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z)), false, 'catmullrom');
  const steps = (points.length - 1) * 4;
  return Array.from({ length: steps }, (_, i) => {
    const start = path.getPoint(i / steps);
    const axis = path.getPoint((i + 1) / steps).sub(start);
    const span = axis.length();
    axis.normalize();
    const up = new Vector3(1, 0, 0).cross(axis).normalize();
    const side = axis.clone().cross(up);
    const j = Math.floor(i / 4);
    const radius = (t: number) => MathUtils.lerp(points[j][3], points[j + 1][3], (i % 4 + t) / 4);
    return { start, axis, span, up, side, radius, i, steps };
  });
});

/** Record distance from root and a radial vector in the rest pose. Interpolate
 * the vector, not an angle, across the seam. Signed W distinguishes the two
 * kinds of keratin and keeps teeth, eyelids and finger joints out of the mask. */
export function mapGrowth(body: SkinnedMesh, sculpt: Matrix4): void {
  const { position, uv, skinIndex } = body.geometry.attributes;
  const { bones, boneInverses } = body.skeleton;
  const digits = bones.map((bone, j) => /finger0(02|04|06|08|10)[LR]/.test(bone.name)
    ? { local: boneInverses[j].clone().multiply(body.bindMatrix), length: 0 } : null);
  const p = new Vector3(), radial = new Vector3();
  const data = new BufferAttribute(new Int16Array(position.count * 4), 4, true);
  // Feet, front paws and the thumbs on the wings have different lengths.
  for (let i = 0; i < position.count; i++) {
    const digit = digits[skinIndex.getX(i)];
    if (digit) digit.length = Math.max(digit.length, p.fromBufferAttribute(position, i).applyMatrix4(digit.local).y);
  }
  for (let i = 0; i < position.count; i++) {
    const digit = digits[skinIndex.getX(i)];
    if (digit && digit.length > 0) {
      p.fromBufferAttribute(position, i).applyMatrix4(digit.local);
      const t = MathUtils.clamp(p.y / digit.length, 0, 1);
      const r = Math.max(.001, Math.hypot(p.x, p.z));
      data.setXYZW(i, t, p.x / r * (1 - t), p.z / r * (1 - t), -MathUtils.smoothstep(t, .05, .39));
    } else if (uv.getY(i) > 2 / 3 && uv.getX(i) < .5) {
      p.fromBufferAttribute(position, i).applyMatrix4(sculpt);
      if (p.y > 1.4 || p.z < 1.6) continue;
      p.x = Math.abs(p.x);
      let nearest = Infinity;
      for (const h of horns) {
        radial.subVectors(p, h.start);
        const along = MathUtils.clamp(radial.dot(h.axis) / h.span, 0, 1);
        radial.addScaledVector(h.axis, -along * h.span);
        const r = h.radius(along);
        const dist = radial.length() - r;
        if (dist >= nearest || dist > .29) continue;
        nearest = dist;
        const t = (h.i + along) / h.steps;
        const mask = MathUtils.smoothstep(t, .04, .21) * (1 - MathUtils.smoothstep(dist, .11, .29));
        radial.normalize();
        data.setXYZW(i, t, radial.dot(h.side), radial.dot(h.up), mask);
      }
    }
  }
  body.geometry.setAttribute('aGrowth', data);
}

export const sheathSurface = /* glsl */ `
  float nail = float(vGrowth.w < 0.);
  float keratin = smoothstep(.08, .83, abs(vGrowth.w));
  vec3 dx = dFdx(vGrowth.xyz), dy = dFdy(vGrowth.xyz);
  if (keratin > 0.) {
    // Radial derivative of atan, continuous where the U coordinate wraps.
    vec2 side = vGrowth.yz;
    vec2 da = vec2(-side.y, side.x) * (.159155 / max(.002, dot(side, side)));
    vec2 du = vec2(dot(da, dx.yz), dot(da, dy.yz));
    vec2 dv = vec2(dx.x, dy.x);
    float t = vGrowth.x;
    vec2 st = vec2(atan(side.y, side.x + .00001) * .159155 + .5, t);
    vec3 grain = textureGrad(uSheath, st, vec2(du.x, dv.x), vec2(du.y, dv.y)).rgb;
    float fibre = grain.r - .49, scratch = grain.b - .48;
    float ring = grain.g * (1. - .87 * nail) * (1. - smoothstep(.64, 1., t));
    float wear = smoothstep(.17, .99, t + .12 * scratch + .06 * fibre);
    vec3 root = mix(vec3(.073,.029,.018), vec3(.12,.063,.042), nail);
    vec3 ivory = mix(vec3(.49,.294,.142), vec3(.64,.485,.32), nail);
    vec3 bone = mix(root, ivory, wear);
    bone *= max(.17, 1. + 1.45 * fibre + .9 * scratch - .58 * ring);
    bone *= .71 + .58 * sqrt(diffuseColor.r);
    diffuseColor.rgb = mix(diffuseColor.rgb, bone, keratin);
    roughnessFactor = mix(roughnessFactor, clamp(.61 - .24 * wear - .095 * nail + .19 * ring - .16 * fibre, .23, .79), keratin);
    vec2 grainSlope = du * inversesqrt(dot(du,du) + .000001) * (fibre + .42 * scratch);
    grainSlope += dv * inversesqrt(dot(dv,dv) + .000001) * (ring - .23) * (1. - .89 * nail);
    normal = normalize(normal + vec3(.48 * keratin * grainSlope, 0.));
    #ifdef USE_CLEARCOAT
      clearcoatNormal = normalize(mix(clearcoatNormal, normal, .82 * keratin));
    #endif
  }
`;
