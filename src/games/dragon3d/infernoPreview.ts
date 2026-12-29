import { AmbientLight } from 'three';
import { t } from '@/engine/headless';
import { dragonModel } from './assets';
import { Dragon } from './creature/Dragon';
import { DragonVoice } from './creature/DragonVoice';
import { DragonDirector } from './creature/DragonDirector';
import { FireBreath } from './creature/FireBreath';
import { VictoryFlight } from './creature/VictoryFlight';
import { lightPerch } from './creature/dragonLight';
import type { Stage } from './gl/Stage';
import { Label, Plate } from './gl/Label';
import { buildEnvironment } from './gl/materials';
import { Taps } from './gl/Taps';
import { Reels3D } from './reels/Reels3D';
import { ReelFrame } from './reels/ReelFrame';
import { HeatBar } from './ui/HeatBar';
import { World } from './world/World';

/** Isolated full-board rehearsal. The production flight and flame run
 * against a static grid with no wallet, RNG draw, spin or payout. */
export function showInferno(stage: Stage, jackpot = false): void {
  const { main, over, renderer, canvas } = stage;
  const world = new World(stage);
  const fire = new FireBreath();
  const voice = new DragonVoice();
  const dragon = new Dragon(dragonModel(), fire);
  const director = new DragonDirector(dragon, fire, voice);
  const victory = new VictoryFlight(director, fire, stage);
  const rail = new HeatBar();
  const reels = new Reels3D();
  reels.snapTo([
    ['K', 'goblet', 'A', 'crystal', 'Q'], ['gold', 'Q', 'chest', 'K', 'egg'],
    ['crystal', 'A', 'gold', 'goblet', 'J'], ['egg', 'K', 'J', 'chest', 'A'],
  ]);
  rail.set(0, 0, true);
  main.environment = over.environment = buildEnvironment(renderer);
  const track = lightPerch(main, renderer, over);
  main.add(fire.light, new ReelFrame().group, reels.group, dragon.group, dragon.mist.mesh,
    dragon.downwash.mesh, rail.group, fire.mesh, world.embers);
  over.add(new AmbientLight(0xffffff, 1));
  victory.warmUp();

  const taps = new Taps(canvas);
  let paused = false, auto = true, elapsed = 0, waiting = 630;
  const buttons: (Label | Plate)[] = [];
  const button = (x: number, w: number, key: string, action: () => void, hot = false) => {
    const plate = new Plate(110, hot ? { fill: ['#C95220', '#852315', '#3C0F12'] } : {});
    const label = new Label({ size: 22, maxWidth: w - 24, fill: '#FFEDA9', stroke: '#3A0D06', strokeWidth: 3 }, 111, t(key));
    buttons.push(plate, label);
    over.add(plate.size(w, 60).at(x, 790), label.at(x, 790));
    taps.add({ layer: 111, hit: (px, py) => Math.abs(py - 790) <= 35 && Math.abs(px - x) <= w / 2, onTap: action });
    return label;
  };
  const pause = () => {
    paused = !paused;
    if (paused) voice.stop();
    for (const part of buttons) part.visible = true;
    control.set(t(paused ? 'preview.resume' : 'preview.pause'));
  };
  const control = button(428, 144, 'preview.pause', pause);
  button(184, 298, jackpot ? 'preview.jackpot' : 'preview.replay', () => {
    if (paused) pause();
    auto = false;
    victory.cancel();
    director.stopShow();
    elapsed = Infinity;
    waiting = 0;
  }, true);
  taps.add({ layer: 1, hit: () => true, onTap: pause });
  stage.start(dt => {
    if (paused) return;
    const ms = dt * 1000 / 60;
    elapsed += ms;
    if (!victory.active && (waiting -= ms) <= 0) {
      director.celebrate(jackpot ? 6 : 3);
      victory.queue(jackpot);
      elapsed = 0;
      waiting = auto ? 1100 : Infinity;
    }
    fire.update(dt);
    victory.update(dt, elapsed < 3880 && victory.active);
    for (const part of buttons) part.visible = !victory.jackpot.coveringLens;
    director.reactions.update(ms);
    dragon.update(dt);
    track(dragon.group);
    world.update(dt, fire.glow, dragon.downwash.wind);
    reels.update(dt);
    rail.update(dt);
  });
}
