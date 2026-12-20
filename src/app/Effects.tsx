import { Bloom, EffectComposer } from '@react-three/postprocessing';

/**
 * Selective HDR bloom. The threshold is above normal lit scene colors so only
 * the HDR golden timing-flash bars (colors > 1) bloom.
 */
export function Effects() {
  return (
    <EffectComposer multisampling={4}>
      <Bloom
        mipmapBlur
        luminanceThreshold={1.05}
        luminanceSmoothing={0.12}
        intensity={1.15}
        radius={0.72}
      />
    </EffectComposer>
  );
}
