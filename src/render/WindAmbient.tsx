import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { Color, DoubleSide, Object3D } from 'three';
import type { InstancedMesh } from 'three';
import { useUiStore } from '../app/store';
import { useEffectiveReducedMotion } from '../app/useReducedMotion';
import {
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

/**
 * [B-01] Ambient wind system (`TASK-019`, render-only; instanced particles in
 * `TASK-013`; pennant flags removed in `TASK-022B`).
 *
 * - Advances the shared wind clock/uniforms once per frame (clamped delta).
 * - Animates seeded instanced leaves and dust motes with preallocated typed
 *   arrays and scratch objects (zero per-frame allocations).
 * - The shared wind clock still drives the wind-patched materials elsewhere
 *   (grass tufts/flowers/bushes, net strips/tape, the longship sail, and the
 *   flag-wind shader used by the sail).
 * - Quality tier picks particle counts; Reduced Motion zeroes wind strength
 *   (shaders freeze) and hides the drifting particles.
 */
export function WindAmbient() {
  const quality = useUiStore((state) => state.quality);
  const reducedMotion = useEffectiveReducedMotion();
  const tier = resolveWindTier(quality);
  const counts = WIND_TIERS[tier];
  const strength = getWindStrength(reducedMotion);

  const maxLeaves = WIND_TIERS.high.leaves;
  const maxMotes = WIND_TIERS.high.motes;
  const leafSeeds = useMemo(() => createLeafSeeds(maxLeaves), [maxLeaves]);
  const moteSeeds = useMemo(() => createMoteSeeds(maxMotes), [maxMotes]);

  const leavesRef = useRef<InstancedMesh>(null);
  const motesRef = useRef<InstancedMesh>(null);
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
