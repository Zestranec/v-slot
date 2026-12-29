import { type Group, Vector3 } from 'three';
import { config, scene3d } from '../config';
import { gameEvents } from '@/engine/headless';
import type { Timeline } from '../gl/Timeline';
import type { Gesture } from './Interaction';
import type { DragonVoice } from './DragonVoice';
import type { Dragon } from './Dragon';
import type { Pose } from './flight';
import { Reactions, ResultStreak } from './Reactions';
import { winLevel } from './Expression';
import { railPass, type Route } from './railPass';
import type { FireBreath } from './FireBreath';

const { reelOffsetX: RX, reelWidth: RW, cellHeight: CH, reelAreaWidth: AW, reelAreaHeight: AH } = config;
const RY = config.reelOffsetY!;
const lens = new Vector3(config.canvas.width / 2, -config.canvas.height / 2, scene3d.cameraDistance);

export const cellCenter = (reel: number, row: number, z = 0) =>
  new Vector3(RX + reel * RW + config.symbol.width / 2, -(RY + row * CH + config.symbol.height / 2), z);

const between = ([a, b]: number[]) => a + Math.random() * (b - a);

/**
 * What the dragon does and when. Listens to gameEvents only (Hard Rule 10):
 * tracks the spin, reacts to the result, then yields to VictoryFlight.
 * NestShow owns the flights into and out of the nest.
 */
export class DragonDirector {
  private idleIn = scene3d.idle.firstMs;
  private gazeIn = scene3d.dragon.life.focusMs;
  private glanced = false;
  private dozing = false;
  private ambient = false;
  private shows = 0;
  private spinning = false;
  private fast = false;
  private feature = false;
  private time = 0;
  private prize = new Vector3(RX + AW / 2, -(RY + AH / 2), 90);
  private landingLevel = 0;
  private streak = new ResultStreak();
  readonly reactions: Reactions;
  private afterTransform = false;
  private teasing = false;

  /** The fire has reached the teasing reel (it starts to burn only now). */
  onTeaseHit: (reel: number) => void = () => undefined;

  /** The dragon model, for the scene. */
  get body(): Group { return this.dragon.group; }
  get downwash() { return this.dragon.downwash; }
  get mist() { return this.dragon.mist.mesh; }

  constructor(private dragon: Dragon, private fire: FireBreath, voice?: DragonVoice) {
    this.reactions = new Reactions(dragon, voice);
    dragon.interaction.cue = name => {
      if (name === 'quiet') voice?.stop(scene3d.dragon.expression.purr.fadeOutMs);
      else void voice?.play(name, 1);
    };
    const on = gameEvents.on.bind(gameEvents);
    on('spinStart', ({ turbo, quick }) => {
      this.interruptIdle();
      this.spinning = true;
      this.streak.begin();
      this.afterTransform = false;
      this.reactions.stop();
      this.landingLevel = 0;
      this.fast = turbo || quick;
      dragon.lookAt(new Vector3(RX + AW / 2, -(RY + AH * 0.6), 160));
      this.rest();
    });
    on('reelsStopped', ({ result }) => {
      this.spinning = false;
      // A slam stop can skip anticipationEnd. No late hit on a stopped reel.
      if (this.teasing) dragon.stopBreath(true);
      this.teasing = false;
      this.rest();
      // Remember the best line but wait for the public win event. A
      // transform or a nest may still have to play before the reveal.
      const best = result.wins.reduce((a, w) => w.multiplier > a.multiplier ? w : a, result.wins[0]);
      const cells = best?.positions;
      const cell = cells?.[Math.floor((cells.length - 1) / 2)];
      if (cell && !result.feature) this.prize.copy(cellCenter(cell[0], cell[1], 90));
      else this.prize.set(RX + AW / 2, -(RY + AH / 2), 90);
      if (result.totalWin > 0 || result.feature || result.freeSpins) return;
      if (result.transform) this.afterTransform = true;
      else this.loss();
    });
    on('transform', () => {
      if (this.afterTransform) this.loss();
      this.afterTransform = false;
    });
    on('symbolLanding', ({ reel, row }) => {
      dragon.lookAt(cellCenter(reel, row, 40));
    });
    on('anticipationStart', ({ reel }) => {
      this.teasing = true;
      const x = RX + reel * RW + RW / 2;
      dragon.breathe(() => new Vector3(x, -(RY + AH * (0.42 + 0.3 * Math.sin(this.time * 2.4))), 34), config.tease!.extraMs * 1.4, 0.75, { size: 92, spread: 0.12 },
        () => this.onTeaseHit(reel));
    });
    on('anticipationEnd', () => dragon.stopBreath());
    on('win', ({ amount, totalBet, category }) => {
      const level = winLevel(category, amount / totalBet);
      const count = this.streak.settle(true);
      if (!count) return;
      this.celebrate(level, count);
      if (category && !this.fast) this.landingLevel = level;
      this.rest();
    });
    on('winTier', ({ category }) => {
      const level = winLevel(category, 0);
      dragon.expression.tier(level);
      this.landingLevel = Math.max(this.landingLevel, level);
    });
    on('featureStart', () => {
      this.feature = true;
      this.afterTransform = false;
      this.reactions.stop();
      this.landingLevel = 0;
      dragon.stopBreath();
      dragon.play('roar');
    });
    on('featureEnd', () => { this.feature = false; this.rest(); });
  }

  private loss(): void {
    const count = this.streak.settle(false);
    if (count) this.laugh(count);
  }

  laugh(count = scene3d.dragon.expression.streak.laughAt): void {
    this.interruptIdle();
    this.reactions.lose(count);
    this.gazeIn = scene3d.dragon.life.focusMs;
    this.rest();
  }

  celebrate(level: number, count = 1): void {
    this.interruptIdle();
    this.reactions.win(level, count, this.prize, this.fast);
    this.gazeIn = scene3d.dragon.life.focusMs;
  }

  /** The victory pass may be interrupted by a spin or a nest. */
  stopShow(): void {
    this.dragon.stopBreath(true);
    this.reactions.stop();
    this.landingLevel = 0;
  }

  // ── who steers: a new flight takes the dragon over from the running one ──
  private flight = 0;
  get current(): number { return this.flight; }
  get pose(): Pose { return this.dragon.at; }
  get mouth(): Vector3 { return this.dragon.mouth(); }
  trackCamera(weight: number, roar = false): void {
    this.dragon.cameraAim = weight;
    if (weight) this.dragon.lookAt(lens);
    if (roar) this.dragon.expression.roar();
  }

  /** Let the initial spit leave the mouth before a quick victory takeoff. */
  get busy(): boolean { return this.feature || this.dragon.spitting; }
  holds(ticket: number): boolean { return this.flight === ticket; }
  take(load = false): number {
    this.dragon.interaction.reset();
    this.dragon.stopBreath();
    if (load) this.dragon.play('idle', .18);
    else this.dragon.play('fly', .25);
    return ++this.flight;
  }
  steer(pose: Pose): void { this.dragon.fly(pose); }

  /** Fire on the wing. */
  blow(target: () => Vector3, ms: number, size: number, life = scene3d.fire.life): void {
    this.dragon.breathe(target, ms, 1, { size, spread: .16, life });
  }

  /** Out of sight (deep in the lair). */
  set hidden(v: boolean) { this.dragon.group.visible = !v; }

  /** A scripted flight (config.json → scene3d.flights) from where the dragon is; `return` and `rise` end on the perch. */
  async fly(name: Route, ms: number, time: Timeline, recover = false): Promise<void> {
    const { dragon } = this;
    const path = scene3d.flights[name] as Pose[];
    const home = name === 'return' || name === 'rise';
    const leaves = name === 'takeoff' || name === 'hide' || name === 'dive';
    const load = leaves && !dragon.flying;
    const keys = recover ? [dragon.at, dragon.perch]
      : [...(leaves ? [dragon.at] : []), ...path, ...(home ? [dragon.perch] : [])];
    const ticket = this.take(load);
    let switched = false;
    await time.run(ms, (p) => {
      if (!this.holds(ticket)) return;
      if (home) keys[keys.length - 1] = dragon.perch;
      const { pose, rail, fadeMs } = railPass(name, keys, ms, p, load);
      dragon.fly(pose, rail);
      if (!switched && fadeMs !== undefined) {
        dragon.play(home ? 'idle' : 'fly', fadeMs / 1000);
        switched = true;
      }
    });
    if (home && this.holds(ticket)) {
      dragon.fly(null);
      if (name === 'return' && this.landingLevel && !this.feature && !this.spinning) {
        dragon.expression.win(this.landingLevel, this.prize, true);
        this.landingLevel = 0;
      }
    }
  }

  /** Fire runs over the reels from side to side. */
  sweep(ms: number, power: number): void {
    const from = this.time;
    this.dragon.breathe(() => {
      const k = Math.min(1, ((this.time - from) * 1000) / (ms + scene3d.dragon.jawMs));
      return new Vector3(RX + AW * (0.92 - 0.84 * k), -(RY + AH * (0.3 + 0.45 * Math.sin(k * Math.PI))), 60);
    }, ms, power, { spread: 0.3 });
  }

  /** Short aimed breath that sets a cell on fire. */
  burn(reel: number, row: number, ms: number): void {
    const at = cellCenter(reel, row, 30);
    this.dragon.breathe(() => at, ms, 0.9, { size: 84, life: 0.5, spread: 0.1 });
  }

  /** Keeps an eye on something (a hatching egg). */
  watch(at: Vector3): void { this.dragon.lookAt(at); }

  /** A gesture can interrupt the occasional idle display, never a game effect. */
  private interruptIdle(): void {
    this.dozing = false;
    if (!this.ambient) return;
    this.ambient = false;
    this.dragon.interruptIdle();
  }

  release(): void { this.dragon.interaction.release(); }

  notice(x: number, y: number, kind: Gesture = 'tap'): void {
    if (this.spinning || this.feature || this.dragon.flying || this.dragon.expression.active) return;
    if (!this.ambient && (this.dragon.breathing || this.dragon.roaring)) return;
    this.interruptIdle();
    this.dragon.interaction.notice(x, y, kind);
    this.glanced = true;
    this.gazeIn = scene3d.dragon.life.focusMs;
    this.idleIn = Math.max(this.idleIn, this.gazeIn);
  }

  private rest(): void { this.idleIn = between(scene3d.idle.fireEveryMs); }

  update(dt: number): void {
    const ms = (dt * 1000) / 60;
    this.time += ms / 1000;
    const busy = this.spinning || this.feature || this.dragon.flying;
    this.reactions.update(ms);
    this.dragon.update(dt, busy);
    if (busy || this.dragon.interaction.active || this.dragon.breathing || this.dragon.roaring || this.dragon.expression.active) return;
    this.ambient = false;
    if (this.dragon.resting) {
      if (this.dozing) return;
      this.dozing = true;
      const [x, y, z] = scene3d.dragon.life.restLook;
      this.dragon.lookAt(new Vector3(x, -y, z));
      return;
    }
    if (this.dozing) {
      this.dozing = false;
      this.gazeIn = 0;
      this.idleIn = Math.max(this.idleIn, scene3d.dragon.life.focusMs);
    }
    this.gazeIn -= ms;
    if (this.gazeIn <= 0) {
      this.gazeIn = between(scene3d.idle.gazeEveryMs);
      if (!this.glanced) this.dragon.meetEyes();
      else {
        const { lookX, lookY, lookZ } = scene3d.idle;
        this.dragon.lookAt(new Vector3(between(lookX), -between(lookY), between(lookZ)));
      }
      this.glanced = !this.glanced;
    }
    this.idleIn -= ms;
    if (this.idleIn > 0) return;
    this.rest();
    this.ambient = true;
    // show off: a full roar, or a long flame across the sky
    if (this.shows++ && Math.random() < scene3d.idle.roarChance) {
      this.dragon.play('roar');
      return;
    }
    const t0 = this.time;
    const s = scene3d.idle.target;
    this.dragon.breathe(() => new Vector3(s.x, -(s.y + Math.sin((this.time - t0) * 2.2) * 26), s.z), scene3d.idle.fireMs, 1);
  }
}
