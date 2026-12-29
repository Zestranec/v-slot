import {
  AnimationMixer, DoubleSide, Group, LoopOnce, type AnimationAction, type Bone, type Mesh, type MeshStandardMaterial, type Object3D, type SkinnedMesh,
  Vector3,
} from 'three';
import { config, scene3d } from '../config';
import type { DragonModel } from '../assets';
import { mapGrowth } from './growth';
import { splitWings } from './wingMembrane';
import { keratin } from './dragonSkin';
import { DragonFace } from './DragonFace';
import { DragonLife, Attention } from './DragonLife';
import { Perch } from './Perch';
import { Downwash } from './Downwash';
import { BreathMist } from './BreathMist';
import { aimChain } from './aim';
import { FlightRig } from './FlightRig';
import type { Contact } from './railPass';
import type { Pose } from './flight';
import { moonRim } from './moonRim';
import { liftHead, towardsPlayer } from './headLift';
import { PawGrip } from './PawGrip';
import type { FireBreath, JetShape } from './FireBreath';

type Clip = 'idle' | 'roar' | 'fly';

interface Breath { target: () => Vector3; ms: number; age: number; power: number; shape: JetShape; onHit?: () => void }

const X = new Vector3(1, 0, 0);
const L = scene3d.dragon.life;

/**
 * The rigged dragon hanging on the reel frame by its front paws (`PawGrip`). Authored clips (idle / roar / fly)
 * drive the body; on top of them the neck and head aim at `look`, the jaw
 * opens for fire and the breath leaves the real mouth position.
 */
export class Dragon {
  readonly group = new Group();
  private mixer: AnimationMixer;
  private actions = {} as Record<Clip, AnimationAction>;
  private current: Clip = 'idle';
  private chain: { bone: Bone; share: number }[];
  private jaw: Bone;
  private head: Bone;
  private skin: MeshStandardMaterial;
  private attention: Attention;
  private face: DragonFace;
  private rig: Perch;
  private flight: FlightRig;
  private life = new DragonLife();
  readonly downwash: Downwash;
  readonly mist = new BreathMist();
  private lookGoal = new Vector3();
  private aim = scene3d.dragon.gaze;
  private aimGoal = scene3d.dragon.gaze;
  private mouthOpen = 0;
  private jawHeat = 0;
  private breath: Breath | null = null;
  private mouthAt = new Vector3();
  private snout = new Vector3();
  private drop = 0;
  /** Free flight: overrides the perch behind the frame. */
  private pose: Pose | null = null;
  private rail: Contact | null = null;
  /** Head and neck are drawn over the reels while the dragon sits on its perch, px. */
  private lift: { value: number };
  private grip: PawGrip;
  private wings?: ReturnType<typeof splitWings>;

  constructor(gltf: DragonModel, private fire: FireBreath) {
    const d = scene3d.dragon;
    const bone = (prefix: string): Bone => {
      let found: Object3D | undefined;
      gltf.scene.traverse((o) => { if (!found && o.name.startsWith(prefix)) found = o; });
      if (!found) throw new Error(`dragon.glb: no bone ${prefix}`);
      return found as Bone;
    };
    this.downwash = new Downwash(bone);
    this.head = bone('head1');
    this.jaw = bone('ago1');
    this.chain = [{ bone: bone('neck1'), share: 0.22 }, { bone: bone('neck2'), share: 0.35 }, { bone: this.head, share: 0.85 }];
    let body: SkinnedMesh | undefined;
    gltf.scene.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = true;
      body = m as SkinnedMesh;
    });
    this.skin = body!.material as MeshStandardMaterial;
    this.skin.shadowSide = DoubleSide;
    this.lift = liftHead(body!, new Map(this.chain.map(({ bone: b }, i) => [b, [0.3, 0.7, 1][i]])));
    moonRim(this.skin);
    this.face = new DragonFace(body!, this.head);
    this.rig = new Perch(bone, this.head, this.jaw, this.chain.slice(0, 2).map(b => b.bone));
    this.skin.envMapIntensity = 0.36;
    if (gltf.scales && gltf.sheath) {
      mapGrowth(body!, this.face.sculpt);
      this.skin = body!.material = keratin(this.skin, gltf.scales, gltf.sheath);
    }
    if (gltf.webbing) this.wings = splitWings(body!, gltf.webbing);
    this.group.add(gltf.scene);
    this.grip = new PawGrip(gltf.scene);
    this.group.scale.setScalar(d.scale);
    this.group.position.set(d.x, -d.y, d.z);
    this.group.rotation.set(d.pitch, d.yaw, 0, 'YXZ');

    this.mixer = new AnimationMixer(gltf.scene);
    for (const name of ['idle', 'roar', 'fly'] as const) {
      this.actions[name] = this.mixer.clipAction(gltf.animations.find(a => a.name === name)!);
    }
    this.flight = new FlightRig(bone, this.actions.fly);
    this.actions.roar.setLoop(LoopOnce, 1).clampWhenFinished = true;
    this.actions.idle.play();
    this.mixer.addEventListener('finished', () => this.play('idle'));
    const [x, y, z] = L.firstLook;
    this.lookGoal.set(x, -y, z);
    this.attention = new Attention(this.lookGoal);
  }

  play(name: Clip, fade = 0.35): void {
    if (this.current === name && name !== 'roar') return;
    const next = this.actions[name].reset();
    next.timeScale = name === 'roar' ? scene3d.dragon.roarSpeed : 1;
    if (name === 'fly') this.flight.start();
    if (name === 'roar') next.time = scene3d.dragon.roarFrom;
    next.crossFadeFrom(this.actions[this.current], fade, false).play();
    this.current = name;
  }

  /** Where the dragon sits between flights (or is right now, with the drop of a roar). */
  get perch(): Pose {
    const d = scene3d.dragon;
    const { shift, lift, lean } = this.life;
    return [d.x + shift * L.shiftPx, d.y + this.drop - lift, d.z - this.drop * 1.5 + lean, d.scale, d.yaw, d.pitch];
  }

  /** Where it is right now, flying or not. */
  get at(): Pose { return this.pose ?? this.perch; }
  get flying(): boolean { return !!this.pose; }

  /** Takes the dragon off its perch; `null` = back on it. */
  fly(pose: Pose | null, rail: Contact | null = null): void {
    this.pose = pose;
    this.rail = rail;
  }

  lookAt(p: Vector3): void {
    this.lookGoal.copy(p);
  }

  get resting(): boolean { return this.life.resting; }
  get roaring(): boolean { return this.current === 'roar'; }

  /** Match the hit area to the current projected skull, including after a head turn. */
  notice(x: number, y: number): void {
    const p = this.snout.set(0, 6, 1).applyMatrix4(this.head.matrixWorld);
    const { width, height } = config.canvas;
    const d = scene3d.cameraDistance;
    const k = d / (d - p.z);
    const dx = x - (width / 2 + (p.x - width / 2) * k);
    const dy = y - (height / 2 - (p.y + height / 2) * k);
    const [rx, ry] = L.headHit;
    const hit = (dx / (rx * k)) ** 2 + (dy / (ry * k)) ** 2 <= 1;
    this.life.wake(hit);
    if (hit) this.meetEyes();
    else this.lookGoal.set(x, -y, 260);
  }

  meetEyes(): void {
    const [x, y, z] = L.eyeContact;
    this.lookGoal.set(x, -y, z);
  }

  /** Cancel a decorative idle display before a new look target is set.
   * Game breaths have their own stop and hit timing and never use this path. */
  interruptIdle(): void {
    if (this.roaring) this.play('idle');
    this.breath = null;
  }

  /** Breathes fire at a (moving) target; a new breath replaces the running one. `onHit`: the first flames have arrived. */
  breathe(target: () => Vector3, ms: number, power = 1, shape: Partial<JetShape> = {}, onHit?: () => void): void {
    const f = scene3d.fire;
    this.breath = { target, ms, age: 0, power, shape: { rate: f.rate, size: f.size, life: f.life, spread: f.spread, ...shape }, onHit };
  }

  stopBreath(): void {
    if (this.breath) this.breath.ms = Math.min(this.breath.ms, this.breath.age);
  }

  get breathing(): boolean { return !!this.breath; }

  update(dt: number, busy = false): void {
    const ms = dt * 1000 / 60;
    this.flight.before(this.pose, dt / 60);
    this.rig.restore();
    this.mixer.update(dt / 60);
    const b = this.breath;
    const d = scene3d.dragon;
    if (b) {
      b.age += ms;
      this.lookGoal.copy(b.target());
      if (b.age > b.ms + d.jawMs) this.breath = null;
    }
    const blowing = !!b && b.age > d.jawMs && b.age < b.ms + d.jawMs;
    const perched = this.current === 'idle' && (!this.pose || !!this.rail?.paws[0].planted);
    const life = this.life;
    life.update(ms, perched, !!b, busy);
    this.attention.update(ms, this.lookGoal, !!b, life.interest);
    this.rig.pose(life);
    // the roar clip throws the head back by itself: let it, unless there is fire to aim
    this.aimGoal = b ? 1 : perched ? d.gaze + (L.engagedAim - d.gaze) * life.interest : 0;
    this.aim += (this.aimGoal - this.aim) * Math.min(1, dt * 0.1);
    // the roar rears up: step back and down so the head stays on screen
    const rear = this.current === 'roar' ? d.roarDrop : 0;
    this.drop += (rear - this.drop) * Math.min(1, dt * 0.06);
    const [x, y, z, scale, yaw, pitch, roll] = this.at;
    this.group.position.set(x, -y, z);
    this.group.rotation.set(pitch, yaw, roll ?? 0, 'YXZ');
    this.group.scale.setScalar(scale);
    this.lift.value += ((perched || !this.pose ? d.headLift : 0) - this.lift.value) * Math.min(1, dt * 0.2);
    this.flight.after(this.group, this.rail);
    this.grip.update(dt, !this.pose, life.squeeze, life.shift, this.rail);
    aimChain(this.chain, this.attention.head, this.aim);
    this.head.rotateY(L.headTilt * life.tilt);

    // Fly with the jaw mostly shut between breaths. Keep the roar and
    // the aimed jet free to open the full hinge.
    const open = b && b.age < b.ms + d.jawMs ? 1 : this.current === 'roar' ? 0 : this.pose ? .09 : L.exhaleJaw * life.exhale;
    this.mouthOpen += (open - this.mouthOpen) * Math.min(1, dt * 0.22);
    const relax = Math.max(life.jawRelax, this.flight.weight * .89 * (1 - this.mouthOpen));
    this.jaw.rotation.x += (L.jawRestAngle - this.jaw.rotation.x) * relax;
    this.jaw.rotateOnAxis(X, -this.mouthOpen * d.jawAngle);
    this.group.updateMatrixWorld(true);
    this.wings?.(dt, this.group);
    this.downwash.update(ms, this.group, this.rail);
    const warm = b ? Math.max(0, Math.min(1, 1 + (b.age - d.jawMs) / scene3d.fire.jet.preheatMs)) : 0;
    this.jawHeat = Math.max(warm * warm, this.jawHeat * .85 ** dt);
    const heat = Math.max(this.jawHeat, this.fire.glow);
    this.fire.warmMouth(this.head.localToWorld(this.snout.set(0, 10.1, -1.92)), this.jawHeat);
    this.face.update(this.attention.eyes, life, Math.min(1, this.aim / d.gaze), heat);
    this.mist.update(ms, this.face, this.lift.value, perched && !b ? life.exhale : 0);

    if (b?.onHit && b.age > d.jawMs + b.shape.life * 1000 * scene3d.fire.reach) {
      b.onHit();
      b.onHit = undefined;
    }
    if (b && blowing) this.fire.jet(this.mouth(), this.attention.head, b.power, dt, b.shape);
    this.skin.emissiveIntensity = d.glow * (0.74 + 0.32 * life.inhale) + heat * 1.12;
  }

  /** Where the open mouth is seen (with the lift): the fire starts there. */
  mouth(): Vector3 {
    const [x, y, z] = scene3d.dragon.mouth;
    return towardsPlayer(this.head.localToWorld(this.mouthAt.set(x, y, z)), this.lift.value);
  }
}
