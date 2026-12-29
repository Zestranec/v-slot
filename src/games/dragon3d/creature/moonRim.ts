import { Color, Vector3, type MeshStandardMaterial } from 'three';
import { scene3d } from '../config';

/** Cold light of the moon along the outline that faces it: it lifts the dragon off the red sky and wings. */
export function moonRim(skin: MeshStandardMaterial): void {
  const { color, power, sharp, from } = scene3d.dragon.rim;
  const before = skin.onBeforeCompile;
  skin.onBeforeCompile = (shader, renderer) => {
    before.call(skin, shader, renderer);
    shader.uniforms.rimColor = { value: new Color(color).multiplyScalar(power) };
    shader.uniforms.rimFrom = { value: new Vector3(from[0], from[1], from[2]).normalize() };
    shader.uniforms.rimSharp = { value: sharp };
    shader.fragmentShader = `uniform vec3 rimColor, rimFrom; uniform float rimSharp;\n${shader.fragmentShader}`.replace(
      '#include <opaque_fragment>',
      `float rimEdge = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), rimSharp);
      float ownLight = max(totalEmissiveRadiance.r, totalEmissiveRadiance.g); // no moon inside the mouth
      outgoingLight += rimColor * rimEdge * smoothstep(-0.1, 0.8, dot(normal, rimFrom)) * (1.0 - smoothstep(0.02, 0.2, ownLight));
      #include <opaque_fragment>`,
    );
  };
}
