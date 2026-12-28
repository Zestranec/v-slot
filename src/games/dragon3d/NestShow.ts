import { Vector3, type Group } from 'three';
import { formatMoney, t } from '@/engine/headless';
import { config, scene3d } from './config';
import type { DragonDirector } from './creature/DragonDirector';
import type { FireBreath } from './creature/FireBreath';
import { Timeline, clamp01 } from './gl/Timeline';
import type { ReelFrame } from './reels/ReelFrame';
import type { Reels3D } from './reels/Reels3D';
import { Shatter } from './reels/Shatter';
import type { FieldText } from './ui/FieldText';
import type { World } from './world/World';

const S = scene3d.show;
const CENTER = new Vector3(config.reelOffsetX + config.reelAreaWidth / 2, -(config.reelOffsetY! + config.reelAreaHeight / 2), 40);

export interface NestShowParts {
  reels: Reels3D; frame: ReelFrame; world: World; director: DragonDirector; fire: FireBreath; text: FieldText;
  /** Frame + reels: shakes as one body. */
  field: Group;
}

/**
 * The way into the Dragon's Nest and back.
 * In: the dragon hides behind the reels, rams them from behind, bursts through
 * the field over the player's head; "YOU WON N FREE SPINS" in the hole while it
 * circles back; the free-spin reels ride in from below.
 * Out: it dives back through the field and drags the symbols along; "TOTAL
 * WIN" in the hole; dawn, the old reels come down, the dragon climbs up.
 */
export class NestShow {
  readonly shatter = new Shatter();
  private time = new Timeline();
  private tremble = 0;

  constructor(private p: NestShowParts) {}

  async intro(spins: number, grid: string[][], fast: boolean): Promise<void> {
    const { reels, frame, world, director, fire, text } = this.p;
    const k = this.pace(fast);
    world.setNight(true);
    await director.fly('hide', S.hideMs * k, this.time);
    for (const [i, ms] of S.knocks.entries()) {
      const power = (i + 1) / S.knocks.length;
      await this.time.run(ms * k, (p) => {
        const hit = Math.sin(clamp01(p * 1.6) * Math.PI) ** 0.6 * power;
        this.shatter.rattle(reels.field, hit);
        this.tremble = hit;
      });
    }
    this.shatter.explode(reels.field);
    this.smash();
    const out = director.fly('burst', S.burstMs * k, this.time).then(() => {
      frame.seal();
      return director.fly('return', S.returnMs * k, this.time);
    });
    await this.time.run(S.burstMs * 0.62 * k);
    const word = t('feature.spins', { n: spins });
    await Promise.all([out, text.show([
      { kind: 'title', text: t('feature.intro'), y: -152 }, { kind: 'text', text: t('feature.won'), y: -92 },
      { kind: 'huge', text: String(spins), y: 14 }, { kind: 'title', text: word, y: 132 },
    ], config.featureTiming.introMs * k, line => fire.burst(new Vector3(CENTER.x, CENTER.y + [152, 92, -14, -132][line], 60), line === 2 ? 34 : 10, 110, line === 2 ? 190 : 150))]);
    await this.enter(grid, 1, k);
  }

  async outro(total: number, baseGrid: string[][], fast: boolean): Promise<void> {
    const { reels, frame, world, director, fire, text } = this.p;
    const k = this.pace(fast);
    const dive = director.fly('dive', S.diveMs * k, this.time);
    await this.time.run(S.diveMs * S.diveHit * k);
    reels.douse();
    this.shatter.implode(reels.field, S.diveMs * 0.75 * k);
    this.smash();
    await Promise.all([dive, this.time.run(S.diveMs * 0.75 * k)]);
    director.hidden = true;
    frame.seal();
    reels.clearSticky();
    const money = (p: number) => formatMoney(config, Math.round(total * p));
    await text.show([{ kind: 'title', text: t('feature.total'), y: -48 }, { kind: 'money', text: money(0), y: 46 }],
      config.featureTiming.outroMs * k + S.countMs * k, line => fire.burst(new Vector3(CENTER.x, CENTER.y + 48 - line * 94, 60), 20, 120, 190),
      { ms: S.countMs * k, text: money });
    world.setNight(false);
    director.hidden = false;
    await Promise.all([this.enter(baseGrid, -1, k), director.fly('rise', S.riseMs * k, this.time)]);
  }

  private pace(fast: boolean): number { return fast ? Math.max(config.featureTiming.fastFactor, S.minFast) : 1; }

  private smash(): void {
    const { frame, fire } = this.p;
    frame.smash();
    frame.separators = false;
    this.tremble = 1.6;
    fire.burst(CENTER, 70, 190, 300);
  }

  private async enter(grid: string[][], side: 1 | -1, k: number): Promise<void> {
    const { reels, frame } = this.p;
    this.shatter.reset();
    frame.mend();
    reels.clearWins(); // lights on again after the hatching
    reels.enter(grid, side, S.enterMs * k);
    await this.time.run(S.enterMs * k, (p) => { if (p > 0.6) frame.separators = true; });
  }

  update(dt: number): void {
    this.time.update(dt);
    this.shatter.update(dt);
    this.tremble *= 0.9 ** dt;
    const a = this.tremble > 0.02 ? this.tremble * 7 : 0;
    this.p.field.position.set((Math.random() - 0.5) * a, (Math.random() - 0.5) * a, 0);
  }
}

