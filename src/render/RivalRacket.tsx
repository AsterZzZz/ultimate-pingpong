import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { BackSide, DoubleSide, PlaneGeometry } from 'three';
import type { Group, Mesh, MeshBasicMaterial, ShaderMaterial } from 'three';
import { useUiStore } from '../app/store';
import type { MatchSession } from '../game/matchSession';
import {
  createRivalAuraHaloMaterial,
  RIVAL_AURA,
  RIVAL_AURA_CORE_COLOR,
  RIVAL_AURA_GLOW_CORE_COLOR,
  RIVAL_AURA_GLOW_OUTER_COLOR,
  RIVAL_AURA_GLOW_RING_COLOR,
  RIVAL_AURA_OUTER_COLOR,
  RIVAL_AURA_RING_COLOR,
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
 * While the AI has planned a Smash and is winding up, the original readable
 * hex-ring aura returns (`TASK-020D`): normal-blended saturated red core glow +
 * counter-rotating inner/outer hex rings + ink backing, now with extra flare —
 * HDR additive glow duplicates, a soft radial bloom halo, and a slightly
 * stronger pulse/scale ramp — so selective bloom makes it glow.
 */
export function RivalRacket({ session }: { session: MatchSession }) {
  const sessionRef = useRef(session);
  const racketRef = useRef<Group>(null);
  const auraRef = useRef<Group>(null);
  const haloRef = useRef<Mesh>(null);
  const ringRef = useRef<Group>(null);
  const outerRef = useRef<Group>(null);
  const coreMatRef = useRef<MeshBasicMaterial>(null);
  const ringMatRef = useRef<MeshBasicMaterial>(null);
  const outerMatRef = useRef<MeshBasicMaterial>(null);
  const coreGlowMatRef = useRef<MeshBasicMaterial>(null);
  const ringGlowMatRef = useRef<MeshBasicMaterial>(null);
  const outerGlowMatRef = useRef<MeshBasicMaterial>(null);
  const camera = useThree((state) => state.camera);
  const ramp = getToonRamp();
  // TASK-018: procedural blade sheen map.
  const quality = useUiStore((state) => state.quality);
  const textures = getSurfaceTextures(quality);

  const haloAssets = useMemo(() => {
    const geometry = new PlaneGeometry(1, 1);
    const material = createRivalAuraHaloMaterial();
    return { geometry, material };
  }, []);

  useEffect(
    () => () => {
      haloAssets.geometry.dispose();
      haloAssets.material.dispose();
    },
    [haloAssets],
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
    aura.position.set(racket.pos.x, racket.pos.y + bob, racket.pos.z + 0.04);
    aura.quaternion.copy(camera.quaternion);

    const rage = 0.65 + progress * 0.35;
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * (13 + progress * 12));
    aura.scale.setScalar(
      RIVAL_AURA.baseScale +
        progress * RIVAL_AURA.progressScale +
        pulse * RIVAL_AURA.pulseScale,
    );

    if (ringRef.current) {
      ringRef.current.rotation.z = elapsed * (1.4 + progress * 2.2);
    }
    if (outerRef.current) {
      outerRef.current.rotation.z = -elapsed * 1.1;
    }

    // Original normal-blended hex layers (crisp red silhouette over grass).
    if (coreMatRef.current) {
      coreMatRef.current.opacity = (0.2 + 0.16 * pulse) * rage;
    }
    if (ringMatRef.current) {
      ringMatRef.current.opacity = (0.74 + 0.26 * pulse) * rage;
    }
    if (outerMatRef.current) {
      outerMatRef.current.opacity = (0.32 + 0.3 * (1 - pulse)) * rage;
    }

    // HDR glow layers + radial halo lift the red over the bloom cut while
    // normal blending keeps the glow saturated red instead of yellow-white.
    if (coreGlowMatRef.current) {
      coreGlowMatRef.current.opacity = (0.14 + 0.16 * pulse) * rage;
    }
    if (ringGlowMatRef.current) {
      ringGlowMatRef.current.opacity = (0.26 + 0.22 * pulse) * rage;
    }
    if (outerGlowMatRef.current) {
      outerGlowMatRef.current.opacity = (0.16 + 0.16 * (1 - pulse)) * rage;
    }

    const halo = haloRef.current;
    if (halo) {
      const haloMaterial = halo.material as ShaderMaterial;
      haloMaterial.uniforms.uTime.value = elapsed;
      haloMaterial.uniforms.uOpacity.value = (0.36 + 0.22 * pulse) * rage;
      const haloScale =
        RIVAL_AURA.haloSize * (0.94 + progress * 0.18 + pulse * 0.06);
      halo.scale.set(haloScale, haloScale, 1);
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
        {/* Soft HDR radial bloom halo behind the rings. */}
        <mesh
          ref={haloRef}
          position={[0, 0, -0.04]}
          renderOrder={20}
          geometry={haloAssets.geometry}
          material={haloAssets.material}
          frustumCulled={false}
        />

        {/* Ink backing so the red aura stays readable on the bright grass. */}
        <mesh renderOrder={21} position={[0, 0, -0.03]}>
          <ringGeometry args={RIVAL_AURA.inkRadii} />
          <meshBasicMaterial
            color={INK}
            transparent
            opacity={RIVAL_AURA.inkOpacity}
            depthTest={false}
            depthWrite={false}
            side={DoubleSide}
          />
        </mesh>

        {/* Core disc: normal-blended saturated red + additive HDR glow copy. */}
        <mesh renderOrder={22} position={[0, 0, -0.02]}>
          <circleGeometry args={[RIVAL_AURA.coreRadius, 24]} />
          <meshBasicMaterial
            ref={coreMatRef}
            color={RIVAL_AURA_CORE_COLOR}
            transparent
            opacity={0}
            depthTest={false}
            depthWrite={false}
            side={DoubleSide}
            toneMapped={false}
          />
        </mesh>
        <mesh renderOrder={25} position={[0, 0, -0.015]}>
          <circleGeometry args={[RIVAL_AURA.glowCoreRadius, 24]} />
          <meshBasicMaterial
            ref={coreGlowMatRef}
            color={RIVAL_AURA_GLOW_CORE_COLOR}
            transparent
            opacity={0}
            depthTest={false}
            depthWrite={false}
            side={DoubleSide}
            toneMapped={false}
          />
        </mesh>

        {/* Rotating inner hex ring: normal + HDR glow copy. */}
        <group ref={ringRef}>
          <mesh renderOrder={23} position={[0, 0, 0.01]}>
            <ringGeometry args={RIVAL_AURA.ringRadii} />
            <meshBasicMaterial
              ref={ringMatRef}
              color={RIVAL_AURA_RING_COLOR}
              transparent
              opacity={0}
              depthTest={false}
              depthWrite={false}
              side={DoubleSide}
              toneMapped={false}
            />
          </mesh>
          <mesh renderOrder={26} position={[0, 0, 0.012]}>
            <ringGeometry args={RIVAL_AURA.glowRingRadii} />
            <meshBasicMaterial
              ref={ringGlowMatRef}
              color={RIVAL_AURA_GLOW_RING_COLOR}
              transparent
              opacity={0}
              depthTest={false}
              depthWrite={false}
              side={DoubleSide}
              toneMapped={false}
            />
          </mesh>
        </group>

        {/* Rotating outer hex ring: normal + HDR glow copy. */}
        <group ref={outerRef}>
          <mesh renderOrder={24} position={[0, 0, 0.02]}>
            <ringGeometry args={RIVAL_AURA.outerRadii} />
            <meshBasicMaterial
              ref={outerMatRef}
              color={RIVAL_AURA_OUTER_COLOR}
              transparent
              opacity={0}
              depthTest={false}
              depthWrite={false}
              side={DoubleSide}
              toneMapped={false}
            />
          </mesh>
          <mesh renderOrder={27} position={[0, 0, 0.022]}>
            <ringGeometry args={RIVAL_AURA.glowOuterRadii} />
            <meshBasicMaterial
              ref={outerGlowMatRef}
              color={RIVAL_AURA_GLOW_OUTER_COLOR}
              transparent
              opacity={0}
              depthTest={false}
              depthWrite={false}
              side={DoubleSide}
              toneMapped={false}
            />
          </mesh>
        </group>
      </group>
    </>
  );
}
