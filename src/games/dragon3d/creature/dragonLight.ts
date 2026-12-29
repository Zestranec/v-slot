import {
  DirectionalLight, HemisphereLight, Mesh, PCFSoftShadowMap, PlaneGeometry, ShadowMaterial,
  Vector3, type Group, type Scene, type WebGLRenderer,
} from 'three';
import { scene3d } from '../config';
import { ORDER } from '../ui/order';
import { towardsPlayer } from './headLift';

const { light } = scene3d.dragon;

function source({ color, power, from }: typeof light.key): DirectionalLight {
  const sun = new DirectionalLight(color, power);
  sun.target.position.fromArray(light.focus);
  sun.position.fromArray(from).add(sun.target.position);
  return sun;
}

/** One shadow pass for the skin, horns, teeth and the gold lip under the claws. */
function dragonKey(compact: boolean): DirectionalLight {
  const key = source(light.key);
  key.castShadow = true;
  const { span, resolution, strength, bias, normalBias } = light.shadow;
  const { shadow } = key;
  const half = span / 2;
  shadow.mapSize.setScalar(compact ? resolution / 2 : resolution);
  shadow.intensity = strength;
  shadow.bias = bias;
  shadow.normalBias = normalBias;
  Object.assign(shadow.camera, { left: -half, right: half, bottom: -half, top: half, near: 30, far: 2000 });
  shadow.camera.updateProjectionMatrix();
  return key;
}

/** The meter is painted on a transparent plate. Catch the moving silhouette
 * on just its upper rail, feathering to zero before the symbols and labels. */
function railShadow() {
  const { x, y, w, h, z } = scene3d.nestMeter;
  const material = new ShadowMaterial({ color: 0x170603, opacity: light.shadow.rail, depthWrite: false, toneMapped: false });
  material.onBeforeCompile = shader => {
    const varying = 'varying vec2 vRail;\n';
    shader.vertexShader = varying + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRail = uv;');
    shader.fragmentShader = varying + shader.fragmentShader.replace('#include <tonemapping_fragment>', `
      vec2 edge = smoothstep(vec2(0.), vec2(.15, .22), min(vRail, 1. - vRail));
      gl_FragColor.a *= edge.x * edge.y;
      #include <tonemapping_fragment>`);
  };
  const lip = new Mesh(new PlaneGeometry(w, h), material);
  lip.position.set(x + w / 2, -y, 0);
  towardsPlayer(lip.position, z);
  lip.scale.setScalar(1 - z / scene3d.cameraDistance);
  lip.receiveShadow = true;
  lip.renderOrder = ORDER.meter + 1.5;
  return lip;
}

export function lightPerch(main: Scene, renderer: WebGLRenderer, over?: Scene) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  const { sky, ground, fill } = light;
  const key = dragonKey(renderer.domElement.width < light.shadow.compactBelow);
  const moon = source(light.moon);
  const lava = source(light.lava);
  const shadow = railShadow();
  main.add(new HemisphereLight(sky, ground, fill), key, key.target, moon, moon.target, lava, lava.target, shadow);

  // The win flight is drawn in a separate layer. Keep its white spotlight,
  // but only update a shadow map in the layer that actually owns the dragon.
  const orbit = over && dragonKey(true);
  if (over && orbit) {
    orbit.color.set(0xffffff);
    orbit.intensity = 2.5;
    orbit.shadow.autoUpdate = false;
    over.add(orbit, orbit.target);
  }
  const { x, y, z } = scene3d.dragon;
  const offset = new Vector3().fromArray(light.focus).sub(new Vector3(x, -y, z));
  return (body: Group, railVisible = true) => {
    // Stage can change the drawing buffer after launch on slower phones.
    const { resolution, compactBelow } = light.shadow;
    const size = renderer.domElement.width < compactBelow ? resolution / 2 : resolution;
    if (size !== key.shadow.mapSize.x) {
      key.shadow.mapSize.setScalar(size);
      key.shadow.map?.setSize(size, size);
    }
    const onStage = body.visible && body.parent === main;
    key.shadow.autoUpdate = onStage;
    shadow.visible = onStage && railVisible;
    if (orbit) {
      orbit.shadow.autoUpdate = body.visible && body.parent === over;
      const close = Math.max(0, Math.min(1, (body.position.z - scene3d.victory.rz) / 480));
      orbit.intensity = 2.5 + 2.8 * close;
    }
    // Translate source and target equally. Light direction on the rest of
    // the field stays fixed even during the dive and the rush at the camera.
    const active = onStage || !orbit ? key : orbit;
    active.target.position.copy(body.position).add(offset);
    active.position.fromArray(light.key.from).add(active.target.position);
  };
}
