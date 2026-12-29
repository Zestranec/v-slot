import { Vector2, Vector3 } from 'three';
import { WIN_TIERS } from '@/engine/headless';
import { scene3d } from '../config';
import { clamp01, easeInOut } from '../gl/Timeline';
import type { DragonLife } from './DragonLife';

const D = scene3d.dragon, E = D.expression;
const rise = (age: number, a: number, b: number) => easeInOut(clamp01((age - a) / (b - a)));
const beat = (age: number, a: number, b: number, c: number, d = b) =>
  rise(age, a, b) * (1 - rise(age, d, c));
const follow = (ms: number, tau: number) => -Math.expm1(-ms / tau);

export function winLevel(category: string | null, multiple: number): number {
  const tier = WIN_TIERS.findIndex(name => name === category);
  return tier >= 0 ? 3 + tier : multiple >= E.noticeAt ? 2 : 1;
}

/** Short ballistic refixations with long still intervals. Use a private
 * sequence so neither the game nor the existing idle gestures change. */
class Fixation {
  private phase = 0;
  private left = 0;
  private from = new Vector2();
  private to = new Vector2();
  private duration = 0;
  readonly offset = new Vector2();

  update(ms: number): void {
    this.left -= ms;
    if (this.left <= 0) {
      this.phase += 2.39996;
      const [min, max] = E.fixationMs;
      this.duration = min + (max - min) * (.5 + .5 * Math.sin(this.phase * 1.37));
      this.left += this.duration;
      this.from.copy(this.to);
      const size = E.saccade * (.71 + .29 * Math.sin(this.phase * .64));
      this.to.set(Math.cos(this.phase) * size, Math.sin(this.phase) * size * .63);
    }
    const p = clamp01((this.duration - this.left) / E.refocusMs);
    this.offset.lerpVectors(this.from, this.to, p * p * p * (10 + p * (6 * p - 15)));
  }
}

/** Muscle envelopes in game time. A win owns one gesture. A counter
 * threshold adds a short accent without restarting that gesture. */
export class Expression {
  private age = Infinity;
  private accentAge = Infinity;
  private touchAge = Infinity;
  private duration = 1;
  private accent = 0;
  private level = 0;
  private quiet = false;
  private focus = new Vector3();
  private gaze = new Vector3();
  private jawSpeed = 0;
  private fixation = new Fixation();
  private clock = 0;
  private displayWeight = 0;
  private laughRate = 1;
  private side = 1;
  private laughing = false;
  private lossStage = 2;
  private roarAge = Infinity;
  bellow = 0;
  heave = 0;
  private jawGoal = 0;
  jaw = 0;
  pitch = 0;
  tilt = 0;
  brow = 0;
  squint = 0;
  lip = 0;
  sneer = 0;
  mist = 0;
  pupil = 0;
  left = 0;
  right = 0;
  veil = 0;
  get offset(): Vector2 { return this.fixation.offset; }
  get active(): boolean { return this.age < this.duration || this.accentAge < E.tierMs || this.roarAge < E.roar.durationMs; }

  win(level: number, focus: Vector3, quiet = false): void {
    this.laughing = false;
    this.level = level;
    this.duration = E.holdMs[level - 1];
    this.age = 0;
    this.accentAge = this.touchAge = Infinity;
    this.quiet = quiet;
    this.focus.copy(focus);
  }

  /** 0 = smirk, 1 = two short chuckles, 2 = laugh, 3 = rolling cackle. */
  laugh(rate: number, stage = 2): void {
    this.reset();
    this.laughing = true;
    this.quiet = false;
    this.laughRate = rate;
    this.side *= -1;
    this.lossStage = stage;
    this.duration = [E.streak.smirkMs, E.streak.snortMs, E.laugh.durationMs, E.cackle.durationMs][stage] / rate;
    this.age = 0;
    this.focus.fromArray(D.life.eyeContact);
    this.focus.y *= -1;
  }

  /** Layer onto the rail push and fly clip without moving the planted paws. */
  roar(): void { this.roarAge = 0; }

  tier(level: number): void {
    this.accentAge = 0;
    this.accent = level / E.jaw.length;
  }

  reset(touch = false): void {
    this.age = this.accentAge = this.roarAge = Infinity;
    this.bellow = 0;
    this.touchAge = touch ? 0 : Infinity;
    this.laughing = false;
    this.level = 0;
  }

  /** Aimed fire always uses the live target, even on a win or a skip. */
  target(normal: Vector3, perched: boolean): Vector3 {
    if (!perched || this.age >= this.duration) return normal;
    const t = this.age / this.duration;
    const hold = 1 - rise(t, .62, 1);
    // Inspect the symbols, lift the gaze, then yield to the idle director.
    const glance = rise(this.age, E.glanceMs * .72, E.glanceMs * 1.19);
    const [x, y, z] = D.life.eyeContact;
    this.gaze.set(x, -y, z).lerp(this.focus, 1 - glance);
    return this.gaze.lerp(normal, 1 - hold);
  }

  update(ms: number, life: DragonLife, perched: boolean, flame: number, blowing: boolean, roar: boolean, anger = 0): void {
    this.clock += ms / 1000;
    this.age += ms;
    this.touchAge += ms;
    this.accentAge += ms;
    this.roarAge += ms;
    const roarTime = this.roarAge / E.roar.durationMs;
    this.bellow = roarTime < 1 ? beat(roarTime, 0, .21, 1, .72) * (.96 + .04 * Math.sin(roarTime * 35)) : 0;
    this.fixation.update(ms);
    const t = this.age / this.duration;
    const tap = this.touchAge / E.sniffMs;
    // The exhalations follow the recording. The hinge leads the
    // audible peak, while the neck and shoulders rebound just after it.
    const laugh = this.laughing && t < 1;
    const c = E.laugh;
    let ha = 0, bounce = 0;
    const smirk = laugh && this.lossStage === 0;
    const wild = laugh && this.lossStage === 3;
    if (laugh && !smirk) {
      const now = this.age * this.laughRate;
      const beats = wild ? E.cackle.beats : c.beats;
      const count = this.lossStage === 1 ? 2 : beats.length;
      for (let i = 0; i < count; i++) {
        const [a, b, d, amplitude] = beats[i];
        ha += amplitude * beat(now, a, b, d, b + (d - b) * .32);
        bounce += amplitude * beat(now, b, d, d + (d - a) * .52);
      }
    }
    if (laugh && this.lossStage === 1) { ha *= .58; bounce *= .52; }
    const grin = laugh ? beat(t, 0, .13, 1, .71) : 0;
    const accent = beat(this.accentAge / E.tierMs, 0, .14, 1, .32) * this.accent;
    const level = this.level;
    const strong = level >= 3;
    const sniff = beat(tap, .06, .25, .6) + .65 * beat(tap, .44, .64, 1);
    const small = level === 1 || this.quiet;
    const scale = this.quiet ? .56 : 1;
    const start = beat(t, 0, .082, .32, .15) * scale;
    const hold = beat(t, .12, .31, .87, .55) * scale;
    const snarl = strong ? hold : 0;
    const release = beat(t, .48, .71, 1) * scale;
    const double = level >= 5 ? beat(t, .51, .65, .88, .7) : 0;
    const control = perched && !blowing && !roar ? 1 : 0;
    const response = follow(ms, this.active ? E.jawOpenMs : E.resetMs);
    // A small nod and softened eyes, a curious head cant, or a full
    // display with a second short jaw movement at the two highest tiers.
    this.heave += (control * (wild ? 1.48 : 1) * (ha - .68 * bounce) - this.heave) * response;
    const nod = laugh ? 0 : small ? -.65 * hold + .34 * release : strong ? .88 * hold - .35 * release : .36 * hold;
    const toss = smirk ? -.34 * grin : (wild ? 1.32 : 1) * (.89 * ha - .46 * bounce + .21 * grin);
    this.pitch += (control * (E.pitch * (nod + .28 * start - .3 * sniff) + c.throw * toss) - this.pitch) * response;
    const cant = laugh ? 0 : small ? -.052 : strong ? .071 : -.14;
    const rock = wild ? Math.cos(13 * t) : smirk ? 1.28 : 1;
    this.tilt += (control * (cant * hold + .058 * sniff + this.side * c.tilt * (grin * rock - .55 * ha)) - this.tilt) * response;
    const tense = clamp01(snarl + .7 * accent + .58 * flame + this.bellow + anger);
    this.brow += ((start + (smirk ? .49 * grin : 0) - .6 * ha + .55 * sniff + (level === 2 ? .56 * hold : 0) - .81 * tense) - this.brow) * response;
    const narrow = .57 * anger + .43 * grin + .55 * ha + (small ? .56 * hold : .29 * snarl) + .33 * release + .16 * accent;
    this.squint += (clamp01(narrow) - this.squint) * response;
    this.lip += (clamp01(.86 * grin + .56 * hold + .52 * tense + .4 * start + .24 * sniff) - this.lip) * response;
    this.sneer += ((laugh ? this.side * grin : (small ? -.65 : .48) * hold + .42 * anger) - this.sneer) * response;
    this.veil = Math.max(life.veil, .34 * flame, .54 * beat(t, .59, .66, .76));
    this.mist = control * Math.max(anger, .87 * bounce, .96 * release, .42 * beat(tap, .7, .86, 1.32));
    const flare = Math.max(this.bellow, ha, start, .81 * tense, .45 * hold, sniff, life.flinch, .74 * life.inhale, roar ? .8 : 0);
    const flaring = follow(ms, E.flareMs);
    this.left += (flare * (.96 + .04 * Math.sin(this.clock * 4)) - this.left) * flaring;
    this.right += (flare - this.right) * follow(ms, E.flareMs * 1.19);
    const pupil = Math.max(-1, Math.min(1, .66 * life.dilation + .9 * start + .4 * hold + .27 * sniff
      - 1.25 * anger - .97 * flame - .74 * accent - .39 * release + .06 * Math.sin(2.1 * this.clock)));
    this.pupil += (pupil - this.pupil) * follow(ms, pupil < this.pupil ? E.irisCloseMs : E.irisOpenMs);

    const jawBeat = small ? beat(t, .1, .26, .62) : strong ? beat(t, .07, .27, .7, .38) : beat(t, .05, .2, .61, .34);
    const reward = laugh ? (smirk ? .17 : .075) * grin + .9 * ha : scale * (E.jaw[level - 1] ?? 0) * (jawBeat + .56 * double);
    this.displayWeight += (control - this.displayWeight) * follow(ms, E.resetMs);
    this.jawGoal = Math.max(anger * (.35 + .045 * Math.sin(this.clock * 33)), reward * this.displayWeight, .22 * accent, .105 * sniff, this.bellow);
  }

  /** Analytic critically damped hinge. Closing takes longer than opening.
   * The authored roar and the flame take priority over the cheek display. */
  hinge(ms: number, base: number, scripted: boolean, bite?: number): number {
    if (bite !== undefined && !scripted) {
      this.jawSpeed = 0;
      return this.jaw = bite;
    }
    const goal = scripted ? base : Math.max(base, this.jawGoal);
    const closeMs = this.laughing && this.active ? E.laugh.closeMs : E.jawCloseMs;
    const frequency = 1 / (goal > this.jaw ? E.jawOpenMs : closeMs);
    const error = this.jaw - goal;
    const step = (this.jawSpeed + frequency * error) * ms;
    const decay = Math.exp(-frequency * ms);
    this.jaw = clamp01(goal + (error + step) * decay);
    this.jawSpeed = (this.jawSpeed - frequency * step) * decay;
    return this.jaw;
  }
}
