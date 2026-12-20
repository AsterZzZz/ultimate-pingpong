import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import type { Mesh, ShaderMaterial } from 'three';
import { useUiStore } from '../app/store';
import { useEffectiveReducedMotion } from '../app/useReducedMotion';
import {
  createGodRayMaterial,
  getGodRayStrength,
  GOD_RAYS,
  GOD_RAY_CARDS,
  resolveGodRayTier,
} from './godRayField';

/**
 * [B-01] Additive sun-shaft cards (`TASK-020`, render-only).
 *
 * Each card sits at a fixed world position off the sunlit side of the arena
 * and billboards to the camera around the view axis, rotated by its shaft
 * angle. The fragment shader draws scrolling procedural noise along the beam,
 * so no screen-space god-ray buffer is allocated.
 *
 * - Quality picks 6 cards (auto/high) or 3 (low).
 * - Reduced Motion hides the group and stops advancing the presentation clock.
 * - Uses clamped frame delta only; never reads simulation or wall-clock time.
 */
export function GodRays() {
  const quality = useUiStore((state) => state.quality);
  const reducedMotion = useEffectiveReducedMotion();
  const tier = resolveGodRayTier(quality);
  const count = GOD_RAYS.tierCards[tier];
  const strength = getGodRayStrength(reducedMotion);
  const camera = useThree((state) => state.camera);

  const cards = useMemo(() => GOD_RAY_CARDS.slice(0, count), [count]);
  const materials = useMemo(
    () => GOD_RAY_CARDS.map((card) => createGodRayMaterial(card)),
    [],
  );
  const meshRefs = useRef<Array<Mesh | null>>([]);
  const elapsedRef = useRef(0);

  useEffect(
    () => () => {
      for (const material of materials) {
        material.dispose();
      }
    },
    [materials],
  );

  useFrame((_, delta) => {
    if (strength <= 0) {
      return;
    }

    const dtMs = Math.min(Math.max(delta * 1000, 0), GOD_RAYS.maxFrameDeltaMs);
    elapsedRef.current += dtMs / 1000;
    const elapsed = elapsedRef.current;

    for (let index = 0; index < cards.length; index += 1) {
      const mesh = meshRefs.current[index];
      if (!mesh) {
        continue;
      }
      const card = cards[index];
      mesh.quaternion.copy(camera.quaternion);
      mesh.rotateZ(card.angle);
      const material = mesh.material as ShaderMaterial;
      material.uniforms.uTime.value = elapsed * card.speed;
    }
  });

  return (
    <group visible={strength > 0}>
      {cards.map((card, index) => (
        <mesh
          key={index}
          ref={(mesh) => {
            meshRefs.current[index] = mesh;
          }}
          position={[
            card.position[0],
            card.position[1],
            card.position[2],
          ]}
          material={materials[index]}
          frustumCulled={false}
          renderOrder={2}
        >
          <planeGeometry args={[card.length, card.thickness]} />
        </mesh>
      ))}
    </group>
  );
}
