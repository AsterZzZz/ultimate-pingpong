import { describe, expect, it } from 'vitest';
import { MeshBasicMaterial, MeshToonMaterial, ShaderLib } from 'three';
import {
  applyFlagWindShader,
  applyGrassWindShader,
  applyNetWindShader,
  createLeafSeeds,
  createMoteSeeds,
  getGrassWindSway,
  getWindGust,
  getWindStrength,
  getWindUniforms,
  resolveWindTier,
  sampleLeafPose,
  sampleMotePose,
  WIND,
  WIND_LEAF_COLORS,
  WIND_TIERS,
  wrapRange,
} from './wind';
import type { LeafPose, MotePose } from './wind';

type PatchableMaterial = MeshToonMaterial | MeshBasicMaterial;
type PatchParams = Parameters<PatchableMaterial['onBeforeCompile']>;

function createPose(): LeafPose {
  return { x: 0, y: 0, z: 0, rotX: 0, rotY: 0, rotZ: 0, scale: 1 };
}

function createMotePose(): MotePose {
  return { x: 0, y: 0, z: 0, scale: 1 };
}

function compilePatch(material: PatchableMaterial, vertexShader: string): PatchParams[0] {
  const shader = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader,
  } as unknown as PatchParams[0];
  material.onBeforeCompile(shader, {} as PatchParams[1]);
  return shader;
}

describe('wind & ambient motion (TASK-019)', () => {
  it('resolves quality tiers, Reduced Motion strength, and cached uniforms', () => {
    expect(resolveWindTier('auto')).toBe('high');
    expect(resolveWindTier('high')).toBe('high');
    expect(resolveWindTier('low')).toBe('low');
    expect(WIND_TIERS.low.leaves).toBeLessThan(WIND_TIERS.high.leaves);
    expect(WIND_TIERS.low.motes).toBeLessThan(WIND_TIERS.high.motes);

    expect(getWindStrength(false)).toBe(1);
    expect(getWindStrength(true)).toBe(0);

    const uniforms = getWindUniforms();
    expect(uniforms).toBe(getWindUniforms());
    expect(uniforms.uWindTime.value).toBe(0);
    expect(uniforms.uWindStrength.value).toBe(1);
  });

  it('creates deterministic seeded leaf and mote tables inside their volumes', () => {
    const leavesA = createLeafSeeds(32);
    const leavesB = createLeafSeeds(32, WIND.leaves.seed);
    expect(leavesA.count).toBe(32);
    for (const key of [
      'x0',
      'y0',
      'z0',
      'drift',
      'phase',
      'swayFreq',
      'bobFreq',
      'spinX',
      'spinY',
      'spinZ',
      'size',
    ] as const) {
      expect(leavesA[key], `leaf ${key} deterministic`).toEqual(leavesB[key]);
    }
    expect(leavesA.colorIndex).toEqual(leavesB.colorIndex);

    const leavesOther = createLeafSeeds(32, 12345);
    expect(Array.from(leavesOther.x0)).not.toEqual(Array.from(leavesA.x0));

    const leafVolume = WIND.leaves.volume;
    for (let index = 0; index < leavesA.count; index += 1) {
      expect(leavesA.x0[index]).toBeGreaterThanOrEqual(leafVolume.minX);
      expect(leavesA.x0[index]).toBeLessThanOrEqual(leafVolume.maxX);
      expect(leavesA.y0[index]).toBeGreaterThanOrEqual(leafVolume.minY);
      expect(leavesA.y0[index]).toBeLessThanOrEqual(leafVolume.maxY);
      expect(leavesA.z0[index]).toBeGreaterThanOrEqual(leafVolume.minZ);
      expect(leavesA.z0[index]).toBeLessThanOrEqual(leafVolume.maxZ);
      expect(leavesA.colorIndex[index]).toBeLessThan(WIND_LEAF_COLORS.length);
    }

    const motesA = createMoteSeeds(24);
    const motesB = createMoteSeeds(24, WIND.motes.seed);
    expect(motesA.count).toBe(24);
    for (const key of [
      'x0',
      'y0',
      'z0',
      'drift',
      'rise',
      'phase',
      'swayFreq',
      'bobFreq',
      'size',
    ] as const) {
      expect(motesA[key], `mote ${key} deterministic`).toEqual(motesB[key]);
    }
    const moteVolume = WIND.motes.volume;
    for (let index = 0; index < motesA.count; index += 1) {
      expect(motesA.x0[index]).toBeGreaterThanOrEqual(moteVolume.minX);
      expect(motesA.x0[index]).toBeLessThanOrEqual(moteVolume.maxX);
      expect(motesA.y0[index]).toBeGreaterThanOrEqual(moteVolume.minY);
      expect(motesA.y0[index]).toBeLessThanOrEqual(moteVolume.maxY);
      expect(motesA.z0[index]).toBeGreaterThanOrEqual(moteVolume.minZ);
      expect(motesA.z0[index]).toBeLessThanOrEqual(moteVolume.maxZ);
    }
  });

  it('samples deterministic leaf poses that stay in bounds and drift over time', () => {
    const seeds = createLeafSeeds(WIND_TIERS.high.leaves);
    const volume = WIND.leaves.volume;
    const pose = createPose();

    for (let elapsed = 0; elapsed <= 900; elapsed += 11.7) {
      for (let index = 0; index < seeds.count; index += 1) {
        const result = sampleLeafPose(elapsed, seeds, index, pose);
        expect(result, 'reuses output object').toBe(pose);
        expect(pose.x).toBeGreaterThanOrEqual(volume.minX);
        expect(pose.x).toBeLessThanOrEqual(volume.maxX);
        expect(pose.z).toBeGreaterThanOrEqual(volume.minZ);
        expect(pose.z).toBeLessThanOrEqual(volume.maxZ);
        expect(pose.y).toBeGreaterThanOrEqual(volume.minY);
        expect(pose.y).toBeLessThanOrEqual(volume.maxY);
        expect(pose.scale).toBeGreaterThan(0);
      }
    }

    const first = sampleLeafPose(4.2, seeds, 3, createPose());
    const repeat = sampleLeafPose(4.2, seeds, 3, createPose());
    expect(first).toEqual(repeat);
    const later = sampleLeafPose(6.7, seeds, 3, createPose());
    expect([later.x, later.y, later.z, later.rotX, later.rotY, later.rotZ]).not.toEqual([
      first.x,
      first.y,
      first.z,
      first.rotX,
      first.rotY,
      first.rotZ,
    ]);
  });

  it('samples deterministic mote poses that stay in bounds and rise over time', () => {
    const seeds = createMoteSeeds(WIND_TIERS.high.motes);
    const volume = WIND.motes.volume;
    const pose = createMotePose();

    for (let elapsed = 0; elapsed <= 900; elapsed += 13.1) {
      for (let index = 0; index < seeds.count; index += 1) {
        const result = sampleMotePose(elapsed, seeds, index, pose);
        expect(result, 'reuses output object').toBe(pose);
        expect(pose.x).toBeGreaterThanOrEqual(volume.minX);
        expect(pose.x).toBeLessThanOrEqual(volume.maxX);
        expect(pose.z).toBeGreaterThanOrEqual(volume.minZ);
        expect(pose.z).toBeLessThanOrEqual(volume.maxZ);
        expect(pose.y).toBeGreaterThanOrEqual(volume.minY);
        expect(pose.y).toBeLessThanOrEqual(volume.maxY);
        expect(pose.scale).toBeGreaterThan(0);
      }
    }

    const first = sampleMotePose(2.5, seeds, 1, createMotePose());
    const repeat = sampleMotePose(2.5, seeds, 1, createMotePose());
    expect(first).toEqual(repeat);
    const later = sampleMotePose(5.0, seeds, 1, createMotePose());
    expect([later.x, later.y, later.z]).not.toEqual([first.x, first.y, first.z]);
  });

  it('keeps gusts positive, wraps ranges, and zeroes grass sway under Reduced Motion', () => {
    for (let elapsed = 0; elapsed <= 120; elapsed += 0.37) {
      expect(getWindGust(elapsed)).toBeGreaterThan(0);
      expect(getWindGust(elapsed, 2.4)).toBeGreaterThan(0);
    }

    expect(wrapRange(21, -9, 11)).toBeCloseTo(1);
    expect(wrapRange(-29, -9, 11)).toBeCloseTo(-9);
    expect(wrapRange(0.5, 0, 4)).toBeCloseTo(0.5);
    expect(wrapRange(5, 2, 2)).toBe(2);

    const sway = getGrassWindSway(2.5, 1.23, 0.4, 1);
    expect(Math.abs(sway)).toBeGreaterThan(0);
    expect(getGrassWindSway(2.5, 1.23, 0.4, getWindStrength(false))).toBe(sway);
    expect(getGrassWindSway(2.5, 1.23, 0.4, getWindStrength(true))).toBe(0);
  });

  it('injects wind shader code into toon/basic materials with shared uniforms', () => {
    const uniforms = getWindUniforms();

    const grassMaterial = new MeshToonMaterial();
    applyGrassWindShader(grassMaterial, uniforms, 0.34);
    expect(grassMaterial.customProgramCacheKey()).toBe('wind-grass-0.34');
    const grass = compilePatch(grassMaterial, ShaderLib.toon.vertexShader);
    expect(grass.uniforms.uWindTime).toBe(uniforms.uWindTime);
    expect(grass.uniforms.uWindStrength).toBe(uniforms.uWindStrength);
    expect(grass.vertexShader).toContain('uniform float uWindTime;');
    expect(grass.vertexShader).toContain('#ifdef USE_INSTANCING');
    expect(grass.vertexShader).toContain('instanceMatrix[3].x');
    expect(grass.vertexShader).toContain('transformed.x += windSway;');
    expect(grass.vertexShader.split('uniform float uWindTime;').length - 1).toBe(1);

    const stripMaterial = new MeshBasicMaterial();
    applyNetWindShader(stripMaterial, uniforms, 'strip', 0.18);
    const strip = compilePatch(stripMaterial, ShaderLib.basic.vertexShader);
    expect(stripMaterial.customProgramCacheKey()).toBe('wind-net-strip');
    expect(strip.uniforms.uWindTime).toBe(uniforms.uWindTime);
    expect(strip.vertexShader).toContain('position.y / 0.18 + 0.5');
    expect(strip.vertexShader).toContain('windBaseX += instanceMatrix[3].x;');
    expect(strip.vertexShader).toContain('transformed.z += windWave;');

    const tapeMaterial = new MeshToonMaterial();
    applyNetWindShader(tapeMaterial, uniforms, 'tape', 0.18);
    const tape = compilePatch(tapeMaterial, ShaderLib.toon.vertexShader);
    expect(tapeMaterial.customProgramCacheKey()).toBe('wind-net-tape');
    expect(tape.vertexShader).toContain('float windWeight = 1.0;');
    expect(tape.vertexShader).toContain('transformed.z += windWave;');

    const flagMaterial = new MeshToonMaterial();
    applyFlagWindShader(flagMaterial, uniforms, 0.5);
    const flag = compilePatch(flagMaterial, ShaderLib.toon.vertexShader);
    expect(flagMaterial.customProgramCacheKey()).toBe('wind-flag-0.5');
    expect(flag.uniforms.uWindStrength).toBe(uniforms.uWindStrength);
    expect(flag.vertexShader).toContain('position.x + 0.25');
    expect(flag.vertexShader).toContain('transformed.y += cos(windPhase * 0.7)');
  });
});
