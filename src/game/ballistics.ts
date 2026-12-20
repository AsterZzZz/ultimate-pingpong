import type { Vec3 } from './types';

/**
 * Solves the launch velocity that reaches `to` from `from` in `flightTime`
 * under constant gravity (no drag/spin). Used for serves and arcade shot arcs.
 */
export function solveBallisticVelocity(
  from: Vec3,
  to: Vec3,
  flightTime: number,
  gravity: number,
): Vec3 {
  const t = Math.max(flightTime, 1e-3);
  return {
    x: (to.x - from.x) / t,
    y: (to.y - from.y + 0.5 * gravity * t * t) / t,
    z: (to.z - from.z) / t,
  };
}
