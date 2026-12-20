import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { Color } from 'three';
import type { Group, Mesh, MeshBasicMaterial } from 'three';
import { isAimAligned } from '../game/aim';
import type { MatchSession } from '../game/matchSession';
import { TABLE } from '../game/tuning';
import { INK, PAPER } from './toon';

const CYAN = new Color('#24d6c8');
const GOLD = new Color('#ffd447');

/**
 * [B-08] Aim reticle on the rival half; position follows the player's aim
 * target. Turns gold and grows an outer gold lock ring while aligned with the
 * current preferred marker, so alignment reads by shape + scale + color
 * (TASK-011 contrast/accessibility pass).
 */
export function AimReticle({ session }: { session: MatchSession }) {
  const sessionRef = useRef(session);
  const groupRef = useRef<Group>(null);
  const ringMatRef = useRef<MeshBasicMaterial>(null);
  const alignRingRef = useRef<Mesh>(null);
  const alignInkRef = useRef<Mesh>(null);
  const alignMatRef = useRef<MeshBasicMaterial>(null);
  const tickMatRefs = useRef<Array<MeshBasicMaterial | null>>([]);

  useFrame(({ clock }) => {
    const aim = sessionRef.current.player.aim;
    const group = groupRef.current;
    if (!group) {
      return;
    }
    group.position.set(aim.x, TABLE.topY + 0.018, aim.z);
    const aligned = isAimAligned(aim, sessionRef.current.player.preferredMarker);
    const elapsed = clock.getElapsedTime();
    const pulse = 1 + Math.sin(elapsed * 5) * 0.045;
    group.scale.setScalar(pulse * (aligned ? 1.09 : 1));

    const color = aligned ? GOLD : CYAN;
    if (ringMatRef.current) {
      ringMatRef.current.color.copy(color);
    }
    for (const material of tickMatRefs.current) {
      material?.color.copy(color);
    }

    if (alignRingRef.current) {
      alignRingRef.current.visible = aligned;
    }
    if (alignInkRef.current) {
      alignInkRef.current.visible = aligned;
    }
    if (alignMatRef.current) {
      alignMatRef.current.opacity = aligned ? 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(elapsed * 9)) : 0;
    }
  });

  return (
    <group ref={groupRef} position={[0, TABLE.topY + 0.018, -0.8]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, 0]}>
        <ringGeometry args={[0.112, 0.19, 44]} />
        <meshBasicMaterial color={INK} transparent opacity={0.7} depthWrite={false} />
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
          <group
            key={index}
            position={[Math.cos(angle) * 0.205, 0, Math.sin(angle) * 0.205]}
            rotation={[0, -angle, 0]}
          >
            <mesh position={[0, 0.001, 0]}>
              <boxGeometry args={[0.09, 0.006, 0.03]} />
              <meshBasicMaterial color={INK} transparent opacity={0.55} depthWrite={false} />
            </mesh>
            <mesh position={[0, 0.003, 0]}>
              <boxGeometry args={[0.072, 0.008, 0.02]} />
              <meshBasicMaterial
                ref={(material) => {
                  tickMatRefs.current[index] = material;
                }}
                color="#24d6c8"
                depthWrite={false}
              />
            </mesh>
          </group>
        );
      })}

      {/* Outer lock ring shown only while the reticle sits on the gold marker. */}
      <mesh
        ref={alignInkRef}
        visible={false}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.001, 0]}
      >
        <ringGeometry args={[0.212, 0.262, 44]} />
        <meshBasicMaterial color={INK} transparent opacity={0.62} depthWrite={false} />
      </mesh>
      <mesh
        ref={alignRingRef}
        visible={false}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.002, 0]}
      >
        <ringGeometry args={[0.222, 0.25, 44]} />
        <meshBasicMaterial
          ref={alignMatRef}
          color="#ffd447"
          transparent
          opacity={0.9}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}
