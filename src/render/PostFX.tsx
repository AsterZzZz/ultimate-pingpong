import { wrapEffect } from '@react-three/postprocessing';
import { PostFXEffect } from './postFxEffect';

/**
 * [B-06] Post FX component for the existing `EffectComposer`.
 * Mounted before selective bloom and the impact-frame effect in
 * `src/app/Effects.tsx`; uniforms are synced per frame from the Impact
 * Director.
 */
export const PostFX = wrapEffect(PostFXEffect);
