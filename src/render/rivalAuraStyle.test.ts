import { describe, expect, it } from 'vitest';
import { AdditiveBlending } from 'three';
import {
  createRivalAuraGeometry,
  createRivalAuraMaterial,
  RIVAL_AURA,
  RIVAL_AURA_FRAGMENT_SHADER,
  RIVAL_AURA_VERTEX_SHADER,
} from './rivalAuraStyle';

describe('rival fire aura style (TASK-020C)', () => {
  it('keeps the fire palette HDR, red-dominant, and properly sized', () => {
    expect(RIVAL_AURA.width).toBeGreaterThan(0);
    expect(RIVAL_AURA.height).toBeGreaterThan(0);
    expect(RIVAL_AURA.progressScale).toBeGreaterThan(0);

    for (const rgb of [
      RIVAL_AURA.coreColor,
      RIVAL_AURA.bodyColor,
      RIVAL_AURA.tipColor,
      RIVAL_AURA.violetColor,
      RIVAL_AURA.haloColor,
      RIVAL_AURA.emberColor,
    ]) {
      expect(Math.max(...rgb)).toBeGreaterThan(1.05);
    }
    for (const rgb of [
      RIVAL_AURA.coreColor,
      RIVAL_AURA.bodyColor,
      RIVAL_AURA.tipColor,
      RIVAL_AURA.haloColor,
    ]) {
      expect(rgb[0]).toBeGreaterThan(rgb[1]);
      expect(rgb[0]).toBeGreaterThan(rgb[2]);
    }
  });

  it('builds a centered billboard quad for the rising flame', () => {
    const geometry = createRivalAuraGeometry();
    const positions = geometry.getAttribute('position');
    const uvs = geometry.getAttribute('uv');
    expect(positions.count).toBe(4);
    expect(uvs.count).toBe(4);
    expect(positions.getY(0)).toBe(-0.5);
    expect(positions.getY(2)).toBe(0.5);
    expect(uvs.getY(0)).toBe(0);
    expect(uvs.getY(2)).toBe(1);
    expect(geometry.getIndex()?.count).toBe(6);
    geometry.dispose();
  });

  it('ships an additive procedural flame shader with no textures or ink', () => {
    expect(RIVAL_AURA_FRAGMENT_SHADER).toContain('float fbm(');
    expect(RIVAL_AURA_FRAGMENT_SHADER).toContain('uniform float uTime;');
    expect(RIVAL_AURA_FRAGMENT_SHADER).toContain('uniform float uIntensity;');
    expect(RIVAL_AURA_FRAGMENT_SHADER).toContain('uniform float uProgress;');
    expect(RIVAL_AURA_FRAGMENT_SHADER).toContain('ember');
    expect(RIVAL_AURA_FRAGMENT_SHADER).not.toContain('texture2D');
    expect(RIVAL_AURA_VERTEX_SHADER).toContain('projectionMatrix');

    const material = createRivalAuraMaterial();
    expect(material.blending).toBe(AdditiveBlending);
    expect(material.transparent).toBe(true);
    expect(material.depthTest).toBe(false);
    expect(material.depthWrite).toBe(false);
    expect(material.toneMapped).toBe(false);
    expect(material.uniforms.uIntensity.value).toBe(0);
    expect(material.uniforms.uSeed.value).toBe(RIVAL_AURA.seed);
    material.dispose();
  });
});
