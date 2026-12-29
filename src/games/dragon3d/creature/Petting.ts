import { Vector2 } from 'three';
import { scene3d } from '../config';
import type { DragonLife } from './DragonLife';

const P = scene3d.dragon.interaction.pet;
const follow = (ms: number, tau: number) => -Math.expm1(-ms / tau);

/** Measure a pressed stroke in game pixels on the scene clock. The
 * fingertip must travel away from its starting point, so small circles
 * of touch noise cannot build up into a caress. */
export class Petting {
  private start = new Vector2();
  private last = new Vector2();
  private gap = 0;
  private moving = 0;
  private excess = 0;
  private contact = false;
  private rested = false;
  private left = 0;
  private phase = 0;
  private side = 0;
  readonly nose = new Vector2();
  warmth = 0;
  pitch = 0;

  get resting(): boolean {
    return this.rested || (this.gap < P.gapMs && this.start.distanceTo(this.last) >= P.strokePx / 2);
  }
  get purring(): boolean { return this.left > 0; }

  begin(at: Vector2): void {
    this.contact = true;
    this.start.copy(at);
    this.last.copy(at);
    this.gap = this.moving = this.excess = 0;
  }

  lift(): void {
    this.contact = this.rested = false;
  }

  interrupt(): void {
    this.lift();
    this.left = 0;
  }

  reset(): void {
    this.interrupt();
    this.warmth = this.pitch = this.side = 0;
  }

  /** A pause mid-stroke is fine. After a successful stroke a resting
   * finger stays safe until it lifts, moves away or starts teasing. */
  sample(ms: number, at: Vector2): boolean {
    if (!this.contact) this.begin(at);
    this.gap += ms;
    const distance = this.last.distanceTo(at);
    if (distance >= P.deadZonePx) {
      // Share a single jitter allowance over the stroke. Giving every
      // pointer event its own allowance would favour high refresh rates.
      this.excess = Math.max(0, this.excess + distance - P.maxSpeed * this.gap / 1000);
      if (this.gap > P.gapMs || this.excess > P.deadZonePx * 1.5) {
        this.begin(at);
        return false;
      }
      // A single jump after holding still is not a continuous stroke.
      const continued = this.moving > 0;
      this.moving += this.gap;
      this.last.copy(at);
      this.gap = 0;
      if (continued && this.moving >= P.strokeMs && (this.rested || this.start.distanceTo(at) >= P.strokePx)) {
        if (!this.purring) {
          this.phase = 0;
          this.nose.copy(at);
        }
        this.rested = true;
        this.left = P.lingerMs;
        return true;
      }
    }
    return false;
  }

  update(ms: number, at: Vector2, touching: boolean, angry: boolean): void {
    this.left = Math.max(0, this.left - ms);
    if (this.purring && touching) this.nose.lerp(at, follow(ms, P.followMs));
    const tau = this.purring ? P.riseMs : angry ? P.followMs : P.easeMs;
    this.warmth += (Number(this.purring) - this.warmth) * follow(ms, tau);
    if (this.warmth < .01) this.warmth = this.pitch = 0;
    this.phase += ms * Math.PI * 2 / P.breathMs;
  }

  /** Ease the cheek up into the hand. The two breaths in the recording
   * lift the chest, then the chin, with the far eyelid trailing slightly. */
  pose(life: DragonLife, cheek: number, ms: number): void {
    const k = this.warmth;
    if (!k) { this.pitch = 0; return; }
    this.side += (cheek - this.side) * follow(ms, P.riseMs);
    const breath = Math.sin(this.phase - 1.06);
    this.pitch = k * P.pitch * (1 + .26 * Math.sin(this.phase - 1.45));
    const lid = k * (P.lid + .06 * breath);
    life.lid = Math.max(life.lid, lid - k * .055 * this.side);
    life.otherLid = Math.max(life.otherLid, lid + k * .055 * this.side);
    life.tilt += (P.roll * this.side - life.tilt) * k;
    life.lean += k * P.reachPx * (1 + .09 * breath);
    life.lift += k * (3 + 2.4 * breath);
    life.inhale += k * .42 * (.5 + .5 * breath - life.inhale);
    life.wing -= k * (.42 - .17 * breath);
    life.squeeze *= 1 - k * .74;
  }
}
