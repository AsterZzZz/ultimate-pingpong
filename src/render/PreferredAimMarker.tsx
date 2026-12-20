import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group, MeshBasicMaterial } from 'three';
import { isAimAligned } from '../game/aim';
import type { MatchSession } from '../game/matchSession';
import { AIM, TABLE } from '../game/tuning';
import { INK } from './toon';

const GOLD = '#ffd447';
const MARKER_Y = TABLE.topY + 0.014;

/**
 * [B-08] Preferred mouse position marker (`TASK-008A`, shrunk in `TASK-008B`).
 *
 * A compact gold diamond sits on the rival-half center line. Because the
 * player racket counter-steers (`target.x = intercept.x − aim.x ×
 * aimCounterSteer`), landing the reticle on this spot neutralizes the
 * counter-steer so the racket meets the ball's intercept path, and the hit
 * raises the rival's miss chance by 5–10% (graded by aim precision). The
 * marker brightens while the reticle is on it.
 */
export function PreferredAimMarker({ session }: { session: MatchSession }) {
  const sessionRef = useRef(session);
  const markerRef = useRef<Group>(null);
  const ringMatRef = useRef<MeshBasicMaterial>(null);
  const coreMatRef = useRef<MeshBasicMaterial>(null);

  useFrame(({ clock }) => {
    const aim = sessionRef.current.player.aim;
    const aligned = isAimAligned(aim);
    const elapsed = clock.getElapsedTime();
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 3.8);

    if (markerRef.current) {
      markerRef.current.scale.setScalar(aligned ? 1.1 + pulse * 0.08 : 0.96 + pulse * 0.04);
    }
    if (ringMatRef.current) {
      ringMatRef.current.opacity = aligned ? 1 : 0.72 + pulse * 0.18;
    }
    if (coreMatRef.current) {
      coreMatRef.current.opacity = aligned ? 1 : 0.65 + pulse * 0.15;
    }
  });

  return (
    <group ref={markerRef} position={[AIM.preferredX, MARKER_Y, -AIM.preferredDepth]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.001, 0]}>
        <ringGeometry
          args={[
            AIM.markerInnerRadius - 0.014,
            AIM.markerOuterRadius + 0.016,
            4,
            1,
            Math.PI / 4,
          ]}
        />
        <meshBasicMaterial color={INK} transparent opacity={0.55} depthWrite={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry
          args={[AIM.markerInnerRadius, AIM.markerOuterRadius, 4, 1, Math.PI / 4]}
        />
        <meshBasicMaterial
          ref={ringMatRef}
          color={GOLD}
          transparent
          opacity={0.85}
          depthWrite={false}
        />
      </mesh>
      <mesh position={[0, 0.004, 0]} rotation={[0, Math.PI / 4, 0]}>
        <boxGeometry args={[AIM.markerCoreSize, 0.01, AIM.markerCoreSize]} />
        <meshBasicMaterial
          ref={coreMatRef}
          color={GOLD}
          transparent
          opacity={0.85}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}
