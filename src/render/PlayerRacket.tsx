import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { BackSide } from 'three';
import type { Group } from 'three';
import type { MatchSession } from '../game/matchSession';
import { getRacketScale, getRacketSwing } from './racketPose';
import { getToonRamp, INK, PAPER } from './toon';

/**
 * [B-03] Player racket: handleless floating geometric head, cyan/cream toon
 * blade with ink outline and gold core. Faces the side-isometric camera.
 */
export function PlayerRacket({ session }: { session: MatchSession }) {
  const sessionRef = useRef(session);
  const racketRef = useRef<Group>(null);
  const ramp = getToonRamp();

  useFrame(({ clock }) => {
    const activeSession = sessionRef.current;
    const racket = activeSession.player.racket;
    const elapsed = clock.getElapsedTime();
    const group = racketRef.current;
    if (!group) {
      return;
    }

    const bob = racket.swing === 'idle' ? Math.sin(elapsed * 2.3) * 0.022 : 0;
    group.position.set(racket.pos.x, racket.pos.y + bob, racket.pos.z);
    group.rotation.x = getRacketSwing(racket, elapsed, 0);
    group.rotation.y = Math.sin(elapsed * 1.7) * 0.08;
    group.rotation.z = Math.sin(elapsed * 1.9) * 0.05;
    group.scale.setScalar(getRacketScale(racket));
  });

  return (
    <group ref={racketRef}>
      <group rotation={[0.1, -Math.PI / 2 + 0.2, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} scale={[1.06, 1.02, 1.06]}>
          <cylinderGeometry args={[0.36, 0.36, 0.06, 8]} />
          <meshBasicMaterial color={INK} side={BackSide} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.36, 0.36, 0.06, 8]} />
          <meshToonMaterial color="#24d6c8" gradientMap={ramp} />
        </mesh>
        <mesh position={[0, 0, 0.004]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.23, 0.23, 0.072, 8]} />
          <meshToonMaterial color={PAPER} gradientMap={ramp} />
        </mesh>
        <mesh position={[0, 0, 0.045]} rotation={[0, 0, Math.PI / 4]}>
          <boxGeometry args={[0.12, 0.12, 0.035]} />
          <meshToonMaterial color="#ffd447" gradientMap={ramp} />
        </mesh>
      </group>
    </group>
  );
}
