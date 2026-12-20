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
function markerHashUnit(seed: number, turn: number, salt: number): number {
  let value = (
    Math.imul((seed >>> 0) ^ salt, 0x9e3779b1) ^
    Math.imul((turn + 1) >>> 0, 0x85ebca6b)
  ) >>> 0;
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d) >>> 0;
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b) >>> 0;
  value = (value ^ (value >>> 16)) >>> 0;
  return value / 0xffffffff;
}

/**
 * Deterministic random preferred-marker target on the rival half for a given
 * match seed + player turn. Bounds live in `AIM` so the spot stays on the
 * table/legal aim zone and reachable after the racket's counter-steer.
 */
export function getPreferredMarkerTarget(seed: number, turn: number): Vec2 {
  const lateral = markerHashUnit(seed, turn, 0x9e3779b9);
  const depthUnit = markerHashUnit(seed, turn, 0x85ebca6b);
  return {
    x: AIM.spawnMinX + (AIM.spawnMaxX - AIM.spawnMinX) * lateral,
    z: -(AIM.spawnMinDepth + (AIM.spawnMaxDepth - AIM.spawnMinDepth) * depthUnit),
  };
}

/** Distance on the aim plane from the reticle to the preferred marker center. */
export function getPreferredAimDistance(
  aim: Readonly<Vec2>,
  marker: Readonly<Vec2>,
): number {
  return Math.hypot(aim.x - marker.x, aim.z - marker.z);
}

/**
 * True when the reticle is on the current preferred marker, where the hit
 * earns the rival-miss pressure bonus.
 */
export function isAimAligned(aim: Readonly<Vec2>, marker: Readonly<Vec2>): boolean {
  return getPreferredAimDistance(aim, marker) <= AIM.markerOuterRadius;
}

/**
 * 0..1 precision inside the preferred marker: 1 dead-center, approaching 0 at
 * the marker's outer edge, and 0 outside the marker. Drives the graded 5–10%
 * rival miss bonus and visual alignment feedback.
 */
export function getPreferredAimPrecision(
  aim: Readonly<Vec2>,
  marker: Readonly<Vec2>,
): number {
  const distance = getPreferredAimDistance(aim, marker);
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
