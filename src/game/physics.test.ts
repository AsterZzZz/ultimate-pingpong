import { describe, expect, it } from 'vitest';
import {
  findNetHit,
  findPlaneCrossing,
  findTableBounce,
  integrateBall,
  resolveTableBounce,
  stopBallAtPoint,
} from './physics';
import { PHYSICS, TABLE } from './tuning';
import type { BallState } from './types';

function makeBall(overrides: Partial<BallState> = {}): BallState {
  return {
    pos: { x: 0, y: 1, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    spin: { x: 0, y: 0, z: 0 },
    live: true,
    lastHitter: null,
    bouncesSinceHit: 0,
    lastBounceSide: null,
    isSmash: false,
    strikeZonePassed: false,
    power: 0,
    aimPrecision: 0,
    ...overrides,
  };
}

const contactY = TABLE.topY + TABLE.ballRadius;

describe('integrateBall', () => {
  it('applies gravity, drag, and spin decay', () => {
    const ball = makeBall({
      pos: { x: 0, y: 1, z: 0 },
      vel: { x: 1, y: 0, z: 0 },
      spin: { x: 2, y: 0, z: 0 },
    });

    integrateBall(ball, 1 / 120);

    expect(ball.vel.y).toBeLessThan(0);
    expect(ball.pos.y).toBeLessThan(1);
    expect(ball.pos.x).toBeGreaterThan(0);
    expect(ball.vel.x).toBeLessThan(1);
    expect(Math.abs(ball.spin.x)).toBeLessThan(2);
  });

  it('curves the ball when spin is perpendicular to velocity', () => {
    const curving = makeBall({
      pos: { x: 0, y: 1, z: 0 },
      vel: { x: 1, y: 0, z: 0 },
      spin: { x: 0, y: 2, z: 0 },
    });
    const straight = makeBall({
      pos: { x: 0, y: 1, z: 0 },
      vel: { x: 1, y: 0, z: 0 },
    });

    integrateBall(curving, 1 / 120);
    integrateBall(straight, 1 / 120);

    expect(curving.vel.z).toBeLessThan(straight.vel.z);
  });

  it('does nothing for a dead ball', () => {
    const ball = makeBall({
      pos: { x: 0, y: 1, z: 0 },
      vel: { x: 1, y: 1, z: 1 },
      live: false,
    });
    integrateBall(ball, 1 / 120);
    expect(ball.pos).toEqual({ x: 0, y: 1, z: 0 });
    expect(ball.vel).toEqual({ x: 1, y: 1, z: 1 });
  });
});

describe('findTableBounce', () => {
  it('detects a descending crossing inside the table', () => {
    const hit = findTableBounce(
      { x: 0, y: contactY + 0.1, z: 0.6 },
      { x: 0.1, y: contactY - 0.1, z: 0.7 },
    );

    expect(hit).not.toBeNull();
    expect(hit?.fraction).toBeCloseTo(0.5, 8);
    expect(hit?.point.y).toBeCloseTo(contactY, 8);
    expect(hit?.point.x).toBeCloseTo(0.05, 8);
    expect(hit?.point.z).toBeCloseTo(0.65, 8);
  });

  it('rejects crossings outside the table, ascending motion, and below-plane motion', () => {
    expect(
      findTableBounce(
        { x: TABLE.halfWidth + 0.2, y: contactY + 0.1, z: 0 },
        { x: TABLE.halfWidth + 0.2, y: contactY - 0.1, z: 0 },
      ),
    ).toBeNull();
    expect(
      findTableBounce({ x: 0, y: contactY - 0.1, z: 0 }, { x: 0, y: contactY + 0.1, z: 0 }),
    ).toBeNull();
    expect(findTableBounce({ x: 0, y: -0.3, z: 0 }, { x: 0, y: -0.5, z: 0 })).toBeNull();
  });
});

describe('findNetHit', () => {
  it('detects a low ball crossing the net plane within the net width', () => {
    const hit = findNetHit({ x: 0, y: 0.1, z: 0.1 }, { x: 0.2, y: 0.1, z: -0.2 });

    expect(hit).not.toBeNull();
    expect(hit?.fraction).toBeCloseTo(1 / 3, 8);
    expect(hit?.point.z).toBeCloseTo(0, 8);
    expect(hit?.point.x).toBeCloseTo(0.2 / 3, 8);
  });

  it('rejects balls that clear the net, miss the net width, or do not cross', () => {
    const aboveNet = TABLE.topY + TABLE.netHeight + TABLE.ballRadius + 0.1;
    expect(findNetHit({ x: 0, y: aboveNet, z: 0.1 }, { x: 0, y: aboveNet, z: -0.1 })).toBeNull();
    expect(
      findNetHit(
        { x: TABLE.halfWidth + TABLE.ballRadius + 0.1, y: 0.1, z: 0.1 },
        { x: TABLE.halfWidth + TABLE.ballRadius + 0.1, y: 0.1, z: -0.1 },
      ),
    ).toBeNull();
    expect(findNetHit({ x: 0, y: 0.1, z: 0.1 }, { x: 0, y: 0.1, z: 0.2 })).toBeNull();
  });
});

describe('findPlaneCrossing', () => {
  it('detects crossings in the requested direction at the exact plane', () => {
    const playerStrike = findPlaneCrossing(
      { x: 0, y: 0.4, z: 1.8 },
      { x: 0.2, y: 0.5, z: 2.0 },
      TABLE.strikeZoneZ,
      1,
    );
    expect(playerStrike).not.toBeNull();
    expect(playerStrike?.fraction).toBeCloseTo(0.75, 8);
    expect(playerStrike?.point.z).toBeCloseTo(TABLE.strikeZoneZ, 8);
    expect(playerStrike?.point.y).toBeCloseTo(0.475, 8);

    const rivalStrike = findPlaneCrossing(
      { x: 0, y: 0.4, z: -1.8 },
      { x: 0, y: 0.5, z: -2.0 },
      -TABLE.strikeZoneZ,
      -1,
    );
    expect(rivalStrike?.point.z).toBeCloseTo(-TABLE.strikeZoneZ, 8);
  });

  it('rejects wrong-direction crossings and non-crossings', () => {
    expect(
      findPlaneCrossing({ x: 0, y: 0, z: 2.0 }, { x: 0, y: 0, z: 1.8 }, TABLE.strikeZoneZ, 1),
    ).toBeNull();
    expect(
      findPlaneCrossing({ x: 0, y: 0, z: 1.0 }, { x: 0, y: 0, z: 1.2 }, TABLE.strikeZoneZ, 1),
    ).toBeNull();
  });
});

describe('resolveTableBounce and stopBallAtPoint', () => {
  it('reflects vertical velocity with restitution, friction, and spin retention', () => {
    const ball = makeBall({
      pos: { x: 0, y: 0.2, z: 0.5 },
      vel: { x: 2, y: -3, z: -4 },
      spin: { x: 2, y: 0, z: 0 },
    });

    resolveTableBounce(ball, { x: 0.1, y: contactY, z: 0.6 });

    expect(ball.pos).toEqual({ x: 0.1, y: contactY, z: 0.6 });
    expect(ball.vel.y).toBeCloseTo(3 * PHYSICS.tableRestitution, 8);
    expect(ball.vel.x).toBeCloseTo(2 * PHYSICS.tableFriction, 8);
    expect(ball.vel.z).toBeCloseTo(-4 * PHYSICS.tableFriction, 8);
    expect(ball.spin.x).toBeCloseTo(2 * PHYSICS.spinBounceRetention, 8);
  });

  it('enforces a minimum rebound so slow balls do not stick to the table', () => {
    const ball = makeBall({ vel: { x: 0, y: -0.1, z: 0 } });
    resolveTableBounce(ball, { x: 0, y: contactY, z: 0 });
    expect(ball.vel.y).toBe(PHYSICS.minTableBounceVy);
  });

  it('stops the ball completely at a terminal contact point', () => {
    const ball = makeBall({
      pos: { x: 1, y: 2, z: 3 },
      vel: { x: 4, y: 5, z: 6 },
      spin: { x: 1, y: 1, z: 1 },
    });

    stopBallAtPoint(ball, { x: 0.5, y: 0.05, z: 2 });

    expect(ball.pos).toEqual({ x: 0.5, y: 0.05, z: 2 });
    expect(ball.vel).toEqual({ x: 0, y: 0, z: 0 });
    expect(ball.spin).toEqual({ x: 0, y: 0, z: 0 });
  });
});
