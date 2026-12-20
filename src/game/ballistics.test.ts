import { describe, expect, it } from 'vitest';
import { solveBallisticVelocity } from './ballistics';

describe('solveBallisticVelocity', () => {
  it('produces a gravity-only arc that reaches the target at the requested time', () => {
    const from = { x: -0.2, y: 0.55, z: 1.7 };
    const to = { x: 0.3, y: 0.05, z: -0.7 };
    const flightTime = 0.64;
    const gravity = 9.8;

    const velocity = solveBallisticVelocity(from, to, flightTime, gravity);
    const landing = {
      x: from.x + velocity.x * flightTime,
      y: from.y + velocity.y * flightTime - 0.5 * gravity * flightTime * flightTime,
      z: from.z + velocity.z * flightTime,
    };

    expect(landing.x).toBeCloseTo(to.x, 8);
    expect(landing.y).toBeCloseTo(to.y, 8);
    expect(landing.z).toBeCloseTo(to.z, 8);
  });

  it('guards against a zero flight time', () => {
    const velocity = solveBallisticVelocity(
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 0, z: -1 },
      0,
      9.8,
    );
    expect(Number.isFinite(velocity.x)).toBe(true);
    expect(Number.isFinite(velocity.y)).toBe(true);
    expect(Number.isFinite(velocity.z)).toBe(true);
  });
});
