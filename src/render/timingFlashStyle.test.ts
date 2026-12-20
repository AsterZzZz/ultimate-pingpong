import { describe, expect, it } from 'vitest';
import { AdditiveBlending } from 'three';
import { RULES } from '../game/tuning';
import {
  createTimingFlashBeamGeometry,
  createTimingFlashMaterial,
  getTimingFlashState,
  getTimingFlashTicksLeft,
  TIMING_FLASH,
  TIMING_FLASH_BEAM_FRAGMENT_SHADER,
  TIMING_FLASH_BEAM_VERTEX_SHADER,
  TIMING_FLASH_BEAMS,
  TIMING_FLASH_HALO_FRAGMENT_SHADER,
  TIMING_FLASH_PALETTES,
} from './timingFlashStyle';

describe('timing flash style (TASK-020B / TASK-020C)', () => {
  it('peaks about a fraction of a second before the ideal press tick', () => {
    expect(RULES.timingFlashLeadMs).toBe(200);
    expect(RULES.timingFlashLeadTicks).toBe(24);
    const ideal = 200;
    // Flash peak sits 24 ticks (200 ms) before the ideal press tick.
    expect(getTimingFlashTicksLeft(ideal, ideal - 24, RULES.timingFlashLeadTicks)).toBe(0);
    expect(
      getTimingFlashState(
        getTimingFlashTicksLeft(ideal, ideal - 24, RULES.timingFlashLeadTicks),
      ).intensity,
    ).toBe(1);
    // Ramp starts 14 ticks before the peak (38 ticks / ~317 ms before press).
    expect(
      getTimingFlashState(
        getTimingFlashTicksLeft(ideal, ideal - 38, RULES.timingFlashLeadTicks),
      ).intensity,
    ).toBe(0);
    // Fade completes 18 ticks after the peak (6 ticks / 50 ms before press).
    const flashEndTick =
      ideal - RULES.timingFlashLeadTicks - TIMING_FLASH.fadeEndTicks;
    expect(flashEndTick).toBe(ideal - 6);
    expect(flashEndTick).toBeLessThan(ideal);
    expect(
      getTimingFlashState(
        getTimingFlashTicksLeft(ideal, ideal, RULES.timingFlashLeadTicks),
      ).intensity,
    ).toBe(0);
  });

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

  it('keeps both palettes HDR, longer horizontally, and free of ink backing', () => {
    expect(TIMING_FLASH.horizontalLength).toBeGreaterThan(
      TIMING_FLASH.verticalLength,
    );
    expect(TIMING_FLASH.glowWidth).toBeGreaterThan(TIMING_FLASH.coreWidth);
    expect(TIMING_FLASH.haloSize).toBeGreaterThan(0);

    for (const variant of ['gold', 'red'] as const) {
      const palette = TIMING_FLASH_PALETTES[variant];
      expect(Math.max(...palette.coreColor)).toBeGreaterThan(1.05);
      expect(Math.max(...palette.haloColor)).toBeGreaterThan(1.05);
      // The outer glow stays below the bloom luminance cut so only the core blooms.
      const [glowR, glowG, glowB] = palette.glowColor;
      const glowLuminance = 0.2126 * glowR + 0.7152 * glowG + 0.0722 * glowB;
      expect(glowLuminance).toBeLessThan(1.05);
    }

    // The red smash variant is unmistakably red-dominant.
    const red = TIMING_FLASH_PALETTES.red;
    expect(red.glowColor[0]).toBeGreaterThan(red.glowColor[1] * 3);
    expect(red.coreColor[0]).toBeGreaterThan(red.coreColor[1] * 2);
    expect(red.haloColor[0]).toBeGreaterThan(red.haloColor[1] * 2);
    expect(TIMING_FLASH_PALETTES.gold.coreColor[1]).toBeGreaterThan(
      TIMING_FLASH_PALETTES.red.coreColor[1],
    );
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

    const redCore = createTimingFlashMaterial('core', 'red');
    const redColor = redCore.uniforms.uColor.value as { r: number; g: number; b: number };
    expect(redColor.r).toBeGreaterThan(redColor.g);
    redCore.dispose();
  });
});
