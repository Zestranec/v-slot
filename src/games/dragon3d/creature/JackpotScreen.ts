import { Vector3 } from 'three';
import { config } from '../config';
import type { Stage } from '../gl/Stage';
import { GoldRain } from '../ui/GoldRain';
import { JackpotTitle } from '../ui/JackpotTitle';
import type { Shot } from './Jackpot';
import { lensFlame } from './lensFlame';

const { width, height } = config.canvas;

export function frameCamera(stage: Stage, { x, y, zoom }: Pick<Shot, 'x' | 'y' | 'zoom'>): void {
  for (const cam of [stage.camera, stage.worldCamera]) {
    if (zoom === 1 && x === 0 && y === 0) {
      if (cam.view?.enabled) cam.clearViewOffset();
      continue;
    }
    const pad = (1 - 1 / zoom) / 2;
    cam.setViewOffset(width, height, width * pad + x, height * pad + y, width / zoom, height / zoom);
  }
}

/** Production assets are ready when VictoryFlight.warmUp compiles the over layer. */
export class JackpotScreen {
  private glass = lensFlame();
  private gold = new GoldRain();
  private title = new JackpotTitle();
  private origin = new Vector3();

  constructor(private stage: Stage) {
    stage.dim.add(this.glass.backdrop);
    stage.over.add(this.glass.veil, this.glass.fire, this.gold.mesh, this.gold.highlights, this.title);
  }

  draw(f: Shot, mouth: Vector3): void {
    const { fire, veil, centre, wave, uniforms } = this.glass;
    frameCamera(this.stage, f);
    this.glass.backdrop.visible = f.impact < 1;
    veil.visible = true;
    fire.visible = f.flash > 0 && f.reveal < 1;
    if (fire.visible && f.impact < 1) {
      const p = this.origin.copy(mouth).project(this.stage.camera);
      centre.set(.5 + .5 * p.x, .5 + .5 * p.y);
    }
    wave.set(f.aim, f.flash, f.impact, f.reveal);
    uniforms.uTime.value = f.ms / 1000;
    uniforms.uFade.value = f.out;
    if (f.deposit >= 0) this.gold.update(f.deposit, f.out);
    const title = this.title;
    title.visible = f.reveal > 0;
    title.alpha = (1 - f.out) * Math.min(1, f.reveal * 5);
    title.scale.setScalar(1 + .24 * (1 - f.reveal) ** 2 * Math.cos(f.reveal * 7) - .08 * f.out);
  }

  clear(): void {
    this.glass.backdrop.visible = this.glass.fire.visible = this.glass.veil.visible = this.title.visible = false;
    this.gold.mesh.visible = this.gold.highlights.visible = false;
    frameCamera(this.stage, { x: 0, y: 0, zoom: 1 });
  }
}
