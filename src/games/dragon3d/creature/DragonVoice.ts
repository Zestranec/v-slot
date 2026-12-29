import { soundSettings } from '@/engine/headless';
import { scene3d } from '../config';
import chuckle from '../art/chuckle.wav?url';
import spit from '../art/spit.wav?url';
import roar from '../art/roar.wav?url';
import cackle from '../art/cackle.wav?url';
import jackpot from '../art/jackpot.wav?url';
import snarl from '../art/snarl.wav?url';
import purr from '../art/purr.wav?url';
import snap from '../art/snap.wav?url';

const E = scene3d.dragon.expression;
const clips = { laugh: chuckle, spit, roar, cackle, jackpot, snarl, snap, purr };
type Cue = keyof typeof clips;

/** A single voice for the adult. Decode off the critical loading path.
 * Only unlock Web Audio from a user gesture, including in the portrait. */
export class DragonVoice {
  private context?: AudioContext;
  private buffers: Partial<Record<Cue, Promise<AudioBuffer | null>>> = {};
  private current?: { source: AudioBufferSourceNode; gain: GainNode };
  private ticket = 0;

  constructor() {
    const unlock = () => {
      if (!window.AudioContext) return;
      if (!this.context) {
        const ctx = this.context = new AudioContext();
        for (const cue of Object.keys(clips) as Cue[]) {
          this.buffers[cue] = fetch(clips[cue]).then(r => r.arrayBuffer())
            .then(data => ctx.decodeAudioData(data)).catch(() => null);
        }
      }
      if (this.context.state !== 'running') void this.context.resume().catch(() => {});
    };
    window.addEventListener('pointerdown', unlock, true);
    // On touchscreens user activation may only arrive on pointerup.
    window.addEventListener('pointerup', unlock, true);
    window.addEventListener('keydown', unlock, true);
    soundSettings.onChange(muted => { if (muted) this.stop(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.stop(); });
  }

  stop(fadeMs = 40): void {
    this.ticket++;
    if (!this.current) return;
    const { source, gain } = this.current;
    const now = gain.context.currentTime;
    if (gain.gain.cancelAndHoldAtTime) gain.gain.cancelAndHoldAtTime(now);
    else gain.gain.cancelScheduledValues?.(now);
    gain.gain.setTargetAtTime(0, now, fadeMs / 5000);
    source.stop(now + fadeMs / 1000);
    this.current = undefined;
  }

  async play(cue: Cue, rate: number, strength = 1, clipMs = Infinity): Promise<void> {
    this.stop();
    const ctx = this.context;
    if (!ctx || soundSettings.muted || document.hidden) return;
    const ticket = this.ticket;
    const start = ctx.currentTime;
    const buffer = await this.buffers[cue];
    if (!buffer || ticket !== this.ticket) return;
    if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
    if (ticket !== this.ticket || ctx.state !== 'running') return;
    const elapsed = (ctx.currentTime - start) * rate;
    const duration = Math.min(buffer.duration, clipMs / 1000);
    const loop = cue === 'purr';
    if (!loop && elapsed >= duration) return;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = loop;
    source.playbackRate.value = rate;
    gain.gain.value = E[cue].gain * strength;
    source.connect(gain).connect(ctx.destination);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      if (this.current?.source === source) this.current = undefined;
    };
    this.current = { source, gain };
    if (loop) {
      // The seam is crossfaded in the file. Fade only the initial attack.
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(E.purr.gain * strength, now + E.purr.fadeInMs / 1000);
      source.start(0);
      return;
    }
    if (duration < buffer.duration) {
      // The short snort ends in the pause after the second syllable.
      const end = ctx.currentTime + (duration - elapsed) / rate;
      gain.gain.setValueAtTime(gain.gain.value, Math.max(ctx.currentTime, end - .05));
      gain.gain.linearRampToValueAtTime(0, end);
    }
    source.start(0, elapsed, duration - elapsed);
  }
}
