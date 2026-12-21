import { lerp } from './math';
import { PHYSICS, TABLE } from './tuning';
import type { BallState, Vec3 } from './types';

export interface CollisionPoint {
  point: Vec3;
  /** Position along the tick segment, in [0, 1]. */
  fraction: number;
}

function crossingFraction(from: number, to: number, plane: number): number | null {
  if (from === to) {
    return null;
  }
  const fraction = (plane - from) / (to - from);
  return fraction >= 0 && fraction <= 1 ? fraction : null;
}

function writePointAtFraction(
  prev: Vec3,
  next: Vec3,
  fraction: number,
  out: Vec3,
): void {
  out.x = lerp(prev.x, next.x, fraction);
  out.y = lerp(prev.y, next.y, fraction);
  out.z = lerp(prev.z, next.z, fraction);
}

/** Semi-implicit Euler step with gravity, linear drag, and Magnus curve. */
export function integrateBall(ball: BallState, dtSeconds: number): void {
  if (!ball.live || dtSeconds <= 0) {
    return;
  }

  const dragDecay = Math.exp(-PHYSICS.drag * dtSeconds);
  ball.vel.x *= dragDecay;
  ball.vel.y *= dragDecay;
  ball.vel.z *= dragDecay;

  const { spin, vel } = ball;
  const ax = PHYSICS.magnus * (spin.y * vel.z - spin.z * vel.y);
  const ay = PHYSICS.magnus * (spin.z * vel.x - spin.x * vel.z) - PHYSICS.gravity;
  const az = PHYSICS.magnus * (spin.x * vel.y - spin.y * vel.x);

  ball.vel.x += ax * dtSeconds;
  ball.vel.y += ay * dtSeconds;
  ball.vel.z += az * dtSeconds;

  ball.pos.x += ball.vel.x * dtSeconds;
  ball.pos.y += ball.vel.y * dtSeconds;
  ball.pos.z += ball.vel.z * dtSeconds;

  const spinDecay = Math.exp(-PHYSICS.spinDecay * dtSeconds);
  ball.spin.x *= spinDecay;
  ball.spin.y *= spinDecay;
  ball.spin.z *= spinDecay;
}

/**
 * Allocation-free swept tabletop contact (`TASK-013`): writes the first
 * contact inside table bounds into `out` and returns true, or returns false
 * (callers must ignore `out` on false). Descending ball crosses the contact
 * plane with center at topY + ballRadius.
 */
export function findTableBounceInto(
  prev: Vec3,
  next: Vec3,
  out: CollisionPoint,
): boolean {
  const contactY = TABLE.topY + TABLE.ballRadius;
  if (next.y >= prev.y || prev.y < contactY) {
    return false;
  }

  const fraction = crossingFraction(prev.y, next.y, contactY);
  if (fraction === null) {
    return false;
  }

  writePointAtFraction(prev, next, fraction, out.point);
  if (
    Math.abs(out.point.x) > TABLE.halfWidth ||
    Math.abs(out.point.z) > TABLE.halfLength
  ) {
    return false;
  }

  out.point.y = contactY;
  out.fraction = fraction;
  return true;
}

export function findTableBounce(prev: Vec3, next: Vec3): CollisionPoint | null {
  const out: CollisionPoint = { point: { x: 0, y: 0, z: 0 }, fraction: 0 };
  return findTableBounceInto(prev, next, out) ? out : null;
}

/**
 * Allocation-free swept net contact (`TASK-013`): ball crosses the z = 0
 * plane within the net span. Balls clearing the net top are unaffected.
 */
export function findNetHitInto(
  prev: Vec3,
  next: Vec3,
  out: CollisionPoint,
): boolean {
  const crossed =
    (prev.z > 0 && next.z <= 0) || (prev.z < 0 && next.z >= 0) || prev.z === 0;
  if (!crossed) {
    return false;
  }

  const fraction = crossingFraction(prev.z, next.z, 0);
  if (fraction === null) {
    return false;
  }

  writePointAtFraction(prev, next, fraction, out.point);
  const netBottom = TABLE.topY - TABLE.ballRadius;
  const netTop = TABLE.topY + TABLE.netHeight + TABLE.ballRadius;
  const withinWidth = Math.abs(out.point.x) <= TABLE.halfWidth + TABLE.ballRadius;

  if (!withinWidth || out.point.y < netBottom || out.point.y > netTop) {
    return false;
  }

  out.fraction = fraction;
  return true;
}

export function findNetHit(prev: Vec3, next: Vec3): CollisionPoint | null {
  const out: CollisionPoint = { point: { x: 0, y: 0, z: 0 }, fraction: 0 };
  return findNetHitInto(prev, next, out) ? out : null;
}

/**
 * Allocation-free crossing of a vertical plane at `planeZ` (`TASK-013`).
 * direction +1: moving toward +Z; direction -1: moving toward -Z.
 */
export function findPlaneCrossingInto(
  prev: Vec3,
  next: Vec3,
  planeZ: number,
  direction: 1 | -1,
  out: CollisionPoint,
): boolean {
  const crossed =
    direction === 1 ? prev.z < planeZ && next.z >= planeZ : prev.z > planeZ && next.z <= planeZ;
  if (!crossed) {
    return false;
  }

  const fraction = crossingFraction(prev.z, next.z, planeZ);
  if (fraction === null) {
    return false;
  }

  writePointAtFraction(prev, next, fraction, out.point);
  out.fraction = fraction;
  return true;
}

export function findPlaneCrossing(
  prev: Vec3,
  next: Vec3,
  planeZ: number,
  direction: 1 | -1,
): CollisionPoint | null {
  const out: CollisionPoint = { point: { x: 0, y: 0, z: 0 }, fraction: 0 };
  return findPlaneCrossingInto(prev, next, planeZ, direction, out) ? out : null;
}

/** Applies an arcade table bounce in place. */
export function resolveTableBounce(ball: BallState, point: Vec3): void {
  ball.pos.x = point.x;
  ball.pos.y = TABLE.topY + TABLE.ballRadius;
  ball.pos.z = point.z;

  const rebound = Math.abs(ball.vel.y) * PHYSICS.tableRestitution;
  ball.vel.y = Math.max(rebound, PHYSICS.minTableBounceVy);
  ball.vel.x *= PHYSICS.tableFriction;
  ball.vel.z *= PHYSICS.tableFriction;

  ball.spin.x *= PHYSICS.spinBounceRetention;
  ball.spin.y *= PHYSICS.spinBounceRetention;
  ball.spin.z *= PHYSICS.spinBounceRetention;
}

/** Stops the ball at a terminal contact point (net or floor). */
export function stopBallAtPoint(ball: BallState, point: Vec3): void {
  ball.pos.x = point.x;
  ball.pos.y = point.y;
  ball.pos.z = point.z;
  ball.vel.x = 0;
  ball.vel.y = 0;
  ball.vel.z = 0;
  ball.spin.x = 0;
  ball.spin.y = 0;
  ball.spin.z = 0;
}
