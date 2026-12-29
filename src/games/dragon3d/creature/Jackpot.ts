import { Vector3 } from 'three';
import { config, scene3d } from '../config';
import type { Stage } from '../gl/Stage';
import { clamp01, easeInOut } from '../gl/Timeline';
import type { DragonDirector } from './DragonDirector';
import { flightPose, type Pose } from './flight';
import { JackpotScreen } from './JackpotScreen';

const J = scene3d.victory.jackpot;
const { width: W, height: H } = config.canvas;
const startJet = J.exhaleMs - scene3d.dragon.jawMs;
const approach = J.exhaleMs + J.travelMs;
const covered = approach + J.spreadMs;
const escape = covered + J.coverMs / 2;
const forward = new Vector3(W / 2, -H / 2, scene3d.cameraDistance - J.targetGap);
const ramp = (t: number, a: number, b: number) => easeInOut(clamp01((t - a) / (b - a)));

/** Separate the motion of the body from the waves arriving at the lens.
 * All the cues sample the same clock, including the first low-fps frame. */
export function jackpotFrame(ms: number, reduced = false) {
  const aim = ramp(ms, 0, J.roarMs);
  const flash = ramp(ms, J.exhaleMs, approach);
  const impact = ramp(ms, approach, covered);
  const reveal = ramp(ms, covered + J.coverMs, covered + J.coverMs + J.clearMs);
  const out = ramp(ms, J.durationMs - J.retreatMs, J.durationMs);
  const recoil = Math.max(0, ms - approach);
  const growl = ramp(ms, J.roarMs, J.roarMs + 160) * (1 - ramp(ms, J.exhaleMs, approach));
  const kick = ramp(ms, approach - 55, approach) * Math.exp(-recoil / 202);
  const strength = reduced ? 0 : J.rumblePx * growl + J.cameraKickPx * kick * (1 - reveal);
  const x = strength * (.62 * Math.sin(ms * .058) + .38 * Math.sin(ms * .121));
  const y = strength * (.63 * Math.cos(ms * .087) + .37 * Math.cos(ms * .152));
  const zoom = reduced ? 1 : 1 + .036 * growl + .08 * kick * (1 - reveal);
  return { ms, aim, flash, impact, reveal, out, x, y, zoom, deposit: ms - covered + J.coins.leadMs };
}

export type Shot = ReturnType<typeof jackpotFrame>;

/** Full charge begins at the MAX threshold, from any phase of the orbit.
 * Cut to the return flight at full occlusion, while the gold keeps falling. */
export class Jackpot {
  private age = Infinity;
  private keys: Pose[] = [];
  private screen?: JackpotScreen;
  private motion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)');

  constructor(private director: DragonDirector) {}

  warmUp(stage: Stage): void { this.screen = new JackpotScreen(stage); }
  get active(): boolean { return this.age < J.durationMs; }
  get flying(): boolean { return this.age < escape; }
  get coveringLens(): boolean { return this.age > approach && this.age < covered + J.coverMs + J.clearMs / 2; }
  get hiding(): boolean { return this.age < covered; }

  start(): void {
    this.age = 0;
    this.keys = [this.director.pose, ...J.path as Pose[]];
    this.director.stopShow();
    this.director.reactions.jackpot();
  }

  update(ms: number): void {
    if (!this.active) return;
    const prev = this.age;
    this.age += ms;
    const now = this.age;
    if (!this.active) return this.clear();
    const frame = jackpotFrame(now, !!this.motion && this.motion.matches);
    if (this.flying) {
      const pose = flightPose(this.keys, clamp01(now / approach));
      const bank = this.keys[0][6] ?? 0;
      pose[6] = bank * (1 - frame.aim) - .095 * Math.sin(Math.PI * now / approach) * (1 - frame.flash);
      this.director.steer(pose);
      this.director.trackCamera(frame.aim, prev < J.roarMs && now >= J.roarMs);
      if (prev < startJet && now >= startJet) {
        this.director.blow(() => forward, covered - J.exhaleMs, J.jetSize, J.travelMs / 1000 / scene3d.fire.reach);
      }
    } else if (prev < escape) {
      this.director.trackCamera(0);
      this.director.steer(scene3d.flights.return[0] as Pose);
    }
    this.screen?.draw(frame, this.director.mouth);
  }

  clear(): void {
    this.age = Infinity;
    this.director.trackCamera(0);
    this.screen?.clear();
  }
}
