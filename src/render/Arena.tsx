import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { Color, MeshBasicMaterial, MeshToonMaterial, Object3D } from 'three';
import type { InstancedMesh, Mesh } from 'three';
import { useUiStore } from '../app/store';
import { TABLE } from '../game/tuning';
import { getDayNightSnapshot } from './dayNight';
import { getSurfaceTextures } from './textures';
import { getToonRamp, PAPER } from './toon';
import { applyNetWindShader, getWindUniforms } from './wind';

const tableWidth = TABLE.halfWidth * 2;
const tableLength = TABLE.halfLength * 2;
const groundY = TABLE.floorY;
const lineY = TABLE.topY + 0.004;
const lineHeight = 0.008;
const netWidth = tableWidth + 0.22;
const netPostX = tableWidth / 2 + 0.11;
const netPostHeight = TABLE.netHeight + 0.08;
const legHeight = Math.abs(groundY) - TABLE.thickness;

const LINE_COLOR = '#fbf7ea';
const TRIM_COLOR = '#d9b36a';

/** Unlit paper elements dim toward this tone at night (TASK-021B: no glow). */
const NIGHT_DIM = new Color('#5d6274');
const PAPER_COLOR = new Color(PAPER);

// TASK-013: table lines, legs, posts, net strips, and net rails are instanced
// into one draw call per geometry/material group. All matrices are static and
// written once on mount.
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

// TASK-021: gold trim strips under the apron (giant-carved table edge).
const TRIM_Y = -TABLE.thickness - 0.071 - 0.008;
const TABLE_TRIM_TRANSFORMS: {
  position: [number, number, number];
  scale: [number, number, number];
}[] = [
  ...[-1, 1].map((sign) => ({
    position: [sign * (tableWidth / 2 - 0.055), TRIM_Y, 0] as [number, number, number],
    scale: [0.034, 0.014, tableLength - 0.14] as [number, number, number],
  })),
  ...[-1, 1].map((sign) => ({
    position: [0, TRIM_Y, sign * (tableLength / 2 - 0.055)] as [number, number, number],
    scale: [tableWidth - 0.14, 0.014, 0.034] as [number, number, number],
  })),
];

const NET_STRIPS = Array.from({ length: 21 }, (_, index) => {
  const span = tableWidth + 0.2;
  return -span / 2 + (index / 20) * span;
});

const NET_HORIZONTAL_RATIOS = [0.28, 0.62] as const;

/**
 * [B-01] The giant's table: green felt, carved stone legs, dark timber apron
 * with gold trim, white lines, and a white net. The surrounding terrain and
 * world live in `NordicWorld` (TASK-021/021B). Unlit net strips/rails/lines
 * dim toward `NIGHT_DIM` at night so they stop glowing against the dark scene.
 */
export function Arena() {
  const ramp = getToonRamp();
  // TASK-018: cached procedural surface textures, tiered by quality setting.
  const quality = useUiStore((state) => state.quality);
  const textures = getSurfaceTextures(quality);
  const lineRef = useRef<InstancedMesh>(null);
  const legRef = useRef<InstancedMesh>(null);
  const postRef = useRef<InstancedMesh>(null);
  const capRef = useRef<InstancedMesh>(null);
  const trimRef = useRef<InstancedMesh>(null);
  const netStripRef = useRef<InstancedMesh>(null);
  const netRailRef = useRef<InstancedMesh>(null);
  const netTapeRef = useRef<Mesh>(null);

  // TASK-019: wind-shader subtle net flutter, driven by the shared wind
  // uniforms updated once per frame in WindAmbient.
  const windUniforms = getWindUniforms();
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

    writeInstances(capRef.current, 2, (index) => {
      const sign = index === 0 ? -1 : 1;
      dummy.position.set(sign * netPostX, netPostHeight + 0.028, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      capRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(trimRef.current, TABLE_TRIM_TRANSFORMS.length, (index) => {
      const transform = TABLE_TRIM_TRANSFORMS[index];
      dummy.position.set(...transform.position);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(...transform.scale);
      dummy.updateMatrix();
      trimRef.current?.setMatrixAt(index, dummy.matrix);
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
  }, []);

  // TASK-021B: unlit white net strips/rails/lines glow against the night
  // scene, so they dim with the day-night cycle (materials via mesh refs).
  useFrame(() => {
    const night = getDayNightSnapshot().night;
    const strip = netStripRef.current?.material as MeshBasicMaterial | undefined;
    if (strip) {
      strip.color.lerpColors(PAPER_COLOR, NIGHT_DIM, night);
    }
    const rail = netRailRef.current?.material as MeshBasicMaterial | undefined;
    if (rail) {
      rail.color.lerpColors(PAPER_COLOR, NIGHT_DIM, night);
    }
    const lines = lineRef.current?.material as MeshBasicMaterial | undefined;
    if (lines) {
      lines.color.lerpColors(PAPER_COLOR, NIGHT_DIM, night);
    }
    // The lit tape gets a partial dim so it stops reading as a glow band too.
    const tape = netTapeRef.current?.material as MeshToonMaterial | undefined;
    if (tape) {
      tape.color.lerpColors(PAPER_COLOR, NIGHT_DIM, night * 0.6);
    }
  });

  return (
    <>
      {/* Sky, fog, terrain, and the sun/moon day-night rig live in `NordicWorld`. */}

      {/* Table ground shadow */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, groundY + 0.008, 0]}
        scale={[1.25, 1.8, 1]}
      >
        <circleGeometry args={[1.35, 36]} />
        <meshBasicMaterial color="#0c2a19" transparent opacity={0.22} depthWrite={false} />
      </mesh>

      {/* Carved stone table legs (instanced) */}
      <instancedMesh
        ref={legRef}
        args={[undefined, undefined, LEG_TRANSFORMS.length]}
        frustumCulled={false}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshToonMaterial color="#7a8696" gradientMap={ramp} map={textures.grainLeg} />
      </instancedMesh>

      {/* Green table body + dark timber apron (TASK-018 felt weave / TASK-021 timber) */}
      <mesh position={[0, -TABLE.thickness / 2, 0]}>
        <boxGeometry args={[tableWidth, TABLE.thickness, tableLength]} />
        <meshToonMaterial color="#22965d" gradientMap={ramp} map={textures.felt} />
      </mesh>
      <mesh position={[0, -TABLE.thickness - 0.035, 0]}>
        <boxGeometry args={[tableWidth - 0.12, 0.07, tableLength - 0.12]} />
        <meshToonMaterial color="#4a3323" gradientMap={ramp} map={textures.grainApron} />
      </mesh>

      {/* Gold trim strips under the apron (instanced) */}
      <instancedMesh
        ref={trimRef}
        args={[undefined, undefined, TABLE_TRIM_TRANSFORMS.length]}
        frustumCulled={false}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color={TRIM_COLOR} />
      </instancedMesh>

      {/* White table lines (instanced) */}
      <instancedMesh
        ref={lineRef}
        args={[undefined, undefined, TABLE_LINE_TRANSFORMS.length]}
        frustumCulled={false}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color={LINE_COLOR} />
      </instancedMesh>

      {/* White net: timber posts with gold caps, strips, rails + fluttered tape */}
      <group>
        <instancedMesh
          ref={postRef}
          args={[undefined, undefined, 2]}
          frustumCulled={false}
        >
          <cylinderGeometry args={[0.024, 0.024, netPostHeight, 10]} />
          <meshToonMaterial color="#5a4030" gradientMap={ramp} />
        </instancedMesh>
        <instancedMesh ref={capRef} args={[undefined, undefined, 2]} frustumCulled={false}>
          <sphereGeometry args={[0.035, 8, 6]} />
          <meshBasicMaterial color={TRIM_COLOR} />
        </instancedMesh>
        <mesh ref={netTapeRef} position={[0, TABLE.netHeight + 0.014, 0]} material={netTapeMaterial}>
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
