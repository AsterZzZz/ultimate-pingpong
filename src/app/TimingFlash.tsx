import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { PlaneGeometry } from 'three';
import type { Group, Mesh, ShaderMaterial } from 'three';
import type { MatchViewSession } from '../game/matchView';
import { RULES, TABLE } from '../game/tuning';
import {
  createTimingFlashBeamGeometry,
  createTimingFlashMaterial,
  getTimingFlashState,
  getTimingFlashTicksLeft,
  TIMING_FLASH,
  TIMING_FLASH_PALETTES,
} from '../render/timingFlashStyle';
import { useUiStore } from './store';
import type { ImpactDirector } from './timeController';

/**
 * [B-08] Golden timing flash from the ball (redesigned in TASK-020B, timing
 * offset + red smash palette in TASK-020C).
 * - The flash is an anticipatory cue: it peaks `RULES.timingFlashLeadTicks`
 *   (200 ms) before `idealSwingTick` and fades out before the ideal press, so
 *   the player reads the flash and strikes a beat later.
 * - Soft additive gradient beams (tapered HDR core + warm glow) and a central
 *   halo, billboarded to the camera; no ink backing (less cartoonish).
 * - Gold normally; red palette when the incoming ball is a rival Smash/heavy hit.
 * - Faint quadratic ramp starts 14 ticks before the flash peak; full flash
 *   holds for ±2 ticks at the peak, then fades out 18 ticks later.
 * - Centre gap keeps the ball visible; bloom is driven by `Effects.tsx`.
 * - Hidden while paused, outside match, or during an active impact sequence.
 * - Three shared draw calls total; no per-frame allocations.
 */
export function TimingFlash({
  session,
  director,
}: {
  session: MatchViewSession;
  director: ImpactDirector;
}) {
  const sessionRef = useRef(session);
  const groupRef = useRef<Group>(null);
  const glowRef = useRef<Mesh>(null);
  const coreRef = useRef<Mesh>(null);
  const haloRef = useRef<Mesh>(null);
  const camera = useThree((state) => state.camera);

  const assets = useMemo(() => {
    const glowGeometry = createTimingFlashBeamGeometry(TIMING_FLASH.glowWidth);
    const coreGeometry = createTimingFlashBeamGeometry(TIMING_FLASH.coreWidth);
    const haloGeometry = new PlaneGeometry(1, 1);
    const glow = createTimingFlashMaterial('glow', 'gold');
    const core = createTimingFlashMaterial('core', 'gold');
    const halo = createTimingFlashMaterial('halo', 'gold');
    return { glowGeometry, coreGeometry, haloGeometry, glow, core, halo };
  }, []);

  useEffect(
    () => () => {
      assets.glowGeometry.dispose();
      assets.coreGeometry.dispose();
      assets.haloGeometry.dispose();
      assets.glow.dispose();
      assets.core.dispose();
      assets.halo.dispose();
    },
    [assets],
  );

  useFrame(() => {
    const group = groupRef.current;
    const glow = glowRef.current;
    const core = coreRef.current;
    const halo = haloRef.current;
    if (!group || !glow || !core || !halo) {
      return;
    }

    const ui = useUiStore.getState();
    if (ui.paused || ui.screen !== 'match' || director.active || !ui.timingFlash) {
      group.visible = false;
      return;
    }

    const activeSession = sessionRef.current;
    const player = activeSession.player;
    const state = activeSession.engine.state;
    const ideal = player.idealSwingTick;

    const cue =
      player.timingCueVisible && ideal !== null
        ? getTimingFlashState(
            getTimingFlashTicksLeft(ideal, state.tick, RULES.timingFlashLeadTicks),
          )
        : getTimingFlashState(Number.NaN);

    const visible = cue.intensity > 0.01;
    group.visible = visible;
    if (!visible) {
      return;
    }

    const ball = state.ball.pos;
    group.position.set(ball.x, Math.max(ball.y, TABLE.ballRadius), ball.z);
    group.quaternion.copy(camera.quaternion);

    const incomingSmash = state.ball.isSmash && state.ball.lastHitter === 'rival';
    const palette = TIMING_FLASH_PALETTES[incomingSmash ? 'red' : 'gold'];

    const glowOpacity = Math.min(
      cue.intensity * TIMING_FLASH.glowIntensity,
      1.25,
    );
    const coreOpacity = Math.min(cue.intensity * TIMING_FLASH.coreIntensity, 1);
    const haloOpacity = Math.min(
      cue.intensity * TIMING_FLASH.haloIntensity,
      1,
    );

    const glowMaterial = glow.material as ShaderMaterial;
    const coreMaterial = core.material as ShaderMaterial;
    const haloMaterial = halo.material as ShaderMaterial;
    glowMaterial.uniforms.uColor.value.setRGB(...palette.glowColor);
    glowMaterial.uniforms.uOpacity.value = glowOpacity;
    glowMaterial.uniforms.uLength.value = cue.lengthFactor;
    coreMaterial.uniforms.uColor.value.setRGB(...palette.coreColor);
    coreMaterial.uniforms.uOpacity.value = coreOpacity;
    coreMaterial.uniforms.uLength.value = cue.lengthFactor;
    haloMaterial.uniforms.uColor.value.setRGB(...palette.haloColor);
    haloMaterial.uniforms.uOpacity.value = haloOpacity;
    haloMaterial.uniforms.uCoreBoost.value = 0.5 + 0.5 * cue.haloFactor;

    const haloScale = TIMING_FLASH.haloSize * (0.5 + 0.55 * cue.haloFactor);
    halo.scale.set(haloScale, haloScale, 1);
  });

  return (
    <group ref={groupRef} visible={false}>
      <mesh
        ref={glowRef}
        geometry={assets.glowGeometry}
        material={assets.glow}
        frustumCulled={false}
        renderOrder={29}
      />
      <mesh
        ref={coreRef}
        geometry={assets.coreGeometry}
        material={assets.core}
        frustumCulled={false}
        renderOrder={30}
      />
      <mesh
        ref={haloRef}
        geometry={assets.haloGeometry}
        material={assets.halo}
        frustumCulled={false}
        renderOrder={31}
      />
    </group>
  );
}
