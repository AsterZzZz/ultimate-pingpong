import { describe, expect, it } from 'vitest';
import { solveMishit, solveShot } from './shot';
import type { ShotRequest } from './shot';
import { PHYSICS, TABLE } from './tuning';

const minNetY =
  TABLE.topY + TABLE.netHeight + TABLE.ballRadius + PHYSICS.hit.netClearanceMargin;

const baseRequest: ShotRequest = {
  from: { x: 0, y: 0.5, z: TABLE.strikeZoneZ },
  side: 'player',
  aimTarget: { x: -0.3, z: -0.9 },
  shot: 'RETURN',
  grade: 'GOOD',
  tier: 'NORMAL',
  power: 0.45,
  errorX: 0,
  errorZ: 0,
};

describe('solveShot', () => {
  it('solves a clean GOOD return to the legal target with net clearance', () => {
    const solution = solveShot(baseRequest);

    expect(solution.target).toEqual({
      x: -0.3,
      y: TABLE.topY + TABLE.ballRadius,
      z: -0.9,
    });
    expect(solution.velocity.z).toBeLessThan(0);
    expect(solution.velocity.y).toBeGreaterThan(0);
    expect(solution.power).toBeCloseTo(0.45, 8);
    expect(solution.isSmash).toBe(false);
    expect(solution.netClearanceY).toBeGreaterThanOrEqual(minNetY - 1e-6);
    expect(solution.spin.x).toBeLessThan(0);
    expect(Math.abs(solution.spin.x)).toBeCloseTo(PHYSICS.hit.spinReturn, 8);
  });

  it('boosts a PERFECT_RETURN slightly in speed, power, and spin', () => {
    const solution = solveShot({
      ...baseRequest,
      grade: 'PERFECT',
      tier: 'PERFECT_RETURN',
    });

    expect(solution.power).toBeGreaterThanOrEqual(0.65);
    expect(solution.flightTime).toBeCloseTo(PHYSICS.hit.perfectReturnFlightTime, 8);
    expect(Math.abs(solution.spin.x)).toBeCloseTo(PHYSICS.hit.spinPerfectReturn, 8);
    expect(solution.netClearanceY).toBeGreaterThanOrEqual(minNetY - 1e-6);
  });

  it('solves a charged SMASH with flatter flight and power-scaled spin', () => {
    const solution = solveShot({
      ...baseRequest,
      shot: 'SMASH',
      power: 1,
    });

    expect(solution.isSmash).toBe(true);
    expect(solution.flightTime).toBeCloseTo(PHYSICS.hit.smashFlightTimeMin, 8);
    expect(solution.flightTime).toBeLessThan(PHYSICS.hit.returnFlightTime);
    expect(solution.power).toBeCloseTo(1, 8);
    expect(Math.abs(solution.spin.x)).toBeCloseTo(
      PHYSICS.hit.spinSmashBase + PHYSICS.hit.spinSmashBonus,
      8,
    );
    expect(solution.netClearanceY).toBeGreaterThanOrEqual(minNetY - 1e-6);
  });

  it('raises the arc until a low-contact smash clears the net', () => {
    const solution = solveShot({
      ...baseRequest,
      from: { x: 0, y: 0.06, z: TABLE.strikeZoneZ },
      aimTarget: { x: 0, z: -0.4 },
      shot: 'SMASH',
      power: 1,
    });

    expect(solution.netClearanceY).toBeGreaterThanOrEqual(minNetY - 1e-6);
    expect(solution.flightTime).toBeGreaterThan(PHYSICS.hit.smashFlightTimeMin);
  });

  it('applies seeded placement error and power loss only on EARLY/LATE timing', () => {
    const high = solveShot({
      ...baseRequest,
      grade: 'EARLY',
      errorX: 1,
      errorZ: 1,
    });
    const low = solveShot({
      ...baseRequest,
      grade: 'LATE',
      errorX: -1,
      errorZ: -1,
    });

    expect(high.target.x).toBeGreaterThan(low.target.x);
    expect(Math.abs(high.target.z)).toBeGreaterThan(Math.abs(low.target.z));
    expect(high.power).toBeLessThan(baseRequest.power);
    expect(high.flightTime).toBeGreaterThan(PHYSICS.hit.returnFlightTime);
    expect(Math.abs(high.spin.x)).toBeCloseTo(PHYSICS.hit.spinWeak, 8);
    expect(high.isSmash).toBe(false);
  });

  it('allows bad timing error to push the target outside the table', () => {
    const weak = solveShot({
      ...baseRequest,
      aimTarget: { x: 0.72, z: -1.25 },
      grade: 'EARLY',
      errorX: 1,
      errorZ: 1,
    });

    expect(weak.target.x).toBeGreaterThan(TABLE.halfWidth);
    expect(Math.abs(weak.target.z)).toBeGreaterThan(TABLE.halfLength);
  });

  it('clamps GOOD/PERFECT aim to the legal target zone', () => {
    const good = solveShot({
      ...baseRequest,
      aimTarget: { x: 10, z: -10 },
    });
    const perfect = solveShot({
      ...baseRequest,
      grade: 'PERFECT',
      tier: 'PERFECT_RETURN',
      aimTarget: { x: -10, z: -0.05 },
    });

    expect(good.target.x).toBeCloseTo(PHYSICS.hit.targetMaxX, 8);
    expect(good.target.z).toBeCloseTo(-PHYSICS.hit.targetMaxDepth, 8);
    expect(perfect.target.x).toBeCloseTo(-PHYSICS.hit.targetMaxX, 8);
    expect(perfect.target.z).toBeCloseTo(-PHYSICS.hit.targetMinDepth, 8);
  });

  it('makes PERFECT_COUNTER the fastest full-power return', () => {
    const solution = solveShot({
      ...baseRequest,
      grade: 'PERFECT',
      tier: 'PERFECT_COUNTER',
      power: 0.45,
    });

    expect(solution.power).toBeCloseTo(1, 8);
    expect(solution.flightTime).toBeCloseTo(PHYSICS.hit.counterFlightTime, 8);
    expect(solution.isSmash).toBe(true);
    expect(Math.abs(solution.spin.x)).toBeCloseTo(PHYSICS.hit.spinCounter, 8);
    expect(solution.netClearanceY).toBeGreaterThanOrEqual(minNetY - 1e-6);
  });

  it('solves a mishit into the net low over the middle of the table', () => {
    const solution = solveMishit({
      from: { x: 0.1, y: 0.45, z: TABLE.strikeZoneZ },
      side: 'player',
      kindRoll: 0.1,
      lateralRoll: 0.5,
      depthRoll: 0.5,
    });

    expect(solution.kind).toBe('net');
    expect(solution.target.z).toBe(0);
    expect(solution.target.y).toBeLessThan(TABLE.netHeight);
    expect(solution.velocity.z).toBeLessThan(0);
    expect(Math.abs(solution.target.x)).toBeLessThanOrEqual(TABLE.halfWidth);
  });

  it('solves a mishit back onto the hitter own half', () => {
    const player = solveMishit({
      from: { x: 0.1, y: 0.45, z: TABLE.strikeZoneZ },
      side: 'player',
      kindRoll: 0.9,
      lateralRoll: 1,
      depthRoll: 0.2,
    });
    const rival = solveMishit({
      from: { x: 0.1, y: 0.45, z: -TABLE.strikeZoneZ },
      side: 'rival',
      kindRoll: 0.9,
      lateralRoll: 0,
      depthRoll: 0.8,
    });

    expect(player.kind).toBe('own_half');
    expect(player.target.z).toBeGreaterThan(0);
    expect(player.target.z).toBeLessThanOrEqual(TABLE.halfLength);
    expect(player.target.x).toBeGreaterThan(0.1);

    expect(rival.kind).toBe('own_half');
    expect(rival.target.z).toBeLessThan(0);
    expect(rival.target.z).toBeGreaterThanOrEqual(-TABLE.halfLength);
    expect(rival.target.x).toBeLessThan(0.1);
    expect(rival.velocity.z).toBeGreaterThan(0);
  });

  it('mirrors target half and spin direction for a rival return', () => {
    const solution = solveShot({
      ...baseRequest,
      side: 'rival',
      from: { x: 0, y: 0.5, z: -TABLE.strikeZoneZ },
      aimTarget: { x: 0.2, z: 0.8 },
    });

    expect(solution.target.z).toBeCloseTo(0.8, 8);
    expect(solution.velocity.z).toBeGreaterThan(0);
    expect(solution.spin.x).toBeGreaterThan(0);
  });
});
