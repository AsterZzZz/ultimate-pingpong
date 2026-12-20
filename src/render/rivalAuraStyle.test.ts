import { describe, expect, it } from 'vitest';
import { NormalBlending } from 'three';
import {
  createRivalAuraHaloMaterial,
  getRivalAuraGlowColors,
  RIVAL_AURA,
  RIVAL_AURA_HALO_FRAGMENT_SHADER,
  RIVAL_AURA_HALO_VERTEX_SHADER,
} from './rivalAuraStyle';

describe('rival hex aura style (TASK-020D)', () => {
  it('restores the hex ring style with HDR red-dominant bloom glow colors', () => {
    expect(RIVAL_AURA.coreHex).toBe('#ff2f1e');
    expect(RIVAL_AURA.ringHex).toBe('#ff1b12');
    expect(RIVAL_AURA.outerHex).toBe('#d10f0c');
    expect(RIVAL_AURA.coreRadius).toBeGreaterThan(0);
    expect(RIVAL_AURA.ringRadii[1]).toBeGreaterThan(RIVAL_AURA.ringRadii[0]);
    expect(RIVAL_AURA.outerRadii[1]).toBeGreaterThan(RIVAL_AURA.outerRadii[0]);
    expect(RIVAL_AURA.inkOpacity).toBeGreaterThan(0);
    expect(RIVAL_AURA.haloSize).toBeGreaterThan(1);
    expect(RIVAL_AURA.progressScale).toBeGreaterThan(0);
    expect(RIVAL_AURA.pulseScale).toBeGreaterThan(0);

    for (const rgb of getRivalAuraGlowColors()) {
      expect(rgb[0]).toBeGreaterThan(rgb[1] * 3);
      expect(rgb[0]).toBeGreaterThan(rgb[2] * 3);
      // Luminance above the 1.05 bloom threshold so the glow actually blooms.
      const luminance = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
      expect(luminance).toBeGreaterThan(1.05);
    }
  });

  it('ships an additive radial halo shader with no textures', () => {
    expect(RIVAL_AURA_HALO_FRAGMENT_SHADER).toContain('uniform vec3 uColor;');
    expect(RIVAL_AURA_HALO_FRAGMENT_SHADER).toContain('uniform float uOpacity;');
    expect(RIVAL_AURA_HALO_FRAGMENT_SHADER).toContain('uniform float uTime;');
    expect(RIVAL_AURA_HALO_FRAGMENT_SHADER).toContain('exp(');
    expect(RIVAL_AURA_HALO_FRAGMENT_SHADER).not.toContain('texture2D');
    expect(RIVAL_AURA_HALO_VERTEX_SHADER).toContain('projectionMatrix');

    const material = createRivalAuraHaloMaterial();
    expect(material.blending).toBe(NormalBlending);
    expect(material.transparent).toBe(true);
    expect(material.depthTest).toBe(false);
    expect(material.depthWrite).toBe(false);
    expect(material.toneMapped).toBe(false);
    expect(material.uniforms.uOpacity.value).toBe(0);
    material.dispose();
  });
});
