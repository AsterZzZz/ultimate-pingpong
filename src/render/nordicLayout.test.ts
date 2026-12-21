import { describe, expect, it } from 'vitest';
import { TABLE } from '../game/tuning';
import {
  CLOUD_CLUSTERS,
  createBrazierLayout,
  createFireflySeeds,
  createMountainInstances,
  createRockInstances,
  createSmokeSeeds,
  createTreeInstances,
  createVillageLayout,
  getCloudClusterCount,
  getNordicCounts,
  NORDIC_WORLD,
  sampleFireflyPosition,
} from './nordicLayout';

const ORBIT_SAFE_RADIUS = 5.8;

describe('Nordic world layout (TASK-021)', () => {
  it('keeps every tier count within its own table', () => {
    expect(getNordicCounts('high').mountains).toBeGreaterThan(getNordicCounts('low').mountains);
    expect(getNordicCounts('high').trees).toBeGreaterThan(getNordicCounts('low').trees);
    expect(getNordicCounts('low').fireflies).toBeGreaterThan(0);
  });

  it('is deterministic: the same tier and seed yield identical worlds', () => {
    expect(createMountainInstances('high', 7)).toEqual(createMountainInstances('high', 7));
    expect(createTreeInstances('low', 9)).toEqual(createTreeInstances('low', 9));
    expect(createVillageLayout('high', 3)).toEqual(createVillageLayout('high', 3));
  });

  it('places every mountain outside the menu camera orbit', () => {
    for (const tier of ['high', 'low'] as const) {
      const mountains = createMountainInstances(tier);
      expect(mountains.length).toBe(
        getNordicCounts(tier).mountains + getNordicCounts(tier).backdropPeaks,
      );
      for (const mountain of mountains) {
        const radius = Math.hypot(mountain.position[0], mountain.position[2]);
        const halfWidth = mountain.scale[0] * 0.5;
        expect(radius - halfWidth, `${tier} mountain orbit clearance`).toBeGreaterThanOrEqual(
          ORBIT_SAFE_RADIUS,
        );
        // Peaks stand on the ground plane and rise upward.
        expect(mountain.position[1]).toBeGreaterThan(TABLE.floorY);
        expect(mountain.snowLine).toBeGreaterThan(TABLE.floorY);
        expect(mountain.snowLine).toBeLessThan(mountain.position[1] + mountain.scale[1]);
      }
    }
  });

  it('keeps the lake sector open for the fjord view', () => {
    const mountains = createMountainInstances('high');
    const azimuth = NORDIC_WORLD.mountain.lakeAzimuth;
    const halfSpan = NORDIC_WORLD.mountain.lakeExclusionSpan / 2;
    const blocked = mountains.filter((mountain) => {
      const angle = Math.atan2(mountain.position[2], mountain.position[0]);
      let delta = Math.abs(angle - azimuth) % (Math.PI * 2);
      if (delta > Math.PI) {
        delta = Math.PI * 2 - delta;
      }
      return delta < halfSpan;
    });
    // The retry guard allows at most one straggler; in practice it is zero.
    expect(blocked.length).toBeLessThanOrEqual(1);
  });

  it('keeps trees and rocks clear of the table, lake, and village', () => {
    for (const tier of ['high', 'low'] as const) {
      for (const tree of createTreeInstances(tier)) {
        expect(Math.abs(tree.x) < 2.4 && Math.abs(tree.z) < 3.1).toBe(false);
        const lakeDx = tree.x - NORDIC_WORLD.lake.center[0];
        const lakeDz = tree.z - NORDIC_WORLD.lake.center[2];
        expect(Math.hypot(lakeDx, lakeDz)).toBeGreaterThan(NORDIC_WORLD.lake.radius);
        const villageDx = tree.x - NORDIC_WORLD.village.center[0];
        const villageDz = tree.z - NORDIC_WORLD.village.center[2];
        expect(Math.hypot(villageDx, villageDz)).toBeGreaterThan(NORDIC_WORLD.village.radius);
      }
      for (const rock of createRockInstances(tier)) {
        expect(Math.abs(rock.x) < 2.4 && Math.abs(rock.z) < 3.1).toBe(false);
      }
    }
  });

  it('builds a village with a hall, houses, huts, palisade, dock, and moored ship', () => {
    const village = createVillageLayout('high');
    expect(village.houses.length).toBe(6);
    expect(village.houses[0].scale).toBe(1);
    expect(village.houses.some((house) => house.windows === 1)).toBe(true);
    expect(village.houses.some((house) => house.windows === 0)).toBe(true);
    expect(village.palisade.length).toBe(getNordicCounts('high').palisade);
    expect(village.dock.length).toBe(3);

    for (const house of village.houses) {
      const dx = house.x - NORDIC_WORLD.village.center[0];
      const dz = house.z - NORDIC_WORLD.village.center[2];
      expect(Math.hypot(dx, dz)).toBeLessThanOrEqual(NORDIC_WORLD.village.radius + 0.3);
    }

    // The ship floats inside the lake.
    const shipDx = village.ship.x - NORDIC_WORLD.lake.center[0];
    const shipDz = village.ship.z - NORDIC_WORLD.lake.center[2];
    expect(Math.hypot(shipDx, shipDz)).toBeLessThan(NORDIC_WORLD.lake.radius - 0.4);
  });

  it('emits smoke from the largest houses with wrapped phases', () => {
    for (const tier of ['high', 'low'] as const) {
      const village = createVillageLayout(tier);
      const smoke = createSmokeSeeds(tier, village);
      const counts = getNordicCounts(tier);
      expect(smoke.count).toBe(counts.smokeStreams * counts.smokePerStream);
      for (let index = 0; index < smoke.count; index += 1) {
        expect(smoke.phase[index]).toBeGreaterThanOrEqual(0);
        expect(smoke.phase[index]).toBeLessThan(1);
        expect(smoke.y[index]).toBeGreaterThan(TABLE.floorY);
      }
    }
  });

  it('seeds fireflies near the shore and samples bounded drift poses', () => {
    const seeds = createFireflySeeds('high');
    expect(seeds.count).toBe(getNordicCounts('high').fireflies);
    const positions = new Float32Array(seeds.count * 3);
    for (let index = 0; index < seeds.count; index += 1) {
      sampleFireflyPosition(4.2, seeds, index, positions, index * 3);
      const dx = positions[index * 3] - seeds.x0[index];
      expect(Math.abs(dx)).toBeLessThanOrEqual(seeds.amp[index] + 1e-6);
    }
  });

  it('places the four braziers outside the orbit and tiers cloud clusters', () => {
    const braziers = createBrazierLayout();
    expect(braziers.length).toBe(4);
    for (const brazier of braziers) {
      const radius = Math.hypot(brazier.position[0], brazier.position[2]);
      expect(radius).toBeGreaterThan(ORBIT_SAFE_RADIUS);
    }
    expect(getCloudClusterCount('high')).toBe(CLOUD_CLUSTERS.length);
    expect(getCloudClusterCount('low')).toBe(2);
  });
});
