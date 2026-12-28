import {
  BoxGeometry, ExtrudeGeometry, Mesh, MeshStandardMaterial, Object3D, Path, Plane, Vector3, type Texture,
} from 'three';
import type { LandingConfig } from '@/engine/headless';
import { config, scene3d } from '../config';
import { glowGold } from '../gl/materials';
import { rect, roundRectPath } from '../gl/shapes';
import { symbolTexture } from '../assets';

const { width: SW, height: SH } = config.symbol;
const TOP = config.reelOffsetY!;
const { tileDepth: DEPTH, drumRadius: R } = scene3d.reels;

/** The reel window: tiles scrolling past the frame are cut off here (popped-out winners are not). */
const WINDOW = [new Plane(new Vector3(0, -1, 0), -TOP), new Plane(new Vector3(0, 1, 0), TOP + config.reelAreaHeight - config.symbol.gap)];

/** Slab whose sides reuse the dark border of the symbol art, so a tile is one draw call. */
const slab = (() => {
  const g = new BoxGeometry(SW, SH, DEPTH);
  const uv = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) if (n.getZ(i) < 0.5) uv.setXY(i, 0.02, 0.5);
  g.clearGroups();
  g.translate(0, 0, DEPTH / 2);
  return g;
})();

const ring = (() => {
  const s = rect(-SW / 2 - 4, -SH / 2 - 4, SW + 8, SH + 8, 9);
  s.holes.push(roundRectPath(new Path(), -SW / 2 + 2, -SH / 2 + 2, SW - 4, SH - 4, 6));
  const g = new ExtrudeGeometry(s, { depth: 5, bevelEnabled: true, bevelThickness: 2, bevelSize: 1.6, bevelSegments: 2, curveSegments: 6 });
  g.translate(0, 0, DEPTH - 3);
  return g;
})();

let empty: Texture | undefined;
/** The dark border of the art stretched over a whole tile. */
function emptyArt(): Texture {
  if (!empty) {
    empty = symbolTexture('egg').clone();
    empty.repeat.set(0.001, 0.001);
    empty.offset.set(0.02, 0.5);
  }
  return empty;
}

const FRAME_MS = 1000 / 60;

/** One reel cell: a 3D slab with the symbol art in relief. Pops out, tilts and wears a gold ring when it wins. */
export class Tile extends Object3D {
  /** Position along the reel strip, px from the top of the window to the top of the cell. */
  stripY = 0;
  symbolId = '';
  /** Torn off its reel: Shatter moves it, place() only keeps the light. */
  loose = false;
  private mat = new MeshStandardMaterial({ roughness: 0.62, metalness: 0, envMapIntensity: 0.12, emissive: 0xffffff, toneMapped: false, clippingPlanes: WINDOW });
  private body = new Mesh(slab, this.mat);
  private ring = new Mesh(ring, glowGold);
  private bright = 1;
  private win: { age: number; cycle: number } | null = null;
  private land: { age: number; spec: LandingConfig } | null = null;
  private popGoal = 0;
  private pop = 0;

  constructor(id: string) {
    super();
    this.ring.visible = false;
    this.add(this.body, this.ring);
    this.setSymbol(id);
  }

  setSymbol(id: string): void {
    if (id === this.symbolId) return;
    this.symbolId = id;
    const map: Texture = symbolTexture(id);
    const first = !this.mat.map;
    this.mat.map = this.mat.emissiveMap = this.mat.bumpMap = map;
    this.mat.bumpScale = scene3d.reels.relief;
    if (first) this.mat.needsUpdate = true;
  }

  /** The symbol has left its cell (a hatched egg): only the dark slab stays, until the next setSymbol. */
  hollow(): void {
    this.symbolId = '';
    this.mat.map = this.mat.emissiveMap = this.mat.bumpMap = emptyArt();
  }

  /** 1 = lit, less = dimmed loser / spin blur. */
  set light(v: number) { this.bright = v; }

  setWindow(on: boolean): void {
    const planes = on ? WINDOW : null;
    if (this.mat.clippingPlanes === planes) return;
    this.mat.clippingPlanes = planes;
    this.mat.needsUpdate = true;
  }

  startWin(cycleMs: number): void {
    this.win = { age: 0, cycle: cycleMs };
    this.popGoal = 1;
    this.ring.visible = true;
  }

  /** Turbo: ring only, no motion. */
  frameOnly(): void {
    this.ring.visible = true;
    this.popGoal = 0.35;
  }

  stopWin(): void {
    this.win = null;
    this.popGoal = 0;
    this.ring.visible = false;
  }

  startLanding(spec: LandingConfig): void { this.land = { age: 0, spec }; }
  cancelLanding(): void { this.land = null; }

  /** Place the tile on the drum: `offset` = bounce of the whole reel, px. */
  place(offset: number, dt: number): void {
    if (this.loose) {
      this.setWindow(false);
      return;
    }
    const u = config.reelAreaHeight / 2 - (this.stripY + offset + SH / 2);
    const a = u / R;
    this.pop += (this.popGoal - this.pop) * Math.min(1, dt * 0.2);
    let z = R * (Math.cos(a) - 1) + this.pop * scene3d.reels.winPop;
    let turnY = 0, turnX = 0, scale = 1 + this.pop * 0.05, flash = 0;
    if (this.win) {
      this.win.age += dt * FRAME_MS;
      const p = this.win.age / this.win.cycle;
      turnY = Math.sin(p * Math.PI * 2) * 0.42 * this.pop;
      turnX = Math.sin(p * Math.PI * 4) * 0.08 * this.pop;
      scale += Math.abs(Math.sin(p * Math.PI * 2)) * 0.05;
      flash = 0.12 + 0.12 * Math.sin(p * Math.PI * 4);
    }
    if (this.land) {
      this.land.age += dt * FRAME_MS;
      const { spec } = this.land;
      const p = Math.min(this.land.age / spec.ms, 1);
      const bell = Math.sin(p * Math.PI);
      const e = 1 - (1 - p) ** 3;
      // a coin-like full turn towards the player
      turnY += e * Math.PI * 2 * spec.sweeps;
      z += bell * (SW / 2 + 12);
      scale += bell * (spec.scale - 1);
      flash += bell * spec.flash;
      if (p >= 1) this.land = null;
    }
    this.setWindow(this.pop < 0.02 && !this.land);
    this.position.set(this.position.x, -(TOP + config.reelAreaHeight / 2) + R * Math.sin(a), z - DEPTH);
    this.rotation.set(-a * (1 - this.pop) + turnX, turnY, 0);
    this.scale.setScalar(scale);
    this.mat.color.setScalar(this.bright);
    this.mat.emissiveIntensity = scene3d.reels.selfLight * this.bright * (1 + flash);
  }
}
