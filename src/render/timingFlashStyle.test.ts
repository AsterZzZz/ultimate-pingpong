import { describe, expect, it } from 'vitest';
import { AdditiveBlending } from 'three';
import {
  createTimingFlashBeamGeometry,
  createTimingFlashMaterial,
  getTimingFlashState,
  TIMING_FLASH,
  TIMING_FLASH_BEAM_FRAGMENT_SHADER,
  TIMING_FLASH_BEAM_VERTEX_SHADER,
  TIMING_FLASH_BEAMS,
  TIMING_FLASH_HALO_FRAGMENT_SHADER,
} from './timingFlashStyle';

describe('golden timing flash style (TASK-020B)', () => {
  it('ramps up before the ideal tick, holds at the flash, and fades before contact', () => {
    expect(getTimingFlashState(100)).toMatchObject({ intensity: 0 });
    expect(getTimingFlashState(Number.NaN)).toMatchObject({ intensity: 0 });

    expect(getTimingFlashState(TIMING_FLASH.preTicks).intensity).toBe(0);
    const early = getTimingFlashState(TIMING_FLASH.preTicks - 1);
    const mid = getTimingFlashState(TIMING_FLASH.preTicks / 2);
    const peak = getTimingFlashState(0);
    expect(early.intensity).toBeGreaterThan(0);
    expect(mid.intensity).toBeGreaterThan(early.intensity);
    expect(peak.intensity).toBe(1);
    expect(peak.lengthFactor).toBe(1);
    expect(peak.haloFactor).toBe(1);
    expect(getTimingFlashState(-TIMING_FLASH.holdTicks).intensity).toBe(1);

    const fading = getTimingFlashState(-10);
    const faded = getTimingFlashState(TIMING_FLASH.fadeEndTicks);
    expect(fading.intensity).toBeGreaterThan(0);
    expect(fading.intensity).toBeLessThan(1);
    expect(faded.intensity).toBe(0);
    expect(getTimingFlashState(TIMING_FLASH.fadeEndTicks - 1).intensity).toBe(0);
  });

  it('keeps the flare HDR, longer horizontally, and free of ink backing', () => {
    expect(TIMING_FLASH.horizontalLength).toBeGreaterThan(
      TIMING_FLASH.verticalLength,
    );
    expect(TIMING_FLASH.glowWidth).toBeGreaterThan(TIMING_FLASH.coreWidth);
    expect(TIMING_FLASH.haloSize).toBeGreaterThan(0);

    const [coreR, coreG, coreB] = TIMING_FLASH.coreColor;
    expect(Math.max(coreR, coreG, coreB)).toBeGreaterThan(1.05);
    const [haloR, haloG, haloB] = TIMING_FLASH.haloColor;
    expect(Math.max(haloR, haloG, haloB)).toBeGreaterThan(1.05);
    // The outer glow stays below the bloom luminance cut so only the core blooms.
    const [glowR, glowG, glowB] = TIMING_FLASH.glowColor;
    const glowLuminance = 0.2126 * glowR + 0.7152 * glowG + 0.0722 * glowB;
    expect(glowLuminance).toBeLessThan(1.05);
  });

  it('builds one 4-beam buffer with uv.x running from gap to tip', () => {
    expect(TIMING_FLASH_BEAMS).toHaveLength(4);
    const geometry = createTimingFlashBeamGeometry(TIMING_FLASH.coreWidth);
    const positions = geometry.getAttribute('position');
    const uvs = geometry.getAttribute('uv');
    const indices = geometry.getIndex();

    expect(positions.count).toBe(16);
    expect(uvs.count).toBe(16);
    expect(indices?.count).toBe(24);

    // Every beam starts at the centre gap (uv.x = 0) and ends at uv.x = 1.
    for (let beam = 0; beam < 4; beam += 1) {
      const base = beam * 4;
      expect(uvs.getX(base)).toBe(0);
      expect(uvs.getX(base + 1)).toBe(1);
      expect(uvs.getX(base + 2)).toBe(1);
      expect(uvs.getX(base + 3)).toBe(0);
      const spec = TIMING_FLASH_BEAMS[beam];
      // Midpoints of the uv.x = 0 and uv.x = 1 edges lie on the beam axis.
      const startX = (positions.getX(base) + positions.getX(base + 3)) / 2;
      const startY = (positions.getY(base) + positions.getY(base + 3)) / 2;
      const endX = (positions.getX(base + 1) + positions.getX(base + 2)) / 2;
      const endY = (positions.getY(base + 1) + positions.getY(base + 2)) / 2;
      expect(startX).toBeCloseTo(spec.dx * TIMING_FLASH.gap, 5);
      expect(startY).toBeCloseTo(spec.dy * TIMING_FLASH.gap, 5);
      expect(endX).toBeCloseTo(spec.dx * (TIMING_FLASH.gap + spec.length), 5);
      expect(endY).toBeCloseTo(spec.dy * (TIMING_FLASH.gap + spec.length), 5);
    }

    geometry.dispose();
  });

  it('creates additive, depth-writing-off shader materials with no textures', () => {
    for (const layer of ['glow', 'core', 'halo'] as const) {
      const material = createTimingFlashMaterial(layer);
      expect(material.blending).toBe(AdditiveBlending);
      expect(material.transparent).toBe(true);
      expect(material.depthWrite).toBe(false);
      expect(material.depthTest).toBe(false);
      expect(material.toneMapped).toBe(false);
      expect(material.uniforms.uOpacity.value).toBe(0);
      const color = material.uniforms.uColor.value as { r: number; g: number; b: number };
      expect(Math.max(color.r, color.g, color.b)).toBeGreaterThan(1.05);
      material.dispose();
    }

    expect(TIMING_FLASH_BEAM_FRAGMENT_SHADER).not.toContain('texture2D');
    expect(TIMING_FLASH_HALO_FRAGMENT_SHADER).not.toContain('texture2D');
    expect(TIMING_FLASH_BEAM_FRAGMENT_SHADER).toContain('exp(');
    expect(TIMING_FLASH_BEAM_FRAGMENT_SHADER).toContain('uLength');
    expect(TIMING_FLASH_BEAM_VERTEX_SHADER).toContain('projectionMatrix');
  });
});
