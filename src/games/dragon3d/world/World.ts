import { AmbientLight, DirectionalLight, Fog, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three';
import { config, scene3d } from '../config';
import type { Stage } from '../gl/Stage';
import { buildSky } from './sky';
import { buildTerrain } from './terrain';
import { Castle } from './castle';
import { buildEmbers } from './embers';
import { worldUniforms } from './uniforms';

const { width: W, height: H } = config.canvas;

/**
 * The 3D background (replaces the old video): lava plain, mountains, castle,
 * moonlit sky. The camera drifts slowly, so everything moves with parallax;
 * `night` fades into the Dragon's Nest mood, `flash` is the dragon's fire.
 */
export class World {
  readonly uniforms = worldUniforms();
  /** Rising sparks, drawn in the main layer over the frame. */
  readonly embers = buildEmbers(this.uniforms, scene3d.embers, 20);
  private castle = new Castle();
  private moonLight = new DirectionalLight(0x9db4ff, 2.6);
  private lavaLight = new DirectionalLight(0xff6a20, 1.5);
  private night = 0;
  private home = new Vector3(0, scene3d.worldHeight, 0);

  constructor(private stage: Stage) {
    const { world, worldCamera: cam } = stage;
    cam.position.copy(this.home);
    cam.rotation.set(scene3d.worldPitch, 0, 0);
    cam.updateMatrixWorld();
    const moon = this.ray(scene3d.moon.x, scene3d.moon.y);
    const c = scene3d.castle;
    const base = this.ray(c.x, c.y).multiplyScalar(c.distance).add(cam.position);
    this.castle.group.position.copy(base);
    this.castle.group.scale.setScalar(c.scale);
    this.castle.group.rotation.y = -0.12;

    this.moonLight.position.copy(moon).multiplyScalar(100).add(new Vector3(-30, 40, 90));
    this.lavaLight.position.set(-20, -60, 60);
    world.fog = new Fog(0x3a1626, 60, 420);
    const scenery = new Group();
    scenery.add(buildTerrain(this.uniforms, moon), this.castle.group);
    world.add(buildSky(this.uniforms, moon), scenery, this.moonLight, this.lavaLight, new AmbientLight(0x554477, 1.1));
    this.addOccluder();
    world.add(cam);
  }

  /** World direction through a game pixel (with the camera at rest). */
  private ray(x: number, y: number): Vector3 {
    const cam = this.stage.worldCamera;
    return new Vector3((x / W) * 2 - 1, 1 - (y / H) * 2, 0.5).unproject(cam).sub(cam.position).normalize();
  }

  /** The reels cover half of the screen: an invisible depth-only card keeps the background shaders from running there. */
  private addOccluder(): void {
    const cam = this.stage.worldCamera;
    const k = (Math.tan((cam.fov * Math.PI) / 360) * 2 * 1.2) / H;
    const m = new Mesh(
      new PlaneGeometry((config.reelAreaWidth - 6) * k, (config.reelAreaHeight - 6) * k),
      new MeshBasicMaterial({ colorWrite: false, fog: false }),
    );
    m.position.set((config.reelOffsetX + config.reelAreaWidth / 2 - W / 2) * k, (H / 2 - config.reelOffsetY! - config.reelAreaHeight / 2) * k, -1.2);
    m.renderOrder = -10;
    cam.add(m);
  }

  setNight(on: boolean): void { this.night = on ? 1 : 0; }

  update(dt: number, flash: number): void {
    const u = this.uniforms;
    u.uTime.value += dt / 60;
    u.uNight.value += (this.night - u.uNight.value) * Math.min(1, dt * 0.03);
    u.uFlash.value = flash;
    const t = u.uTime.value;
    const cam = this.stage.worldCamera;
    cam.position.set(Math.sin(t * 0.13) * 1.7, this.home.y + Math.sin(t * 0.19) * 0.35, Math.sin(t * 0.09) * 1.2);
    cam.rotation.y = -Math.sin(t * 0.13) * 0.012;
    this.castle.update(t);
    this.moonLight.intensity = 2.6 + u.uNight.value * 1.2;
    this.lavaLight.intensity = 1.5 - u.uNight.value + flash;
    (this.embers.material as unknown as { uniforms: { uPx: { value: number } } }).uniforms.uPx.value = this.stage.canvas.width / W;
  }
}
