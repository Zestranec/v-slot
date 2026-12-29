import { type Bone, type Group, Vector2, Vector3 } from 'three';
import { config, scene3d } from '../config';
import { clamp01, easeInOut } from '../gl/Timeline';
import type { DragonLife } from './DragonLife';
import type { Expression } from './Expression';

const { interaction: I, life: L } = scene3d.dragon;
const cx = config.canvas.width / 2, cy = config.canvas.height / 2, d = scene3d.cameraDistance;
const impact = I.windupMs + I.strikeMs;
const ramp = (t: number, start: number, end: number) => easeInOut(clamp01((t - start) / (end - start)));

export type Gesture = 'hover' | 'down' | 'tap';

/** One stroke is a distance, not a number of DOM events. Only quick
 * changes of direction close to the face count as teasing. */
class Swipes {
  age = Infinity;
  private start = new Vector2();
  private previous = new Vector2();
  private delta = new Vector2();

  move(x: number, y: number): boolean {
    if (this.age > I.swipeMs) {
      this.age = 0;
      this.start.set(x, y);
      this.previous.set(0, 0);
      return false;
    }
    const v = this.delta.set(x, y).sub(this.start);
    if (v.lengthSq() < I.swipePx ** 2) return false;
    const turn = v.normalize().dot(this.previous) < -.5;
    this.previous.copy(v);
    this.start.set(x, y);
    this.age = 0;
    return turn;
  }
}

/** Perch-only play. All timing, including a stationary finger, runs on
 * scene time. A committed bite cannot home in on a retreating finger. */
export class Interaction {
  private cursor = new Vector2();
  private target = new Vector2();
  private lastHit = new Vector2();
  private point = new Vector3();
  private swipes = new Swipes();
  private focus = 0;
  private count = 0;
  private quiet = Infinity;
  private warning = Infinity;
  private hold = 0;
  private down = false;
  private queued = false;
  private age = Infinity;
  private fromJaw = 0;
  private stretch = 0;
  private cant = 0;
  anger = 0;
  jaw?: number;
  cue?: (name: 'snarl' | 'snap') => void;

  constructor(private head: Bone, private life: DragonLife, private face: Expression, private goal: Vector3) {}

  get biting(): boolean { return this.age < impact + I.recoverMs; }
  get active(): boolean { return this.focus > 0 || this.biting || this.queued || this.anger > .01; }

  private near(x: number, y: number): boolean {
    const p = this.point.set(0, 6, 1).applyMatrix4(this.head.matrixWorld);
    const k = d / (d - p.z);
    const dx = x - (cx + (p.x - cx) * k);
    const dy = y - (cy - (p.y + cy) * k);
    const [rx, ry] = L.headHit;
    // Keep a small patch under the finger through a flinch or a head turn.
    return (dx / (rx * k)) ** 2 + (dy / (ry * k)) ** 2 <= 1
      || (this.quiet < I.teaseMs && Math.hypot(x - this.lastHit.x, y - this.lastHit.y) < rx * .45);
  }

  notice(x: number, y: number, kind: Gesture): void {
    this.cursor.set(x, y);
    this.focus = I.focusMs;
    const press = kind !== 'hover';
    if (press) {
      this.release();
      this.down = kind === 'down';
    }
    const close = this.near(x, y);
    const touch = press && close && !this.biting && !this.queued;
    this.life.wake(touch && !this.count);
    if (touch && !this.count) this.face.reset(true);
    if (!close) this.hold = 0;
    if (touch || (!press && close && this.swipes.move(x, y))) this.tease();
  }

  release(): void {
    this.down = false;
    this.hold = 0;
    this.swipes.age = Infinity;
  }

  reset(): void {
    this.release();
    this.queued = false;
    this.focus = this.count = this.anger = this.stretch = 0;
    this.age = this.quiet = this.warning = Infinity;
    this.cant = 0;
    this.jaw = undefined;
  }

  private tease(): void {
    if (this.queued || this.age < impact + I.recoverMs + I.cooldownMs) return;
    this.quiet = this.hold = 0;
    this.lastHit.copy(this.cursor);
    if (++this.count === 2) {
      this.warning = 0;
      this.cue?.('snarl');
    }
    if (this.count === 3) {
      this.target.copy(this.cursor);
      this.queued = true;
    }
  }

  update(ms: number, available: boolean): void {
    if (!available) { this.reset(); return; }
    this.swipes.age += ms;
    this.warning += ms;
    this.quiet += ms;
    this.age += ms;
    this.focus -= ms;
    if (this.quiet > I.teaseMs) this.count = 0;
    if (this.down) {
      this.life.wake();
      this.focus = I.focusMs;
      this.hold = this.near(this.cursor.x, this.cursor.y) ? this.hold + ms : 0;
      if (this.hold >= I.holdMs) this.tease();
    }
    if (this.queued && this.warning >= I.warningMs) {
      this.age = 0;
      this.fromJaw = this.face.jaw;
      this.queued = false;
      this.count = 0;
      this.release();
      this.cue?.('snap');
    }
    const t = this.age;
    const angry = this.count >= 2 || t < impact;
    this.anger += ((angry ? 1 : 0) - this.anger) * -Math.expm1(-ms / (angry ? 105 : 230));
    if (!this.active) return;

    const lock = 1 - ramp(t, impact + 80, impact + I.recoverMs);
    const x = this.cursor.x + (this.target.x - this.cursor.x) * lock;
    const y = this.cursor.y + (this.target.y - this.cursor.y) * lock;
    this.goal.set(cx + (x - cx) * I.gazeWidth, -(y + I.gazeBias), I.gazeZ);
    this.stretch = ramp(t, I.windupMs, impact - 18) * lock;
    const load = ramp(t, 0, I.windupMs) * (1 - this.stretch) * lock;
    const tension = this.anger;
    const life = this.life;
    life.lean += I.reachPx * (this.stretch - .32 * load) - 9 * tension;
    life.lift += 9 * load - 7 * tension;
    life.wing += .6 * tension + 1.5 * load;
    life.squeeze += .36 * tension + .42 * this.stretch;
    this.cant += (Math.tanh((x - cx) / 55) - this.cant) * -Math.expm1(-ms / L.followMs);
    life.tilt = life.tilt * (1 - tension) + tension * (1 - this.stretch) * this.cant;
    // Protective blink on contact as the head recoils.
    const shield = ramp(t, impact - 58, impact + 8) * (1 - ramp(t, impact + 8, impact + 145));
    life.lid = Math.max(life.lid, shield);
    life.otherLid = Math.max(life.otherLid, shield);
    this.jaw = t < impact + 110
      ? (this.fromJaw + (1 - this.fromJaw) * ramp(t, 0, I.windupMs)) * (1 - ramp(t, impact - 84, impact))
      : undefined;
  }

  /** Move the shoulders under the aimed neck, then let arm IK pin both
   * wrists. Limit the step so a lure beyond reach really can be missed. */
  reach(body: Group): void {
    if (!this.stretch) return;
    const tip = this.head.localToWorld(this.point.fromArray(I.fang));
    const k = 1 - tip.z / d;
    tip.set(cx + (this.target.x - cx) * k - tip.x, -cy - (this.target.y - cy) * k - tip.y, 0);
    body.position.addScaledVector(tip.clampLength(0, I.stepPx), this.stretch);
  }
}
