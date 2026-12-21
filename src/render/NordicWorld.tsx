import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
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
import { useEffectiveReducedMotion } from '../app/useReducedMotion';
import { TABLE } from '../game/tuning';
import {
  computeDayNightInto,
  DAY_NIGHT,
  getDayNightSnapshot,
} from './dayNight';
import {
  createFireMaterial,
  createGlowMaterial,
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
  createRockInstances,
  createSmokeSeeds,
  createTreeInstances,
  createVillageLayout,
  getCloudClusterCount,
  getNordicCounts,
  NORDIC_WORLD,
  sampleFireflyPosition,
} from './nordicLayout';
import { getToonRamp, PAPER } from './toon';
import { applyFlagWindShader, applyGrassWindShader, getWindStrength, getWindUniforms } from './wind';

/**
 * [B-01] Nordic miniature world + sun/moon day-night rig (`TASK-021`, render-only).
 *
 * The giant's table stands on a stone plateau inside a toy-scale Nordic
 * diorama: a snow-capped fjord mountain ring, a cel water lake with a moored
 * longship, a viking village (glowing windows at night, palisade, dock,
 * chimney smoke), pine forests, boulders, drifting clouds, fireflies, and
 * four corner braziers whose flames light the arena fire-warm at night.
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
  const tier = resolveNordicTier(quality);
  const reducedMotion = useEffectiveReducedMotion();
  const strength = getWindStrength(reducedMotion);
  const windUniforms = getWindUniforms();
  const ramp = getToonRamp();
  const camera = useThree((state) => state.camera);
  const scene = useThree((state) => state.scene);
  const counts = getNordicCounts(tier);
  const mountainCount = counts.mountains + counts.backdropPeaks;

  // Seeded, deterministic layout data (pure module, no per-frame allocation).
  const layout = useMemo(
    () => ({
      mountains: createMountainInstances(tier),
      trees: createTreeInstances(tier),
      rocks: createRockInstances(tier),
      village: createVillageLayout(tier),
      braziers: createBrazierLayout(),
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

  // Cel materials + custom shader materials (all allocation-free per frame).
  const skyMaterial = useMemo(() => createSkyMaterial(tier, windUniforms), [tier, windUniforms]);
  const mountainMaterial = useMemo(() => createMountainMaterial(ramp), [ramp]);
  const waterMaterial = useMemo(() => createWaterMaterial(ramp, windUniforms), [ramp, windUniforms]);
  const wallMaterial = useMemo(() => createHouseMaterial(ramp, 'wall'), [ramp]);
  const roofMaterial = useMemo(() => createHouseMaterial(ramp, 'roof'), [ramp]);
  const fireMaterial = useMemo(() => createFireMaterial(windUniforms), [windUniforms]);
  const glowMaterial = useMemo(() => createGlowMaterial(windUniforms), [windUniforms]);
  const smokeMaterial = useMemo(() => createSmokeMaterial(windUniforms), [windUniforms]);
  const cloudMaterial = useMemo(
    () => new MeshToonMaterial({ color: '#ffffff', gradientMap: ramp }),
    [ramp],
  );
  const stoneMaterial = useMemo(
    () => new MeshToonMaterial({ color: '#6f7680', gradientMap: ramp }),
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
  const foliageMaterial = useMemo(() => {
    const material = new MeshToonMaterial({ color: '#2f6b46', gradientMap: ramp });
    applyGrassWindShader(material, windUniforms, 0.55);
    return material;
  }, [ramp, windUniforms]);
  const sailMaterial = useMemo(() => {
    const material = new MeshToonMaterial({ color: PAPER, gradientMap: ramp, side: DoubleSide });
    applyFlagWindShader(material, windUniforms, 0.34);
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

  // Geometry with per-instance shader attributes.
  const mountainGeometry = useMemo(() => {
    const geometry = new ConeGeometry(0.5, 1, 7);
    const data = new Float32Array(mountainCount * 3);
    layout.mountains.forEach((mountain, index) => {
      data[index * 3] = mountain.seed;
      data[index * 3 + 1] = mountain.snowLine;
      data[index * 3 + 2] = 0;
    });
    geometry.setAttribute('aData', new InstancedBufferAttribute(data, 3));
    return geometry;
  }, [layout, mountainCount]);
  const wallGeometry = useMemo(() => {
    const geometry = new BoxGeometry(...NORDIC_WORLD.village.wallBox);
    const data = new Float32Array(layout.village.houses.length * 3);
    layout.village.houses.forEach((house, index) => {
      data[index * 3] = house.seed;
      data[index * 3 + 1] = house.windows;
      data[index * 3 + 2] = 0;
    });
    geometry.setAttribute('aData', new InstancedBufferAttribute(data, 3));
    return geometry;
  }, [layout]);
  const roofGeometry = useMemo(() => {
    const geometry = new ConeGeometry(...NORDIC_WORLD.village.roofCone, 4);
    const data = new Float32Array(layout.village.houses.length * 3);
    layout.village.houses.forEach((house, index) => {
      data[index * 3] = house.seed;
      data[index * 3 + 1] = 0;
      data[index * 3 + 2] = 0;
    });
    geometry.setAttribute('aData', new InstancedBufferAttribute(data, 3));
    return geometry;
  }, [layout]);
  const smokeGeometry = useMemo(() => {
    const geometry = new SphereGeometry(0.09, 6, 5);
    geometry.setAttribute(
      'aPhase',
      new InstancedBufferAttribute(smokeSeeds.phase.slice(), 1),
    );
    geometry.setAttribute('aSeed', new InstancedBufferAttribute(smokeSeeds.seed.slice(), 1));
    return geometry;
  }, [smokeSeeds]);
  const flameGeometry = useMemo(() => {
    const geometry = new ConeGeometry(0.15, 0.5, 6);
    const seeds = new Float32Array([0.13, 0.47, 0.71, 0.92]);
    geometry.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 1));
    return geometry;
  }, []);
  const fireflyGeometry = useMemo(() => {
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      'position',
      new InstancedBufferAttribute(new Float32Array(fireflySeeds.count * 3), 3),
    );
    return geometry;
  }, [fireflySeeds]);

  const mountainRef = useRef<InstancedMesh>(null);
  const waterRef = useRef<Mesh>(null);
  const skyRef = useRef<Mesh>(null);
  const wallRef = useRef<InstancedMesh>(null);
  const roofRef = useRef<InstancedMesh>(null);
  const palisadeRef = useRef<InstancedMesh>(null);
  const dockRef = useRef<InstancedMesh>(null);
  const trunkRef = useRef<InstancedMesh>(null);
  const foliageRef = useRef<InstancedMesh>(null);
  const rockRef = useRef<InstancedMesh>(null);
  const cloudRef = useRef<InstancedMesh>(null);
  const pillarRef = useRef<InstancedMesh>(null);
  const bowlRef = useRef<InstancedMesh>(null);
  const flameRef = useRef<InstancedMesh>(null);
  const glowRef = useRef<InstancedMesh>(null);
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
  const glowDummy = useRef(new Object3D()).current;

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
    };

    writeInstances(mountainRef.current, mountainCount, (index) => {
      const mountain = layout.mountains[index];
      dummy.position.set(...mountain.position);
      dummy.rotation.set(0, mountain.rotation, 0);
      dummy.scale.set(...mountain.scale);
      dummy.updateMatrix();
      mountainRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(wallRef.current, layout.village.houses.length, (index) => {
      const house = layout.village.houses[index];
      dummy.position.set(house.x, TABLE.floorY + 0.17 * house.scale, house.z);
      dummy.rotation.set(0, house.rotation, 0);
      dummy.scale.setScalar(house.scale);
      dummy.updateMatrix();
      wallRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(roofRef.current, layout.village.houses.length, (index) => {
      const house = layout.village.houses[index];
      const [, wallH] = NORDIC_WORLD.village.wallBox;
      const [, roofH] = NORDIC_WORLD.village.roofCone;
      const roofScale = NORDIC_WORLD.village.roofScale;
      dummy.position.set(
        house.x,
        TABLE.floorY + (wallH + (roofH / 2) * roofScale[1]) * house.scale,
        house.z,
      );
      dummy.rotation.set(0, house.rotation, 0);
      dummy.scale.set(
        roofScale[0] * house.scale,
        roofScale[1] * house.scale,
        roofScale[2] * house.scale,
      );
      dummy.updateMatrix();
      roofRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(palisadeRef.current, layout.village.palisade.length, (index) => {
      const post = layout.village.palisade[index];
      dummy.position.set(post.x, TABLE.floorY + 0.28, post.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      palisadeRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(dockRef.current, layout.village.dock.length, (index) => {
      const plank = layout.village.dock[index];
      dummy.position.set(plank.x, TABLE.floorY + 0.06, plank.z);
      dummy.rotation.set(0, plank.rotation, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      dockRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(trunkRef.current, layout.trees.length, (index) => {
      const tree = layout.trees[index];
      dummy.position.set(tree.x, TABLE.floorY + 0.15 * tree.scale, tree.z);
      dummy.rotation.set(0, tree.rotation, 0);
      dummy.scale.setScalar(tree.scale);
      dummy.updateMatrix();
      trunkRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(foliageRef.current, layout.trees.length, (index) => {
      const tree = layout.trees[index];
      dummy.position.set(tree.x, TABLE.floorY + 0.575 * tree.scale, tree.z);
      dummy.rotation.set(0, tree.rotation, 0);
      dummy.scale.setScalar(tree.scale);
      dummy.updateMatrix();
      foliageRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(rockRef.current, layout.rocks.length, (index) => {
      const rock = layout.rocks[index];
      dummy.position.set(rock.x, TABLE.floorY + rock.scaleY * 0.35, rock.z);
      dummy.rotation.set(rock.rotation, rock.rotation * 0.7, rock.rotation * 0.4);
      dummy.scale.set(rock.scaleX, rock.scaleY, rock.scaleZ);
      dummy.updateMatrix();
      rockRef.current?.setMatrixAt(index, dummy.matrix);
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

    writeInstances(pillarRef.current, layout.braziers.length, (index) => {
      const brazier = layout.braziers[index];
      dummy.position.set(brazier.position[0], TABLE.floorY + 0.5, brazier.position[2]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      pillarRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(bowlRef.current, layout.braziers.length, (index) => {
      const brazier = layout.braziers[index];
      dummy.position.set(brazier.position[0], TABLE.floorY + 1.12, brazier.position[2]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 0.7, 1);
      dummy.updateMatrix();
      bowlRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(flameRef.current, layout.braziers.length, (index) => {
      const brazier = layout.braziers[index];
      dummy.position.set(brazier.position[0], TABLE.floorY + 1.42, brazier.position[2]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      flameRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(smokeRef.current, smokeSeeds.count, (index) => {
      dummy.position.set(smokeSeeds.x[index], smokeSeeds.y[index], smokeSeeds.z[index]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      smokeRef.current?.setMatrixAt(index, dummy.matrix);
    });
  }, [layout, smokeSeeds, cloudClusters, cloudPuffCount, mountainCount]);

  // Dispose GPU resources created in useMemo on unmount.
  useEffect(() => {
    return () => {
      skyMaterial.dispose();
      mountainMaterial.dispose();
      waterMaterial.dispose();
      wallMaterial.dispose();
      roofMaterial.dispose();
      fireMaterial.dispose();
      glowMaterial.dispose();
      smokeMaterial.dispose();
      cloudMaterial.dispose();
      stoneMaterial.dispose();
      timberMaterial.dispose();
      trunkMaterial.dispose();
      foliageMaterial.dispose();
      sailMaterial.dispose();
      fireflyMaterial.dispose();
      mountainGeometry.dispose();
      wallGeometry.dispose();
      roofGeometry.dispose();
      smokeGeometry.dispose();
      flameGeometry.dispose();
      fireflyGeometry.dispose();
    };
  }, [
    skyMaterial,
    mountainMaterial,
    waterMaterial,
    wallMaterial,
    roofMaterial,
    fireMaterial,
    glowMaterial,
    smokeMaterial,
    cloudMaterial,
    stoneMaterial,
    timberMaterial,
    trunkMaterial,
    foliageMaterial,
    sailMaterial,
    fireflyMaterial,
    mountainGeometry,
    wallGeometry,
    roofGeometry,
    smokeGeometry,
    flameGeometry,
    fireflyGeometry,
  ]);

  useFrame((_, delta) => {
    const dtMs = Math.min(Math.max(delta * 1000, 0), DAY_NIGHT.maxFrameDeltaMs);
    elapsedRef.current += dtMs / 1000;
    const state = getDayNightSnapshot();
    computeDayNightInto(elapsedRef.current, state, phaseOffsetRef.current);

    // Scene background + fog follow the cycle (reused Color instance in place).
    const fog = scene.fog as FogType | null;
    if (fog instanceof Fog) {
      fog.color.setRGB(state.fogColor[0], state.fogColor[1], state.fogColor[2]);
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
    const wallMat = wallRef.current?.material as ShaderMaterial | undefined;
    const roofMat = roofRef.current?.material as ShaderMaterial | undefined;
    const skyMat = skyRef.current?.material as ShaderMaterial | undefined;
    const smokeMat = smokeRef.current?.material as ShaderMaterial | undefined;
    const glowMat = glowRef.current?.material as ShaderMaterial | undefined;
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
    if (wallMat) {
      syncLightUniforms(wallMat, state);
      writeScalarUniform(wallMat.uniforms.uNight, state.night);
    }
    if (roofMat) {
      syncLightUniforms(roofMat, state);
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
    if (glowMat) {
      writeScalarUniform(glowMat.uniforms.uNight, state.night);
    }
    if (cloudMat) {
      cloudMat.color.setRGB(state.cloudColor[0], state.cloudColor[1], state.cloudColor[2]);
    }

    // Braziers: billboarded warm glow planes facing the camera.
    const glow = glowRef.current;
    if (glow) {
      glow.visible = state.night > 0.01;
      if (glow.visible) {
        for (let index = 0; index < layout.braziers.length; index += 1) {
          const brazier = layout.braziers[index];
          glowDummy.position.set(brazier.position[0], TABLE.floorY + 1.45, brazier.position[2]);
          glowDummy.quaternion.copy(camera.quaternion);
          glowDummy.scale.setScalar(2.4);
          glowDummy.updateMatrix();
          glow.setMatrixAt(index, glowDummy.matrix);
        }
        glow.instanceMatrix.needsUpdate = true;
      }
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
          sampleFireflyPosition(windUniforms.uWindTime.value, fireflySeeds, index, positions, index * 3);
        }
        fireflyGeo.attributes.position.needsUpdate = true;
      }
    }

    // Longship: gentle wind bob (frozen under Reduced Motion).
    const ship = shipRef.current;
    if (ship) {
      ship.position.y =
        NORDIC_WORLD.lake.waterY +
        0.05 +
        Math.sin(windUniforms.uWindTime.value * 0.8) * 0.02 * strength;
      ship.rotation.z = Math.sin(windUniforms.uWindTime.value * 0.5) * 0.03 * strength;
    }
  });

  const brazierLightCount = tier === 'high' ? 4 : 2;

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
          position={[brazier.position[0], TABLE.floorY + 1.6, brazier.position[2]]}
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

      {/* Snow-capped mountain ring */}
      <instancedMesh
        ref={mountainRef}
        args={[undefined, undefined, mountainCount]}
        geometry={mountainGeometry}
        material={mountainMaterial}
        frustumCulled={false}
      />

      {/* Fjord lake with cel waves */}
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
        <circleGeometry args={[NORDIC_WORLD.lake.radius, 40]} />
      </mesh>

      {/* Viking village */}
      <instancedMesh
        ref={wallRef}
        args={[undefined, undefined, layout.village.houses.length]}
        geometry={wallGeometry}
        material={wallMaterial}
        frustumCulled={false}
      />
      <instancedMesh
        ref={roofRef}
        args={[undefined, undefined, layout.village.houses.length]}
        geometry={roofGeometry}
        material={roofMaterial}
        frustumCulled={false}
      />
      <instancedMesh
        ref={palisadeRef}
        args={[undefined, undefined, layout.village.palisade.length]}
        material={timberMaterial}
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.045, 0.055, 0.55, 5]} />
      </instancedMesh>
      <instancedMesh
        ref={dockRef}
        args={[undefined, undefined, layout.village.dock.length]}
        material={timberMaterial}
        frustumCulled={false}
      >
        <boxGeometry args={[0.52, 0.07, 0.16]} />
      </instancedMesh>

      {/* Moored longship with wind-fluttered sail */}
      <group
        ref={shipRef}
        position={[layout.village.ship.x, NORDIC_WORLD.lake.waterY, layout.village.ship.z]}
        rotation={[0, layout.village.ship.rotation, 0]}
      >
        <mesh material={trunkMaterial}>
          <boxGeometry args={[0.85, 0.18, 0.22]} />
        </mesh>
        <mesh position={[0.46, 0.06, 0]} rotation={[0, 0, -Math.PI / 2]} material={timberMaterial}>
          <coneGeometry args={[0.08, 0.32, 4]} />
        </mesh>
        <mesh position={[-0.44, 0.05, 0]} material={timberMaterial}>
          <boxGeometry args={[0.1, 0.16, 0.2]} />
        </mesh>
        <mesh position={[0.05, 0.3, 0]} material={timberMaterial}>
          <cylinderGeometry args={[0.018, 0.018, 0.42, 5]} />
        </mesh>
        <mesh position={[0.22, 0.26, 0]} material={sailMaterial}>
          <planeGeometry args={[0.34, 0.3]} />
        </mesh>
      </group>

      {/* Pine forest */}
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

      {/* Clouds (tinted by the cycle) */}
      <instancedMesh
        ref={cloudRef}
        args={[undefined, undefined, cloudPuffCount]}
        material={cloudMaterial}
        frustumCulled={false}
      >
        <sphereGeometry args={[1, 10, 8]} />
      </instancedMesh>

      {/* Corner braziers: pillar, bowl, cel flame, warm night glow */}
      <instancedMesh
        ref={pillarRef}
        args={[undefined, undefined, layout.braziers.length]}
        material={stoneMaterial}
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.15, 0.19, 1.0, 6]} />
      </instancedMesh>
      <instancedMesh
        ref={bowlRef}
        args={[undefined, undefined, layout.braziers.length]}
        material={stoneMaterial}
        frustumCulled={false}
      >
        <sphereGeometry args={[0.36, 8, 6]} />
      </instancedMesh>
      <instancedMesh
        ref={flameRef}
        args={[undefined, undefined, layout.braziers.length]}
        geometry={flameGeometry}
        material={fireMaterial}
        frustumCulled={false}
        renderOrder={3}
      />
      <instancedMesh
        ref={glowRef}
        args={[undefined, undefined, layout.braziers.length]}
        material={glowMaterial}
        frustumCulled={false}
        renderOrder={3}
      >
        <planeGeometry args={[2.4, 2.4]} />
      </instancedMesh>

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
