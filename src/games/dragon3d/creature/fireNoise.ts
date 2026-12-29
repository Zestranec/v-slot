import { Data3DTexture, LinearFilter, RedFormat, RepeatWrapping } from 'three';

let field: Data3DTexture | undefined;

/** A small, periodic density field. Reuse it for every slice of the jet
 * and for the smoke. No frame-by-frame texture uploads or game RNG. */
export function fireNoise(): Data3DTexture {
  if (field) return field;
  const n = 64;
  let seed = 924134;
  const random = () => {
    seed = Math.imul(1664525, seed) + 1013904223 | 0;
    return (seed >>> 0) / 4294967296;
  };
  const sum = new Float32Array(n ** 3);
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const mix = (a: number, b: number, t: number) => a + t * (b - a);
  for (let cells = 4, weight = .84; cells <= n; cells *= 2, weight *= .56) {
    const grid = Float32Array.from({ length: cells ** 3 }, () => random() - .5);
    const step = n / cells;
    const mask = cells - 1;
    const at = (x: number, y: number, z: number) => grid[(x & mask) + cells * ((y & mask) + cells * (z & mask))];
    for (let z = 0, i = 0; z < n; z++) {
      const k = Math.floor(z / step), fz = smooth(z / step - k);
      for (let y = 0; y < n; y++) {
        const j = Math.floor(y / step), fy = smooth(y / step - j);
        const line = (x: number) => mix(
          mix(at(x, j, k), at(x, j + 1, k), fy),
          mix(at(x, j, k + 1), at(x, j + 1, k + 1), fy), fz,
        );
        let a = line(0);
        for (let x = 1; x <= cells; x++) {
          const b = line(x);
          for (let d = 0; d < step; d++) sum[i++] += weight * mix(a, b, smooth(d / step));
          a = b;
        }
      }
    }
  }
  const bytes = Uint8Array.from(sum, v => Math.min(255, Math.max(0, 127.5 + v * 255)));
  field = new Data3DTexture(bytes, n, n, n);
  field.format = RedFormat;
  field.wrapS = field.wrapT = field.wrapR = RepeatWrapping;
  field.minFilter = field.magFilter = LinearFilter;
  field.needsUpdate = true;
  return field;
}
