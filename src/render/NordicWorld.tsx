import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Fog,
  InstancedBufferAttribute,
  MeshToonMaterial,
  Object3D,
  PointsMaterial,
  SphereGeometry,
} from 'three';
import type {
  AmbientLight,
  DirectionalLight,
  Fog as FogType,
  Group,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  PointLight,
  Points,
  ShaderMaterial,
} from 'three';
import { useUiStore } from '../app/store';
import {
  LONGSHIP_SHIELD_SLOTS,
  createBrazierTowerGeometry,
  createJaggedPeakGeometry,
  createLonghouseGeometry,
  createLongshipHullGeometry,
  createPalisadeGeometry,
  createTerrainGeometry,
} from './nordicGeometry';
import { useEffectiveReducedMotion } from '../app/useReducedMotion';
import { TABLE } from '../game/tuning';
import {
  computeDayNightInto,
  DAY_NIGHT,
  getDayNightSnapshot,
  writeFogRange,
} from './dayNight';
import {
  createFireMaterial,
  createHouseMaterial,
  createMountainMaterial,
  createSkyMaterial,
  createSmokeMaterial,
  createWaterMaterial,
  resolveNordicTier,
  syncLightUniforms,
  writeScalarUniform,
} from './nordicShaders';
import {
  CLOUD_CLUSTERS,
  CLOUD_PUFFS,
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
  sampleFireflyPosition,
  sampleTerrainHeight,
} from './nordicLayout';
import { getToonRamp, PAPER } from './toon';
import { applyFlagWindShader, applyGrassWindShader, getWindStrength, getWindUniforms } from './wind';

/** Ground level for every terrain-sampled object. */
function groundAt(x: number, z: number): number {
  return TABLE.floorY + sampleTerrainHeight(x, z);
}

/**
 * TASK-022C: wide mountain bases are sunk slightly into the sloped terrain so
 * the skirt never floats on the uphill side of the footprint.
 */
function mountainBaseY(x: number, z: number, width: number): number {
  return groundAt(x, z) - (0.2 + width * 0.1);
}

// TASK-024: the flame cone (height 0.5) now sits fully above the bowl rim
// (top at 1.535) instead of being half-buried inside the dome.
const BRAZIER_FLAME_Y = 1.8;
/** Warm point-light height above the tower base. */
const BRAZIER_LIGHT_Y = 1.95;

/**
 * [B-01] Nordic miniature world + sun/moon day-night rig (`TASK-021`,
 * reworked `TASK-021B`, render-only).
 *
 * The giant's table stands on a flat grassy plateau inside an elevated
 * terrain: rolling grass (subtle forest variation) stretching to the horizon,
 * a lake basin pressed below the water, a flattened village plateau, and a
 * ring of jagged grass-to-snow mountains closing the horizon. The village is a detailed viking settlement (gabled
 * longhouses with glowing windows, pointed-log palisade, plank dock, a
 * longship with shields and dragon head, and a dirt path toward the arena),
 * lit at night by carved stone torch towers with cel flames.
 *
 * Presentation-only: the day-night snapshot is advanced once per frame from a
 * clamped frame delta (`computeDayNightInto`), lights/fog/sky/materials are
 * updated in place (zero allocations), and the shared wind clock drives all
 * ambient motion. Quality tiers count geometry/particles; Reduced Motion
 * freezes sway, hides smoke/fireflies/aurora, and keeps the cycle (lighting
 * change is not motion).
 */
export function NordicWorld() {
  const quality = useUiStore((state) => state.quality);
  const fogDistance = useUiStore((state) => state.fogDistance);
  // TASK-014: alternate arena palette (render-only tint over the cycle).
  const arenaPalette = useUiStore((state) => state.arenaPalette);
  const tier = resolveNordicTier(quality);
  const reducedMotion = useEffectiveReducedMotion();
  const strength = getWindStrength(reducedMotion);
  const windUniforms = getWindUniforms();
  const ramp = getToonRamp();
  const scene = useThree((state) => state.scene);
  const counts = getNordicCounts(tier);
  const mountainCount = counts.heroPeaks + counts.mountains + counts.backdropPeaks;

  // Seeded, deterministic layout data (pure module, no per-frame allocation).
  const layout = useMemo(
    () => ({
      mountains: createMountainInstances(tier),
      trees: createTreeInstances(tier),
      rocks: createRockInstances(tier),
      vegetation: createVegetationInstances(tier),
      village: createVillageLayout(tier),
      braziers: createBrazierLayout(),
      path: createPathPoints(),
    }),
    [tier],
  );
  const smokeSeeds = useMemo(() => createSmokeSeeds(tier, layout.village), [tier, layout]);
  const fireflySeeds = useMemo(() => createFireflySeeds(tier), [tier]);
  const cloudClusters = useMemo(
    () => CLOUD_CLUSTERS.slice(0, getCloudClusterCount(tier)),
    [tier],
  );
  const cloudPuffCount = cloudClusters.length * CLOUD_PUFFS.length;
  const fireflyBaseY = useMemo(
    () => groundAt(NORDIC_WORLD.fireflies.center[0], NORDIC_WORLD.fireflies.center[2]),
    [],
  );

  // Cel materials + custom shader materials (all allocation-free per frame).
  const skyMaterial = useMemo(() => createSkyMaterial(tier, windUniforms), [tier, windUniforms]);
  const mountainMaterial = useMemo(() => createMountainMaterial(ramp), [ramp]);
  const waterMaterial = useMemo(() => createWaterMaterial(ramp, windUniforms), [ramp, windUniforms]);
  const houseMaterial = useMemo(() => createHouseMaterial(ramp), [ramp]);
  const fireMaterial = useMemo(() => createFireMaterial(windUniforms), [windUniforms]);
  const smokeMaterial = useMemo(() => createSmokeMaterial(windUniforms), [windUniforms]);
  const cloudMaterial = useMemo(
    () => new MeshToonMaterial({ color: '#ffffff', gradientMap: ramp }),
    [ramp],
  );
  const stoneMaterial = useMemo(
    () => new MeshToonMaterial({ color: '#757c87', gradientMap: ramp }),
    [ramp],
  );
  const timberMaterial = useMemo(
    () => new MeshToonMaterial({ color: '#4e3828', gradientMap: ramp }),
    [ramp],
  );
  const trunkMaterial = useMemo(
    () => new MeshToonMaterial({ color: '#5a4030', gradientMap: ramp }),
    [ramp],
  );
  const hullMaterial = useMemo(
    () => new MeshToonMaterial({ color: '#5b402b', gradientMap: ramp }),
    [ramp],
  );
  const shieldMaterial = useMemo(
    () => new MeshToonMaterial({ color: '#ffffff', gradientMap: ramp }),
    [ramp],
  );
  const pathMaterial = useMemo(
    () => new MeshToonMaterial({ color: '#8a6f52', gradientMap: ramp }),
    [ramp],
  );
  const terrainMaterial = useMemo(
    () => new MeshToonMaterial({ vertexColors: true, gradientMap: ramp }),
    [ramp],
  );
  const foliageMaterial = useMemo(() => {
    const material = new MeshToonMaterial({ color: '#2f6b46', gradientMap: ramp });
    applyGrassWindShader(material, windUniforms, 0.55);
    return material;
  }, [ramp, windUniforms]);
  const tuftMaterial = useMemo(() => {
    const material = new MeshToonMaterial({ color: '#ffffff', gradientMap: ramp });
    applyGrassWindShader(material, windUniforms, 0.34);
    return material;
  }, [ramp, windUniforms]);
  const flowerMaterial = useMemo(() => {
    const material = new MeshToonMaterial({ color: '#ffffff', gradientMap: ramp });
    applyGrassWindShader(material, windUniforms, 0.16);
    return material;
  }, [ramp, windUniforms]);
  const bushMaterial = useMemo(() => {
    const material = new MeshToonMaterial({ color: '#3f7a46', gradientMap: ramp });
    applyGrassWindShader(material, windUniforms, 0.3);
    return material;
  }, [ramp, windUniforms]);
  const sailMaterial = useMemo(() => {
    const material = new MeshToonMaterial({ color: PAPER, gradientMap: ramp, side: DoubleSide });
    applyFlagWindShader(material, windUniforms, 0.5);
    return material;
  }, [ramp, windUniforms]);
  const fireflyMaterial = useMemo(
    () =>
      new PointsMaterial({
        color: '#ffc46b',
        size: 0.07,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    [],
  );

  // One-off geometries (procedural; disposed on unmount).
  const terrainGeometry = useMemo(() => createTerrainGeometry(), []);
  const peakGeometry = useMemo(() => {
    const geometry = createJaggedPeakGeometry();
    const data = new Float32Array(mountainCount * 3);
    layout.mountains.forEach((mountain, index) => {
      const baseY = mountainBaseY(mountain.x, mountain.z, mountain.width);
      data[index * 3] = mountain.seed;
      // World Y where the grass-green lower slope fades into white snow.
      data[index * 3 + 1] = baseY + mountain.height * mountain.snowFraction;
      data[index * 3 + 2] = 0;
    });
    geometry.setAttribute('aData', new InstancedBufferAttribute(data, 3));
    return geometry;
  }, [layout, mountainCount]);
  const houseGeometry = useMemo(() => {
    const geometry = createLonghouseGeometry();
    const data = new Float32Array(layout.village.houses.length * 3);
    layout.village.houses.forEach((house, index) => {
      data[index * 3] = house.seed;
      data[index * 3 + 1] = house.windows;
      data[index * 3 + 2] = 0;
    });
    geometry.setAttribute('aData', new InstancedBufferAttribute(data, 3));
    return geometry;
  }, [layout]);
  const palisadeGeometry = useMemo(() => createPalisadeGeometry(), []);
  const towerGeometry = useMemo(() => createBrazierTowerGeometry(), []);
  const hullGeometry = useMemo(() => createLongshipHullGeometry(), []);
  const shieldGeometry = useMemo(() => new CylinderGeometry(0.05, 0.05, 0.02, 10), []);
  const pathGeometry = useMemo(() => {
    const points = layout.path;
    const positions: number[] = [];
    const normals: number[] = [];
    const indices: number[] = [];
    const width = 0.14;
    // Shared left/right vertices per path point (averaged tangents) keep the
    // raised ribbon continuous through bends with no sawtooth edge gaps.
    for (let i = 0; i < points.length; i += 1) {
      const point = points[i];
      const prev = points[Math.max(0, i - 1)];
      const next = points[Math.min(points.length - 1, i + 1)];
      const dx = next.x - prev.x;
      const dz = next.z - prev.z;
      const length = Math.hypot(dx, dz) || 1;
      const nx = -dz / length;
      const nz = dx / length;
      positions.push(
        point.x + nx * width,
        TABLE.floorY + point.y,
        point.z + nz * width,
        point.x - nx * width,
        TABLE.floorY + point.y,
        point.z - nz * width,
      );
      normals.push(0, 1, 0, 0, 1, 0);
    }
    for (let i = 0; i < points.length - 1; i += 1) {
      const base = i * 2;
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
    geometry.setIndex(indices);
    return geometry;
  }, [layout]);
  const smokeGeometry = useMemo(() => {
    const geometry = new SphereGeometry(0.09, 6, 5);
    geometry.setAttribute('aPhase', new InstancedBufferAttribute(smokeSeeds.phase.slice(), 1));
    geometry.setAttribute('aSeed', new InstancedBufferAttribute(smokeSeeds.seed.slice(), 1));
    return geometry;
  }, [smokeSeeds]);
  const flameGeometry = useMemo(() => {
    const geometry = new ConeGeometry(0.17, 0.5, 6);
    const seeds = new Float32Array([0.13, 0.47, 0.71, 0.92]);
    geometry.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 1));
    return geometry;
  }, []);
  const flameCoreGeometry = useMemo(() => new ConeGeometry(0.09, 0.34, 6), []);
  const fireflyGeometry = useMemo(() => {
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      'position',
      new BufferAttribute(new Float32Array(fireflySeeds.count * 3), 3),
    );
    return geometry;
  }, [fireflySeeds]);

  const mountainRef = useRef<InstancedMesh>(null);
  const waterRef = useRef<Mesh>(null);
  const skyRef = useRef<Mesh>(null);
  const houseRef = useRef<InstancedMesh>(null);
  const palisadeRef = useRef<InstancedMesh>(null);
  const dockRef = useRef<InstancedMesh>(null);
  const shieldRef = useRef<InstancedMesh>(null);
  const trunkRef = useRef<InstancedMesh>(null);
  const foliageRef = useRef<InstancedMesh>(null);
  const tuftRef = useRef<InstancedMesh>(null);
  const flowerRef = useRef<InstancedMesh>(null);
  const bushRef = useRef<InstancedMesh>(null);
  const vegRockRef = useRef<InstancedMesh>(null);
  const rockRef = useRef<InstancedMesh>(null);
  const cloudRef = useRef<InstancedMesh>(null);
  const towerRef = useRef<InstancedMesh>(null);
  const flameRef = useRef<InstancedMesh>(null);
  const flameCoreRef = useRef<InstancedMesh>(null);
  const smokeRef = useRef<InstancedMesh>(null);
  const fireflyRef = useRef<Points>(null);
  const shipRef = useRef<Group>(null);
  const sunLightRef = useRef<DirectionalLight>(null);
  const moonLightRef = useRef<DirectionalLight>(null);
  const ambientRef = useRef<AmbientLight>(null);
  const hemiRef = useRef<HemisphereLight>(null);
  const brazierLightRefs = useRef<Array<PointLight | null>>([]);

  const elapsedRef = useRef(0);
  const phaseOffsetRef = useRef(0);

  // DEV-only: seek the cycle phase for browser smoke tests.
  useEffect(() => {
    if (!import.meta.env.DEV) {
      return undefined;
    }
    window.__ultimatePingpongDayNight = {
      seek(phase: number) {
        const cycle = DAY_NIGHT.cycleSeconds;
        const u = (elapsedRef.current / cycle + DAY_NIGHT.startPhase) % 1;
        phaseOffsetRef.current = phase - u;
      },
      state() {
        const snapshot = getDayNightSnapshot();
        return {
          elapsed: elapsedRef.current,
          phaseOffset: phaseOffsetRef.current,
          night: snapshot.night,
          day: snapshot.day,
          dusk: snapshot.dusk,
          sunIntensity: snapshot.sunIntensity,
          fog: [...snapshot.fogColor],
        };
      },
    };
    return () => {
      delete window.__ultimatePingpongDayNight;
    };
  }, []);

  // Static instance matrices (written once, TASK-013 instancing pattern).
  useLayoutEffect(() => {
    const dummy = new Object3D();

    const writeInstances = (
      mesh: InstancedMesh | null,
      count: number,
      write: (index: number) => void,
    ) => {
      if (!mesh) {
        return;
      }
      mesh.count = count;
      for (let index = 0; index < count; index += 1) {
        write(index);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    };

    writeInstances(mountainRef.current, mountainCount, (index) => {
      const mountain = layout.mountains[index];
      const baseY = mountainBaseY(mountain.x, mountain.z, mountain.width);
      dummy.position.set(mountain.x, baseY + mountain.height / 2, mountain.z);
      dummy.rotation.set(0, mountain.rotation, 0);
      dummy.scale.set(mountain.width, mountain.height, mountain.width);
      dummy.updateMatrix();
      mountainRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(houseRef.current, layout.village.houses.length, (index) => {
      const house = layout.village.houses[index];
      dummy.position.set(house.x, groundAt(house.x, house.z) + 0.17 * house.scale, house.z);
      dummy.rotation.set(0, house.rotation, 0);
      dummy.scale.setScalar(house.scale);
      dummy.updateMatrix();
      houseRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(palisadeRef.current, layout.village.palisade.length, (index) => {
      const post = layout.village.palisade[index];
      dummy.position.set(post.x, groundAt(post.x, post.z), post.z);
      dummy.rotation.set(0, palisadeAngle(post.x), 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      palisadeRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(dockRef.current, layout.village.dock.length, (index) => {
      const plank = layout.village.dock[index];
      const y = Math.max(NORDIC_WORLD.lake.waterY + 0.05, groundAt(plank.x, plank.z) + 0.06);
      dummy.position.set(plank.x, y, plank.z);
      dummy.rotation.set(0, plank.rotation, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      dockRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(trunkRef.current, layout.trees.length, (index) => {
      const tree = layout.trees[index];
      dummy.position.set(tree.x, groundAt(tree.x, tree.z) + 0.15 * tree.scale, tree.z);
      dummy.rotation.set(0, tree.rotation, 0);
      dummy.scale.setScalar(tree.scale);
      dummy.updateMatrix();
      trunkRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(foliageRef.current, layout.trees.length, (index) => {
      const tree = layout.trees[index];
      dummy.position.set(tree.x, groundAt(tree.x, tree.z) + 0.575 * tree.scale, tree.z);
      dummy.rotation.set(0, tree.rotation, 0);
      dummy.scale.setScalar(tree.scale);
      dummy.updateMatrix();
      foliageRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(rockRef.current, layout.rocks.length, (index) => {
      const rock = layout.rocks[index];
      dummy.position.set(rock.x, groundAt(rock.x, rock.z) + rock.scaleY * 0.3, rock.z);
      dummy.rotation.set(rock.rotation, rock.rotation * 0.7, rock.rotation * 0.4);
      dummy.scale.set(rock.scaleX, rock.scaleY, rock.scaleZ);
      dummy.updateMatrix();
      rockRef.current?.setMatrixAt(index, dummy.matrix);
    });

    // TASK-022: biome-aware ground clutter (grass, flowers, bushes, stones).
    const color = new Color();
    writeInstances(tuftRef.current, layout.vegetation.tufts.length, (index) => {
      const tuft = layout.vegetation.tufts[index];
      dummy.position.set(tuft.x, groundAt(tuft.x, tuft.z) + 0.17 * tuft.scale, tuft.z);
      dummy.rotation.set(0, tuft.rotation, Math.sin(tuft.rotation) * 0.18);
      dummy.scale.setScalar(tuft.scale);
      dummy.updateMatrix();
      tuftRef.current?.setMatrixAt(index, dummy.matrix);
      tuftRef.current?.setColorAt(
        index,
        color.set(['#4f8f52', '#5f9e5c', '#6fae6a'][Math.trunc(tuft.seed * 3) % 3]),
      );
    });
    writeInstances(flowerRef.current, layout.vegetation.flowers.length, (index) => {
      const flower = layout.vegetation.flowers[index];
      dummy.position.set(flower.x, groundAt(flower.x, flower.z) + 0.09, flower.z);
      dummy.rotation.set(0, flower.rotation, 0);
      dummy.scale.setScalar(0.75 + flower.scale * 0.4);
      dummy.updateMatrix();
      flowerRef.current?.setMatrixAt(index, dummy.matrix);
      flowerRef.current?.setColorAt(
        index,
        color.set(['#fff6d8', '#ffd447', '#ffb8c8'][Math.trunc(flower.seed * 3) % 3]),
      );
    });
    writeInstances(bushRef.current, layout.vegetation.bushes.length, (index) => {
      const bush = layout.vegetation.bushes[index];
      dummy.position.set(bush.x, groundAt(bush.x, bush.z) + 0.14 * bush.scale, bush.z);
      dummy.rotation.set(0, bush.rotation, 0);
      dummy.scale.set(bush.scale, bush.scale * 0.8, bush.scale);
      dummy.updateMatrix();
      bushRef.current?.setMatrixAt(index, dummy.matrix);
    });
    writeInstances(vegRockRef.current, layout.vegetation.rocks.length, (index) => {
      const stone = layout.vegetation.rocks[index];
      dummy.position.set(stone.x, groundAt(stone.x, stone.z) + stone.scaleY * 0.3, stone.z);
      dummy.rotation.set(stone.rotation, stone.rotation * 0.7, stone.rotation * 0.4);
      dummy.scale.set(stone.scaleX, stone.scaleY, stone.scaleZ);
      dummy.updateMatrix();
      vegRockRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(cloudRef.current, cloudPuffCount, (index) => {
      const cluster = cloudClusters[Math.floor(index / CLOUD_PUFFS.length)];
      const puff = CLOUD_PUFFS[index % CLOUD_PUFFS.length];
      dummy.position.set(
        cluster.position[0] + puff.offset[0] * cluster.scale,
        cluster.position[1] + puff.offset[1] * cluster.scale,
        cluster.position[2] + puff.offset[2] * cluster.scale,
      );
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(puff.radius * cluster.scale);
      dummy.updateMatrix();
      cloudRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(towerRef.current, layout.braziers.length, (index) => {
      const brazier = layout.braziers[index];
      dummy.position.set(brazier.position[0], groundAt(brazier.position[0], brazier.position[2]), brazier.position[2]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      towerRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(flameRef.current, layout.braziers.length, (index) => {
      const brazier = layout.braziers[index];
      dummy.position.set(
        brazier.position[0],
        groundAt(brazier.position[0], brazier.position[2]) + BRAZIER_FLAME_Y,
        brazier.position[2],
      );
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      flameRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(flameCoreRef.current, layout.braziers.length, (index) => {
      const brazier = layout.braziers[index];
      dummy.position.set(
        brazier.position[0],
        groundAt(brazier.position[0], brazier.position[2]) + BRAZIER_FLAME_Y - 0.04,
        brazier.position[2],
      );
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      flameCoreRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(smokeRef.current, smokeSeeds.count, (index) => {
      dummy.position.set(
        smokeSeeds.x[index],
        groundAt(smokeSeeds.x[index], smokeSeeds.z[index]) + smokeSeeds.rise[index],
        smokeSeeds.z[index],
      );
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      smokeRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(shieldRef.current, LONGSHIP_SHIELD_SLOTS.length, (index) => {
      const slot = LONGSHIP_SHIELD_SLOTS[index];
      dummy.position.set(slot.x, slot.y, slot.z);
      // Cylinder axis Y -> Z so the shield face lies flat on the hull side.
      dummy.rotation.set(Math.PI / 2, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      shieldRef.current?.setMatrixAt(index, dummy.matrix);
      const colors = ['#b3402a', '#3f6fb5', '#d9b36a'];
      shieldRef.current?.setColorAt(index, new Color(colors[index % 3]));
    });
  }, [layout, smokeSeeds, cloudClusters, cloudPuffCount, mountainCount, peakGeometry]);

  // Dispose GPU resources created in useMemo on unmount.
  useEffect(() => {
    return () => {
      skyMaterial.dispose();
      mountainMaterial.dispose();
      waterMaterial.dispose();
      houseMaterial.dispose();
      fireMaterial.dispose();
      smokeMaterial.dispose();
      cloudMaterial.dispose();
      stoneMaterial.dispose();
      timberMaterial.dispose();
      trunkMaterial.dispose();
      hullMaterial.dispose();
      shieldMaterial.dispose();
      pathMaterial.dispose();
      terrainMaterial.dispose();
      foliageMaterial.dispose();
      tuftMaterial.dispose();
      flowerMaterial.dispose();
      bushMaterial.dispose();
      sailMaterial.dispose();
      fireflyMaterial.dispose();
      terrainGeometry.dispose();
      peakGeometry.dispose();
      houseGeometry.dispose();
      palisadeGeometry.dispose();
      towerGeometry.dispose();
      hullGeometry.dispose();
      shieldGeometry.dispose();
      pathGeometry.dispose();
      smokeGeometry.dispose();
      flameGeometry.dispose();
      flameCoreGeometry.dispose();
      fireflyGeometry.dispose();
    };
  }, [
    skyMaterial,
    mountainMaterial,
    waterMaterial,
    houseMaterial,
    fireMaterial,
    smokeMaterial,
    cloudMaterial,
    stoneMaterial,
    timberMaterial,
    trunkMaterial,
    hullMaterial,
    shieldMaterial,
    pathMaterial,
    terrainMaterial,
    foliageMaterial,
    tuftMaterial,
    flowerMaterial,
    bushMaterial,
    sailMaterial,
    fireflyMaterial,
    terrainGeometry,
    peakGeometry,
    houseGeometry,
    palisadeGeometry,
    towerGeometry,
    hullGeometry,
    shieldGeometry,
    pathGeometry,
    smokeGeometry,
    flameGeometry,
    flameCoreGeometry,
    fireflyGeometry,
  ]);

  useFrame((_, delta) => {
    const dtMs = Math.min(Math.max(delta * 1000, 0), DAY_NIGHT.maxFrameDeltaMs);
    elapsedRef.current += dtMs / 1000;
    const state = getDayNightSnapshot();
    computeDayNightInto(elapsedRef.current, state, phaseOffsetRef.current, arenaPalette);

    // Scene background + fog follow the cycle (reused Color instance in place).
    // TASK-022B: the Fog Distance setting scales fog near/far live.
    const fog = scene.fog as FogType | null;
    if (fog instanceof Fog) {
      fog.color.setRGB(state.fogColor[0], state.fogColor[1], state.fogColor[2]);
      writeFogRange(fog, fogDistance);
    }
    const background = scene.background as Color | null;
    if (background instanceof Color) {
      background.setRGB(state.fogColor[0], state.fogColor[1], state.fogColor[2]);
    }

    // Sun + moon directional lights (positioned along -dir toward the origin).
    const sunLight = sunLightRef.current;
    if (sunLight) {
      sunLight.position.set(
        -state.sunDir[0] * 25,
        -state.sunDir[1] * 25,
        -state.sunDir[2] * 25,
      );
      sunLight.color.setRGB(state.sunColor[0], state.sunColor[1], state.sunColor[2]);
      sunLight.intensity = state.sunIntensity;
    }
    const moonLight = moonLightRef.current;
    if (moonLight) {
      moonLight.position.set(
        -state.moonDir[0] * 30,
        -state.moonDir[1] * 30,
        -state.moonDir[2] * 30,
      );
      moonLight.color.setRGB(state.moonColor[0], state.moonColor[1], state.moonColor[2]);
      moonLight.intensity = state.moonIntensity;
    }

    // Warm fire ambience at night (never white, never pitch dark).
    const ambient = ambientRef.current;
    if (ambient) {
      ambient.color.setRGB(state.ambientColor[0], state.ambientColor[1], state.ambientColor[2]);
      ambient.intensity = state.ambientIntensity;
    }
    const hemi = hemiRef.current;
    if (hemi) {
      hemi.color.setRGB(state.hemiSky[0], state.hemiSky[1], state.hemiSky[2]);
      hemi.groundColor.setRGB(state.hemiGround[0], state.hemiGround[1], state.hemiGround[2]);
      hemi.intensity = state.hemiIntensity;
    }
    for (const light of brazierLightRefs.current) {
      if (light) {
        light.intensity = state.warmLightIntensity;
      }
    }

    // Cel materials: light uniforms + per-phase palette uniforms. Materials
    // are read through mesh refs (the eslint immutability rule disallows
    // mutating hook-created values directly).
    const mountainMat = mountainRef.current?.material as ShaderMaterial | undefined;
    const waterMat = waterRef.current?.material as ShaderMaterial | undefined;
    const houseMat = houseRef.current?.material as ShaderMaterial | undefined;
    const skyMat = skyRef.current?.material as ShaderMaterial | undefined;
    const smokeMat = smokeRef.current?.material as ShaderMaterial | undefined;
    const cloudMat = cloudRef.current?.material as MeshToonMaterial | undefined;

    if (mountainMat) {
      syncLightUniforms(mountainMat, state);
    }
    if (waterMat) {
      syncLightUniforms(waterMat, state);
      waterMat.uniforms.uWaterColor.value.setRGB(
        state.waterColor[0],
        state.waterColor[1],
        state.waterColor[2],
      );
    }
    if (houseMat) {
      syncLightUniforms(houseMat, state);
      writeScalarUniform(houseMat.uniforms.uNight, state.night);
    }
    if (skyMat) {
      const sky = skyMat.uniforms;
      sky.uSunDir.value.set(state.sunDir[0], state.sunDir[1], state.sunDir[2]);
      sky.uSunDiscColor.value.setRGB(
        state.sunDiscColor[0],
        state.sunDiscColor[1],
        state.sunDiscColor[2],
      );
      writeScalarUniform(sky.uSunDiscBright, state.sunDiscBright);
      sky.uMoonDir.value.set(state.moonDir[0], state.moonDir[1], state.moonDir[2]);
      sky.uZenithColor.value.setRGB(state.zenithColor[0], state.zenithColor[1], state.zenithColor[2]);
      sky.uHorizonColor.value.setRGB(state.fogColor[0], state.fogColor[1], state.fogColor[2]);
      writeScalarUniform(sky.uNight, state.night);
      writeScalarUniform(sky.uStars, state.starsOpacity);
      writeScalarUniform(sky.uAurora, state.auroraIntensity);
    }
    if (smokeMat) {
      smokeMat.uniforms.uSmokeColor.value.setRGB(
        state.smokeColor[0],
        state.smokeColor[1],
        state.smokeColor[2],
      );
    }
    if (cloudMat) {
      cloudMat.color.setRGB(state.cloudColor[0], state.cloudColor[1], state.cloudColor[2]);
    }

    // Fireflies drift near the village at night (hidden under Reduced Motion).
    const fireflies = fireflyRef.current;
    if (fireflies) {
      const fireflyMat = fireflies.material as PointsMaterial;
      const fireflyGeo = fireflies.geometry as BufferGeometry;
      const visible = state.night > 0.02 && strength > 0;
      fireflies.visible = visible;
      fireflyMat.opacity = state.night;
      if (visible) {
        const positions = fireflyGeo.attributes.position.array as Float32Array;
        for (let index = 0; index < fireflySeeds.count; index += 1) {
          sampleFireflyPosition(
            windUniforms.uWindTime.value,
            fireflySeeds,
            index,
            positions,
            index * 3,
            fireflyBaseY,
          );
        }
        fireflyGeo.attributes.position.needsUpdate = true;
      }
    }

    // Longship: gentle wind bob (frozen under Reduced Motion).
    const ship = shipRef.current;
    if (ship) {
      ship.position.y =
        NORDIC_WORLD.lake.waterY +
        0.02 +
        Math.sin(windUniforms.uWindTime.value * 0.8) * 0.02 * strength;
      ship.rotation.z = Math.sin(windUniforms.uWindTime.value * 0.5) * 0.03 * strength;
    }
  });

  const brazierLightCount = tier === 'high' ? 4 : 2;
  const ship = layout.village.ship;

  return (
    <>
      {/* Day-night rig: background, fog, sun/moon, warm ambience, fire lights */}
      <color attach="background" args={['#a6d8ee']} />
      <fog attach="fog" args={['#a6d8ee', DAY_NIGHT.fog.near, DAY_NIGHT.fog.far]} />
      <ambientLight ref={ambientRef} intensity={0.38} />
      <hemisphereLight ref={hemiRef} color="#e6f7ff" groundColor="#7fa86a" intensity={0.78} />
      <directionalLight ref={sunLightRef} position={[-6, -9, -4]} intensity={1.95} color="#fff3d6" />
      <directionalLight ref={moonLightRef} position={[0, -30, 0]} intensity={0} color="#d6e2ff" />
      {layout.braziers.slice(0, brazierLightCount).map((brazier, index) => (
        <pointLight
          key={index}
          ref={(light) => {
            brazierLightRefs.current[index] = light;
          }}
          position={[
            brazier.position[0],
            groundAt(brazier.position[0], brazier.position[2]) + BRAZIER_LIGHT_Y,
            brazier.position[2],
          ]}
          color="#ff9a3c"
          intensity={0}
          distance={13}
          decay={1}
        />
      ))}

      {/* Sky dome: gradient, sun/moon discs, stars, aurora */}
      <mesh ref={skyRef} material={skyMaterial} frustumCulled={false} renderOrder={-10}>
        <sphereGeometry args={[60, 24, 16]} />
      </mesh>

      {/* Elevated biome terrain (TASK-021B) */}
      <mesh geometry={terrainGeometry} material={terrainMaterial} frustumCulled={false} />

      {/* Jagged grass-to-snow mountains closing the horizon */}
      <instancedMesh
        ref={mountainRef}
        args={[undefined, undefined, mountainCount]}
        geometry={peakGeometry}
        material={mountainMaterial}
        frustumCulled={false}
      />

      {/* Fjord lake with cel waves (terrain dips below it, TASK-021B) */}
      <mesh
        ref={waterRef}
        material={waterMaterial}
        position={[
          NORDIC_WORLD.lake.center[0],
          NORDIC_WORLD.lake.waterY,
          NORDIC_WORLD.lake.center[2],
        ]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <circleGeometry args={[NORDIC_WORLD.lake.radius + 0.1, 40]} />
      </mesh>

      {/* Viking village: gabled longhouses, pointed-log palisade, dock, path */}
      <instancedMesh
        ref={houseRef}
        args={[undefined, undefined, layout.village.houses.length]}
        geometry={houseGeometry}
        material={houseMaterial}
        frustumCulled={false}
      />
      <instancedMesh
        ref={palisadeRef}
        args={[undefined, undefined, layout.village.palisade.length]}
        geometry={palisadeGeometry}
        material={timberMaterial}
        frustumCulled={false}
      />
      <instancedMesh
        ref={dockRef}
        args={[undefined, undefined, layout.village.dock.length]}
        material={timberMaterial}
        frustumCulled={false}
      >
        <boxGeometry args={[0.52, 0.07, 0.16]} />
      </instancedMesh>
      <mesh geometry={pathGeometry} material={pathMaterial} frustumCulled={false} />

      {/* Moored longship: open hull + dragon prow, shields, mast, sail, oar */}
      <group
        ref={shipRef}
        position={[ship.x, NORDIC_WORLD.lake.waterY + 0.02, ship.z]}
        rotation={[0, ship.rotation, 0]}
      >
        <mesh geometry={hullGeometry} material={hullMaterial} />
        <instancedMesh
          ref={shieldRef}
          args={[undefined, undefined, LONGSHIP_SHIELD_SLOTS.length]}
          geometry={shieldGeometry}
          material={shieldMaterial}
          frustumCulled={false}
        />
        {/* Mast, yard, and broadside sail (visible face from the shore) */}
        <mesh position={[0.04, 0.42, 0]} material={timberMaterial}>
          <cylinderGeometry args={[0.017, 0.02, 0.72, 7]} />
        </mesh>
        <mesh position={[0.08, 0.66, 0]} rotation={[0, 0, Math.PI / 2]} material={timberMaterial}>
          <cylinderGeometry args={[0.012, 0.012, 0.56, 6]} />
        </mesh>
        <mesh position={[0.06, 0.44, 0]} material={sailMaterial}>
          <planeGeometry args={[0.5, 0.42]} />
        </mesh>
        {/* Steering oar on the starboard quarter */}
        <mesh position={[-0.42, 0.1, 0.19]} rotation={[0, 0, 0.34]} material={timberMaterial}>
          <cylinderGeometry args={[0.012, 0.014, 0.48, 6]} />
        </mesh>
        <mesh position={[-0.47, -0.04, 0.19]} rotation={[0, 0, 0.34]} material={timberMaterial}>
          <boxGeometry args={[0.035, 0.16, 0.09]} />
        </mesh>
      </group>

      {/* Pine forest (clustered groves) */}
      <instancedMesh
        ref={trunkRef}
        args={[undefined, undefined, layout.trees.length]}
        material={trunkMaterial}
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.03, 0.05, 0.3, 5]} />
      </instancedMesh>
      <instancedMesh
        ref={foliageRef}
        args={[undefined, undefined, layout.trees.length]}
        material={foliageMaterial}
        frustumCulled={false}
      >
        <coneGeometry args={[0.25, 0.55, 6]} />
      </instancedMesh>

      {/* Boulders */}
      <instancedMesh
        ref={rockRef}
        args={[undefined, undefined, layout.rocks.length]}
        material={stoneMaterial}
        frustumCulled={false}
      >
        <icosahedronGeometry args={[0.5, 0]} />
      </instancedMesh>

      {/* Biome ground clutter (TASK-022): grass, flowers, bushes, stones */}
      <instancedMesh
        ref={tuftRef}
        args={[undefined, undefined, layout.vegetation.tufts.length]}
        material={tuftMaterial}
        frustumCulled={false}
      >
        <coneGeometry args={[0.075, 0.34, 4]} />
      </instancedMesh>
      <instancedMesh
        ref={flowerRef}
        args={[undefined, undefined, layout.vegetation.flowers.length]}
        material={flowerMaterial}
        frustumCulled={false}
      >
        <coneGeometry args={[0.05, 0.16, 5]} />
      </instancedMesh>
      <instancedMesh
        ref={bushRef}
        args={[undefined, undefined, layout.vegetation.bushes.length]}
        material={bushMaterial}
        frustumCulled={false}
      >
        <icosahedronGeometry args={[0.16, 0]} />
      </instancedMesh>
      <instancedMesh
        ref={vegRockRef}
        args={[undefined, undefined, layout.vegetation.rocks.length]}
        material={stoneMaterial}
        frustumCulled={false}
      >
        <icosahedronGeometry args={[0.5, 0]} />
      </instancedMesh>

      {/* Clouds (tinted by the cycle) */}
      <instancedMesh
        ref={cloudRef}
        args={[undefined, undefined, cloudPuffCount]}
        material={cloudMaterial}
        frustumCulled={false}
      >
        <sphereGeometry args={[1, 10, 8]} />
      </instancedMesh>

      {/* Carved stone torch towers with cel flames */}
      <instancedMesh
        ref={towerRef}
        args={[undefined, undefined, layout.braziers.length]}
        geometry={towerGeometry}
        material={stoneMaterial}
        frustumCulled={false}
      />
      <instancedMesh
        ref={flameRef}
        args={[undefined, undefined, layout.braziers.length]}
        geometry={flameGeometry}
        material={fireMaterial}
        frustumCulled={false}
        renderOrder={3}
      />
      <instancedMesh
        ref={flameCoreRef}
        args={[undefined, undefined, layout.braziers.length]}
        geometry={flameCoreGeometry}
        material={fireMaterial}
        frustumCulled={false}
        renderOrder={3}
      />

      {/* Chimney smoke (hidden under Reduced Motion) */}
      <group visible={!reducedMotion}>
        <instancedMesh
          ref={smokeRef}
          args={[undefined, undefined, smokeSeeds.count]}
          geometry={smokeGeometry}
          material={smokeMaterial}
          frustumCulled={false}
          renderOrder={2}
        />
      </group>

      {/* Fireflies (hidden under Reduced Motion) */}
      <points
        ref={fireflyRef}
        geometry={fireflyGeometry}
        material={fireflyMaterial}
        visible={false}
        frustumCulled={false}
        renderOrder={3}
      />
    </>
  );
}

/** Deterministic per-post angle so palisade logs never line up visually. */
function palisadeAngle(x: number): number {
  return ((Math.trunc(x * 97.13) % 628) / 100);
}
