import { describe, expect, it } from 'vitest';
import { AdditiveBlending } from 'three';
import {
  createGodRayMaterial,
  getGodRayCardCount,
  getGodRayCards,
  getGodRayStrength,
  GOD_RAYS,
  GOD_RAY_CARDS,
  GOD_RAY_FRAGMENT_SHADER,
  GOD_RAY_VERTEX_SHADER,
  resolveGodRayTier,
} from './godRayField';

describe('god rays (TASK-020)', () => {
  it('resolves quality tiers and Reduced Motion strength', () => {
    expect(resolveGodRayTier('auto')).toBe('high');
    expect(resolveGodRayTier('high')).toBe('high');
    expect(resolveGodRayTier('low')).toBe('low');

    expect(GOD_RAYS.tierCards.low).toBeLessThan(GOD_RAYS.tierCards.high);
    expect(GOD_RAYS.tierCards.low).toBeGreaterThan(0);
    expect(getGodRayCardCount('high')).toBe(GOD_RAYS.tierCards.high);
    expect(getGodRayCardCount('low')).toBe(GOD_RAYS.tierCards.low);

    expect(getGodRayStrength(false)).toBe(1);
    expect(getGodRayStrength(true)).toBe(0);
  });

  it('keeps card layouts deterministic, outside the camera orbit, and below bloom threshold', () => {
    const high = getGodRayCards('high');
    const low = getGodRayCards('low');
    expect(high).toHaveLength(GOD_RAYS.tierCards.high);
    expect(low).toHaveLength(GOD_RAYS.tierCards.low);
    expect(low).toEqual(high.slice(0, GOD_RAYS.tierCards.low));
    expect(GOD_RAY_CARDS).toHaveLength(GOD_RAYS.tierCards.high);

    for (const card of GOD_RAY_CARDS) {
      const radius = Math.hypot(card.position[0], card.position[2]);
      // Menu showcase / point orbit camera sits at 5.55 units; cards stay beyond it.
      expect(radius).toBeGreaterThan(5.6);
      expect(card.length).toBeGreaterThan(0);
      expect(card.thickness).toBeGreaterThan(0);
      expect(card.intensity).toBeGreaterThan(0);
      // Keep additive colors under 1.0 so selective bloom only catches HDR cues.
      expect(card.intensity).toBeLessThanOrEqual(0.3);
      expect(card.seed).toBeGreaterThanOrEqual(0);
      expect(card.seed).toBeLessThan(1);
      expect(card.angle).toBeGreaterThan(0);
      expect(card.angle).toBeLessThan(Math.PI / 2);
    }

    const seeds = new Set(GOD_RAY_CARDS.map((card) => card.seed));
    expect(seeds.size).toBe(GOD_RAY_CARDS.length);
  });

  it('ships an additive scrolling-noise shader with no external texture lookups', () => {
    expect(GOD_RAY_VERTEX_SHADER).toContain('projectionMatrix');
    expect(GOD_RAY_FRAGMENT_SHADER).toContain('uniform float uTime;');
    expect(GOD_RAY_FRAGMENT_SHADER).toContain('uniform vec3 uColor;');
    expect(GOD_RAY_FRAGMENT_SHADER).toContain('float fbm(');
    expect(GOD_RAY_FRAGMENT_SHADER).toContain('vUv.x');
    expect(GOD_RAY_FRAGMENT_SHADER).toContain('discard;');
    expect(GOD_RAY_FRAGMENT_SHADER).not.toContain('texture2D');
  });

  it('creates one additive, depth-writing-off shader material per card', () => {
    const card = GOD_RAY_CARDS[0];
    const first = createGodRayMaterial(card);
    const second = createGodRayMaterial(card);

    expect(first).not.toBe(second);
    expect(first.blending).toBe(AdditiveBlending);
    expect(first.transparent).toBe(true);
    expect(first.depthWrite).toBe(false);
    expect(first.depthTest).toBe(true);
    expect(first.toneMapped).toBe(false);
    expect(first.uniforms.uTime.value).toBe(0);
    expect(first.uniforms.uSeed.value).toBe(card.seed);
    expect(first.uniforms.uIntensity.value).toBe(card.intensity);
    expect(first.fragmentShader).toBe(GOD_RAY_FRAGMENT_SHADER);
    expect(first.vertexShader).toBe(GOD_RAY_VERTEX_SHADER);

    first.dispose();
    second.dispose();
  });
});
