/** Shape of config.json → respin.heat: eggs that do not open the nest warm it up. */
export interface HeatConfig {
  /** This many eggs: the next spin opens the nest for sure. */
  full: number;
  /** A bet played for the first time starts with a nest this warm. */
  start: number;
  /** Eggs collected → wilds the dragon burns into the nest before the first free spin. */
  stages: Record<string, number | undefined>;
}

/**
 * Heat of the nest: every egg of a base spin without a trigger adds one; the
 * hotter the nest, the more wilds it starts with; a full one opens on the next
 * spin. Opening it (not buying it) cools it down to 0. Every total bet has a
 * nest of its own, so eggs collected at a low bet never pay at a high one.
 */
export class NestHeat {
  /** Called after every change (the game saves the state). */
  onChange: (eggs: Record<string, number>) => void = () => undefined;
  private eggs: Record<string, number> = {};
  private stages: [number, number][];

  constructor(private cfg: HeatConfig) {
    this.stages = Object.entries(cfg.stages).map(([from, wilds]): [number, number] => [Number(from), wilds ?? 0]).sort((a, b) => a[0] - b[0]);
  }

  /** Saved state of an earlier visit; anything that is not a sane number is dropped. */
  restore(saved: unknown): void {
    if (!saved || typeof saved !== 'object') return;
    for (const [bet, n] of Object.entries(saved)) {
      if (Number.isInteger(n) && n >= 0) this.eggs[bet] = Math.min(n, this.cfg.full);
    }
  }

  at(bet: number): number { return this.eggs[bet] ?? this.cfg.start; }
  isFull(bet: number): boolean { return this.at(bet) >= this.cfg.full; }

  /** Start wilds of a nest that opens now. */
  wilds(bet: number): number {
    const eggs = this.at(bet);
    return this.stages.reduce((n, [from, wilds]) => (eggs >= from ? wilds : n), 0);
  }

  add(bet: number, eggs: number): void { this.set(bet, Math.min(this.at(bet) + eggs, this.cfg.full)); }
  cool(bet: number): void { this.set(bet, 0); }

  private set(bet: number, eggs: number): void {
    if (this.eggs[bet] === eggs) return;
    this.eggs[bet] = eggs;
    this.onChange({ ...this.eggs });
  }
}
