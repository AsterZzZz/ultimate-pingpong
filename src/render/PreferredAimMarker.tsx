import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group, MeshBasicMaterial } from 'three';
import { isAimAligned } from '../game/aim';
import type { MatchSession } from '../game/matchSession';
import { AIM, TABLE } from '../game/tuning';
import { INK } from './toon';

const GOLD = '#ffd447';
const MARKER_Y = TABLE.topY + 0.014;
const LANE_Y = TABLE.topY + 0.011;
const LANE_LENGTH = AIM.laneMaxDepth - AIM.laneMinDepth;
const LANE_CENTER_Z = -(AIM.laneMinDepth + AIM.laneMaxDepth) / 2;

/**
 * [B-08] Preferred mouse position marker (`TASK-008A`).
 *
 * Because the player racket counter-steers (`target.x = intercept.x − aim.x ×
 * aimCounterSteer`), placing the reticle anywhere on the gold center lane
 * (`aim.x = AIM.preferredX`) puts the racket exactly on the ball's intercept
 * path. The gold diamond marks the sweet-spot depth; the lane shows that any
 * depth along the center line keeps the racket aligned. Both brighten when the
 * reticle is inside the alignment band.
 */
export function PreferredAimMarker({ session }: { session: MatchSession }) {
  const sessionRef = useRef(session);
  const markerRef = useRef<Group>(null);
  const laneMatRef = useRef<MeshBasicMaterial>(null);
  const ringMatRef = useRef<MeshBasicMaterial>(null);
  const coreMatRef = useRef<MeshBasicMaterial>(null);

  useFrame(({ clock }) => {
    const aim = sessionRef.current.player.aim;
    const aligned = isAimAligned(aim);
    const elapsed = clock.getElapsedTime();
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 3.8);

    if (markerRef.current) {
      markerRef.current.scale.setScalar(aligned ? 1.08 + pulse * 0.08 : 0.98 + pulse * 0.04);
    }
    if (laneMatRef.current) {
      laneMatRef.current.opacity = aligned ? 0.78 : 0.34 + pulse * 0.08;
    }
    if (ringMatRef.current) {
      ringMatRef.current.opacity = aligned ? 1 : 0.72 + pulse * 0.18;
    }
    if (coreMatRef.current) {
      coreMatRef.current.opacity = aligned ? 1 : 0.65 + pulse * 0.15;
    }
  });

  return (
    <>
      <group position={[AIM.preferredX, LANE_Y, LANE_CENTER_Z]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.001, 0]}>
          <planeGeometry args={[AIM.laneHalfWidth * 4, LANE_LENGTH]} />
          <meshBasicMaterial color={INK} transparent opacity={0.32} depthWrite={false} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[AIM.laneHalfWidth * 2, LANE_LENGTH]} />
          <meshBasicMaterial
            ref={laneMatRef}
            color={GOLD}
            transparent
            opacity={0.55}
            depthWrite={false}
          />
        </mesh>
      </group>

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
          <boxGeometry args={[0.07, 0.01, 0.07]} />
          <meshBasicMaterial
            ref={coreMatRef}
            color={GOLD}
            transparent
            opacity={0.85}
            depthWrite={false}
          />
        </mesh>
      </group>
    </>
  );
}
