import {
  BoxGeometry, ExtrudeGeometry, Mesh, type MeshStandardMaterialParameters, MeshStandardMaterial, Object3D, Path, Plane, Vector3, type Texture,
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

/** Symbol material with a diagonal glint: `shine` 0..1 runs it across the tile, outside of that it is off. */
class TileMaterial extends MeshStandardMaterial {
  readonly shine = { value: -1 };

  constructor(params: MeshStandardMaterialParameters) {
    super(params);
    this.onBeforeCompile = (shader) => {
      shader.uniforms.uShine = this.shine;
      shader.fragmentShader = `uniform float uShine;\n${shader.fragmentShader}`.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        #ifdef USE_MAP
          float glint = (vMapUv.x + (1.0 - vMapUv.y) * 0.5) / 1.5 - (uShine * 1.6 - 0.3);
          totalEmissiveRadiance += vec3(1.0, 0.93, 0.76) * step(0.0, uShine) * (0.5 * exp(-glint * glint * 130.0) + 0.35 * exp(-pow(glint + 0.14, 2.0) * 900.0));
        #endif`);
    };
  }
}

/** One reel cell: a 3D slab with the symbol art in relief. A winner stays in its place: it wears a gold ring and its light pulses. */
export class Tile extends Object3D {
  /** Position along the reel strip, px from the top of the window to the top of the cell. */
  stripY = 0;
  symbolId = '';
  /** Torn off its reel: Shatter moves it, place() only keeps the light. */
  loose = false;
  private mat = new TileMaterial({ roughness: 0.62, metalness: 0, envMapIntensity: 0.12, emissive: 0xffffff, toneMapped: false, clippingPlanes: WINDOW });
  private body = new Mesh(slab, this.mat);
  private ring = new Mesh(ring, glowGold);
  private bright = 1;
  private win: { age: number; cycle: number } | null = null;
  private land: { age: number; spec: LandingConfig } | null = null;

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
    this.ring.visible = true;
  }

  /** Turbo: ring only, no pulse. */
  frameOnly(): void { this.ring.visible = true; }

  stopWin(): void {
    this.win = null;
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
    let z = R * (Math.cos(a) - 1), scale = 1, flash = 0, shine = -1;
    if (this.win) {
      this.win.age += dt * FRAME_MS;
      const p = this.win.age / this.win.cycle;
      flash = 0.12 + 0.12 * Math.sin(p * Math.PI * 4);
    }
    if (this.land) {
      this.land.age += dt * FRAME_MS;
      const { spec } = this.land;
      const p = Math.min(this.land.age / spec.ms, 1);
      const bell = Math.sin(p * Math.PI);
      z += bell * 12; // over its neighbours while it is bigger
      shine = (p * spec.sweeps) % 1;
      scale += bell * (spec.scale - 1);
      flash += bell * spec.flash;
      if (p >= 1) this.land = null;
    }
    this.setWindow(!this.land);
    this.mat.shine.value = shine;
    this.position.set(this.position.x, -(TOP + config.reelAreaHeight / 2) + R * Math.sin(a), z - DEPTH);
    this.rotation.set(-a, 0, 0);
    this.scale.setScalar(scale);
    this.mat.color.setScalar(this.bright);
    this.mat.emissiveIntensity = scene3d.reels.selfLight * this.bright * (1 + flash);
  }
}
