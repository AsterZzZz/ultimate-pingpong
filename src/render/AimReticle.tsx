import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { Color } from 'three';
import type { Group, Mesh, MeshBasicMaterial } from 'three';
import { useUiStore } from '../app/store';
import { isAimAligned } from '../game/aim';
import type { MatchViewSession } from '../game/matchView';
import { TABLE } from '../game/tuning';
import type { ReticleStyle } from '../persistence/storage';
import { INK, PAPER } from './toon';

const CYAN = new Color('#24d6c8');
const GOLD = new Color('#ffd447');

interface ReticleSpec {
  inkRing: [number, number, number];
  inkOpacity: number;
  ring: [number, number, number];
  dotRadius: number;
  tickRadius: number;
  tickSize: [number, number, number];
  tickBacking: [number, number, number] | null;
  alignScale: number;
  lockRing: boolean;
}

const RETICLE_SPECS: Record<ReticleStyle, ReticleSpec> = {
  // TASK-011B: the original clean reticle (thin ring, slim ticks, no ink
  // backing or lock ring); alignment reads from gold color + slight scale-up.
  minimal: {
    inkRing: [0.118, 0.178, 40],
    inkOpacity: 0.48,
    ring: [0.128, 0.16, 40],
    dotRadius: 0.034,
    tickRadius: 0.2,
    tickSize: [0.065, 0.008, 0.018],
    tickBacking: null,
    alignScale: 1.06,
    lockRing: false,
  },
  // TASK-011 high-contrast variant (shape + scale + color).
  bold: {
    inkRing: [0.112, 0.19, 44],
    inkOpacity: 0.7,
    ring: [0.128, 0.16, 40],
    dotRadius: 0.034,
    tickRadius: 0.205,
    tickSize: [0.072, 0.008, 0.02],
    tickBacking: [0.09, 0.006, 0.03],
    alignScale: 1.09,
    lockRing: true,
  },
};

/**
 * [B-08] Aim reticle on the rival half; position follows the player's aim
 * target. Turns gold while aligned with the current preferred marker.
 * Player-configurable (TASK-011B): style `minimal` (default, clean ring) or
 * `bold` (ink-backed + outer gold lock ring), plus a size scale.
 */
export function AimReticle({ session }: { session: MatchViewSession }) {
  const reticleStyle = useUiStore((state) => state.reticleStyle);
  const reticleSize = useUiStore((state) => state.reticleSize);
  const spec = RETICLE_SPECS[reticleStyle];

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
    group.scale.setScalar(pulse * (aligned ? spec.alignScale : 1) * reticleSize);

    const color = aligned ? GOLD : CYAN;
    if (ringMatRef.current) {
      ringMatRef.current.color.copy(color);
    }
    const tickMaterials = tickMatRefs.current;
    for (let index = 0; index < tickMaterials.length; index += 1) {
      tickMaterials[index]?.color.copy(color);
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
      <group key={reticleStyle}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, 0]}>
          <ringGeometry args={spec.inkRing} />
          <meshBasicMaterial color={INK} transparent opacity={spec.inkOpacity} depthWrite={false} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={spec.ring} />
          <meshBasicMaterial ref={ringMatRef} color="#24d6c8" depthWrite={false} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
          <circleGeometry args={[spec.dotRadius, 20]} />
          <meshBasicMaterial color={PAPER} depthWrite={false} />
        </mesh>
        {[0, 1, 2, 3].map((index) => {
          const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
          return (
            <group
              key={index}
              position={[
                Math.cos(angle) * spec.tickRadius,
                0,
                Math.sin(angle) * spec.tickRadius,
              ]}
              rotation={[0, -angle, 0]}
            >
              {spec.tickBacking && (
                <mesh position={[0, 0.001, 0]}>
                  <boxGeometry args={spec.tickBacking} />
                  <meshBasicMaterial color={INK} transparent opacity={0.55} depthWrite={false} />
                </mesh>
              )}
              <mesh position={[0, 0.003, 0]}>
                <boxGeometry args={spec.tickSize} />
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

        {/* Outer lock ring shown only while aligned (bold style). */}
        {spec.lockRing && (
          <>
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
          </>
        )}
      </group>
    </group>
  );
}
