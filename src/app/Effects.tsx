import { Bloom, EffectComposer, wrapEffect } from '@react-three/postprocessing';
import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Vector2, Vector3 } from 'three';
import { ImpactFrameEffect } from '../render/impactFrameEffect';
import type { ImpactDirector } from './timeController';

const ImpactFrame = wrapEffect(ImpactFrameEffect);

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Selective HDR bloom + [B-06] monochrome impact-frame pass.
 * - Bloom threshold sits above normal lit scene colors so only the HDR golden
 *   timing-flash bars (colors > 1) glow.
 * - The impact-frame pass is inert outside freeze/burst and driven per frame
 *   from the Impact Director (contact projected to screen UV for speed lines).
 */
export function Effects({ director }: { director: ImpactDirector }) {
  const effectRef = useRef<ImpactFrameEffect | null>(null);
  const camera = useThree((state) => state.camera);
  const reducedMotion = useMemo(() => prefersReducedMotion(), []);
  const projected = useMemo(() => new Vector3(), []);
  const focusUv = useMemo(() => new Vector2(0.5, 0.5), []);

  useFrame(() => {
    const effect = effectRef.current;
    if (!effect) {
      return;
    }

    const contact = director.contact;
    projected.set(contact.x, contact.y, contact.z).project(camera);
    focusUv.set(
      Math.min(Math.max(projected.x * 0.5 + 0.5, 0), 1),
      Math.min(Math.max(projected.y * 0.5 + 0.5, 0), 1),
    );
    effect.syncFromDirector(director, focusUv, reducedMotion);
  });

  return (
    <EffectComposer multisampling={4}>
      <Bloom
        mipmapBlur
        luminanceThreshold={1.05}
        luminanceSmoothing={0.12}
        intensity={1.15}
        radius={0.72}
      />
      <ImpactFrame ref={effectRef} />
    </EffectComposer>
  );
}
