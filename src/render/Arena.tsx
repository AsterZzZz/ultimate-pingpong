import { useLayoutEffect, useMemo, useRef } from 'react';
import { Color, MeshBasicMaterial, MeshToonMaterial, Object3D } from 'three';
import type { InstancedMesh } from 'three';
import { useUiStore } from '../app/store';
import { createRngState, nextRandom } from '../game/rng';
import { TABLE } from '../game/tuning';
import { getSurfaceTextures } from './textures';
import { getToonRamp, INK, PAPER } from './toon';
import { applyGrassWindShader, applyNetWindShader, getWindUniforms } from './wind';

const tableWidth = TABLE.halfWidth * 2;
const tableLength = TABLE.halfLength * 2;
const groundY = TABLE.floorY;
const lineY = TABLE.topY + 0.004;
const lineHeight = 0.008;
const netWidth = tableWidth + 0.22;
const netPostX = tableWidth / 2 + 0.11;
const netPostHeight = TABLE.netHeight + 0.08;
const legHeight = Math.abs(groundY) - TABLE.thickness;
const TUFT_HEIGHT = 0.34;
const FLOWER_HEIGHT = 0.16;

const LINE_COLOR = '#fbf7ea';
const GRASS_TONES = ['#3f8f45', '#55a95b', '#6dbe6c'];

interface FieldInstance {
  x: number;
  z: number;
  scale: number;
  rotation: number;
  tone: number;
}

function createFieldInstances(
  count: number,
  seed: number,
  minRadius: number,
  maxRadius: number,
): FieldInstance[] {
  let rngState = createRngState(seed);
  const items: FieldInstance[] = [];
  let guard = 0;

  while (items.length < count && guard < count * 20) {
    guard += 1;
    const a = nextRandom(rngState);
    rngState = a.state;
    const b = nextRandom(rngState);
    rngState = b.state;
    const c = nextRandom(rngState);
    rngState = c.state;

    const angle = a.value * Math.PI * 2;
    const radius = minRadius + b.value * (maxRadius - minRadius);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius * 0.95;

    // Keep the table, legs, and strike-plane rackets clear.
    if (Math.abs(x) < 2.1 && Math.abs(z) < 2.8) {
      continue;
    }

    items.push({
      x,
      z,
      scale: 0.72 + c.value * 0.85,
      rotation: a.value * Math.PI * 2,
      tone: Math.min(2, Math.floor(b.value * 3)),
    });
  }

  return items;
}

const HILLS: { position: [number, number, number]; scale: [number, number, number]; color: string }[] = [
  { position: [15, groundY, -8], scale: [7, 3.2, 7], color: '#4f9b55' },
  { position: [21, groundY, 3], scale: [9, 4.2, 8], color: '#3f8a4b' },
  { position: [13, groundY, 10], scale: [6, 2.4, 6], color: '#67b56a' },
  { position: [3, groundY, -19], scale: [8, 2.8, 6], color: '#4f9b55' },
  { position: [-2, groundY, 20], scale: [9, 3.1, 7], color: '#3f8a4b' },
  { position: [27, groundY, -11], scale: [10, 4.8, 9], color: '#3f8a4b' },
];

const CLOUDS: { position: [number, number, number]; scale: number }[] = [
  { position: [17, 7.5, -11], scale: 1 },
  { position: [23, 8.6, 5], scale: 1.25 },
  { position: [11, 8.2, 13], scale: 0.9 },
  { position: [31, 9.4, -3], scale: 1.4 },
];

const CLOUD_PUFFS: { offset: [number, number, number]; radius: number }[] = [
  { offset: [-0.65, 0, 0], radius: 0.72 },
  { offset: [0, 0.18, 0], radius: 0.95 },
  { offset: [0.75, 0, 0], radius: 0.65 },
];

const NET_STRIPS = Array.from({ length: 21 }, (_, index) => {
  const span = tableWidth + 0.2;
  return -span / 2 + (index / 20) * span;
});

const NET_HORIZONTAL_RATIOS = [0.28, 0.62] as const;

// TASK-013: table lines, legs, posts, net strips, net rails, hills, and cloud
// puffs are instanced into one draw call per geometry/material group. All
// matrices are static and written once on mount.
const TABLE_LINE_TRANSFORMS: {
  position: [number, number, number];
  scale: [number, number, number];
}[] = [
  ...[-1, 1].map((sign) => ({
    position: [sign * (TABLE.halfWidth - 0.0225), lineY, 0] as [number, number, number],
    scale: [0.045, lineHeight, tableLength] as [number, number, number],
  })),
  ...[-1, 1].map((sign) => ({
    position: [0, lineY, sign * (TABLE.halfLength - 0.0225)] as [number, number, number],
    scale: [tableWidth, lineHeight, 0.045] as [number, number, number],
  })),
  {
    position: [0, lineY, 0],
    scale: [0.028, lineHeight, tableLength],
  },
];

const LEG_TRANSFORMS = [-1, 1].flatMap((xSign) =>
  [-1, 1].map((zSign) => ({
    position: [
      xSign * 0.68,
      (TABLE.topY - TABLE.thickness + groundY) / 2,
      zSign * 1.16,
    ] as [number, number, number],
    scale: [0.09, legHeight, 0.09] as [number, number, number],
  })),
);

/** [B-01] Grassland arena, green table, white lines, white net, toon lighting. */
export function Arena() {
  const ramp = getToonRamp();
  // TASK-018: cached procedural surface textures, tiered by quality setting.
  const quality = useUiStore((state) => state.quality);
  const textures = getSurfaceTextures(quality);
  const tuftRef = useRef<InstancedMesh>(null);
  const flowerRef = useRef<InstancedMesh>(null);
  const lineRef = useRef<InstancedMesh>(null);
  const legRef = useRef<InstancedMesh>(null);
  const postRef = useRef<InstancedMesh>(null);
  const netStripRef = useRef<InstancedMesh>(null);
  const netRailRef = useRef<InstancedMesh>(null);
  const hillRef = useRef<InstancedMesh>(null);
  const cloudRef = useRef<InstancedMesh>(null);
  const tufts = useMemo(() => createFieldInstances(170, 20261220, 2.2, 12.5), []);
  const flowers = useMemo(() => createFieldInstances(46, 77123, 2.5, 9.5), []);

  // TASK-019: wind-shader grass/foliage sway and subtle net flutter, driven by
  // the shared wind uniforms updated once per frame in WindAmbient.
  const windUniforms = getWindUniforms();
  const tuftMaterial = useMemo(() => {
    const material = new MeshToonMaterial({ color: '#ffffff', gradientMap: ramp });
    applyGrassWindShader(material, windUniforms, TUFT_HEIGHT);
    return material;
  }, [ramp, windUniforms]);
  const flowerMaterial = useMemo(() => {
    const material = new MeshToonMaterial({ color: '#ffffff', gradientMap: ramp });
    applyGrassWindShader(material, windUniforms, FLOWER_HEIGHT);
    return material;
  }, [ramp, windUniforms]);
  const netStripMaterial = useMemo(() => {
    const material = new MeshBasicMaterial({
      color: PAPER,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
    });
    applyNetWindShader(material, windUniforms, 'strip', TABLE.netHeight);
    return material;
  }, [windUniforms]);
  const netTapeMaterial = useMemo(() => {
    const material = new MeshToonMaterial({ color: PAPER, gradientMap: ramp });
    applyNetWindShader(material, windUniforms, 'tape', TABLE.netHeight);
    return material;
  }, [ramp, windUniforms]);

  useLayoutEffect(() => {
    const dummy = new Object3D();
    const color = new Color();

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

    writeInstances(lineRef.current, TABLE_LINE_TRANSFORMS.length, (index) => {
      const transform = TABLE_LINE_TRANSFORMS[index];
      dummy.position.set(...transform.position);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(...transform.scale);
      dummy.updateMatrix();
      lineRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(legRef.current, LEG_TRANSFORMS.length, (index) => {
      const transform = LEG_TRANSFORMS[index];
      dummy.position.set(...transform.position);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(...transform.scale);
      dummy.updateMatrix();
      legRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(postRef.current, 2, (index) => {
      const sign = index === 0 ? -1 : 1;
      dummy.position.set(sign * netPostX, netPostHeight / 2, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(netStripRef.current, NET_STRIPS.length, (index) => {
      dummy.position.set(NET_STRIPS[index], TABLE.netHeight / 2, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      netStripRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(netRailRef.current, NET_HORIZONTAL_RATIOS.length, (index) => {
      dummy.position.set(0, TABLE.netHeight * NET_HORIZONTAL_RATIOS[index], 0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      netRailRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(hillRef.current, HILLS.length, (index) => {
      const hill = HILLS[index];
      dummy.position.set(...hill.position);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(...hill.scale);
      dummy.updateMatrix();
      hillRef.current?.setMatrixAt(index, dummy.matrix);
      hillRef.current?.setColorAt(index, color.set(hill.color));
    });

    const cloudPuffCount = CLOUDS.length * CLOUD_PUFFS.length;
    writeInstances(cloudRef.current, cloudPuffCount, (index) => {
      const cloud = CLOUDS[Math.floor(index / CLOUD_PUFFS.length)];
      const puff = CLOUD_PUFFS[index % CLOUD_PUFFS.length];
      dummy.position.set(
        cloud.position[0] + puff.offset[0] * cloud.scale,
        cloud.position[1] + puff.offset[1] * cloud.scale,
        cloud.position[2] + puff.offset[2] * cloud.scale,
      );
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(puff.radius * cloud.scale);
      dummy.updateMatrix();
      cloudRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(tuftRef.current, tufts.length, (index) => {
      const tuft = tufts[index];
      dummy.position.set(tuft.x, groundY + 0.15 * tuft.scale, tuft.z);
      dummy.rotation.set(0, tuft.rotation, Math.sin(tuft.rotation) * 0.18);
      dummy.scale.set(tuft.scale, tuft.scale, tuft.scale);
      dummy.updateMatrix();
      tuftRef.current?.setMatrixAt(index, dummy.matrix);
      tuftRef.current?.setColorAt(index, color.set(GRASS_TONES[tuft.tone]));
    });

    writeInstances(flowerRef.current, flowers.length, (index) => {
      const flower = flowers[index];
      dummy.position.set(flower.x, groundY + 0.1, flower.z);
      dummy.rotation.set(0, flower.rotation, 0);
      dummy.scale.setScalar(0.75 + flower.scale * 0.45);
      dummy.updateMatrix();
      flowerRef.current?.setMatrixAt(index, dummy.matrix);
      flowerRef.current?.setColorAt(
        index,
        color.set(
          flower.tone === 0 ? '#fff6d8' : flower.tone === 1 ? '#ffd447' : '#ffb8c8',
        ),
      );
    });
  }, [flowers, tufts]);

  return (
    <>
      <color attach="background" args={['#a6d8ee']} />
      <fog attach="fog" args={['#a6d8ee', 15, 34]} />
      <ambientLight intensity={0.38} />
      <hemisphereLight color="#e6f7ff" groundColor="#3f7a44" intensity={0.78} />
      <directionalLight position={[6, 9, 4]} intensity={1.95} color="#fff4dd" />

      {/* Grassland field (TASK-018: procedural grass speckle/patches) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, groundY, 0]}>
        <circleGeometry args={[36, 48]} />
        <meshToonMaterial color="#62b967" gradientMap={ramp} map={textures.grassField} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-2.6, groundY + 0.003, 2.8]}>
        <circleGeometry args={[4.4, 32]} />
        <meshToonMaterial color="#6dc472" gradientMap={ramp} map={textures.grassPatch} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[3.4, groundY + 0.004, -2.4]}>
        <circleGeometry args={[5.0, 32]} />
        <meshToonMaterial color="#58ae5e" gradientMap={ramp} map={textures.grassPatch} />
      </mesh>

      <instancedMesh
        ref={tuftRef}
        args={[undefined, undefined, tufts.length]}
        material={tuftMaterial}
        frustumCulled={false}
      >
        <coneGeometry args={[0.075, TUFT_HEIGHT, 4]} />
      </instancedMesh>
      <instancedMesh
        ref={flowerRef}
        args={[undefined, undefined, flowers.length]}
        material={flowerMaterial}
        frustumCulled={false}
      >
        <coneGeometry args={[0.05, FLOWER_HEIGHT, 5]} />
      </instancedMesh>

      {/* Hills (instanced) */}
      <instancedMesh
        ref={hillRef}
        args={[undefined, undefined, HILLS.length]}
        frustumCulled={false}
      >
        <sphereGeometry args={[1, 12, 8]} />
        <meshToonMaterial color="#ffffff" gradientMap={ramp} />
      </instancedMesh>

      {/* Cloud puffs (instanced) */}
      <instancedMesh
        ref={cloudRef}
        args={[undefined, undefined, CLOUDS.length * CLOUD_PUFFS.length]}
        frustumCulled={false}
      >
        <sphereGeometry args={[1, 10, 8]} />
        <meshToonMaterial color="#ffffff" gradientMap={ramp} />
      </instancedMesh>

      {/* Table ground shadow */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, groundY + 0.008, 0]}
        scale={[1.25, 1.8, 1]}
      >
        <circleGeometry args={[1.35, 36]} />
        <meshBasicMaterial color={INK} transparent opacity={0.22} depthWrite={false} />
      </mesh>

      {/* Table legs (instanced) */}
      <instancedMesh
        ref={legRef}
        args={[undefined, undefined, LEG_TRANSFORMS.length]}
        frustumCulled={false}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshToonMaterial color="#2e4a7f" gradientMap={ramp} map={textures.grainLeg} />
      </instancedMesh>

      {/* Green table body + darker apron (TASK-018: felt weave / grain) */}
      <mesh position={[0, -TABLE.thickness / 2, 0]}>
        <boxGeometry args={[tableWidth, TABLE.thickness, tableLength]} />
        <meshToonMaterial color="#22965d" gradientMap={ramp} map={textures.felt} />
      </mesh>
      <mesh position={[0, -TABLE.thickness - 0.035, 0]}>
        <boxGeometry args={[tableWidth - 0.12, 0.07, tableLength - 0.12]} />
        <meshToonMaterial color="#167347" gradientMap={ramp} map={textures.grainApron} />
      </mesh>

      {/* White table lines (instanced) */}
      <instancedMesh
        ref={lineRef}
        args={[undefined, undefined, TABLE_LINE_TRANSFORMS.length]}
        frustumCulled={false}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color={LINE_COLOR} />
      </instancedMesh>

      {/* White net: instanced posts, strips, rails + wind-fluttered top tape */}
      <group>
        <instancedMesh
          ref={postRef}
          args={[undefined, undefined, 2]}
          frustumCulled={false}
        >
          <cylinderGeometry args={[0.024, 0.024, netPostHeight, 10]} />
          <meshToonMaterial color={PAPER} gradientMap={ramp} />
        </instancedMesh>
        <mesh position={[0, TABLE.netHeight + 0.014, 0]} material={netTapeMaterial}>
          <boxGeometry args={[netWidth + 0.06, 0.032, 0.04, 18, 1, 1]} />
        </mesh>
        <instancedMesh
          ref={netStripRef}
          args={[undefined, undefined, NET_STRIPS.length]}
          material={netStripMaterial}
          frustumCulled={false}
        >
          <boxGeometry args={[0.007, TABLE.netHeight, 0.006, 1, 4, 1]} />
        </instancedMesh>
        <instancedMesh
          ref={netRailRef}
          args={[undefined, undefined, NET_HORIZONTAL_RATIOS.length]}
          frustumCulled={false}
        >
          <boxGeometry args={[tableWidth + 0.2, 0.007, 0.006]} />
          <meshBasicMaterial
            color={PAPER}
            transparent
            opacity={0.8}
            depthWrite={false}
          />
        </instancedMesh>
      </group>
    </>
  );
}
