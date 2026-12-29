import { Vector3 } from 'three';
import { config, scene3d } from '../config';
import { clamp01, easeInOut } from '../gl/Timeline';

const L = scene3d.dragon.life;
const smooth = (x: number) => easeInOut(clamp01(x));
const follow = (ms: number, tau: number) => -Math.expm1(-ms / tau);
const between = ([a, b]: number[]) => a + Math.random() * (b - a);

/** Short closing stroke, a moment with both lids touching, slow release. */
export function blinkAt(ms: number): number {
  const [shut, hold, open] = L.blinkMs;
  return smooth(ms / shut) * (1 - smooth((ms - shut - hold) / open));
}

/** The eyes acquire a target first. Two successive dampers give the head inertia
 * on both acceleration and braking. The fire jet keeps its own faster tracking. */
export class Attention {
  readonly eyes = new Vector3();
  readonly head = new Vector3();
  private neck = new Vector3();
  private safe = new Vector3();

  constructor(start: Vector3) {
    this.eyes.copy(start);
    this.head.copy(start);
    this.neck.copy(start);
  }

  update(ms: number, target: Vector3, fire: boolean, interest: number, eyeTarget = target, tracking = false): void {
    this.eyes.lerp(eyeTarget, follow(ms, L.eyeMs));
    if (fire) {
      this.head.lerp(target, follow(ms, L.fireAimMs));
      this.neck.copy(this.head);
    } else {
      const k = follow(ms, L.followMs / (1 + interest * 0.54));
      // The eyes can track the bottom row without the whole muzzle
      // dipping into the reels. Limit only the neck, never a fire target.
      const { top, near, downSlope } = L.gazeLimits;
      const goal = this.safe.copy(this.eyes);
      goal.y = Math.min(goal.y, tracking ? -scene3d.dragon.interaction.gazeTop : -top);
      if (tracking) goal.y = Math.max(goal.y, -config.reelOffsetY! * 2);
      goal.z = Math.max(goal.z, near + (-goal.y - top) * downSlope);
      this.neck.lerp(goal, k);
      this.head.lerp(this.neck, k);
    }
  }
}

/** All clocks use simulated milliseconds. This behaviour has no influence on the spin RNG. */
export class DragonLife {
  private breathPeriod = between(L.breathMs);
  private phase = 0;
  private blinkTime = -L.firstBlinkMs;
  private blinkAgain = false;
  private quiet = 0;
  private shiftIn = between(L.shiftMs);
  private shiftTo = 0.6;
  private startleTime = Infinity;
  private interestLeft = 0;
  private sway = 0;
  private wingBase = 0;
  private wingTip = 0;
  private weight = 1;
  private rest = 0;
  dilation = 0;
  inhale = 0;
  exhale = 0;
  lid = 0;
  otherLid = 0;
  veil = 0;
  interest = 0;
  flinch = 0;
  shift = 0;
  wing = 0;
  tip = 0;
  tilt = 0;
  lift = 0;
  lean = 0;
  squeeze = 0;

  get resting(): boolean { return this.quiet >= L.settleAfterMs; }
  get jawRelax(): number { return L.jawRelax * this.weight; }

  /** A touch near the head makes it recoil, blink and then lean in to investigate. */
  wake(touch = false): void {
    this.quiet = 0;
    this.interestLeft = L.focusMs;
    if (touch && this.startleTime >= L.reactionMs) {
      this.startleTime = this.blinkTime = 0;
      this.blinkAgain = false;
    }
  }

  private eyelids(ms: number): number {
    this.blinkTime += ms;
    const [shut, hold, open] = L.blinkMs;
    if (this.blinkTime > shut + hold + open + scene3d.dragon.expression.lidLagMs) {
      const repeat = !this.blinkAgain && Math.random() < 0.15;
      this.blinkTime = repeat ? -open : -between(L.blinkEveryMs);
      this.blinkAgain = repeat;
    }
    // A translucent inner lid crosses from the nose just ahead of the blink.
    const lag = scene3d.dragon.expression.lidLagMs;
    this.otherLid = blinkAt(this.blinkTime - lag);
    this.veil = blinkAt(this.blinkTime + lag * 2);
    return blinkAt(this.blinkTime);
  }

  update(ms: number, perched: boolean, fire: boolean, busy: boolean): void {
    if (busy) {
      this.quiet = 0;
      this.startleTime = Infinity;
    } else if (perched && !fire) this.quiet += ms;
    if (this.quiet > L.settleAfterMs + L.settleMs) this.quiet = 0;
    const doze = (this.quiet - L.settleAfterMs) / L.settleMs;
    const rest = smooth(doze * 3) * (1 - smooth((doze - 0.75) * 4));
    this.rest += (rest - this.rest) * follow(ms, L.followMs);
    this.interestLeft = Math.max(0, this.interestLeft - ms);
    this.startleTime += ms;
    const jolt = this.startleTime / L.reactionMs;
    this.weight += ((perched && !fire ? 1 : 0) - this.weight) * follow(ms, L.followMs);
    const k = this.weight;
    this.flinch = k * smooth(jolt * 4) * (1 - smooth((jolt - 0.25) / 0.75));
    const focus = smooth(this.interestLeft / (L.focusMs * 0.36));
    this.interest += ((busy || fire ? 1 : focus) - this.interest) * follow(ms, L.followMs);
    this.dilation += ((fire ? -1 : focus + this.rest * 0.65) - this.dilation) * follow(ms, L.wingLagMs);
    const narrow = Math.max(this.rest * .86, fire ? .18 : 0);
    this.lid = Math.max(this.eyelids(ms), narrow);
    this.otherLid = Math.max(this.otherLid, narrow);

    // Inhalation is shorter than exhalation. A little pause before the next breath.
    this.phase += ms / this.breathPeriod * (1 + 0.26 * this.interest - 0.28 * this.rest);
    if (this.phase >= 1) {
      this.phase -= 1;
      this.breathPeriod = between(L.breathMs);
    }
    const out = (this.phase - L.inhale) / (1 - L.inhale);
    const chest = smooth(this.phase / L.inhale) * (1 - smooth(out * 1.18));
    this.inhale = k * chest;
    this.exhale = k * smooth(out * 4) * (1 - smooth((out - 0.3) * 1.75));
    this.shiftIn -= ms;
    if (this.shiftIn <= 0) {
      this.shiftIn = between(L.shiftMs);
      this.shiftTo = -Math.sign(this.shiftTo) * between([0.48, 1]);
    }
    this.sway += (this.shiftTo - this.sway) * follow(ms, L.shiftMs[0] * 0.23);
    this.shift = k * this.sway;
    this.wingBase += (chest - this.wingBase) * follow(ms, L.wingLagMs);
    this.wingTip += (this.wingBase - this.wingTip) * follow(ms, L.wingLagMs * 1.55);
    this.wing = k * (this.wingBase - 0.35 - this.rest) + this.flinch;
    this.tip = k * (this.wingTip - this.wingBase);
    this.tilt = this.shift * (0.6 + this.interest) + this.flinch;
    this.lift = k * (L.chestLift * (chest - 0.5) - this.rest * L.chestLift * 2) + L.flinchPx * this.flinch;
    this.lean = k * L.leanPx * (this.interest + 0.4 * this.rest) - L.flinchPx * 2.5 * this.flinch;
    this.squeeze = k * (0.22 * chest + 0.4 * this.interest) + this.flinch;
  }
}
