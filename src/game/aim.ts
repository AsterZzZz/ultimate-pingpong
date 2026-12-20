import { clamp } from './math';
import { AIM, PHYSICS, TABLE } from './tuning';
import type { Side, Vec2, Vec3 } from './types';

/**
 * Clamps a raw aim point onto the legal target zone of the opponent's half.
 * `side` is the shooter; the target half is opposite the shooter.
 */
export function clampAimTarget(side: Side, target: Vec2): Vec2 {
  const direction = side === 'player' ? -1 : 1;
  const x = clamp(target.x, -PHYSICS.hit.targetMaxX, PHYSICS.hit.targetMaxX);
  const depth = clamp(
    Math.abs(target.z),
    PHYSICS.hit.targetMinDepth,
    PHYSICS.hit.targetMaxDepth,
  );
  return { x, z: direction * depth };
}

/**
 * Intersects a world-space mouse ray with the reticle plane and clamps the
 * result onto the opponent's legal target zone. Returns null for rays that
 * miss or point away from the plane.
 */
/** Distance on the aim plane from the reticle to the preferred marker center. */
export function getPreferredAimDistance(aim: Readonly<Vec2>): number {
  return Math.hypot(aim.x - AIM.preferredX, aim.z + AIM.preferredDepth);
}

/**
 * True when the reticle is on the small preferred-position marker, where the
 * counter-steered racket intercepts the ball's path and the hit earns the
 * rival-miss pressure bonus.
 */
export function isAimAligned(aim: Readonly<Vec2>): boolean {
  return getPreferredAimDistance(aim) <= AIM.markerOuterRadius;
}

/**
 * 0..1 precision inside the preferred marker: 1 dead-center, approaching 0 at
 * the marker's outer edge, and 0 outside the marker. Drives the graded 5–10%
 * rival miss bonus and visual alignment feedback.
 */
export function getPreferredAimPrecision(aim: Readonly<Vec2>): number {
  const distance = getPreferredAimDistance(aim);
  if (distance >= AIM.markerOuterRadius) {
    return 0;
  }
  return clamp(1 - distance / AIM.markerOuterRadius, 0, 1);
}

export function raycastAimTarget(origin: Vec3, direction: Vec3, side: Side): Vec2 | null {
  const finiteOrigin =
    Number.isFinite(origin.x) && Number.isFinite(origin.y) && Number.isFinite(origin.z);
  const finiteDirection =
    Number.isFinite(direction.x) &&
    Number.isFinite(direction.y) &&
    Number.isFinite(direction.z);

  if (!finiteOrigin || !finiteDirection || direction.y >= -1e-6) {
    return null;
  }

  const planeY = TABLE.topY + TABLE.ballRadius;
  const t = (planeY - origin.y) / direction.y;
  if (!Number.isFinite(t) || t <= 0) {
    return null;
  }

  return clampAimTarget(side, {
    x: origin.x + direction.x * t,
    z: origin.z + direction.z * t,
  });
}
