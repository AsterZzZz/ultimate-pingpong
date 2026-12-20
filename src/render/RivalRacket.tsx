import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { BackSide } from 'three';
import type { Group } from 'three';
import type { MatchSession } from '../game/matchSession';
import { getRacketScale, getRacketSwing } from './racketPose';
import { getToonRamp, INK } from './toon';

/**
 * [B-04] Rival racket: handleless floating hexagonal head, vermilion/indigo
 * toon blade with ink outline and gold core.
 *
 * Orientation: blade face points toward the player (+Z) with a slight yaw
 * toward the side camera so the hitting face reads clearly.
 */
export function RivalRacket({ session }: { session: MatchSession }) {
  const sessionRef = useRef(session);
  const racketRef = useRef<Group>(null);
  const ramp = getToonRamp();

  useFrame(({ clock }) => {
    const activeSession = sessionRef.current;
    const racket = activeSession.rival.racket;
    const elapsed = clock.getElapsedTime();
    const group = racketRef.current;
    if (!group) {
      return;
    }

    const bob = racket.swing === 'idle' ? Math.sin(elapsed * 2.1 + Math.PI) * 0.02 : 0;
    group.position.set(racket.pos.x, racket.pos.y + bob, racket.pos.z);
    group.rotation.x = getRacketSwing(racket, elapsed, Math.PI);
    group.rotation.y = Math.sin(elapsed * 1.6 + 1.1) * 0.05;
    group.rotation.z = Math.sin(elapsed * 1.8 + 0.7) * 0.04;
    group.scale.setScalar(getRacketScale(racket));
  });

  return (
    <group ref={racketRef}>
      {/* Face points toward +Z (player), yawed slightly toward the -X camera. */}
      <group rotation={[0.04, -0.25, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} scale={[1.06, 1.04, 1.06]}>
          <cylinderGeometry args={[0.39, 0.39, 0.075, 6]} />
          <meshBasicMaterial color={INK} side={BackSide} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.39, 0.39, 0.075, 6]} />
          <meshToonMaterial color="#ff5a3c" gradientMap={ramp} />
        </mesh>
        <mesh position={[0, 0, 0.012]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.25, 0.25, 0.08, 6]} />
          <meshToonMaterial color="#1b1f45" gradientMap={ramp} />
        </mesh>
        <mesh position={[0, 0, 0.058]} rotation={[0, 0, Math.PI / 4]}>
          <boxGeometry args={[0.13, 0.13, 0.035]} />
          <meshToonMaterial color="#ffd447" gradientMap={ramp} />
        </mesh>
      </group>
    </group>
  );
}
