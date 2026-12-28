/** Where the dragon is: game px (y down), z towards the player, model scale, yaw (0 = faces the player), pitch (< 0 = climbs). */
export type Pose = [x: number, y: number, z: number, scale: number, yaw: number, pitch: number];

/** Smooth path through the poses (Catmull-Rom, clamped ends), `p` = 0..1. */
export function flightPose(keys: readonly Pose[], p: number): Pose {
  const n = keys.length - 1;
  const at = Math.min(Math.max(p, 0), 1) * n;
  const i = Math.min(Math.floor(at), n - 1);
  const t = at - i;
  const [a, b, c, d] = [keys[Math.max(i - 1, 0)], keys[i], keys[i + 1], keys[Math.min(i + 2, n)]];
  return b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t
    + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)) as Pose;
}
