import { describe, expect, it } from 'vitest';
import { AdditiveBlending, DynamicDrawUsage } from 'three';
import type { BufferAttribute } from 'three';
import {
  COMET_HEAD_FRAGMENT_SHADER,
  COMET_TRAIL,
  COMET_TRAIL_FRAGMENT_SHADER,
  COMET_TRAIL_VERTEX_SHADER,
  createCometHeadMaterial,
  createCometTrailGeometry,
  createCometTrailMaterial,
  getCometTrailDuration,
  getCometTrailProfile,
} from './cometTrailStyle';

describe('flowing comet trail (TASK-020C / TASK-020D)', () => {
  it('maps speed and power to a clamped, rising trail profile and duration', () => {
    const slow = getCometTrailProfile(0, 0);
    const min = getCometTrailProfile(COMET_TRAIL.minSpeed, 0.2);
    const fast = getCometTrailProfile(COMET_TRAIL.fullSpeed, 1);
    const faster = getCometTrailProfile(COMET_TRAIL.fullSpeed + 20, 1);

    expect(slow.visible).toBe(false);
    expect(min.visible).toBe(true);
    expect(fast.visible).toBe(true);
    expect(fast.length).toBeGreaterThan(min.length);
    expect(fast.length).toBeCloseTo(COMET_TRAIL.lengthMax, 8);
    expect(faster.length).toBeCloseTo(COMET_TRAIL.lengthMax, 8);
    expect(fast.heat).toBeGreaterThan(min.heat);
    expect(fast.intensity).toBeGreaterThan(min.intensity);
    expect(getCometTrailProfile(Number.NaN, Number.NaN).visible).toBe(false);

    // TASK-020D dims the trail so it no longer washes the scene out.
    expect(fast.intensity).toBeLessThanOrEqual(0.8);
    expect(COMET_TRAIL.headIntensity).toBeLessThan(0.7);

    expect(getCometTrailDuration(1.2, 6)).toBeCloseTo(0.2, 8);
    expect(getCometTrailDuration(0.01, 9.5)).toBe(COMET_TRAIL.minTrailDuration);
    expect(getCometTrailDuration(50, 0.6)).toBe(COMET_TRAIL.maxTrailDuration);
    expect(getCometTrailDuration(Number.NaN, Number.NaN)).toBe(
      COMET_TRAIL.minTrailDuration,
    );
  });

  it('keeps the palette dim (only the head core crosses the bloom cut) and builds a dynamic ribbon', () => {
    const luminance = (rgb: readonly [number, number, number]) =>
      0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];

    expect(luminance(COMET_TRAIL.headCoreColor)).toBeGreaterThan(1.05);
    expect(luminance(COMET_TRAIL.headCoreColor)).toBeLessThan(1.4);
    for (const rgb of [
      COMET_TRAIL.headHaloColor,
      COMET_TRAIL.bodyOrange,
      COMET_TRAIL.bodyPink,
      COMET_TRAIL.tailViolet,
    ]) {
      expect(luminance(rgb)).toBeLessThan(1.05);
      expect(Math.max(...rgb)).toBeLessThan(2);
    }
    expect(COMET_TRAIL.lengthMax).toBeGreaterThan(COMET_TRAIL.lengthMin);
    expect(COMET_TRAIL.width).toBeGreaterThan(0);
    expect(COMET_TRAIL.headSize).toBeGreaterThan(0);
    expect(COMET_TRAIL.ribbonPoints).toBeGreaterThan(3);
    expect(COMET_TRAIL.sampleCapacity).toBeGreaterThan(COMET_TRAIL.ribbonPoints);

    const geometry = createCometTrailGeometry();
    const positions = geometry.getAttribute('position');
    const uvs = geometry.getAttribute('uv');
    const points = COMET_TRAIL.ribbonPoints;
    expect(positions.count).toBe(points * 2);
    expect(uvs.count).toBe(points * 2);
    expect((positions as BufferAttribute).usage).toBe(DynamicDrawUsage);
    expect(uvs.getX(0)).toBe(0);
    expect(uvs.getX(1)).toBe(1);
    expect(uvs.getY(0)).toBe(0);
    expect(uvs.getY(1)).toBe(0);
    expect(uvs.getY((points - 1) * 2)).toBe(1);
    expect(uvs.getY((points - 1) * 2 + 1)).toBe(1);
    expect(geometry.getIndex()?.count).toBe((points - 1) * 6);
    geometry.dispose();
  });

  it('uses additive procedural flame shaders with no textures', () => {
    expect(COMET_TRAIL_FRAGMENT_SHADER).toContain('float fbm(');
    expect(COMET_TRAIL_FRAGMENT_SHADER).toContain('uTime');
    expect(COMET_TRAIL_FRAGMENT_SHADER).toContain('uHeat');
    expect(COMET_TRAIL_FRAGMENT_SHADER).not.toContain('texture2D');
    expect(COMET_HEAD_FRAGMENT_SHADER).toContain('exp(');
    expect(COMET_HEAD_FRAGMENT_SHADER).not.toContain('texture2D');
    expect(COMET_TRAIL_VERTEX_SHADER).toContain('projectionMatrix');

    for (const material of [createCometTrailMaterial(), createCometHeadMaterial()]) {
      expect(material.blending).toBe(AdditiveBlending);
      expect(material.transparent).toBe(true);
      expect(material.depthWrite).toBe(false);
      expect(material.toneMapped).toBe(false);
      expect(material.uniforms.uOpacity.value).toBe(0);
      expect(material.uniforms.uTime.value).toBe(0);
      material.dispose();
    }
  });
});
