import { Euler, InstancedMesh, MeshStandardMaterial, Object3D, TetrahedronGeometry, Vector3 } from 'three';
import { config, scene3d } from '../config';
import type { Tile } from './Tile';

const S = scene3d.shatter;
const CX = config.reelOffsetX + config.reelAreaWidth / 2;
const CY = -(config.reelOffsetY! + config.reelAreaHeight / 2);
const rnd = (k: number) => (Math.random() - 0.5) * 2 * k;

interface Piece { home: Vector3; pos: Vector3; vel: Vector3; rot: Euler; spin: Vector3; size: number; delay: number }

const piece = (x: number, y: number, z: number): Piece => ({
  home: new Vector3(x, y, z), pos: new Vector3(x, y, z), vel: new Vector3(), rot: new Euler(), spin: new Vector3(), size: 1, delay: 0,
});

/** Breaks the reel field: tiles rattle, fly at the player (`explode`) or are dragged into the hole (`implode`), with stone splinters. */
export class Shatter {
  readonly splinters: InstancedMesh;
  private tiles: { tile: Tile; p: Piece }[] = [];
  private stones: Piece[] = [];
  private mode: 'none' | 'rattle' | 'explode' | 'implode' = 'none';
  private age = 0;
  private span = 1;
  private power = 0;
  private o = new Object3D();

  constructor() {
    this.splinters = new InstancedMesh(new TetrahedronGeometry(9), new MeshStandardMaterial({ color: 0x3a2a30, roughness: 0.9, flatShading: true, emissive: 0xff4a08, emissiveIntensity: 0.05 }), S.splinters);
    this.splinters.frustumCulled = false;
    this.splinters.visible = false;
  }

  /** Something is hitting the field from behind: 0..1. */
  rattle(tiles: Tile[], power: number): void {
    if (this.mode !== 'rattle') this.take(tiles, 'rattle');
    this.power = power;
  }

  explode(tiles: Tile[]): void {
    if (this.mode !== 'rattle') this.take(tiles, 'explode');
    this.mode = 'explode';
    this.age = 0;
    for (const { p } of this.tiles) this.blast(p, 1);
    this.stones = Array.from({ length: S.splinters }, () => {
      const p = piece(CX + rnd(config.reelAreaWidth / 2), CY + rnd(config.reelAreaHeight / 2), rnd(20));
      p.size = 0.4 + Math.random() * 1.5;
      this.blast(p, 1.5);
      return p;
    });
    this.splinters.visible = true;
  }

  /** Dragged into the depth behind the field within `ms`, the middle first. */
  implode(tiles: Tile[], ms: number): void {
    this.take(tiles, 'implode');
    this.span = (ms * 60) / 1000;
    for (const { p } of this.tiles) {
      p.delay = (Math.hypot(p.pos.x - CX, p.pos.y - CY) / config.reelAreaHeight) * 0.6 + Math.random() * 0.08;
      p.spin.set(rnd(5), rnd(5), rnd(7));
    }
  }

  /** Hands the tiles back to their reels. */
  reset(): void {
    for (const { tile, p } of this.tiles) {
      tile.loose = false;
      tile.visible = true;
      tile.position.x = p.home.x; // the reel sets everything else
    }
    this.tiles = [];
    this.stones = [];
    this.mode = 'none';
    this.splinters.visible = false;
  }

  private take(tiles: Tile[], mode: 'rattle' | 'explode' | 'implode'): void {
    this.reset();
    this.mode = mode;
    this.age = 0;
    this.tiles = tiles.map((tile) => {
      tile.loose = true;
      const p = piece(tile.position.x, tile.position.y, tile.position.z);
      p.rot.copy(tile.rotation);
      return { tile, p };
    });
  }

  private blast(p: Piece, k: number): void {
    const dx = (p.pos.x - CX) / 220, dy = (p.pos.y - CY) / 220;
    const near = 1.35 - Math.min(1, Math.hypot(dx, dy)) * 0.6;
    p.vel.set(dx * S.spread * near + rnd(3), dy * S.spread * near + S.lift + rnd(3), (S.forward * near + rnd(5)) * (0.6 + Math.random() * 0.6)).multiplyScalar(k * 0.5 + 0.5);
    p.spin.set(rnd(S.spin), rnd(S.spin), rnd(S.spin * 0.7));
  }

  update(dt: number): void {
    if (this.mode === 'none') return;
    this.age += dt;
    for (const { tile, p } of this.tiles) {
      if (this.mode === 'rattle') this.shake(p);
      else if (this.mode === 'explode') this.fall(p, dt);
      else this.drag(p);
      tile.visible = p.size > 0.02 && p.pos.z < scene3d.cameraDistance - 120;
      tile.position.copy(p.pos);
      tile.rotation.copy(p.rot);
      tile.scale.setScalar(Math.max(p.size, 0.01));
    }
    if (this.mode === 'explode') this.stones.forEach((p, i) => {
      this.fall(p, dt);
      this.o.position.copy(p.pos);
      this.o.rotation.copy(p.rot);
      this.o.scale.setScalar(p.pos.z < scene3d.cameraDistance - 120 ? p.size : 0);
      this.o.updateMatrix();
      this.splinters.setMatrixAt(i, this.o.matrix);
    });
    this.splinters.instanceMatrix.needsUpdate = true;
  }

  private shake(p: Piece): void {
    const d = Math.hypot(p.home.x - CX, p.home.y - CY) / 200;
    const k = this.power;
    p.pos.copy(p.home);
    p.pos.x += rnd(3) * k;
    p.pos.y += rnd(3) * k;
    p.pos.z += Math.exp(-d * d) * S.bulge * k;
    p.rot.set(((p.home.y - CY) / 200) * -0.35 * k * Math.exp(-d * d * 0.5) + rnd(0.03) * k, ((p.home.x - CX) / 200) * 0.35 * k * Math.exp(-d * d * 0.5) + rnd(0.03) * k, rnd(0.03) * k);
  }

  private fall(p: Piece, dt: number): void {
    p.vel.y -= S.gravity * dt;
    p.pos.addScaledVector(p.vel, dt);
    p.rot.x += p.spin.x * dt;
    p.rot.y += p.spin.y * dt;
    p.rot.z += p.spin.z * dt;
  }

  private drag(p: Piece): void {
    const t = Math.min(1, Math.max(0, (this.age / this.span - p.delay) / (1 - 0.68)));
    const k = t * t * t;
    const a = k * 2.6; // the wake swirls
    const dx = p.home.x - CX, dy = p.home.y - CY;
    p.pos.set(CX + (dx * Math.cos(a) - dy * Math.sin(a)) * (1 - k), CY + (dx * Math.sin(a) + dy * Math.cos(a)) * (1 - k), p.home.z - k * scene3d.portal.depth * 0.95);
    p.rot.set(p.spin.x * k, p.spin.y * k, p.spin.z * k);
    p.size = t >= 1 ? 0 : 1 - k * 0.7;
  }
}
