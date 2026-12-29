import { Mesh, MeshBasicMaterial, PlaneGeometry, type Vector2, Vector3 } from 'three';
import { artTexture } from '../assets';
import { config, scene3d } from '../config';
import type { Stage } from '../gl/Stage';
import { buildEmbers } from './embers';
import { buildScenery } from './scenery';
import { worldUniforms } from './uniforms';

const { width: W, height: H } = config.canvas;

/**
 * The background: the painted castle, mountains and lava as a 3D relief. The
 * camera drifts slowly, so everything moves with parallax; `night` fades into
 * the Dragon's Nest mood, `flash` is the dragon's fire.
 */
export class World {
  readonly uniforms = worldUniforms();
  /** Rising sparks, drawn in the main layer over the frame. */
  readonly embers = buildEmbers(this.uniforms, scene3d.embers, 20);
  private night = 0;

  constructor(private stage: Stage) {
    const { world, worldCamera: cam } = stage;
    cam.updateMatrixWorld();
    // ray through a point of the screen (0..1, y down), 1 unit deep
    const ray = (u: number, v: number) => {
      const p = new Vector3(u * 2 - 1, 1 - v * 2, 0.5).unproject(cam);
      return p.multiplyScalar(-1 / p.z);
    };
    world.add(buildScenery(this.uniforms, artTexture('scene'), artTexture('depth'), ray));
    this.addOccluder();
    world.add(cam);
  }

  /** The reels cover half of the screen: an invisible depth-only card keeps the background shader from running there. */
  private addOccluder(): void {
    const cam = this.stage.worldCamera;
    const k = (Math.tan((cam.fov * Math.PI) / 360) * 2 * 1.2) / H;
    const m = new Mesh(
      new PlaneGeometry((config.reelAreaWidth - 6) * k, (config.reelAreaHeight - 6) * k),
      new MeshBasicMaterial({ colorWrite: false }),
    );
    m.position.set((config.reelOffsetX + config.reelAreaWidth / 2 - W / 2) * k, (H / 2 - config.reelOffsetY! - config.reelAreaHeight / 2) * k, -1.2);
    m.renderOrder = -10;
    cam.add(m);
  }

  setNight(on: boolean): void { this.night = on ? 1 : 0; }

  update(dt: number, flash: number, wind: Vector2): void {
    const u = this.uniforms;
    u.uTime.value += dt / 60;
    u.uNight.value += (this.night - u.uNight.value) * Math.min(1, dt * 0.03);
    u.uFlash.value = flash;
    u.uWind.value.copy(wind);
    const t = u.uTime.value;
    const { sway } = scene3d.scenery;
    this.stage.worldCamera.position.set(Math.sin(t * 0.23) * sway[0], Math.sin(t * 0.31) * sway[1], (Math.sin(t * 0.17) - 1) * sway[2]);
    (this.embers.material as unknown as { uniforms: { uPx: { value: number } } }).uniforms.uPx.value = this.stage.canvas.width / W;
  }
}
