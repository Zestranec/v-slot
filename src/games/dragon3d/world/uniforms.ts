import { Vector2 } from 'three';

/** Uniforms shared by every material of the 3D background. */
export interface WorldUniforms {
  uWind: { value: Vector2 };
  /** Seconds. */
  uTime: { value: number };
  /** 0 = base game, 1 = Dragon's Nest (cold moonlit night, dimmer lava). */
  uNight: { value: number };
  /** Light of the dragon's fire on the scenery, 0..1. */
  uFlash: { value: number };
  [name: string]: { value: unknown };
}

export const worldUniforms = (): WorldUniforms => ({ uWind: { value: new Vector2() }, uTime: { value: 0 }, uNight: { value: 0 }, uFlash: { value: 0 } });
