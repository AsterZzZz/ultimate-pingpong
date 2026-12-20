import { describe, expect, it } from 'vitest';
import {
  clampAimTarget,
  getPreferredAimDistance,
  getPreferredAimPrecision,
  isAimAligned,
  raycastAimTarget,
} from './aim';
import { AIM, PHYSICS, TABLE } from './tuning';
import type { Vec3 } from './types';

const reticleY = TABLE.topY + TABLE.ballRadius;

describe('clampAimTarget', () => {
  it('clamps lateral position and depth into the opponent legal zone', () => {
    expect(clampAimTarget('player', { x: 5, z: -10 })).toEqual({
      x: PHYSICS.hit.targetMaxX,
      z: -PHYSICS.hit.targetMaxDepth,
    });
    expect(clampAimTarget('rival', { x: -5, z: -0.05 })).toEqual({
      x: -PHYSICS.hit.targetMaxX,
      z: PHYSICS.hit.targetMinDepth,
    });
    expect(clampAimTarget('player', { x: 0.2, z: -0.8 })).toEqual({ x: 0.2, z: -0.8 });
  });
});

describe('raycastAimTarget', () => {
  const origin: Vec3 = { x: 0, y: 2.6, z: 5.4 };

  function rayTo(point: Vec3, from: Vec3 = origin): Vec3 {
    return { x: point.x - from.x, y: point.y - from.y, z: point.z - from.z };
  }

  it('lands on the requested reticle-plane point', () => {
    const point: Vec3 = { x: -0.3, y: reticleY, z: -0.8 };
    const result = raycastAimTarget(origin, rayTo(point), 'player');

    expect(result?.x).toBeCloseTo(-0.3, 6);
    expect(result?.z).toBeCloseTo(-0.8, 6);
  });

  it('clamps mouse rays that hit outside the legal opposing zone', () => {
    const point: Vec3 = { x: 4, y: reticleY, z: -6 };
    const result = raycastAimTarget(origin, rayTo(point), 'player');

    expect(result).toEqual({
      x: PHYSICS.hit.targetMaxX,
      z: -PHYSICS.hit.targetMaxDepth,
    });
  });

  it('mirrors the target half for the rival shooter', () => {
    const rivalOrigin: Vec3 = { x: 0, y: 2.6, z: -5.4 };
    const point: Vec3 = { x: 0.2, y: reticleY, z: 0.7 };
    const result = raycastAimTarget(rivalOrigin, rayTo(point, rivalOrigin), 'rival');

    expect(result?.x).toBeCloseTo(0.2, 6);
    expect(result?.z).toBeCloseTo(0.7, 6);
  });

  it('rejects rays that are parallel, point upward, start below, or contain NaN', () => {
    expect(raycastAimTarget(origin, { x: 0, y: 0, z: -1 }, 'player')).toBeNull();
    expect(raycastAimTarget(origin, { x: 0, y: 1, z: -1 }, 'player')).toBeNull();
    expect(
      raycastAimTarget({ x: 0, y: -1, z: 5 }, { x: 0, y: -1, z: -1 }, 'player'),
    ).toBeNull();
    expect(
      raycastAimTarget(origin, { x: Number.NaN, y: -1, z: 0 }, 'player'),
    ).toBeNull();
  });
});

describe('preferred aim marker', () => {
  const center = { x: AIM.preferredX, z: -AIM.preferredDepth };

  it('reports alignment only while the reticle is on the small marker', () => {
    expect(isAimAligned(center)).toBe(true);
    const inside = AIM.markerOuterRadius * 0.7;
    expect(isAimAligned({ x: AIM.preferredX + inside, z: -AIM.preferredDepth })).toBe(true);
    expect(isAimAligned({ x: AIM.preferredX, z: -AIM.preferredDepth + inside })).toBe(true);

    expect(isAimAligned({ x: AIM.markerOuterRadius + 0.005, z: -AIM.preferredDepth })).toBe(false);
    expect(isAimAligned({ x: AIM.preferredX, z: -AIM.preferredDepth + AIM.markerOuterRadius + 0.005 })).toBe(false);
    expect(isAimAligned({ x: 0, z: -AIM.preferredDepth - 0.4 })).toBe(false);
  });

  it('grades precision from 1 at the marker center down to 0 at its edge', () => {
    expect(getPreferredAimDistance(center)).toBe(0);
    expect(getPreferredAimPrecision(center)).toBeCloseTo(1, 8);
    const halfway = { x: AIM.preferredX + AIM.markerOuterRadius * 0.5, z: -AIM.preferredDepth };
    expect(getPreferredAimPrecision(halfway)).toBeCloseTo(0.5, 8);
    const edge = { x: AIM.preferredX + AIM.markerOuterRadius, z: -AIM.preferredDepth };
    expect(getPreferredAimPrecision(edge)).toBe(0);
    expect(getPreferredAimPrecision({ x: 0.5, z: -0.8 })).toBe(0);
  });
});
