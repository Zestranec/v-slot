import { scene3d } from './config';
import type { DragonDirector } from './creature/DragonDirector';
import { Timeline } from './gl/Timeline';

/** Replay the real victory departure and approach without the orbit or
 * the win overlay. The same clock advances the clips, particles and hands. */
export function railPreview(director: DragonDirector) {
  const clock = new Timeline();
  const { takeoffMs, returnMs } = scene3d.victory;
  const loop = async () => {
    await clock.run(920);
    while (true) {
      await director.fly('takeoff', takeoffMs, clock);
      await clock.run(180);
      await director.fly('return', returnMs, clock);
      await clock.run(1760);
    }
  };
  void loop();
  return (dt: number) => clock.update(dt);
}
