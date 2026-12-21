import { Bloom, EffectComposer, wrapEffect } from '@react-three/postprocessing';
import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Vector2, Vector3 } from 'three';
import { ImpactFrameEffect } from '../render/impactFrameEffect';
import { PostFX } from '../render/PostFX';
import { getQualityPreset } from '../render/performance';
import { PostFXEffect, resolvePostFxTier } from '../render/postFxEffect';
import { useUiStore } from './store';
import type { ImpactDirector } from './timeController';
import { useEffectiveReducedMotion } from './useReducedMotion';

const ImpactFrame = wrapEffect(ImpactFrameEffect);

/**
 * [B-06] Post FX + selective HDR bloom + monochrome impact-frame pass.
 * - `PostFX` runs first so its grading, vignette, subtle chromatic aberration,
 *   and impact radial blur feed into bloom and the impact frame (it samples the
 *   un-bloomed scene buffer for its extra taps; inert under Reduced Motion).
 * - Bloom threshold sits above normal lit scene colors so only the HDR golden
 *   timing flash, its halo, and HDR golden sparks glow; god-ray colors stay
 *   below it. TASK-020B raises bloom intensity/radius for a stronger flare.
 * - The impact-frame pass is inert outside freeze/burst and driven per frame
 *   from the Impact Director (contact projected to screen UV for speed lines).
 */
export function Effects({ director }: { director: ImpactDirector }) {
  const effectRef = useRef<ImpactFrameEffect | null>(null);
  const postFxRef = useRef<PostFXEffect | null>(null);
  const camera = useThree((state) => state.camera);
  const reducedMotion = useEffectiveReducedMotion();
  const quality = useUiStore((state) => state.quality);
  const preset = getQualityPreset(quality);
  const postFxTier = resolvePostFxTier(quality);
  const projected = useMemo(() => new Vector3(), []);
  const focusUv = useMemo(() => new Vector2(0.5, 0.5), []);

  useFrame(() => {
    const contact = director.contact;
    projected.set(contact.x, contact.y, contact.z).project(camera);
    focusUv.set(
      Math.min(Math.max(projected.x * 0.5 + 0.5, 0), 1),
      Math.min(Math.max(projected.y * 0.5 + 0.5, 0), 1),
    );

    const postFx = postFxRef.current;
    if (postFx) {
      postFx.syncFromDirector(director, focusUv, reducedMotion, postFxTier);
    }

    const effect = effectRef.current;
    if (effect) {
      effect.syncFromDirector(director, focusUv, reducedMotion);
    }
  });

  return (
    <EffectComposer multisampling={preset.multisampling}>
      <PostFX ref={postFxRef} />
      <Bloom
        mipmapBlur
        luminanceThreshold={1.05}
        luminanceSmoothing={0.16}
        intensity={1.4}
        radius={0.82}
      />
      <ImpactFrame ref={effectRef} />
    </EffectComposer>
  );
}
