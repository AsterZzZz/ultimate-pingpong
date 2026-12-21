import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { useUiStore } from './store';
import { attachWebGLContextGuard } from './webglCapability';

/**
 * [B-16] WebGL context-loss guard (`TASK-015`), mounted inside the Canvas.
 * Listens on the renderer's canvas for `webglcontextlost` (preventDefault so
 * the browser can restore) and `webglcontextrestored`. Store state freezes
 * simulation/input and shows the overlay; Three.js re-initializes its GL
 * state on restore and the next frame renders normally.
 */
export function WebGLContextGuard() {
  const gl = useThree((state) => state.gl);

  useEffect(() => {
    return attachWebGLContextGuard(gl.domElement, {
      onLost: () => {
        useUiStore.getState().setContextLost(true);
      },
      onRestored: () => {
        useUiStore.getState().setContextLost(false);
      },
    });
  }, [gl]);

  return null;
}
