import { type AnimationAction, type Bone, Euler, type Group, Quaternion, Vector3 } from 'three';
import { scene3d } from '../config';
import type { Contact } from './railPass';
import type { Pose } from './flight';
import { FlightDynamics } from './FlightDynamics';

const F = scene3d.dragon.flight;
const BEATS = 4; // cycles in the exported fly clip
const zero = new Quaternion();
const base = new Quaternion().setFromEuler(new Euler(-1.255, 0, 0)); // tail parallel to the spine

/** Pose the same bones as the flight clip. Restore them before the next
 * mixer tick, including constant tracks which three.js only writes once. */
export class FlightRig {
  private motion = new FlightDynamics();
  private saved;
  private spread;
  private wings;
  private legs;
  private tail;
  private root: Bone;
  private hips: Bone;
  private neck: Bone;
  private sampleY;
  private centre: number;
  private beatSeconds: number;
  private changed = false;
  private hand = new Vector3();
  private body = new Quaternion();
  private frame = new Quaternion();
  private bend = new Quaternion();
  private angles = new Euler();

  constructor(find: (prefix: string) => Bone, private action: AnimationAction) {
    const clip = action.getClip();
    this.beatSeconds = clip.duration / BEATS;
    this.root = find('root_');
    this.hips = find('rootupper');
    this.neck = find('neck1');
    const lift = clip.tracks.find(track => track.name === this.root.name + '.position')!;
    this.sampleY = lift.InterpolantFactoryMethodLinear();
    this.centre = (this.sampleY.evaluate(0)[1] + this.sampleY.evaluate(this.beatSeconds / 2)[1]) / 2;

    this.tail = Array.from({ length: 7 }, (_, i) => find('tail00' + (i + 1)));
    this.legs = ['L', 'R'].map(tag => ({
      upper: find('arm1' + tag), elbow: find('arm2' + tag), paw: find('arm3' + tag),
      thigh: find('leg1' + tag), footChain: find('FKleg' + tag), foot: find('foot' + tag),
    }));
    this.wings = ['L', 'R'].map((tag, i) => ({
      sign: i === 0 ? 1 : -1,
      shoulder: find('flyshoulder' + tag),
      fan: find('flyCONwing001' + tag),
      wrist: find('flyarm3' + tag),
      anchor: find('flyIKhand' + tag),
      rays: [2, 5, 8].map(n => ({
        joint: find('flywing00' + n + tag),
        tip: find('flywing00' + (n + 1) + tag),
      })),
    }));

    // Both the visible arm and its parallel IK chain must glide together or
    // the finger fan detaches from the wrist. Sample the full linked pose once.
    const bones = new Set([this.root, this.hips, this.neck, ...this.tail]);
    for (const leg of this.legs) for (const b of Object.values(leg)) bones.add(b);
    this.spread = clip.tracks.filter(t => t.name.startsWith('fly') && !t.name.endsWith('.scale')).map(track => {
      const [name, property] = track.name.split('.');
      const bone = find(name);
      bones.add(bone);
      const data = track.InterpolantFactoryMethodLinear().evaluate(this.beatSeconds * .117);
      if (property === 'position') {
        const point = new Vector3().fromArray(data);
        return (weight: number) => bone.position.lerp(point, weight);
      }
      const rotation = new Quaternion().fromArray(data).normalize();
      return (weight: number) => bone.quaternion.slerp(rotation, weight);
    });
    this.saved = Array.from(bones, bone => ({ bone, p: bone.position.clone(), q: bone.quaternion.clone() }));
  }

  get weight(): number { return this.action.isRunning() ? this.action.getEffectiveWeight() : 0; }

  start(): void { this.motion = new FlightDynamics(); }

  before(pose: Pose | null, seconds: number): void {
    if (this.changed) {
      for (const { bone, p, q } of this.saved) {
        bone.position.copy(p);
        bone.quaternion.copy(q);
      }
      this.changed = false;
    }
    if (!this.action.isRunning() || seconds <= 0) return;
    this.action.timeScale = this.motion.advance(pose, seconds) * this.beatSeconds / seconds;
  }

  after(group: Group, rail: Contact | null): void {
    const weight = this.weight;
    if (weight <= 0 && !rail) return;
    this.changed = true;
    for (const { bone, p, q } of this.saved) {
      p.copy(bone.position);
      q.copy(bone.quaternion);
    }
    group.getWorldQuaternion(this.body);
    if (rail) this.atRail(rail);
    if (weight <= 0) return;
    const m = this.motion;
    const glide = m.glide * weight;
    if (glide > .0001) {
      for (const spread of this.spread) spread(glide);
    }
    if (rail || glide > .0001) {
      // The wrist follows a curved arc, whereas the separate IK target
      // interpolates along a chord. Close the gap at intermediate weights.
      for (const { wrist, anchor } of this.wings) {
        wrist.getWorldPosition(this.hand);
        anchor.position.lerp(anchor.parent!.worldToLocal(this.hand), rail ? 1 : Math.min(glide * 10, 1));
      }
    }
    this.stroke(weight);
    this.trail(weight);
    // Fold forepaws to the chest and trail the feet as speed builds.
    // The leg and its separate foot control rotate around the same hip.
    const tuck = weight * (.72 + .52 * m.glide) * (1 - (rail?.reach ?? 0));
    for (const leg of this.legs) {
      this.turn(leg.upper, .42 * tuck, 0, 0);
      this.turn(leg.elbow, -.55 * tuck, 0, 0);
      this.turn(leg.paw, (.51 + .085 * m.height) * tuck, 0, 0);
      const sweep = (.72 + .09 * m.height) * tuck;
      this.turn(leg.thigh, sweep, 0, 0);
      this.turn(leg.footChain, sweep, 0, 0);
    }

    // Replace only the authored vertical bob, leaving the blending idle
    // track and the director's exact impact and landing positions intact.
    this.root.position.y += (this.centre + F.heave * m.height - this.sampleY.evaluate(this.action.time)[1]) * weight;
    this.root.position.x += m.side * weight;
    this.turn(this.hips, m.pitch * weight, -.082 * m.steering * weight, m.roll * weight);
    // Keep the eye line quieter than the shoulders through the stroke.
    const steady = .13 * Math.tanh((this.neck.rotation.x + .26) * 6) + .068 * m.height;
    this.turn(this.neck, (steady * weight - .8 * m.pitch) * weight, .135 * m.steering * weight, -.64 * m.roll * weight);
  }

  /** Set the wings high to brake or load, then drive down. The pelvis
   * trails the chest and the feet open out before the hands find the lip. */
  private atRail({ landing, reach, sink, power, brake, stroke, paws }: Contact): void {
    const { flare, drive } = scene3d.dragon.rail;
    const flap = (flare * brake - drive * stroke) * power;
    for (const { shoulder, fan, sign } of this.wings) {
      this.turn(shoulder, -.24 * brake, -.12 * sign * reach, sign * flap);
      this.turn(fan, .12 * stroke, sign * .1 * reach, -.19 * sign * flap);
    }
    for (const [i, { thigh, footChain, foot }] of this.legs.entries()) {
      const open = power * (reach - .48 * sink);
      const side = i ? -1 : 1;
      const swing = (landing ? -.58 : -.32) * open + .14 * stroke;
      for (const bone of [thigh, footChain]) this.turn(bone, swing, 0, side * .17 * open);
      this.turn(foot, -.32 * open + .12 * paws[1 - i].press, 0, 0);
    }
    this.turn(this.hips, .026 * power * (brake + .75 * sink), 0, 0);
    this.turn(this.neck, .12 * power * (brake + .54 * sink), 0, 0);
    this.tail[0].rotateX(power * (.18 * reach - .26 * stroke));
  }

  /** Express the rotation in dragon axes even as parent joints turn. */
  private turn(bone: Bone, x: number, y: number, z: number): void {
    bone.parent!.getWorldQuaternion(this.frame).invert().multiply(this.body);
    this.bend.setFromEuler(this.angles.set(x, y, z, 'YXZ'));
    this.bend.premultiply(this.frame).multiply(this.frame.invert());
    bone.quaternion.premultiply(this.bend);
  }

  private stroke(weight: number): void {
    const m = this.motion;
    const drive = weight * (1 - m.glide);
    for (const { sign, shoulder, fan, rays } of this.wings) {
      const a = m.angle + sign * .095 * m.steering;
      const push = Math.sin(a + .36);
      const recovery = (.5 - .5 * Math.cos(a - .82)) ** 2;
      // Lead at the shoulder. Sweep the fan aft on recovery and present
      // less area to the flow. Shorten the inside stroke while banking.
      const sweep = sign * F.sweep * recovery * drive;
      const bank = .087 * m.steering * weight;
      this.turn(shoulder, .045 * push * drive, .28 * sweep,
        -sign * .095 * push * drive - bank * (.5 + .5 * Math.cos(a)));
      this.turn(fan, .19 * push * drive, .72 * sweep, sign * F.flex * .53 * Math.sin(a - .12) * drive);
      for (let j = 0; j < rays.length; j++) {
        const { joint, tip } = rays[j];
        const lag = a - .36 - .14 * j;
        const flex = sign * F.flex * drive * (1 - .17 * j);
        this.turn(joint, 0, sweep * (.22 - .17 * j), flex * .75 * Math.sin(lag));
        this.turn(tip, .04 * push * drive, .05 * sweep, flex * Math.sin(lag - .42));
      }
    }
  }

  private trail(weight: number): void {
    let lastX = 0, lastY = 0;
    for (let i = 0; i < this.tail.length; i++) {
      const joint = this.tail[i];
      const reach = (i + 1) / this.tail.length;
      const { lateral, vertical } = this.motion.tail[i];
      const curl = reach * reach * (1 - this.motion.glide);
      const wave = this.motion.angle - 4.2 * reach;
      const x = reach * lateral.value + .18 * curl * Math.sin(wave * .81);
      const y = reach * vertical.value + .23 * curl * Math.sin(wave - .7);
      // Preserve the clip's curled tip. Apply differences of adjacent
      // headings so the total bend remains bounded over the entire chain.
      joint.quaternion.slerp(i ? zero : base, weight * (.52 + .24 * this.motion.glide));
      joint.rotateZ(-(x - lastX) * weight);
      joint.rotateX((y - lastY) * weight);
      lastX = x;
      lastY = y;
    }
  }
}
