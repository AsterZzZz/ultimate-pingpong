import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import { BackSide, Color, DoubleSide } from 'three';
import type { Group, Mesh, MeshBasicMaterial } from 'three';
import { useUiStore } from '../app/store';
import type { MatchViewSession } from '../game/matchView';
import { getRacketScale, getRacketSwing } from './racketPose';
import { getSurfaceTextures } from './textures';
import { getToonRamp, INK } from './toon';

/**
 * Saturated red for the rival Smash telegraph aura. Normal blending (not
 * additive) keeps it unmistakably red over the bright green grass while
 * `toneMapped={false}` preserves the hue.
 */
const AURA_CORE_COLOR = new Color('#ff2f1e');
const AURA_RING_COLOR = new Color('#ff1b12');
const AURA_OUTER_COLOR = new Color('#d10f0c');

/**
 * [B-04] Rival racket: handleless floating hexagonal head, vermilion/indigo
 * toon blade with ink outline and gold core.
 *
 * Orientation: blade face points toward the player (+Z) with a slight yaw
 * toward the side camera so the hitting face reads clearly.
 *
 * While the AI has planned a Smash and is winding up, a pulsing red HDR aura
 * (core glow + rotating hexagonal rings) flashes around the racket so the
 * player can prepare to counter it.
 */
export function RivalRacket({ session }: { session: MatchViewSession }) {
  const sessionRef = useRef(session);
  const racketRef = useRef<Group>(null);
  const auraRef = useRef<Group>(null);
  const auraRingRef = useRef<Mesh>(null);
  const auraOuterRef = useRef<Mesh>(null);
  const auraCoreMatRef = useRef<MeshBasicMaterial>(null);
  const auraRingMatRef = useRef<MeshBasicMaterial>(null);
  const auraOuterMatRef = useRef<MeshBasicMaterial>(null);
  const camera = useThree((state) => state.camera);
  const ramp = getToonRamp();
  // TASK-018: procedural blade sheen map.
  const quality = useUiStore((state) => state.quality);
  const textures = getSurfaceTextures(quality);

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

    const aura = auraRef.current;
    if (!aura) {
      return;
    }
    const telegraph = activeSession.rival.smashTelegraph;
    aura.visible = telegraph;
    if (!telegraph) {
      return;
    }

    const progress = activeSession.rival.smashTelegraphProgress;
    aura.position.set(racket.pos.x, racket.pos.y + bob, racket.pos.z + 0.04);
    aura.quaternion.copy(camera.quaternion);

    const rage = 0.65 + progress * 0.35;
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * (13 + progress * 12));
    aura.scale.setScalar(0.94 + progress * 0.14 + pulse * 0.1);
    if (auraRingRef.current) {
      auraRingRef.current.rotation.z = elapsed * (1.4 + progress * 2.2);
    }
    if (auraOuterRef.current) {
      auraOuterRef.current.rotation.z = -elapsed * 1.1;
    }
    if (auraCoreMatRef.current) {
      auraCoreMatRef.current.opacity = (0.18 + 0.16 * pulse) * rage;
    }
    if (auraRingMatRef.current) {
      auraRingMatRef.current.opacity = (0.72 + 0.26 * pulse) * rage;
    }
    if (auraOuterMatRef.current) {
      auraOuterMatRef.current.opacity = (0.3 + 0.3 * (1 - pulse)) * rage;
    }
  });

  return (
    <>
      <group ref={racketRef}>
        {/* Face points toward +Z (player), yawed slightly toward the -X camera. */}
        <group rotation={[0.04, -0.25, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} scale={[1.06, 1.04, 1.06]}>
            <cylinderGeometry args={[0.39, 0.39, 0.075, 6]} />
            <meshBasicMaterial color={INK} side={BackSide} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.39, 0.39, 0.075, 6]} />
            <meshToonMaterial color="#ff6142" gradientMap={ramp} map={textures.sheenRacket} />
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

      {/* [B-04] Rival Smash telegraph aura (visible only during windup). */}
      <group ref={auraRef} visible={false}>
        <mesh renderOrder={22} position={[0, 0, -0.02]}>
          <circleGeometry args={[0.47, 24]} />
          <meshBasicMaterial
            ref={auraCoreMatRef}
            color={AURA_CORE_COLOR}
            transparent
            opacity={0}
            depthTest={false}
            depthWrite={false}
            side={DoubleSide}
            toneMapped={false}
          />
        </mesh>
        <mesh ref={auraRingRef} renderOrder={23} position={[0, 0, 0.01]}>
          <ringGeometry args={[0.48, 0.6, 6]} />
          <meshBasicMaterial
            ref={auraRingMatRef}
            color={AURA_RING_COLOR}
            transparent
            opacity={0}
            depthTest={false}
            depthWrite={false}
            side={DoubleSide}
            toneMapped={false}
          />
        </mesh>
        <mesh ref={auraOuterRef} renderOrder={24} position={[0, 0, 0.02]}>
          <ringGeometry args={[0.7, 0.76, 6]} />
          <meshBasicMaterial
            ref={auraOuterMatRef}
            color={AURA_OUTER_COLOR}
            transparent
            opacity={0}
            depthTest={false}
            depthWrite={false}
            side={DoubleSide}
            toneMapped={false}
          />
        </mesh>
        {/* Ink backing so the red aura stays readable on the bright grass. */}
        <mesh renderOrder={21} position={[0, 0, -0.03]}>
          <ringGeometry args={[0.455, 0.62, 6]} />
          <meshBasicMaterial
            color={INK}
            transparent
            opacity={0.35}
            depthTest={false}
            depthWrite={false}
            side={DoubleSide}
          />
        </mesh>
      </group>
    </>
  );
}
