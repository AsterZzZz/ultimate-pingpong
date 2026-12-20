import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { BackSide } from 'three';
import type { Group, Mesh, ShaderMaterial } from 'three';
import { useEffectiveReducedMotion } from '../app/useReducedMotion';
import { useUiStore } from '../app/store';
import type { MatchSession } from '../game/matchSession';
import {
  createRivalAuraGeometry,
  createRivalAuraMaterial,
  RIVAL_AURA,
} from './rivalAuraStyle';
import { getRacketScale, getRacketSwing } from './racketPose';
import { getSurfaceTextures } from './textures';
import { getToonRamp, INK } from './toon';

/**
 * [B-04] Rival racket: handleless floating hexagonal head, vermilion/indigo
 * toon blade with ink outline and gold core.
 *
 * Orientation: blade face points toward the player (+Z) with a slight yaw
 * toward the side camera so the hitting face reads clearly.
 *
 * While the AI has planned a Smash and is winding up, a billboarded procedural
 * fire aura (`TASK-020C`) rises around the racket — soft additive flame
 * tongues, embers, and an HDR core that blooms, replacing the old flat hex
 * rings + ink backing.
 */
export function RivalRacket({ session }: { session: MatchSession }) {
  const sessionRef = useRef(session);
  const racketRef = useRef<Group>(null);
  const auraRef = useRef<Mesh>(null);
  const camera = useThree((state) => state.camera);
  const reducedMotion = useEffectiveReducedMotion();
  const ramp = getToonRamp();
  // TASK-018: procedural blade sheen map.
  const quality = useUiStore((state) => state.quality);
  const textures = getSurfaceTextures(quality);

  const auraAssets = useMemo(() => {
    const geometry = createRivalAuraGeometry();
    const material = createRivalAuraMaterial();
    return { geometry, material };
  }, []);

  useEffect(
    () => () => {
      auraAssets.geometry.dispose();
      auraAssets.material.dispose();
    },
    [auraAssets],
  );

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
    const pulse = reducedMotion
      ? 0.5
      : 0.5 + 0.5 * Math.sin(elapsed * (13 + progress * 12));
    const intensity = (0.42 + 0.66 * progress) * (0.86 + 0.16 * pulse);
    const scale =
      RIVAL_AURA.baseScale +
      progress * RIVAL_AURA.progressScale +
      pulse * RIVAL_AURA.pulseScale;

    aura.position.set(racket.pos.x, racket.pos.y + bob, racket.pos.z + 0.04);
    aura.quaternion.copy(camera.quaternion);
    aura.scale.set(RIVAL_AURA.width * scale, RIVAL_AURA.height * scale, 1);

    const material = aura.material as ShaderMaterial;
    material.uniforms.uTime.value = reducedMotion ? 0 : elapsed;
    material.uniforms.uIntensity.value = intensity;
    material.uniforms.uProgress.value = progress;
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

      {/* [B-04] Rival Smash telegraph fire aura (visible only during windup). */}
      <mesh
        ref={auraRef}
        geometry={auraAssets.geometry}
        material={auraAssets.material}
        visible={false}
        frustumCulled={false}
        renderOrder={21}
      />
    </>
  );
}
