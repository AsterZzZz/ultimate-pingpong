import { describe, expect, it } from 'vitest';
import { AdditiveBlending } from 'three';
import {
  COMET_HEAD_FRAGMENT_SHADER,
  COMET_TRAIL,
  COMET_TRAIL_FRAGMENT_SHADER,
  COMET_TRAIL_VERTEX_SHADER,
  createCometHeadMaterial,
  createCometTrailGeometry,
  createCometTrailMaterial,
  getCometTrailProfile,
} from './cometTrailStyle';

describe('fiery comet trail (TASK-020C)', () => {
  it('maps speed and power to a clamped, rising trail profile', () => {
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
  });

  it('keeps the comet palette HDR and anchored to the head', () => {
    for (const rgb of [
      COMET_TRAIL.headCoreColor,
      COMET_TRAIL.headHaloColor,
      COMET_TRAIL.bodyOrange,
      COMET_TRAIL.bodyPink,
      COMET_TRAIL.tailViolet,
    ]) {
      expect(Math.max(...rgb)).toBeGreaterThan(1.05);
    }
    expect(COMET_TRAIL.lengthMax).toBeGreaterThan(COMET_TRAIL.lengthMin);
    expect(COMET_TRAIL.width).toBeGreaterThan(0);
    expect(COMET_TRAIL.headSize).toBeGreaterThan(0);

    const geometry = createCometTrailGeometry();
    const positions = geometry.getAttribute('position');
    const uvs = geometry.getAttribute('uv');
    expect(positions.count).toBe(4);
    expect(uvs.count).toBe(4);
    // Head edge sits at local y = 0 (ball position), tail extends to y = 1.
    expect(positions.getY(0)).toBe(0);
    expect(positions.getY(1)).toBe(0);
    expect(positions.getY(2)).toBe(1);
    expect(positions.getY(3)).toBe(1);
    expect(uvs.getY(0)).toBe(0);
    expect(uvs.getY(2)).toBe(1);
    expect(geometry.getIndex()?.count).toBe(6);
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
