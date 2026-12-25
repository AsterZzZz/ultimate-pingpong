import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { BackSide } from 'three';
import type { Group } from 'three';
import { useUiStore } from '../app/store';
import type { MatchViewSession } from '../game/matchView';
import {
  getRacketScale,
  getRacketSwing,
  getSmashChargeRatio,
  getSmashLunge,
  getSmashPullback,
} from './racketPose';
import { getSurfaceTextures } from './textures';
import { getToonRamp, INK, PAPER } from './toon';

/**
 * [B-03] Player racket: handleless floating geometric head, cyan/cream toon
 * blade with ink outline and gold core.
 *
 * Orientation: blade face points toward the rival (-Z) with a slight yaw
 * toward the side camera so the hitting face reads clearly. While charging a
 * Smash, the racket pulls back along +Z; at the strike it lunges toward -Z.
 */
export function PlayerRacket({ session }: { session: MatchViewSession }) {
  const sessionRef = useRef(session);
  const racketRef = useRef<Group>(null);
  const ramp = getToonRamp();
  // TASK-018: procedural blade sheen map.
  const quality = useUiStore((state) => state.quality);
  const textures = getSurfaceTextures(quality);

  useFrame(({ clock }) => {
    const activeSession = sessionRef.current;
    const racket = activeSession.player.racket;
    const elapsed = clock.getElapsedTime();
    const group = racketRef.current;
    if (!group) {
      return;
    }

    const chargeRatio = getSmashChargeRatio(racket);
    const pullback = getSmashPullback(racket);
    const lunge = getSmashLunge(racket);
    const bob = racket.swing === 'idle' ? Math.sin(elapsed * 2.3) * 0.02 : 0;

    group.position.set(
      racket.pos.x,
      racket.pos.y + bob + chargeRatio * 0.04,
      racket.pos.z + pullback - lunge,
    );
    group.rotation.x = getRacketSwing(racket, elapsed, 0) - chargeRatio * 0.22;
    group.rotation.y = Math.sin(elapsed * 1.7) * 0.05;
    group.rotation.z = Math.sin(elapsed * 1.9) * 0.04;
    group.scale.setScalar(getRacketScale(racket));
  });

  return (
    <group ref={racketRef}>
      {/* Face points toward -Z (rival), yawed slightly toward the -X camera. */}
      <group rotation={[0.04, Math.PI + 0.25, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} scale={[1.06, 1.04, 1.06]}>
          <cylinderGeometry args={[0.36, 0.36, 0.075, 8]} />
          <meshBasicMaterial color={INK} side={BackSide} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.36, 0.36, 0.075, 8]} />
          <meshToonMaterial color="#27e3d4" gradientMap={ramp} map={textures.sheenRacket} />
        </mesh>
        <mesh position={[0, 0, 0.012]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.23, 0.23, 0.08, 8]} />
          <meshToonMaterial color={PAPER} gradientMap={ramp} />
        </mesh>
        <mesh position={[0, 0, 0.058]} rotation={[0, 0, Math.PI / 4]}>
          <boxGeometry args={[0.12, 0.12, 0.035]} />
          <meshToonMaterial color="#ffd447" gradientMap={ramp} />
        </mesh>
      </group>
    </group>
  );
}
