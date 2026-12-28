/** Scene animations on the game clock (not wall time): slow frames never skip a part of the show. */
export class Timeline {
  private items: { age: number; ms: number; step: (p: number) => void; done: () => void }[] = [];

  /** Calls `step` every frame with 0..1; resolves when `ms` have passed. */
  run(ms: number, step: (p: number) => void = () => undefined): Promise<void> {
    step(0);
    return new Promise((done) => { this.items.push({ age: 0, ms, step, done }); });
  }

  update(dt: number): void {
    if (!this.items.length) return;
    const all = this.items;
    this.items = [];
    for (const i of all) {
      i.age += (dt * 1000) / 60;
      i.step(Math.min(1, i.age / i.ms));
      if (i.age >= i.ms) i.done();
      else this.items.push(i);
    }
  }
}

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const easeOut = (p: number) => 1 - (1 - p) ** 3;
export const easeInOut = (p: number) => p * p * (3 - 2 * p);
export const easeOutBack = (p: number, over = 1.1) => 1 + (over + 1) * (p - 1) ** 3 + over * (p - 1) ** 2;
