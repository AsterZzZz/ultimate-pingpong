import {
  findNetHit,
  findPlaneCrossing,
  findTableBounce,
  integrateBall,
  resolveTableBounce,
} from './physics';
import { getTableSide } from './rules';
import { SIMULATION, TABLE } from './tuning';
import type { BallState, Side, Vec3 } from './types';

export interface InterceptPrediction {
  side: Side;
  /** Fixed simulation ticks from the current state until the strike plane. */
  ticksUntil: number;
  /** Predicted ball position on the strike plane. */
  position: Vec3;
}

/**
 * Simulates a copy of the ball forward with the same physics as MatchEngine
 * until it crosses `side`'s strike plane after one valid bounce on that half.
 * Returns null when the ball is heading away, dead, or will not produce a
 * legal intercept (net, out, own-half bounce, floor, second bounce).
 */
export function predictIntercept(
  ball: BallState,
  side: Side,
  maxTicks = 360,
): InterceptPrediction | null {
  if (!ball.live || ball.lastHitter === side || ball.strikeZonePassed) {
    return null;
  }
  if (ball.bouncesSinceHit > 1) {
    return null;
  }

  const probe: BallState = {
    pos: { ...ball.pos },
    vel: { ...ball.vel },
    spin: { ...ball.spin },
    live: true,
    lastHitter: ball.lastHitter,
    bouncesSinceHit: ball.bouncesSinceHit,
    lastBounceSide: ball.lastBounceSide,
    isSmash: ball.isSmash,
    strikeZonePassed: false,
    power: ball.power,
    aimPrecision: ball.aimPrecision,
  };

  const planeZ = side === 'player' ? TABLE.strikeZoneZ : -TABLE.strikeZoneZ;
  const direction: 1 | -1 = side === 'player' ? 1 : -1;
  const floorContactY = TABLE.floorY + TABLE.ballRadius;

  for (let ticks = 1; ticks <= maxTicks; ticks += 1) {
    const prev: Vec3 = { ...probe.pos };
    integrateBall(probe, SIMULATION.fixedDt);
    const next = probe.pos;

    const netHit = findNetHit(prev, next);
    const tableHit = findTableBounce(prev, next);

    if (netHit && (!tableHit || netHit.fraction <= tableHit.fraction)) {
      return null;
    }

    if (tableHit) {
      const bounceSide = getTableSide(tableHit.point.z);
      probe.bouncesSinceHit += 1;
      probe.lastBounceSide = bounceSide;
      resolveTableBounce(probe, tableHit.point);

      if (probe.lastHitter && bounceSide === probe.lastHitter) {
        return null;
      }
      if (probe.bouncesSinceHit > 1) {
        return null;
      }
      continue;
    }

    if (probe.pos.y <= floorContactY) {
      return null;
    }

    const crossing = findPlaneCrossing(prev, next, planeZ, direction);
    if (crossing) {
      const validBounce = probe.bouncesSinceHit === 1 && probe.lastBounceSide === side;
      if (!validBounce) {
        return null;
      }
      if (
        crossing.point.y < TABLE.strikeZoneMinY ||
        crossing.point.y > TABLE.strikeZoneMaxY
      ) {
        return null;
      }
      return { side, ticksUntil: ticks, position: { ...crossing.point } };
    }
  }

  return null;
}
