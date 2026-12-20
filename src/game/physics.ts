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

function pointAtFraction(prev: Vec3, next: Vec3, fraction: number): Vec3 {
  return {
    x: lerp(prev.x, next.x, fraction),
    y: lerp(prev.y, next.y, fraction),
    z: lerp(prev.z, next.z, fraction),
  };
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
 * Swept tabletop contact: descending ball crosses the contact plane with
 * center at topY + ballRadius. Returns the first contact inside table bounds.
 */
export function findTableBounce(prev: Vec3, next: Vec3): CollisionPoint | null {
  const contactY = TABLE.topY + TABLE.ballRadius;
  if (next.y >= prev.y || prev.y < contactY) {
    return null;
  }

  const fraction = crossingFraction(prev.y, next.y, contactY);
  if (fraction === null) {
    return null;
  }

  const point = pointAtFraction(prev, next, fraction);
  if (Math.abs(point.x) > TABLE.halfWidth || Math.abs(point.z) > TABLE.halfLength) {
    return null;
  }

  return { point: { ...point, y: contactY }, fraction };
}

/**
 * Swept net contact: ball crosses the z = 0 plane within the net span.
 * Balls clearing the net top are unaffected.
 */
export function findNetHit(prev: Vec3, next: Vec3): CollisionPoint | null {
  const crossed =
    (prev.z > 0 && next.z <= 0) || (prev.z < 0 && next.z >= 0) || prev.z === 0;
  if (!crossed) {
    return null;
  }

  const fraction = crossingFraction(prev.z, next.z, 0);
  if (fraction === null) {
    return null;
  }

  const point = pointAtFraction(prev, next, fraction);
  const netBottom = TABLE.topY - TABLE.ballRadius;
  const netTop = TABLE.topY + TABLE.netHeight + TABLE.ballRadius;
  const withinWidth = Math.abs(point.x) <= TABLE.halfWidth + TABLE.ballRadius;

  if (!withinWidth || point.y < netBottom || point.y > netTop) {
    return null;
  }

  return { point, fraction };
}

/**
 * Finds the crossing of a vertical plane at `planeZ`.
 * direction +1: moving toward +Z; direction -1: moving toward -Z.
 */
export function findPlaneCrossing(
  prev: Vec3,
  next: Vec3,
  planeZ: number,
  direction: 1 | -1,
): CollisionPoint | null {
  const crossed =
    direction === 1 ? prev.z < planeZ && next.z >= planeZ : prev.z > planeZ && next.z <= planeZ;
  if (!crossed) {
    return null;
  }

  const fraction = crossingFraction(prev.z, next.z, planeZ);
  if (fraction === null) {
    return null;
  }

  return { point: pointAtFraction(prev, next, fraction), fraction };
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
