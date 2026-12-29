import { BufferAttribute, BufferGeometry, DoubleSide, type Group, MeshStandardMaterial, SkinnedMesh, type Texture, Vector3 } from 'three';
import { scene3d } from '../config';

export const WING = 'DragonWingMembrane';

// The paired islands mirror each other in the source atlas. Exclude the
// corners occupied by the ankle and thigh, including their seam vertices.
function onWing(x: number, y: number): boolean {
  return x > 468 && x < 831 && y > 443 && y < 659 && !(x < 522 && y > 570) && !(x > 744.5 && y < 500);
}

// Only interior vertices can billow. Edges shared by two triangles cancel.
// Keep the boundary pinned to the opaque wing fingers throughout the stroke.
function slack(panel: Uint8Array, cloth: number[]): BufferAttribute {
  const edges = new Set<number>();
  const n = panel.length;
  for (let i = 0; i < cloth.length; i++) {
    const a = cloth[i], b = cloth[i % 3 === 2 ? i - 2 : i + 1];
    const key = Math.min(a, b) * n + Math.max(a, b);
    if (!edges.delete(key)) edges.add(key);
  }
  for (const key of edges) panel[Math.floor(key / n)] = panel[key % n] = 0;
  return new BufferAttribute(panel, 1);
}

/** Draw the eight thin panels together after the solid skin. No change
 * to rig weights, clip names, depth of the wing fingers or the torn edges. */
export function splitWings(body: SkinnedMesh, webbing: Texture) {
  const { geometry, skeleton, bindMatrix } = body;
  const { uv } = geometry.attributes;
  const panel = new Uint8Array(uv.count);
  for (let i = 0; i < uv.count; i++) panel[i] = +onWing(uv.getX(i) * 1024, uv.getY(i) * 1536);
  const index = geometry.getIndex()!.array;
  const cloth: number[] = [];
  let count = 0;
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i], b = index[i + 1], c = index[i + 2];
    if (panel[a] && panel[b] && panel[c]) cloth.push(a, b, c);
    else {
      index[count++] = a;
      index[count++] = b;
      index[count++] = c;
    }
  }
  geometry.setIndex(new BufferAttribute(index.subarray(0, count), 1));
  const thin = new BufferGeometry();
  for (const key of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight']) thin.setAttribute(key, geometry.attributes[key]);
  thin.setIndex(cloth);
  thin.setAttribute('aSlack', slack(panel, cloth));
  const air = new Vector3();
  const wing = new SkinnedMesh(thin, membrane(body.material as MeshStandardMaterial, webbing, air));
  wing.bind(skeleton, bindMatrix);
  wing.name = WING;
  wing.frustumCulled = false;
  wing.receiveShadow = true;
  body.add(wing);

  // Measure each downstroke in the dragon's frame. Travelling across the
  // screen or switching from the game to the victory camera adds no speed.
  const tip = ['L', 'R'].map(side => skeleton.bones.find(b => b.name.startsWith('flywing003' + side))!);
  const old: number[] = [];
  const point = new Vector3();
  return (dt: number, root: Group) => {
    if (dt <= 0) return;
    air.x += dt / 60;
    for (let i = 0; i < 2; i++) {
      const y = root.worldToLocal(point.setFromMatrixPosition(tip[i].matrixWorld)).y;
      const pressure = Math.tanh(((old[i] ?? y) - y) / (dt * 2.8));
      old[i] = y;
      const previous = air.getComponent(i + 1);
      air.setComponent(i + 1, previous + (pressure - previous) * (1 - Math.exp(-dt * .32)));
    }
  };
}

const tissue = /* glsl */ `
  // Sample after the original torn silhouette has passed the alpha test.
  vec2 chart = (vMapUv * vec2(1024.,1536.) - vec2(464.,440.)) / vec2(368.,224.);
  vec3 tissue = texture2D(uWebbing, chart).rgb;
  float vessel = smoothstep(.016,.86,tissue.r) * uWing.z;
  float density = saturate(tissue.g + .62 * vessel);
  float thread = tissue.b - .5;
  float grazing = 1. - saturate(dot(nonPerturbedNormal, normalize(vViewPosition)));
  float thin = (1. - density) * (1. - grazing * grazing);
  diffuseColor.a = mix(1., uWing.x, thin);
  float leather = .49 + .65 * sqrt(diffuseColor.r) + .62 * thread;
  vec3 colour = mix(vec3(.33,.036,.021), vec3(.064,.005,.009), density);
  diffuseColor.rgb = colour * leather * (1. - .49 * vessel);
  // Raised vessels break up the specular streak on the stretched film.
  float relief = tissue.r + .24 * thread;
  vec2 slope = vec2(dFdx(relief), dFdy(relief));
  normal = normalize(normal + vec3(-.42 * slope, 0.));
  roughnessFactor = .63 + .16 * density + .16 * thread;
  // Red wavelengths travel farther through the membrane. Preserve the
  // moving local point lights from the mouth on the reflected side.
  float back = saturate(-dot(normal, uMoon));
  totalEmissiveRadiance += vec3(1.,.139,.043) * thin * uWing.y * (.18 + .82 * back) * leather;
`;

function membrane(skin: MeshStandardMaterial, map: Texture, air: Vector3): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({
    map: skin.map, normalMap: skin.normalMap, normalScale: skin.normalScale,
    alphaTest: skin.alphaTest, side: DoubleSide, transparent: true, depthWrite: false, envMapIntensity: .22,
  });
  mat.forceSinglePass = true;
  const { opacity, transmission, veins } = scene3d.dragon.wings;
  mat.onBeforeCompile = shader => {
    shader.uniforms.uAir = { value: air };
    shader.vertexShader = 'uniform vec3 uAir; attribute float aSlack;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float pressure = position.x > 0. ? uAir.y : uAir.z;
        float phase = 4.2 * uAir.x - 12. * abs(position.x) + 10. * position.z;
        float ripple = sin(phase) + .43 * sin(1.7 * phase - 4. * position.x);
        transformed += normal * aSlack * (.004 + .014 * pressure + (.0018 + .002 * abs(pressure)) * ripple);
      `);
    shader.uniforms.uWebbing = { value: map };
    shader.uniforms.uMoon = { value: new Vector3().fromArray(scene3d.dragon.light.moon.from).normalize() };
    shader.uniforms.uWing = { value: new Vector3(opacity, transmission, veins) };
    shader.fragmentShader = 'uniform sampler2D uWebbing; uniform vec3 uMoon, uWing;\n' + shader.fragmentShader
      .replace('#include <lights_physical_fragment>', tissue + '\n#include <lights_physical_fragment>');
  };
  return mat;
}
