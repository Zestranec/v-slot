import { scene3d } from '../config';
import { clamp01, easeInOut } from '../gl/Timeline';
import { flightPose, type Pose } from './flight';

const C = scene3d.dragon.rail;
const ramp = (t: number, from: number, to: number) => easeInOut(clamp01((t - from) / (to - from)));
const pulse = (t: number, from: number, peak: number, to: number) => ramp(t, from, peak) * (1 - ramp(t, peak, to));

export type Route = keyof typeof scene3d.flights;
export type Contact = ReturnType<typeof contact>;

/** Local phase. Negative is preparation, zero is the first claw event,
 * positive is follow-through. Right and left are in PawGrip order. */
function contact(landing: boolean, t: number, power: number) {
  const sink = landing
    ? pulse(t, -.05, .3, .72) - .21 * pulse(t, .56, .78, 1)
    : pulse(t, -1, -.4, .14);
  const reach = landing ? pulse(t, -1, -.32, .47) : pulse(t, -.68, 0, 1);
  const brake = landing ? pulse(t, -1, -.34, .27) : pulse(t, -1, -.12, .57);
  const stroke = landing ? pulse(t, -.22, .28, .96) : pulse(t, .03, .57, 1);
  const paws = [0, C.stagger].map(offset => {
    const age = t - offset;
    const planted = landing ? age >= 0 : age <= 0;
    const grip = landing ? ramp(age, -.85, -.16) : 1 - ramp(age, .07, .86);
    const open = landing ? pulse(age, -.92, -.22, .16) : pulse(age, -.34, .06, .83);
    const lift = landing ? pulse(age, -.86, -.34, 0) : pulse(age, 0, .39, .87);
    const press = landing ? pulse(age, 0, .26, .94) : pulse(age, -.96, -.4, -.04);
    return { planted, grip, open, lift, press: press * power };
  });
  return { landing, t, power, sink, reach, brake, stroke, paws };
}

/** The route clock owns contact. A quick nest compresses the whole gesture.
 * Reserve time for load and recoil inside the existing show, catching up
 * with the original dive before the tiles are hit. */
export function railPass(name: Route, keys: Pose[], ms: number, p: number, grounded: boolean) {
  const landing = name === 'return' || name === 'rise';
  const launch = grounded && (name === 'takeoff' || name === 'hide' || name === 'dive');
  if (!landing && !launch) {
    return { pose: flightPose(keys, name === 'burst' ? p ** 1.25 : easeInOut(p)), rail: null };
  }
  const span = Math.min(landing ? C.settleMs : C.loadMs, ms * (landing ? .32 : name === 'dive' ? .19 : .34));
  const lead = Math.min(C.reachMs, (ms - span) * .79, name === 'dive' ? ms * .29 : Infinity);
  const elapsed = landing ? span - (1 - p) * ms : p * ms - span;
  const before = landing ? lead : span;
  const after = landing ? span : lead;
  const t = elapsed / (elapsed < 0 ? before : after);
  const travel = landing ? clamp01(p * ms / (ms - span)) : clamp01(elapsed / (ms - span));
  let progress = easeInOut(travel);
  if (name === 'takeoff') progress = travel ** 1.45;
  if (name === 'dive') progress += (easeInOut(p) - progress) * ramp(p, span / ms, scene3d.show.diveHit * .86);
  const pose = flightPose(keys, progress);
  if (t < -1 || t > 1) return { pose, rail: null };
  const power = name === 'rise' ? .74 : name === 'hide' ? .79 : 1;
  const rail = contact(landing, t, power);
  const { sink, brake, paws } = rail;
  // Raise the sternum for the flare. Drop into the elbows on contact,
  // then unload with a much smaller counter-motion.
  const up = landing ? pulse(t, -.94, -.24, .24) : pulse(t, -.26, .31, .87);
  pose[1] += power * (sink * (landing ? C.landPx : C.loadPx) - up * C.liftPx);
  pose[2] += power * (sink * C.forwardPx + up * 7);
  pose[5] += power * (.022 * sink - .022 * brake);
  if (t > -1 && t < 1) pose[6] = .044 * (paws[0].press - paws[1].press);
  const fadeMs = landing ? -elapsed * .84 : Math.min(320, lead * .84);
  return { pose, rail, fadeMs: landing || elapsed >= 0 ? Math.max(0, fadeMs) : undefined };
}
