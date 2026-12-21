import { describe, expect, it } from 'vitest';
import { TABLE } from '../game/tuning';
import {
  BIOME_GRASS_A,
  BIOME_GRASS_B,
  CLOUD_CLUSTERS,
  createBrazierLayout,
  createFireflySeeds,
  createMountainInstances,
  createPathPoints,
  createRockInstances,
  createSmokeSeeds,
  createTreeInstances,
  createVegetationInstances,
  createVillageLayout,
  getCloudClusterCount,
  getNordicCounts,
  NORDIC_WORLD,
  TERRAIN_MESH,
  sampleFireflyPosition,
  sampleTerrainBiome,
  sampleTerrainHeight,
  sampleTerrainMeshHeight,
} from './nordicLayout';
import { NORDIC_PALETTE } from './nordicShaders';

const ORBIT_SAFE_RADIUS = 5.8;

describe('Nordic terrain + layout (TASK-021/021B)', () => {
  it('keeps the arena plateau flat for gameplay', () => {
    expect(sampleTerrainHeight(0, 0)).toBe(0);
    for (const [x, z] of [
      [2, 1],
      [-1.5, -2],
      [0, 4.4],
      [3.1, 3.1],
    ] as const) {
      expect(sampleTerrainHeight(x, z)).toBe(0);
    }
  });

  it('presses the lake basin below the water level (no clipping)', () => {
    const [cx, , cz] = NORDIC_WORLD.lake.center;
    const bed = sampleTerrainHeight(cx, cz);
    expect(bed).toBeLessThan(NORDIC_WORLD.lake.waterY - TABLE.floorY - 0.02);
  });

  it('raises the world with distance (elevation fix)', () => {
    const near = sampleTerrainHeight(6.5, 0);
    const mid = sampleTerrainHeight(16, 0);
    const far = sampleTerrainHeight(24, 0);
    expect(near).toBeLessThan(1.4);
    expect(mid).toBeGreaterThan(1.0);
    expect(far).toBeGreaterThan(1.4);
    expect(far).toBeGreaterThan(near);
  });

  it('flattens the village plateau', () => {
    const [vx, , vz] = NORDIC_WORLD.village.center;
    const center = sampleTerrainHeight(vx, vz);
    const edge = sampleTerrainHeight(vx + 1.2, vz);
    expect(Math.abs(edge - center)).toBeLessThan(0.05);
  });

  it('is deterministic', () => {
    for (let i = 0; i < 8; i += 1) {
      const x = -20 + i * 5.7;
      const z = -17 + i * 3.1;
      expect(sampleTerrainHeight(x, z)).toBe(sampleTerrainHeight(x, z));
      const a: [number, number, number] = [0, 0, 0];
      const b: [number, number, number] = [0, 0, 0];
      sampleTerrainBiome(x, z, a);
      sampleTerrainBiome(x, z, b);
      expect(a).toEqual(b);
    }
  });

  it('paints grass on the play area and water colors on the lakebed', () => {
    const play: [number, number, number] = [0, 0, 0];
    sampleTerrainBiome(1, 1, play);
    expect(play[1]).toBeGreaterThan(play[0]);
    expect(play[1]).toBeGreaterThan(play[2]);

    const [cx, , cz] = NORDIC_WORLD.lake.center;
    const bed: [number, number, number] = [0, 0, 0];
    sampleTerrainBiome(cx, cz, bed);
    expect(bed[2]).toBeGreaterThan(bed[1]);
  });

  it('keeps dry terrain grass-colored out to the horizon (TASK-024)', () => {
    const sample: [number, number, number] = [0, 0, 0];
    const [lakeX, , lakeZ] = NORDIC_WORLD.lake.center;
    let drySamples = 0;
    let grassSamples = 0;
    let highSamples = 0;
    let highGrassSamples = 0;
    for (let iy = 0; iy < 24; iy += 1) {
      for (let ix = 0; ix < 24; ix += 1) {
        const x = -32 + ix * (64 / 23);
        const z = -32 + iy * (64 / 23);
        if (Math.hypot(x, z) > TERRAIN_MESH.size - 0.5) {
          continue;
        }
        const lakeD = Math.hypot(x - lakeX, z - lakeZ);
        if (lakeD <= NORDIC_WORLD.lake.radius + 1.2) {
          continue; // lakebed / sand shore
        }
        sampleTerrainBiome(x, z, sample);
        const grassy = sample[1] > sample[0] && sample[1] > sample[2];
        drySamples += 1;
        if (grassy) grassSamples += 1;
        // Outer hills/rim used to turn grey rock/snow; they must stay grass.
        if (sampleTerrainHeight(x, z) > 1.8) {
          highSamples += 1;
          if (grassy) highGrassSamples += 1;
        }
      }
    }
    expect(drySamples).toBeGreaterThan(200);
    expect(grassSamples).toBe(drySamples);
    // TASK-024: no green -> grey/snow gradient on the outer/high ground.
    expect(highSamples).toBeGreaterThan(20);
    expect(highGrassSamples).toBe(highSamples);
  });

  it('builds wide-based jagged mountains with a hero peak, snow lines, and orbit clearance', () => {
    for (const tier of ['high', 'low'] as const) {
      const mountains = createMountainInstances(tier);
      const counts = getNordicCounts(tier);
      expect(mountains.length).toBe(counts.heroPeaks + counts.mountains + counts.backdropPeaks);
      const hero = mountains.find((mountain) => mountain.hero);
      expect(hero, `${tier} hero peak`).toBeDefined();
      // Hero peak sits on the screen-left (-Z) side of the default view.
      expect(hero!.z).toBeLessThan(-6);
      for (const mountain of mountains) {
        const radius = Math.hypot(mountain.x, mountain.z);
        expect(radius - mountain.width / 2, `${tier} mountain orbit clearance`).toBeGreaterThanOrEqual(
          ORBIT_SAFE_RADIUS,
        );
        expect(mountain.height).toBeGreaterThanOrEqual(NORDIC_WORLD.mountain.heightMin);
        // TASK-022C: wide bases.
        expect(mountain.width).toBeGreaterThanOrEqual(NORDIC_WORLD.mountain.widthMin);
        expect(mountain.width).toBeLessThanOrEqual(NORDIC_WORLD.mountain.backdropWidthMax);
        // Green-to-white snow line sits on the lower slopes of every peak.
        expect(mountain.snowFraction).toBeGreaterThanOrEqual(NORDIC_WORLD.mountain.snowFractionMin);
        expect(mountain.snowFraction).toBeLessThanOrEqual(NORDIC_WORLD.mountain.snowFractionMax);
      }
    }
  });

  it('lets mountains overlap each other while keeping structures clear (TASK-022C)', () => {
    for (const tier of ['high', 'low'] as const) {
      const mountains = createMountainInstances(tier);
      // Overlap between peaks is allowed: wide bases interlock into a range.
      let overlappingPairs = 0;
      for (let i = 0; i < mountains.length; i += 1) {
        for (let j = i + 1; j < mountains.length; j += 1) {
          const a = mountains[i];
          const b = mountains[j];
          if (Math.hypot(a.x - b.x, a.z - b.z) < (a.width + b.width) / 2) {
            overlappingPairs += 1;
          }
        }
      }
      expect(overlappingPairs).toBeGreaterThan(0);

      // No footprint clips the torch towers, the village, the lake, or the path.
      for (const mountain of mountains) {
        const half = mountain.width / 2;
        for (const brazier of NORDIC_WORLD.braziers) {
          expect(
            Math.hypot(mountain.x - brazier.position[0], mountain.z - brazier.position[2]),
            `${tier} torch tower clearance`,
          ).toBeGreaterThanOrEqual(half + NORDIC_WORLD.mountain.structureMargin - 1e-9);
        }
        expect(
          Math.hypot(
            mountain.x - NORDIC_WORLD.village.center[0],
            mountain.z - NORDIC_WORLD.village.center[2],
          ),
        ).toBeGreaterThanOrEqual(half + NORDIC_WORLD.village.radius);
        expect(
          Math.hypot(
            mountain.x - NORDIC_WORLD.lake.center[0],
            mountain.z - NORDIC_WORLD.lake.center[2],
          ),
        ).toBeGreaterThanOrEqual(half + NORDIC_WORLD.lake.radius);
        for (const point of createPathPoints()) {
          expect(Math.hypot(mountain.x - point.x, mountain.z - point.z)).toBeGreaterThan(half);
        }
      }
    }
  });

  it('shares the terrain grass colors with the mountain palette (TASK-022C)', () => {
    expect(BIOME_GRASS_A).toEqual([...NORDIC_PALETTE.grassA]);
    expect(BIOME_GRASS_B).toEqual([...NORDIC_PALETTE.grassB]);
  });

  it('keeps trees and rocks clear of the mountain footprints (TASK-022)', () => {
    for (const tier of ['high', 'low'] as const) {
      const mountains = createMountainInstances(tier);
      for (const tree of createTreeInstances(tier)) {
        for (const mountain of mountains) {
          const dist = Math.hypot(tree.x - mountain.x, tree.z - mountain.z);
          expect(dist).toBeGreaterThan(mountain.width / 2 + 0.4);
        }
      }
      for (const rock of createRockInstances(tier)) {
        for (const mountain of mountains) {
          const dist = Math.hypot(rock.x - mountain.x, rock.z - mountain.z);
          expect(dist).toBeGreaterThan(mountain.width / 2 + 0.3);
        }
      }
    }
  });

  it('keeps the lake sector open for the fjord view', () => {
    const mountains = createMountainInstances('high');
    const azimuth = NORDIC_WORLD.mountain.lakeAzimuth;
    const halfSpan = NORDIC_WORLD.mountain.lakeExclusionSpan / 2;
    const blocked = mountains.filter((mountain) => {
      const angle = Math.atan2(mountain.z, mountain.x);
      let delta = Math.abs(angle - azimuth) % (Math.PI * 2);
      if (delta > Math.PI) {
        delta = Math.PI * 2 - delta;
      }
      return delta < halfSpan;
    });
    expect(blocked.length).toBeLessThanOrEqual(1);
  });

  it('clusters the forest and keeps trees clear of the table, lake, and village', () => {
    for (const tier of ['high', 'low'] as const) {
      const trees = createTreeInstances(tier);
      expect(trees.length).toBeGreaterThan(10);
      for (const tree of trees) {
        expect(Math.abs(tree.x) < 2.4 && Math.abs(tree.z) < 3.1).toBe(false);
        const lakeDx = tree.x - NORDIC_WORLD.lake.center[0];
        const lakeDz = tree.z - NORDIC_WORLD.lake.center[2];
        expect(Math.hypot(lakeDx, lakeDz)).toBeGreaterThan(NORDIC_WORLD.lake.radius + 0.6);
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
    // TASK-024: dock planks lie along the radial to the lake, and the hull is
    // moored broadside at the dock end (local +X along the shore tangent).
    const toLake = NORDIC_WORLD.village.lakeDirection;
    for (const plank of village.dock) {
      expect(plank.rotation).toBeCloseTo(-toLake, 9);
    }
    expect(Math.atan2(village.ship.z - NORDIC_WORLD.village.center[2], village.ship.x - NORDIC_WORLD.village.center[0])).toBeCloseTo(
      toLake,
      6,
    );

    for (const house of village.houses) {
      const dx = house.x - NORDIC_WORLD.village.center[0];
      const dz = house.z - NORDIC_WORLD.village.center[2];
      expect(Math.hypot(dx, dz)).toBeLessThanOrEqual(NORDIC_WORLD.village.radius + 0.3);
    }

    const shipDx = village.ship.x - NORDIC_WORLD.lake.center[0];
    const shipDz = village.ship.z - NORDIC_WORLD.lake.center[2];
    expect(Math.hypot(shipDx, shipDz)).toBeLessThan(NORDIC_WORLD.lake.radius - 0.4);
  });

  it('emits smoke from the actual chimney tops with wrapped phases', () => {
    const chimney = NORDIC_WORLD.village.chimney;
    const [, wallHeight] = NORDIC_WORLD.village.wallBox;
    const chimneyTop = wallHeight / 2 + chimney.baseY + chimney.height + chimney.capHeight;
    for (const tier of ['high', 'low'] as const) {
      const village = createVillageLayout(tier);
      const smoke = createSmokeSeeds(tier, village);
      const counts = getNordicCounts(tier);
      expect(smoke.count).toBe(counts.smokeStreams * counts.smokePerStream);
      const houses = [...village.houses].sort((a, b) => b.scale - a.scale);
      for (let index = 0; index < smoke.count; index += 1) {
        const house = houses[Math.floor(index / counts.smokePerStream)];
        const offsetX = chimney.x * house.scale;
        const offsetZ = chimney.z * house.scale;
        const expectedX = house.x + offsetX * Math.cos(house.rotation) + offsetZ * Math.sin(house.rotation);
        const expectedZ = house.z - offsetX * Math.sin(house.rotation) + offsetZ * Math.cos(house.rotation);
        expect(smoke.x[index]).toBeCloseTo(expectedX, 6);
        expect(smoke.z[index]).toBeCloseTo(expectedZ, 6);
        expect(smoke.rise[index]).toBeCloseTo(chimneyTop * house.scale, 6);
        expect(smoke.phase[index]).toBeGreaterThanOrEqual(0);
        expect(smoke.phase[index]).toBeLessThan(1);
        expect(smoke.rise[index]).toBeGreaterThan(0);
      }
    }
  });

  it('seeds fireflies near the shore and samples bounded drift poses', () => {
    const seeds = createFireflySeeds('high');
    expect(seeds.count).toBe(getNordicCounts('high').fireflies);
    const positions = new Float32Array(seeds.count * 3);
    for (let index = 0; index < seeds.count; index += 1) {
      sampleFireflyPosition(4.2, seeds, index, positions, index * 3, -0.3);
      const dx = positions[index * 3] - seeds.x0[index];
      expect(Math.abs(dx)).toBeLessThanOrEqual(seeds.amp[index] + 1e-6);
    }
  });

  it('runs the dirt path above the rendered terrain mesh (TASK-024)', () => {
    const points = createPathPoints();
    expect(points.length).toBeGreaterThan(20);
    const first = points[0];
    const last = points[points.length - 1];
    const vx = NORDIC_WORLD.village.center[0];
    const vz = NORDIC_WORLD.village.center[2];
    expect(Math.hypot(first.x - vx, first.z - vz)).toBeLessThan(2.2);
    expect(Math.hypot(last.x - 3.6, last.z - -0.55)).toBeLessThan(0.6);
    for (const point of points) {
      // Samples the rendered mesh triangles + a clear 8 cm lift, never the
      // analytic field that used to sit up to ~0.4 under the mesh.
      expect(point.y).toBeCloseTo(sampleTerrainMeshHeight(point.x, point.z) + 0.08, 9);
      expect(point.y).toBeGreaterThan(sampleTerrainMeshHeight(point.x, point.z) + 0.05);
    }
  });

  it('keeps trees, rocks, and ground clutter out of the dirt-path corridor (TASK-024)', () => {
    const path = createPathPoints();
    const distanceToPath = (x: number, z: number) =>
      Math.min(...path.map((point) => Math.hypot(x - point.x, z - point.z)));
    for (const tier of ['high', 'low'] as const) {
      for (const tree of createTreeInstances(tier)) {
        expect(distanceToPath(tree.x, tree.z)).toBeGreaterThanOrEqual(0.55 - 1e-9);
      }
      for (const rock of createRockInstances(tier)) {
        expect(distanceToPath(rock.x, rock.z)).toBeGreaterThanOrEqual(0.35 - 1e-9);
      }
      const vegetation = createVegetationInstances(tier);
      for (const item of [
        ...vegetation.tufts,
        ...vegetation.flowers,
        ...vegetation.bushes,
        ...vegetation.rocks,
      ]) {
        expect(distanceToPath(item.x, item.z)).toBeGreaterThanOrEqual(0.32 - 1e-9);
      }
    }
  });

  it('fills the empty ground with biome-aware vegetation (TASK-022)', () => {
    for (const tier of ['high', 'low'] as const) {
      const vegetation = createVegetationInstances(tier);
      const counts = getNordicCounts(tier);
      expect(vegetation.tufts.length).toBeGreaterThan(counts.tufts * 0.8);
      expect(vegetation.flowers.length).toBeGreaterThan(counts.flowers * 0.8);
      expect(vegetation.bushes.length).toBeGreaterThan(0);
      expect(vegetation.rocks.length).toBeGreaterThan(0);

      const biome: [number, number, number] = [0, 0, 0];
      const clear = (x: number, z: number) => {
        const lakeDx = x - NORDIC_WORLD.lake.center[0];
        const lakeDz = z - NORDIC_WORLD.lake.center[2];
        expect(Math.hypot(lakeDx, lakeDz)).toBeGreaterThan(NORDIC_WORLD.lake.radius + 0.4);
        expect(Math.abs(x) < 2.4 && Math.abs(z) < 3.1).toBe(false);
      };
      for (const tuft of [...vegetation.tufts, ...vegetation.flowers]) {
        clear(tuft.x, tuft.z);
        sampleTerrainBiome(tuft.x, tuft.z, biome);
        expect(biome[1]).toBeGreaterThan(biome[0]);
      }
      for (const bush of vegetation.bushes) {
        clear(bush.x, bush.z);
      }
      for (const stone of vegetation.rocks) {
        clear(stone.x, stone.z);
      }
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
