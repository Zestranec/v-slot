/**
 * Loading screen. Its markup and styles stand in index.html, so it is on
 * screen before any script arrives; this module only drives it: title and
 * picture of the game, progress, fade-out, and a retry button on failure.
 */
const FADE_MS = 450;

const root = (): HTMLElement | null => document.getElementById('boot');
const part = (name: string): HTMLElement | null => root()?.querySelector<HTMLElement>(`.${name}`) ?? null;
let shown = 0;

export const loadingScreen = {
  /** `art` (path under public/) fills with colour from the bottom as the game loads. */
  setGame(title: string, art?: string): void {
    const heading = part('title');
    if (heading) heading.textContent = title;
    if (!art) return;
    const url = `url("${import.meta.env.BASE_URL}${art}")`;
    root()?.style.setProperty('--art', url);
    root()?.classList.add('with-art');
  },

  /** 0…1; never runs backwards. */
  progress(value: number): void {
    shown = Math.max(shown, Math.min(1, value));
    const el = root();
    el?.style.setProperty('--p', String(shown));
    el?.setAttribute('aria-valuenow', String(Math.round(shown * 100)));
  },

  /** Fade out as soon as the first frame under it has been painted. */
  async hide(): Promise<void> {
    this.progress(1);
    await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    root()?.classList.add('done');
    await new Promise(r => setTimeout(r, FADE_MS));
    root()?.remove();
  },

  fail(message: string, retry: string): void {
    const text = part('message');
    const button = part('retry');
    if (text) text.textContent = message;
    if (button) {
      button.textContent = retry;
      button.onclick = () => window.location.reload();
    }
    root()?.classList.add('failed');
  },
};

/** Joins the progress of several downloads of different size into one 0…1 value. */
export function trackProgress(weights: Record<string, number>, report: (value: number) => void): (name: string, part?: number) => void {
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  const done: Record<string, number> = {};
  return (name, share = 1) => {
    done[name] = Math.max(done[name] ?? 0, Math.min(1, share));
    report(Object.entries(done).reduce((sum, [key, p]) => sum + p * (weights[key] ?? 0), 0) / total);
  };
}
