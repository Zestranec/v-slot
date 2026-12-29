import { MathUtils } from 'three';
import { scene3d } from '../config';
import type { Pose } from './flight';

const F = scene3d.dragon.flight;
const TAU = Math.PI * 2;
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Map one muscle cycle to the authored beat. The source reaches the bottom
 * around .25. Spend longer on the loaded stroke, then recover without a stop.
 * The value and slope join continuously across a loop, including skipped frames. */
export function strokeTime(cycles: number): number {
  const a = TAU * cycles;
  return cycles - .073 * (1 - Math.cos(a)) * (.76 + .31 * Math.sin(a));
}

class Spring {
  speed = 0;
  constructor(public value = 0) {}

  follow(target: number, dt: number, frequency: number, damping: number): void {
    this.speed += (frequency * frequency * (target - this.value) - 2 * damping * frequency * this.speed) * dt;
    this.value += this.speed * dt;
  }
}

/** Input poses remain owned by the game. Follow changes of course in body
 * lengths per second, keeping the animation independent of on-screen scale. */
export class FlightDynamics {
  private last: Pose | null = null;
  private lift = new Spring(-1);
  private bank = new Spring();
  private tilt = new Spring();
  private drift = new Spring();
  private effort = 0;
  private cycles = 0;
  private clock = 0;
  private turn = 0;
  private nod = 0;
  private climb = 0;
  glide = 0;
  readonly tail = Array.from({ length: 7 }, () => ({ lateral: new Spring(), vertical: new Spring() }));

  get angle(): number { return TAU * this.cycles; }
  get roll(): number { return this.bank.value; }
  get pitch(): number { return this.tilt.value; }
  get side(): number { return this.drift.value; }
  get height(): number { return this.lift.value; }
  get steering(): number { return this.turn; }

  /** Return the amount of the GLB beat to play, independent of clip blending. */
  advance(pose: Pose | null, seconds: number): number {
    if (seconds <= 0) return 0;
    let yawRate = 0, pitchRate = 0, lateral = 0, climb = 0, speed = 0;
    if (pose && this.last) {
      const [x, y, z, scale, yaw, pitch] = pose;
      const [x0, y0, z0, , prevYaw, prevPitch] = this.last;
      const dx = x - x0, dz = z - z0, dy = y0 - y;
      const turn = wrap(yaw - prevYaw);
      const distance = Math.hypot(dx, dy, dz);
      // The cut between the victory orbit and the return is off camera.
      // It should not be interpreted as a sudden bank or a violent dive.
      if (distance < 540 && Math.abs(turn) < 1.3 && Math.abs(pitch - prevPitch) < 1) {
        const unit = 1 / (seconds * 65 * Math.max(1, scale));
        speed = distance * unit;
        climb = Math.tanh(dy * unit * .76);
        lateral = Math.tanh((dx * Math.cos(yaw) - dz * Math.sin(yaw)) * unit * .85);
        yawRate = Math.tanh(turn / (seconds * 2.45));
        pitchRate = Math.tanh((pitch - prevPitch) / (seconds * 2.1));
      }
    }
    this.last = pose;
    const banked = Math.min(1, Math.abs(pose?.[6] ?? 0) * 2);
    const coast = MathUtils.smoothstep(speed, 1.05, 2.9) * (1 - Math.max(0, climb)) * (1 - .7 * Math.abs(yawRate));
    const start = strokeTime(this.cycles);
    // Keep the spring integration stable at 10 fps and across tab switches.
    const steps = Math.ceil(seconds * 120);
    const dt = seconds / steps;
    for (let i = 0; i < steps; i++) {
      const soft = 1 - Math.exp(-dt * 8);
      this.turn += (yawRate - this.turn) * soft;
      this.nod += (pitchRate - this.nod) * soft;
      this.climb += (climb - this.climb) * soft;
      this.glide += (F.glide * coast - this.glide) * (1 - Math.exp(-dt * 4.4));
      this.effort += (Math.max(0, this.climb, Math.abs(this.turn) * .63) - this.effort) * soft;
      this.clock += dt;
      const cadence = 1 + F.climbGain * this.effort - .24 * this.glide + .032 * Math.sin(this.clock * 2.15);
      this.cycles += dt * cadence * 1000 / F.beatMs;
      this.integrate(dt, lateral, banked);
    }
    return strokeTime(this.cycles) - start;
  }

  private integrate(dt: number, lateral: number, banked: number): void {
    const a = this.angle, power = 1 - this.glide;
    // The sternum loads first. The hips are still rising when the wings
    // reverse, while the head counter-rotates to steady the line of sight.
    this.lift.follow(-Math.cos(a - .12) * power - .28 * this.climb, dt, 10.8, .83);
    this.bank.follow(-F.bank * this.turn * (1 - .74 * banked) + .038 * Math.sin(a * .5), dt, 11, .77);
    this.tilt.follow(-.08 * Math.sin(a) * power - .102 * this.climb - .105 * this.nod, dt, 12, .78);
    this.drift.follow(-1.6 * lateral - .94 * this.turn, dt, 10, .82);

    // Each joint receives the previous one's response, so a change of heading
    // travels along the chain instead of pivoting the entire tail at the hip.
    let x = F.tailTurn * this.turn + F.tailSway * Math.sin(this.clock * 2.14) - .17 * lateral;
    let y = -.48 * this.nod - .24 * this.climb - .23 * this.lift.value;
    for (const segment of this.tail) {
      const frequency = 1800 / F.tailLagMs;
      segment.lateral.follow(x, dt, frequency, .86);
      segment.vertical.follow(y, dt, frequency, .86);
      x = segment.lateral.value;
      y = segment.vertical.value;
    }
  }
}
