import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { Color, DoubleSide, MeshToonMaterial, Object3D } from 'three';
import type { InstancedMesh } from 'three';
import { useUiStore } from '../app/store';
import { useEffectiveReducedMotion } from '../app/useReducedMotion';
import { TABLE } from '../game/tuning';
import { getToonRamp } from './toon';
import {
  applyFlagWindShader,
  createLeafSeeds,
  createMoteSeeds,
  getWindStrength,
  getWindUniforms,
  resolveWindTier,
  sampleLeafPose,
  sampleMotePose,
  WIND,
  WIND_LEAF_COLORS,
  WIND_TIERS,
} from './wind';
import type { LeafPose, MotePose } from './wind';

const FLAG_SIZE = { width: 0.5, height: 0.26 } as const;
const FLAG_POLE_HEIGHT = 2;
const FLAGS = [
  { position: [2.3, TABLE.floorY, -2.0], color: '#33d6ee' },
  { position: [1.9, TABLE.floorY, 2.35], color: '#ff6a45' },
] as const;

/**
 * [B-01] Ambient wind system (`TASK-019`, render-only; instanced flags in
 * `TASK-013`).
 *
 * - Advances the shared wind clock/uniforms once per frame (clamped delta).
 * - Animates seeded instanced leaves and dust motes with preallocated typed
 *   arrays and scratch objects (zero per-frame allocations).
 * - Renders the arena pennant flags whose vertex shader flutters with the
 *   same wind clock; poles, finials, and cloth are instanced draw calls.
 * - Quality tier picks particle counts; Reduced Motion zeroes wind strength
 *   (grass/net/flag shaders freeze) and hides the drifting particles.
 */
export function WindAmbient() {
  const quality = useUiStore((state) => state.quality);
  const reducedMotion = useEffectiveReducedMotion();
  const tier = resolveWindTier(quality);
  const counts = WIND_TIERS[tier];
  const strength = getWindStrength(reducedMotion);
  const windUniforms = getWindUniforms();
  const ramp = getToonRamp();

  const maxLeaves = WIND_TIERS.high.leaves;
  const maxMotes = WIND_TIERS.high.motes;
  const leafSeeds = useMemo(() => createLeafSeeds(maxLeaves), [maxLeaves]);
  const moteSeeds = useMemo(() => createMoteSeeds(maxMotes), [maxMotes]);

  const flagClothMaterial = useMemo(() => {
    const material = new MeshToonMaterial({
      color: '#ffffff',
      gradientMap: ramp,
      side: DoubleSide,
    });
    applyFlagWindShader(material, windUniforms, FLAG_SIZE.width);
    return material;
  }, [ramp, windUniforms]);

  const leavesRef = useRef<InstancedMesh>(null);
  const motesRef = useRef<InstancedMesh>(null);
  const flagPoleRef = useRef<InstancedMesh>(null);
  const flagFinialRef = useRef<InstancedMesh>(null);
  const flagClothRef = useRef<InstancedMesh>(null);
  const elapsedRef = useRef(0);
  const leafPoseRef = useRef<LeafPose>({
    x: 0,
    y: 0,
    z: 0,
    rotX: 0,
    rotY: 0,
    rotZ: 0,
    scale: 1,
  });
  const motePoseRef = useRef<MotePose>({ x: 0, y: 0, z: 0, scale: 1 });
  const leafDummyRef = useRef(new Object3D());
  const moteDummyRef = useRef(new Object3D());

  useLayoutEffect(() => {
    const leaves = leavesRef.current;
    if (leaves) {
      leaves.count = Math.min(counts.leaves, maxLeaves);
    }
    const motes = motesRef.current;
    if (motes) {
      motes.count = Math.min(counts.motes, maxMotes);
    }
  }, [counts.leaves, counts.motes, maxLeaves, maxMotes]);

  useLayoutEffect(() => {
    const leaves = leavesRef.current;
    if (!leaves) {
      return;
    }
    const color = new Color();
    for (let index = 0; index < maxLeaves; index += 1) {
      color.set(WIND_LEAF_COLORS[leafSeeds.colorIndex[index] % WIND_LEAF_COLORS.length]);
      leaves.setColorAt(index, color);
    }
    if (leaves.instanceColor) {
      leaves.instanceColor.needsUpdate = true;
    }
  }, [leafSeeds, maxLeaves]);

  // TASK-013: static flag instances (2 poles, 2 finials, 2 cloths).
  useLayoutEffect(() => {
    const dummy = new Object3D();
    const color = new Color();
    const poles = flagPoleRef.current;
    const finials = flagFinialRef.current;
    const cloths = flagClothRef.current;

    FLAGS.forEach((flag, index) => {
      const [x, y, z] = flag.position;

      if (poles) {
        dummy.position.set(x, y + FLAG_POLE_HEIGHT / 2, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poles.setMatrixAt(index, dummy.matrix);
      }
      if (finials) {
        dummy.position.set(x, y + FLAG_POLE_HEIGHT + 0.03, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        finials.setMatrixAt(index, dummy.matrix);
      }
      if (cloths) {
        dummy.position.set(
          x,
          y + FLAG_POLE_HEIGHT - FLAG_SIZE.height / 2 - 0.05,
          z + FLAG_SIZE.width / 2 + 0.02,
        );
        dummy.rotation.set(0, -Math.PI / 2, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        cloths.setMatrixAt(index, dummy.matrix);
        cloths.setColorAt(index, color.set(flag.color));
      }
    });

    if (poles) poles.instanceMatrix.needsUpdate = true;
    if (finials) finials.instanceMatrix.needsUpdate = true;
    if (cloths) {
      cloths.instanceMatrix.needsUpdate = true;
      if (cloths.instanceColor) {
        cloths.instanceColor.needsUpdate = true;
      }
    }
  }, []);

  useFrame((_, delta) => {
    const dtMs = Math.min(Math.max(delta * 1000, 0), WIND.maxFrameDeltaMs);
    if (strength > 0) {
      elapsedRef.current += dtMs / 1000;
    }
    const uniforms = getWindUniforms();
    uniforms.uWindTime.value = elapsedRef.current;
    uniforms.uWindStrength.value = strength;

    if (strength <= 0) {
      return;
    }

    const elapsed = elapsedRef.current;

    const leaves = leavesRef.current;
    if (leaves) {
      const dummy = leafDummyRef.current;
      const pose = leafPoseRef.current;
      const count = Math.min(counts.leaves, maxLeaves);
      for (let index = 0; index < count; index += 1) {
        sampleLeafPose(elapsed, leafSeeds, index, pose);
        dummy.position.set(pose.x, pose.y, pose.z);
        dummy.rotation.set(pose.rotX, pose.rotY, pose.rotZ);
        dummy.scale.set(pose.scale, pose.scale, pose.scale);
        dummy.updateMatrix();
        leaves.setMatrixAt(index, dummy.matrix);
      }
      leaves.instanceMatrix.needsUpdate = true;
    }

    const motes = motesRef.current;
    if (motes) {
      const dummy = moteDummyRef.current;
      const pose = motePoseRef.current;
      const count = Math.min(counts.motes, maxMotes);
      for (let index = 0; index < count; index += 1) {
        sampleMotePose(elapsed, moteSeeds, index, pose);
        dummy.position.set(pose.x, pose.y, pose.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(pose.scale);
        dummy.updateMatrix();
        motes.setMatrixAt(index, dummy.matrix);
      }
      motes.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      <instancedMesh
        ref={flagPoleRef}
        args={[undefined, undefined, FLAGS.length]}
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.016, 0.022, FLAG_POLE_HEIGHT, 8]} />
        <meshToonMaterial color="#2e4a7f" gradientMap={ramp} />
      </instancedMesh>
      <instancedMesh
        ref={flagFinialRef}
        args={[undefined, undefined, FLAGS.length]}
        frustumCulled={false}
      >
        <sphereGeometry args={[0.045, 8, 6]} />
        <meshToonMaterial color="#ffd447" gradientMap={ramp} />
      </instancedMesh>
      <instancedMesh
        ref={flagClothRef}
        args={[undefined, undefined, FLAGS.length]}
        material={flagClothMaterial}
        frustumCulled={false}
      >
        <planeGeometry args={[FLAG_SIZE.width, FLAG_SIZE.height, 10, 4]} />
      </instancedMesh>

      <instancedMesh
        ref={leavesRef}
        args={[undefined, undefined, maxLeaves]}
        visible={strength > 0}
        frustumCulled={false}
      >
        <planeGeometry args={[1, 0.55]} />
        <meshBasicMaterial color="#ffffff" side={DoubleSide} />
      </instancedMesh>

      <instancedMesh
        ref={motesRef}
        args={[undefined, undefined, maxMotes]}
        visible={strength > 0}
        frustumCulled={false}
      >
        <octahedronGeometry args={[1, 0]} />
        <meshBasicMaterial
          color="#fff6d2"
          transparent
          opacity={0.62}
          depthWrite={false}
        />
      </instancedMesh>
    </group>
  );
}
