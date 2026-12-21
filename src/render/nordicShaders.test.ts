import { describe, expect, it } from 'vitest';
import { AdditiveBlending, BackSide } from 'three';
import { computeDayNightInto, createDayNightState, DAY_NIGHT } from './dayNight';
import {
  createFireMaterial,
  createHouseMaterial,
  createLightUniforms,
  createMountainMaterial,
  createSkyMaterial,
  createSmokeMaterial,
  createWaterMaterial,
  FIRE_FRAGMENT_SHADER,
  HOUSE_VERTEX_SHADER,
  HOUSE_WALL_FRAGMENT_SHADER,
  MOUNTAIN_FRAGMENT_SHADER,
  NORDIC_CAPS,
  NORDIC_PALETTE,
  resolveNordicTier,
  SKY_FRAGMENT_SHADER,
  syncLightUniforms,
  WATER_FRAGMENT_SHADER,
} from './nordicShaders';
import { getToonRamp } from './toon';
import { getWindUniforms } from './wind';

describe('Nordic world shaders (TASK-021/021B)', () => {
  const ramp = getToonRamp();
  const windUniforms = getWindUniforms();

  it('resolves quality settings to high/low Nordic tiers', () => {
    expect(resolveNordicTier('auto')).toBe('high');
    expect(resolveNordicTier('high')).toBe('high');
    expect(resolveNordicTier('low')).toBe('low');
  });

  it('builds a sky material that never writes depth and shares the wind clock', () => {
    const material = createSkyMaterial('high', windUniforms);
    expect(material.side).toBe(BackSide);
    expect(material.depthWrite).toBe(false);
    expect(material.fog).toBe(false);
    expect(material.uniforms.uWindTime).toBe(windUniforms.uWindTime);
    expect(material.uniforms.uWindStrength).toBe(windUniforms.uWindStrength);
    material.dispose();
  });

  it('builds fogged toon-lit scene materials with shared light uniforms', () => {
    for (const material of [
      createMountainMaterial(ramp),
      createWaterMaterial(ramp, windUniforms),
      createHouseMaterial(ramp),
    ]) {
      expect(material.fog).toBe(true);
      expect(material.uniforms.uRamp.value).toBe(ramp);
      // ShaderMaterials must register fog uniforms or the renderer throws.
      expect(material.uniforms.fogColor, 'fogColor uniform').toBeDefined();
      expect(material.uniforms.fogNear, 'fogNear uniform').toBeDefined();
      expect(material.uniforms.fogFar, 'fogFar uniform').toBeDefined();
      material.dispose();
    }
    // Smoke puffs are fogged but have no toon ramp (soft alpha puffs).
    const smoke = createSmokeMaterial(windUniforms);
    expect(smoke.fog).toBe(true);
    expect(smoke.transparent).toBe(true);
    expect(smoke.uniforms.fogColor).toBeDefined();
    smoke.dispose();
  });

  it('carries the merged-house roof/wall split uniforms (TASK-021B)', () => {
    const house = createHouseMaterial(ramp);
    expect(house.uniforms.uWallHalf.value).toBe(0.17);
    expect(house.uniforms.uRoofApex.value).toBe(0.47);
    expect(house.uniforms.uWarmWindow).toBeDefined();
    house.dispose();
  });

  it('uses explicit aPart tags for the stone chimney instead of a bbox mask (TASK-024)', () => {
    expect(HOUSE_VERTEX_SHADER).toContain('attribute float aPart');
    expect(HOUSE_WALL_FRAGMENT_SHADER).toContain('varying float vPart');
    expect(HOUSE_WALL_FRAGMENT_SHADER).toContain('vPart > 2.5');
    expect(HOUSE_WALL_FRAGMENT_SHADER).toContain('vPart > 1.5');
    // Coursed stone blocks + mortar lines in the chimney branch.
    expect(HOUSE_WALL_FRAGMENT_SHADER).toContain('mortar');
    expect(HOUSE_WALL_FRAGMENT_SHADER).toContain('hash21');
    // Old local bounding box painted a stone rectangle onto the roof slope.
    expect(HOUSE_WALL_FRAGMENT_SHADER).not.toContain('abs(vLocal.x - 0.17)');
    expect(NORDIC_PALETTE.chimneyA[2]).toBeGreaterThan(NORDIC_PALETTE.chimneyA[0]);
    expect(NORDIC_PALETTE.trimA).not.toEqual(NORDIC_PALETTE.roofA);
  });

  it('builds a raw additive fire material (no tone-mapping chunk)', () => {
    const fire = createFireMaterial(windUniforms);
    expect(fire.blending).toBe(AdditiveBlending);
    expect(fire.toneMapped).toBe(false);
    expect(fire.fog).toBe(false);
    expect(FIRE_FRAGMENT_SHADER).not.toContain('tonemapping_fragment');
    expect(fire.uniforms.uWindTime).toBe(windUniforms.uWindTime);
    fire.dispose();
  });

  it('tone-maps the scene shaders so they can never cross the bloom cut', () => {
    for (const shader of [SKY_FRAGMENT_SHADER, MOUNTAIN_FRAGMENT_SHADER, WATER_FRAGMENT_SHADER]) {
      expect(shader).toContain('tonemapping_fragment');
      expect(shader).toContain('colorspace_fragment');
    }
  });

  it('keeps emissive raw values below the selective-bloom threshold', () => {
    expect(NORDIC_CAPS.emissiveRawMax).toBeLessThanOrEqual(1.0);
    for (const channel of NORDIC_PALETTE.flameCore) {
      expect(channel).toBeLessThanOrEqual(NORDIC_CAPS.emissiveRawMax);
    }
    for (const channel of NORDIC_PALETTE.flameTip) {
      expect(channel).toBeLessThanOrEqual(NORDIC_CAPS.emissiveRawMax);
    }
  });

  it('syncs day-night light uniforms into materials in place', () => {
    const material = createMountainMaterial(ramp);
    const state = createDayNightState();
    computeDayNightInto(DAY_NIGHT.cycleSeconds * 0.57, state);
    syncLightUniforms(material, state);
    expect(material.uniforms.uSunIntensity.value).toBe(state.sunIntensity);
    expect(material.uniforms.uSunDir.value.x).toBeCloseTo(state.sunDir[0], 6);
    expect(material.uniforms.uAmbientColor.value.r).toBeCloseTo(state.ambientColor[0], 6);
    // TASK-022C: hemisphere light is synced too (mountain grass matches terrain).
    expect(material.uniforms.uHemiIntensity.value).toBe(state.hemiIntensity);
    expect(material.uniforms.uHemiSky.value.r).toBeCloseTo(state.hemiSky[0], 6);
    expect(material.uniforms.uHemiGround.value.g).toBeCloseTo(state.hemiGround[1], 6);
    material.dispose();
  });

  it('uses the terrain grass palette -> white snow on the mountain shader (TASK-022C)', () => {
    expect(MOUNTAIN_FRAGMENT_SHADER).toContain('mountainLight');
    expect(MOUNTAIN_FRAGMENT_SHADER).toContain('uHemiSky');
    // Lambert 1/PI factor so the grass green renders like built-in toon grass.
    expect(MOUNTAIN_FRAGMENT_SHADER).toContain('0.31830988618');
    expect(NORDIC_PALETTE.grassA).toEqual([0.365, 0.64, 0.373]);
    expect(NORDIC_PALETTE.grassB).toEqual([0.298, 0.57, 0.322]);
  });

  it('exposes shared light uniform objects for material factories', () => {
    const uniforms = createLightUniforms(ramp);
    expect(uniforms.uRamp.value).toBe(ramp);
    expect(uniforms.uSunIntensity.value).toBe(0);
  });
});
