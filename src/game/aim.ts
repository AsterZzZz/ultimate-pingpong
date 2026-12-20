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
/**
 * True when the reticle is within the preferred center band (`AIM.preferredX`),
 * where the counter-steered racket intercepts the ball's path dead-on.
 */
export function isAimAligned(
  aim: Readonly<Vec2>,
  toleranceX: number = AIM.alignToleranceX,
): boolean {
  return Math.abs(aim.x - AIM.preferredX) <= toleranceX;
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
