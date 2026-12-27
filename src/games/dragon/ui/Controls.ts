import { Group, LatheGeometry, type Material, Mesh, MeshStandardMaterial, Vector2 } from 'three';
import {
  formatMoney, goToLobby, soundSettings, t, type BetControlsState, type GameActions, type Hud, type LoopViewPort, type SpinControl,
} from '@/engine/headless';
import { config, uiAnchor, type UiAnchorName } from '../config';
import { Label, Plate, type LabelStyle } from '../gl/Label';
import type { IconName } from '../gl/shapes';
import type { Taps } from '../gl/Taps';
import { symbolTexture } from '../assets';
import { Button3D } from './Button3D';

const CAPTION: LabelStyle = { size: 13, fill: ['#FFE9A6', '#F2B84B'], shadow: 1.5 };
const VALUE: LabelStyle = { size: 17, fill: '#FFFFFF', shadow: 2, maxWidth: 145 };
const ORDER = 40;

/** SPIN / STOP: presses are routed by the engine GameInput through hitTest. */
class SpinButton extends Button3D implements SpinControl {
  isStopMode = false;
  setStopMode(stop: boolean): void {
    this.isStopMode = stop;
    this.show(stop ? 'stop' : 'spin');
    this.active = stop;
  }
  hitTest(x: number, y: number): boolean { return this.hit(x, y); }
}

/** Everything around the reels: 3D buttons, balance / bet plates, captions. */
export class Controls implements LoopViewPort {
  readonly group = new Group();
  readonly spinButton: SpinButton;
  readonly hud: Hud;
  private buttons: Button3D[] = [];
  private minus: Button3D;
  private plus: Button3D;
  private auto: Button3D;
  private turbo: Button3D;
  private buy: Button3D;
  private egg: Mesh;

  constructor(actions: GameActions, taps: Taps) {
    const button = (name: UiAnchorName, icons: IconName[], onTap: () => void, iconY = 0, iconR = 0.62): Button3D => {
      const a = uiAnchor(name);
      const b = new Button3D(a.x, a.y, a.r, icons, { iconY, iconR });
      return this.wire(b, taps, onTap);
    };
    const s = uiAnchor('spin');
    this.spinButton = new SpinButton(s.x, s.y, s.r, ['spin', 'stop'], { hero: true });
    this.buttons.push(this.spinButton);
    window.addEventListener('pointerup', () => { this.spinButton.pressed = false; });
    taps.onAnyPress.push((x, y) => { if (this.spinButton.hit(x, y)) this.spinButton.pressed = true; });

    this.minus = button('minus', ['minus'], () => actions.changeBet(-1), 0, 0.85);
    this.plus = button('plus', ['plus'], () => actions.changeBet(1), 0, 0.85);
    button('info', ['info'], actions.openPaytable, 0, 0.72);
    this.auto = button('auto', ['auto'], actions.toggleAutoplay, 0.16, 0.66);
    this.turbo = button('turbo', ['turbo'], actions.toggleQuickSpin, 0.18, 0.6);
    this.buy = button('buy', [], actions.buyFeature);
    this.egg = this.buildEgg();
    this.buildCorner(taps);

    for (const [name, key] of [['autoLabel', 'button.auto'], ['turboLabel', 'button.turbo'], ['buyLabel', 'button.buy']] as const) {
      const a = uiAnchor(name);
      this.group.add(new Label({ ...CAPTION, maxWidth: a.w }, ORDER, t(key)).at(a.x, a.y, 9));
    }
    this.hud = this.buildHud();
    this.group.add(...this.buttons.map(b => b.group));
  }

  private wire(b: Button3D, taps: Taps, onTap: () => void): Button3D {
    this.buttons.push(b);
    taps.add({
      layer: 0, hit: (x, y) => b.hit(x, y),
      onTap: () => { if (b.enabled) onTap(); },
      onPress: (down) => { b.pressed = down && b.enabled; },
    });
    return b;
  }

  /** Home (left), sound and fullscreen (right). */
  private buildCorner(taps: Taps): void {
    const { homeButton: h, soundButton: s } = config;
    this.wire(new Button3D(h.x, h.y, h.r ?? 22, ['home'], { iconR: 0.8 }), taps, goToLobby);
    const sound = this.wire(new Button3D(s!.x, s!.y, s!.r ?? 22, ['sound', 'muted'], { iconR: 0.8 }), taps, () => { soundSettings.toggle(); });
    const draw = () => sound.show(soundSettings.muted ? 'muted' : 'sound');
    soundSettings.onChange(draw);
    draw();
    const f = uiAnchor('fullscreen');
    this.wire(new Button3D(f.x, f.y, f.r, ['fullscreen'], { iconR: 0.8 }), taps, toggleFullscreen);
  }

  /** A real dragon egg on the BUY button. */
  private buildEgg(): Mesh {
    const a = uiAnchor('buy');
    const r = a.r * 0.36;
    const profile = Array.from({ length: 17 }, (_, i) => {
      const k = (i / 16) * Math.PI;
      return new Vector2(Math.sin(k) * r * (1 - 0.16 * -Math.cos(k)), -Math.cos(k) * r * 1.28);
    });
    const map = symbolTexture('egg').clone();
    map.repeat.set(0.34, 0.42);
    map.offset.set(0.33, 0.36);
    const egg = new Mesh(new LatheGeometry(profile, 28), new MeshStandardMaterial({
      map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 0.35, envMapIntensity: 0.25, bumpMap: map, bumpScale: 2,
    }));
    egg.position.set(0, a.r * 0.2, a.r * 0.32);
    this.buy.group.add(egg);
    return egg;
  }

  private buildHud(): Hud {
    const plate = (name: UiAnchorName) => {
      const a = uiAnchor(name);
      const p = new Plate(10).size(a.w, a.h).at(a.x, a.y, -6);
      (p.material as Material).depthTest = true; // stays behind the solid − / + buttons
      this.group.add(p);
    };
    plate('balanceBox');
    plate('betBox');
    for (const [name, key] of [['balanceLabel', 'label.balance'], ['betLabel', 'label.bet']] as const) {
      const a = uiAnchor(name);
      this.group.add(new Label({ ...CAPTION, maxWidth: a.w }, ORDER, t(key)).at(a.x, a.y));
    }
    const value = (name: UiAnchorName, maxWidth: number) => {
      const a = uiAnchor(name);
      const l = new Label({ ...VALUE, maxWidth }, ORDER).at(a.x, a.y);
      this.group.add(l);
      return l;
    };
    const balance = value('balanceValue', 140), bet = value('betValue', 88);
    return {
      updateBalanceDisplay(b, total) {
        balance.set(formatMoney(config, b));
        bet.set(formatMoney(config, total));
      },
    };
  }

  setBetControls({ enabled, canDecrease, canIncrease, canBuy }: BetControlsState): void {
    this.minus.enabled = enabled && canDecrease;
    this.plus.enabled = enabled && canIncrease;
    this.buy.enabled = canBuy;
  }

  setAutoplay(on: boolean): void {
    this.auto.active = on;
    this.auto.spin = on ? 0.35 : 0;
  }

  setQuickSpin(on: boolean): void { this.turbo.active = on; }

  update(dt: number): void {
    for (const b of this.buttons) b.update(dt);
    this.egg.rotation.y += dt * 0.012;
    (this.egg.material as MeshStandardMaterial).color.setScalar(this.buy.enabled ? 0.7 : 0.3);
  }
}

function toggleFullscreen(): void {
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
  else document.documentElement.requestFullscreen?.().catch(() => undefined);
}
