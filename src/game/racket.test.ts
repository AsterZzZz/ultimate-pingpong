import { describe, expect, it } from 'vitest';
import {
  createRacket,
  isWithinRacketReach,
  setRacketTarget,
  stepRacket,
} from './racket';
import { RACKET, TABLE } from './tuning';

describe('racket auto-positioning', () => {
  it('creates idle rackets on each side strike plane', () => {
    const player = createRacket('player');
    const rival = createRacket('rival');

    expect(player.pos).toEqual({ x: 0, y: RACKET.idleY, z: TABLE.strikeZoneZ });
    expect(rival.pos).toEqual({ x: 0, y: RACKET.idleY, z: -TABLE.strikeZoneZ });
    expect(player.swing).toBe('idle');
    expect(player.smashChargeMs).toBe(0);
  });

  it('clamps intercept targets to the reachable zone', () => {
    const racket = createRacket('player');

    setRacketTarget(racket, { x: 99, y: 99, z: -5 });
    expect(racket.target).toEqual({
      x: RACKET.reachX,
      y: RACKET.maxY,
      z: TABLE.strikeZoneZ,
    });

    setRacketTarget(racket, { x: -99, y: -99, z: 5 });
    expect(racket.target).toEqual({
      x: -RACKET.reachX,
      y: RACKET.minY,
      z: TABLE.strikeZoneZ,
    });
  });

  it('moves toward the target with bounded speed and acceleration', () => {
    const racket = createRacket('player');
    setRacketTarget(racket, { x: 1.2, y: 1.4, z: 0 });

    let previousVel = { ...racket.vel };
    let previousPos = { ...racket.pos };

    for (let tick = 0; tick < 80; tick += 1) {
      stepRacket(racket, 1 / 120);

      const speed = Math.hypot(racket.vel.x, racket.vel.y);
      expect(speed).toBeLessThanOrEqual(RACKET.maxSpeed + 1e-6);

      const acceleration =
        Math.hypot(racket.vel.x - previousVel.x, racket.vel.y - previousVel.y) * 120;
      expect(acceleration).toBeLessThanOrEqual(RACKET.acceleration + 1e-4);

      const displacement =
        Math.hypot(racket.pos.x - previousPos.x, racket.pos.y - previousPos.y) * 120;
      expect(displacement).toBeLessThanOrEqual(RACKET.maxSpeed + 1e-4);

      previousVel = { ...racket.vel };
      previousPos = { ...racket.pos };
    }

    expect(Math.abs(racket.pos.x - 1.2)).toBeLessThan(0.03);
    expect(Math.abs(racket.pos.y - 1.4)).toBeLessThan(0.03);
    expect(racket.pos.z).toBe(TABLE.strikeZoneZ);
    expect(racket.vel.z).toBe(0);
  });

  it('checks hitbox reach in the strike plane against the contact radius', () => {
    const racket = createRacket('player');
    const planeZ = TABLE.strikeZoneZ;

    expect(
      isWithinRacketReach(racket, { x: 0.2, y: RACKET.idleY, z: planeZ }),
    ).toBe(true);
    expect(
      isWithinRacketReach(racket, {
        x: RACKET.contactRadius - 0.01,
        y: RACKET.idleY,
        z: planeZ,
      }),
    ).toBe(true);
    expect(
      isWithinRacketReach(racket, {
        x: RACKET.contactRadius + 0.02,
        y: RACKET.idleY,
        z: planeZ,
      }),
    ).toBe(false);
    expect(
      isWithinRacketReach(racket, {
        x: 0,
        y: RACKET.idleY + RACKET.contactRadius + 0.02,
        z: planeZ,
      }),
    ).toBe(false);
  });

  it('caps movement speed to an optional adaptive maxSpeed', () => {
    const racket = createRacket('rival');
    setRacketTarget(racket, { x: 1.2, y: 1.4, z: 0 });

    for (let tick = 0; tick < 300; tick += 1) {
      stepRacket(racket, 1 / 120, 2.0);
      expect(Math.hypot(racket.vel.x, racket.vel.y)).toBeLessThanOrEqual(2.0 + 1e-6);
    }
    expect(racket.pos.x).toBeCloseTo(1.2, 2);
    expect(racket.pos.y).toBeCloseTo(1.4, 2);
  });

  it('returns to idle when the target is cleared', () => {
    const racket = createRacket('player');
    setRacketTarget(racket, { x: 1.2, y: 1.4, z: 0 });
    for (let tick = 0; tick < 80; tick += 1) {
      stepRacket(racket, 1 / 120);
    }

    setRacketTarget(racket, null);
    for (let tick = 0; tick < 200; tick += 1) {
      stepRacket(racket, 1 / 120);
    }

    expect(racket.target.x).toBe(0);
    expect(racket.target.y).toBe(RACKET.idleY);
    expect(Math.abs(racket.pos.x)).toBeLessThan(0.02);
    expect(Math.abs(racket.pos.y - RACKET.idleY)).toBeLessThan(0.02);
  });
});
