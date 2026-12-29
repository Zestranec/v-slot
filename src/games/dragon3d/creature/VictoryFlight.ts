import type { Scene } from 'three';
import { Vector3 } from 'three';
import { gameEvents } from '@/engine/headless';
import { config, scene3d } from '../config';
import { Timeline, clamp01, easeInOut } from '../gl/Timeline';
import type { Stage } from '../gl/Stage';
import type { DragonDirector } from './DragonDirector';
import type { FireBreath } from './FireBreath';
import { flightPose, orbitPose, type Pose } from './flight';
import { Jackpot } from './Jackpot';
import { Inferno } from './Inferno';

const V = scene3d.victory, I = V.inferno;
const path = [...I.path as Pose[], orbitPose(V, I.joinTurn)];
const { reelOffsetX: x, reelAreaWidth: width, reelAreaHeight: height } = config;
const bottom = config.reelOffsetY! + height;
/** Fire of the main layer / of the win show (behind its words). */
const FIRE_ORDER = { main: 60, show: 17 };

/**
 * A BIG+ win starts a roaring takeoff and a single pass over the board.
 * Join the original victory orbit for the rest of the counter. Subsequent
 * tiers get an aerial breath without restarting the board effect.
 */
export class VictoryFlight {
  private state: 'home' | 'takeoff' | 'pass' | 'charge' | 'circle' | 'return' = 'home';
  private ticket = -1;
  private turn = 0;
  private pending = false;
  private passAge = 0;
  private inferno = new Inferno();
  /** 1 = above the screen, 0 = on the circle. */
  private high = 1;
  private fireDue = false;
  readonly jackpot: Jackpot;
  private closing = false;
  private chargeDue = false;
  private untieredMax = false;
  private time = new Timeline();
  private ahead = new Vector3();

  constructor(private director: DragonDirector, private fire: FireBreath, private stage: Stage) {
    this.jackpot = new Jackpot(director);
    stage.over.add(this.inferno.mesh);
    gameEvents.on('win', ({ category }) => {
      // Holding SPIN can change turbo after spinStart. A regular counter
      // announces BIG before takeoff ends, while fast banners emit no tiers.
      this.untieredMax = category === 'max';
      if (category) this.queue();
    });
    gameEvents.on('winTier', ({ category }) => {
      this.untieredMax = false;
      if (category === 'max') return this.queue(true);
      if (this.state === 'home') this.queue(); // standalone win counter preview
      else if (this.state === 'circle' || this.state === 'pass') this.fireDue = true;
    });
    gameEvents.on('spinStart', () => this.cancel());
    gameEvents.on('featureStart', () => this.cancel());
  }

  /** Also used by the dev preview. Static turbo banners have no onStage flag. */
  queue(max = false): void {
    if (this.jackpot.active || this.closing) return;
    if (max) this.chargeDue = true;
    if (this.state === 'home' || this.state === 'return') this.pending = true;
  }

  get active(): boolean { return this.pending || this.jackpot.active || this.state !== 'home' || this.inferno.mesh.visible; }

  cancel(): void {
    this.untieredMax = this.pending = this.fireDue = this.chargeDue = this.closing = false;
    if (this.jackpot.active) {
      this.fire.clear();
      this.director.reactions.stop();
      this.jackpot.clear();
    }
    this.inferno.stop();
    if (this.state === 'home' || !this.director.holds(this.ticket)) return;
    this.director.stopShow();
    this.home(true);
  }

  /** Compiles the dragon for the lights of the top layer, so that the first show does not hitch. */
  warmUp(): void {
    this.jackpot.warmUp(this.stage);
    this.stage.renderer.compile(this.stage.dim, this.stage.camera);
    this.layer(this.stage.over);
    this.stage.renderer.compile(this.stage.over, this.stage.camera);
    this.layer(this.stage.main);
  }

  /** `on`: the words are on the screen. */
  update(dt: number, on: boolean): void {
    const ms = (dt * 1000) / 60;
    this.time.update(dt);
    if (this.state !== 'home' && !this.director.holds(this.ticket)) this.land(); // the nest took the dragon over
    if (this.closing && !on && !this.jackpot.active) this.closing = false;
    if (!this.closing && (this.pending || on) && (this.state === 'home' || this.state === 'return')) this.takeOff();
    if (this.chargeDue && (this.state === 'pass' || this.state === 'circle')) {
      this.chargeDue = this.fireDue = false;
      this.closing = true;
      this.inferno.stop();
      this.state = 'charge';
      this.jackpot.start();
    }
    this.jackpot.update(ms);
    if (this.state === 'charge' && !this.jackpot.flying) {
      this.fire.clear();
      this.home();
    } else if (this.state === 'pass') this.pass(ms);
    else if (this.state === 'circle') this.circle(ms, on);
    this.inferno.update(ms, this.fire);
  }

  private takeOff(): void {
    if (this.director.busy) return;
    this.state = 'takeoff';
    const torch = this.pending && !this.chargeDue;
    this.pending = false;
    if (torch) this.director.reactions.roar();
    const climb = this.director.fly('takeoff', V.takeoffMs, this.time);
    const ticket = this.ticket = this.director.current;
    void climb.then(() => {
      if (this.state !== 'takeoff' || !this.director.holds(ticket)) return;
      this.layer(this.stage.over);
      if (this.untieredMax) this.chargeDue = true;
      this.untieredMax = false;
      this.turn = torch ? I.joinTurn : V.from;
      this.high = torch ? 0 : 1;
      this.state = torch && !this.chargeDue ? 'pass' : 'circle';
      if (this.state === 'pass') {
        this.passAge = 0;
        this.inferno.start();
        this.director.blow(() => this.ahead, I.sweepMs, I.width, I.life);
      }
    });
  }

  /** Enter from above, drive the flame along the lower rail and bank
   * into the far side of the old orbit. Lead the neck's aim damper. */
  private pass(ms: number): void {
    this.passAge += ms;
    const t = clamp01(this.passAge / I.passMs);
    const pose = flightPose(path, t);
    pose[6] = -.21 * Math.sin(t * Math.PI) + V.bank * easeInOut(clamp01((t - .71) / .29));
    this.director.steer(pose);
    const d = scene3d.dragon;
    const u = clamp01((this.passAge - d.jawMs + d.life.fireAimMs) / I.sweepMs);
    this.ahead.set(x + width * u, -bottom + .06 * height * Math.sin(Math.PI * u), I.targetZ);
    if (t >= 1) this.state = 'circle';
  }

  private circle(ms: number, on: boolean): void {
    this.turn += ms / V.turnMs;
    this.high = clamp01(this.high + (on ? -ms / V.enterMs : ms / V.leaveMs));
    const at = (turn: number) => orbitPose(V, turn, easeInOut(this.high));
    const pose = at(this.turn);
    this.director.steer(pose);
    const [x, y, z] = at(this.turn + 0.12);
    this.ahead.set(x + (x - pose[0]) * 2, -y - (y - pose[1]) * 2 + 60, z + (z - pose[2]) * 2);
    if (this.fireDue && this.high < 0.3) {
      this.fireDue = false;
      this.director.blow(() => this.ahead, V.fireMs, V.fireSize);
    }
    if (on || this.high < 1) return;
    this.home();
  }

  private home(recover = false): void {
    this.layer(this.stage.main);
    this.state = 'return';
    const flight = this.director.fly('return', recover ? I.recoverMs : V.returnMs, this.time, recover);
    const ticket = this.ticket = this.director.current;
    void flight.then(() => {
      if (this.state === 'return' && this.ticket === ticket) this.state = 'home';
    });
  }

  private land(): void {
    this.state = 'home';
    this.jackpot.clear();
    this.chargeDue = this.closing = this.fireDue = this.pending = false;
    this.inferno.stop();
    this.layer(this.stage.main);
  }

  private layer(scene: Scene): void {
    scene.add(this.director.body, this.fire.mesh);
    this.fire.order = scene === this.stage.main ? FIRE_ORDER.main : FIRE_ORDER.show;
  }
}
