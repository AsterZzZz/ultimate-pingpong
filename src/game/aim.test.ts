import { describe, expect, it } from 'vitest';
import {
  clampAimTarget,
  getPreferredAimDistance,
  getPreferredAimPrecision,
  getPreferredMarkerTarget,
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
  const marker = { x: 0.25, z: -0.7 };

  it('generates deterministic per-turn marker targets inside the safe spawn bounds', () => {
    const seen = new Set<string>();
    for (let turn = 0; turn < 12; turn += 1) {
      const first = getPreferredMarkerTarget(42, turn);
      const second = getPreferredMarkerTarget(42, turn);
      expect(second).toEqual(first);
      expect(first.x).toBeGreaterThanOrEqual(AIM.spawnMinX);
      expect(first.x).toBeLessThanOrEqual(AIM.spawnMaxX);
      expect(-first.z).toBeGreaterThanOrEqual(AIM.spawnMinDepth);
      expect(-first.z).toBeLessThanOrEqual(AIM.spawnMaxDepth);
      // Legal aim zone and reachable after counter-steer.
      expect(Math.abs(first.x)).toBeLessThanOrEqual(PHYSICS.hit.targetMaxX);
      expect(Math.abs(first.x)).toBeLessThanOrEqual(0.4 / 0.62);
      seen.add(`${first.x.toFixed(4)},${first.z.toFixed(4)}`);
    }
    expect(seen.size).toBe(12);
    expect(getPreferredMarkerTarget(43, 0)).not.toEqual(getPreferredMarkerTarget(42, 0));
  });

  it('reports alignment only while the reticle is on the small marker', () => {
    expect(isAimAligned(marker, marker)).toBe(true);
    const inside = AIM.markerOuterRadius * 0.7;
    expect(isAimAligned({ x: marker.x + inside, z: marker.z }, marker)).toBe(true);
    expect(isAimAligned({ x: marker.x, z: marker.z + inside }, marker)).toBe(true);

    expect(isAimAligned({ x: marker.x + AIM.markerOuterRadius + 0.005, z: marker.z }, marker)).toBe(
      false,
    );
    expect(isAimAligned({ x: marker.x, z: marker.z + AIM.markerOuterRadius + 0.005 }, marker)).toBe(
      false,
    );
    expect(isAimAligned({ x: 0, z: -0.8 }, marker)).toBe(false);
  });

  it('grades precision from 1 at the marker center down to 0 at its edge', () => {
    expect(getPreferredAimDistance(marker, marker)).toBe(0);
    expect(getPreferredAimPrecision(marker, marker)).toBeCloseTo(1, 8);
    const halfway = { x: marker.x + AIM.markerOuterRadius * 0.5, z: marker.z };
    expect(getPreferredAimPrecision(halfway, marker)).toBeCloseTo(0.5, 8);
    const edge = { x: marker.x + AIM.markerOuterRadius, z: marker.z };
    expect(getPreferredAimPrecision(edge, marker)).toBeCloseTo(0, 8);
    expect(getPreferredAimPrecision({ x: 0.5, z: -0.8 }, marker)).toBe(0);
  });
});
