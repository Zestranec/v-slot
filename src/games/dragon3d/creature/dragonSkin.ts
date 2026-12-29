import { MeshPhysicalMaterial, type MeshStandardMaterial, type Texture, Vector3 } from 'three';
import type { ScaleMaps } from '../assets';
import { sheathSurface } from './growth';
import { scene3d } from '../config';

const tuning = scene3d.dragon.scales;

/** The GT paint technique from Apex Sprint, with dielectric keratin in place
 * of enamel. Preserve the GLB's alpha cutouts, packed UVs and tangent sign. */
export function keratin(base: MeshStandardMaterial, maps: ScaleMaps, sheath: Texture): MeshPhysicalMaterial {
  const skin = new MeshPhysicalMaterial({
    name: base.name, side: base.side, alphaTest: base.alphaTest, color: base.color, map: base.map,
    normalMap: base.normalMap, normalScale: base.normalScale, roughnessMap: base.roughnessMap,
    roughness: base.roughness, emissive: base.emissive, emissiveMap: base.emissiveMap,
    metalness: 0, ior: 1.49, envMapIntensity: tuning.reflections,
    clearcoat: tuning.coat, clearcoatRoughness: tuning.shine,
  });
  skin.shadowSide = base.shadowSide;
  skin.onBeforeCompile = base.onBeforeCompile;
  layerScales(skin, maps, sheath);
  return skin;
}

// Work in the same rest coordinates as DragonFace. Wrap around the nose
// and cheek instead of crossing the UV seams of the baked head islands.
const place = /* glsl */ `
  vGrowth = aGrowth;
  vec2 chart = uv * vec2(1024., 1536.);
  vec3 p = vSculpt;
  float jaw = step(512., chart.x);
  float along = p.y;
  float centre = mix(1.43 - .1 * along, -.92 - .18 * along, jaw);
  float radius = (p.z - centre) * (1. - 2. * jaw);
  float around = atan(p.x, max(.34, radius));
  float span = 2.05 - .51 * smoothstep(.5, 6., along);
  float arc = around * span - .73 * min(radius - .34, 0.) * clamp(p.x, -1., 1.);
  vec2 muzzle = vec2(arc, -along + .21 * abs(arc) + .075 * sin(arc * 2.2 + along));
  muzzle.x += .07 * sin(2.4 * along + arc);
  // The nose cap and the underside close the cylinder. Face those
  // islands forward so the grain does not converge at the pole.
  muzzle = mix(muzzle, p.xz + vec2(0.,-9.), smoothstep(7.25,8.65,along));
  // Pointed plates follow the neck and fan across the shoulder.
  vec2 trunk = vec2(chart.y, chart.x + .21 * chart.y);
  vPlateUv = chart.y > 1024. ? muzzle * uGrain.x : trunk * uGrain.y;
`;

const surface = /* glsl */ `
  vec2 skinAtlas = vMapUv * vec2(1024., 1536.);
  float headTile = step(1024., skinAtlas.y);
  float neckTile = float(skinAtlas.x < 392. && skinAtlas.y > 392. && skinAtlas.y < 592.);
  float bodyTile = float(skinAtlas.x < 470. && skinAtlas.y < 392.);
  float throat = float(skinAtlas.x < 260. && skinAtlas.y > 600. && skinAtlas.y < 656.);
  // Use chroma and the existing finish to keep enamel, horn and gums clear.
  float red = diffuseColor.r;
  float pigment = smoothstep(.32, .83, 1. - 2.7 * diffuseColor.g / max(.002, red));
  float hide = pigment * smoothstep(.26, .401, roughnessFactor) * (1. - throat);
  float scales = hide * max(headTile, max(bodyTile, neckTile));
  float plate = 1. - smoothstep(.34, .68, roughnessFactor);
  float polished = smoothstep(.16, .73, plate);
  float macro = mix(.46, 1., max(bodyTile, neckTile));
  // Break regular rows of pores with low-frequency variation in the hide.
  vec4 mottling = texture2D(uScutes, vPlateUv * .078 + .37);
  vec2 grainUv = vPlateUv + .047 * (mottling.rg - .5);
  vec4 scute = texture2D(uScutes, grainUv);
  vec4 keel = texture2D(uKeels, grainUv);
  vec4 shield = mix(keel, scute, headTile);
  float glaze = saturate((shield.a - .29) * mix(1.92, 2.95, headTile));
  float relief = (.29 + .48 * macro) * hide;
  float ridge = smoothstep(.68, .93, shield.b);
  // Let the sculpt define the broad plates. The secondary tile supplies
  // pits, keratin flecks and the fine soft tissue between those plates.
  float speckle = shield.b - .59;
  vec3 oxide = vec3(.46, .78, .87) * diffuseColor.rgb + vec3(.003,.002,.0016);
  vec3 garnet = oxide * mix(vec3(.57,.71,.83), vec3(1.36,1.39,1.38), plate);
  garnet *= 1. + speckle * (.38 + .47 * macro) + (mottling.b - .61) * .54;
  float wear = plate * plate * (.08 + .22 * ridge);
  garnet += (wear + .015) * vec3(.145,.076,.031) * (.4 + mottling.b);
  // A cool tint in the deep seams keeps the firelight warm by comparison.
  garnet += vec3(.001,.002,.004) * (1. - plate);
  diffuseColor.rgb = mix(diffuseColor.rgb, garnet, hide);
  // Match the broad warm bounce to the underjaw. The torch in the
  // throat takes over again as soon as the dragon starts breathing fire.
  float lower = smoothstep(.05, .72, -nonPerturbedNormal.y);
  float underjaw = lower * headTile * hide * (1. - saturate(uFlame));
  diffuseColor.rgb *= 1. - vec3(.32, .12, .05) * underjaw;
  totalEmissiveRadiance *= 1. - .18 * throat;
  roughnessFactor = mix(roughnessFactor, .74 - .33 * plate - .09 * glaze, hide);

  // The normal tile uses OpenGL +Y in the same frame as the flipped V
  // of TextureLoader. Preserve the glTF tangent convention on the base.
  vec2 slope = shield.rg * 2. - 1.;
  slope *= uGrain.z * inversesqrt(max(.38, 1. - dot(slope, slope)));
  mat3 basis = getTangentFrame(-vViewPosition, nonPerturbedNormal, vPlateUv);
  vec3 tilt = basis[0] * slope.x + basis[1] * slope.y;
  vec3 foundation = normalize(mix(nonPerturbedNormal, normal, 1. + .12 * scales));
  normal = normalize(foundation + tilt * relief);
  #ifdef USE_CLEARCOAT
    clearcoatNormal = normalize(mix(nonPerturbedNormal, foundation, .88) + tilt * relief * .36);
  #endif
`;

/** Layer after the rig and face hooks. Normal and coat perturbations stay
 * in the same draw as the deforming skin and its shadows. */
function layerScales(skin: MeshPhysicalMaterial, maps: ScaleMaps, sheath: Texture): void {
  const prior = skin.onBeforeCompile;
  skin.onBeforeCompile = (shader, renderer) => {
    prior.call(skin, shader, renderer);
    Object.assign(shader.uniforms, {
      uSheath: { value: sheath },
      uScutes: { value: maps.scutes }, uKeels: { value: maps.keels },
      uGrain: { value: new Vector3(tuning.face, tuning.neck, tuning.relief) },
    });
    const data = 'varying vec4 vGrowth; varying vec2 vPlateUv; uniform vec3 uGrain;\n';
    shader.vertexShader = 'attribute vec4 aGrowth;\n' + data + shader.vertexShader.replace(
      '#include <project_vertex>', place + '\n#include <project_vertex>',
    );
    shader.fragmentShader = data + 'uniform sampler2D uScutes, uKeels, uSheath;\n' + shader.fragmentShader
      .replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\n' + surface + sheathSurface)
      .replace('#include <lights_physical_fragment>', `
        #include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat *= mix(.1, (.13 + .87 * glaze) * polished, hide);
          material.clearcoat = mix(material.clearcoat, .09 + .24 * nail, keratin);
          material.clearcoatRoughness = clamp(material.clearcoatRoughness + .115 * (1. - glaze), .1, 1.);
        #endif
      `)
      .replace('#include <opaque_fragment>', `
        // Roll off bright reflections on the scales while retaining colour
        // in the highlights lit by the fire inside the jaw.
        vec3 excess = max(outgoingLight - 1.15, vec3(0.));
        outgoingLight -= hide * excess * excess / (excess + 2.1);
        // Subtle cool fill from the night sky on the exposed upper planes.
        float exposure = max(0., dot(nonPerturbedNormal, vec3(.14,.92,.35)));
        outgoingLight += vec3(.003,.006,.014) * exposure * hide * (.25 + .75 * plate);
        #include <opaque_fragment>
      `);
  };
}
