import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { Color } from 'three';
import type { Group, MeshBasicMaterial } from 'three';
import { isAimAligned } from '../game/aim';
import type { MatchSession } from '../game/matchSession';
import { TABLE } from '../game/tuning';
import { INK, PAPER } from './toon';

const CYAN = new Color('#24d6c8');
const GOLD = new Color('#ffd447');

/**
 * [B-08] Aim reticle on the rival half; position follows the player's aim
 * target. Turns gold while aligned with the preferred center lane where the
 * counter-steered racket intercepts the ball path dead-on.
 */
export function AimReticle({ session }: { session: MatchSession }) {
  const sessionRef = useRef(session);
  const groupRef = useRef<Group>(null);
  const ringMatRef = useRef<MeshBasicMaterial>(null);
  const tickMatRefs = useRef<Array<MeshBasicMaterial | null>>([]);

  useFrame(({ clock }) => {
    const aim = sessionRef.current.player.aim;
    const group = groupRef.current;
    if (!group) {
      return;
    }
    group.position.set(aim.x, TABLE.topY + 0.018, aim.z);
    const aligned = isAimAligned(aim, sessionRef.current.player.preferredMarker);
    const pulse = 1 + Math.sin(clock.getElapsedTime() * 5) * 0.045;
    group.scale.setScalar(pulse * (aligned ? 1.06 : 1));

    const color = aligned ? GOLD : CYAN;
    if (ringMatRef.current) {
      ringMatRef.current.color.copy(color);
    }
    for (const material of tickMatRefs.current) {
      material?.color.copy(color);
    }
  });

  return (
    <group ref={groupRef} position={[0, TABLE.topY + 0.018, -0.8]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, 0]}>
        <ringGeometry args={[0.118, 0.178, 40]} />
        <meshBasicMaterial color={INK} transparent opacity={0.48} depthWrite={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.128, 0.16, 40]} />
        <meshBasicMaterial ref={ringMatRef} color="#24d6c8" depthWrite={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
        <circleGeometry args={[0.034, 20]} />
        <meshBasicMaterial color={PAPER} depthWrite={false} />
      </mesh>
      {[0, 1, 2, 3].map((index) => {
        const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
        return (
          <mesh
            key={index}
            position={[Math.cos(angle) * 0.2, 0.003, Math.sin(angle) * 0.2]}
            rotation={[0, -angle, 0]}
          >
            <boxGeometry args={[0.065, 0.008, 0.018]} />
            <meshBasicMaterial
              ref={(material) => {
                tickMatRefs.current[index] = material;
              }}
              color="#24d6c8"
              depthWrite={false}
            />
          </mesh>
        );
      })}
    </group>
  );
}
