/**
 * WebGL 2 capability probe and context-loss guard (`TASK-015`).
 * Three.js 0.187 renders exclusively through WebGL 2, so the app probes for a
 * `webgl2` context before mounting the Canvas and shows the B-16 fallback
 * screen when the browser cannot provide one. The context guard wires
 * `webglcontextlost` / `webglcontextrestored` so the match freezes while the
 * browser restores rendering.
 */

export type WebGLProbeCanvas = Pick<HTMLCanvasElement, 'getContext'>;

/**
 * Returns true when a throwaway canvas can create a WebGL 2 context. The probe
 * context is released immediately (best-effort) so strict context limits are
 * never held open by the check. Any error (blocked APIs, missing DOM) is
 * treated as unsupported rather than thrown.
 */
export function probeWebGL2Support(
  createCanvas?: () => WebGLProbeCanvas | null,
): boolean {
  try {
    const canvas =
      createCanvas !== undefined
        ? createCanvas()
        : typeof document !== 'undefined'
          ? document.createElement('canvas')
          : null;
    if (!canvas) {
      return false;
    }
    const context = canvas.getContext('webgl2');
    if (!context) {
      return false;
    }
    try {
      const loseContext = context.getExtension('WEBGL_lose_context');
      loseContext?.loseContext();
    } catch {
      // Probe cleanup is best-effort; a failure here does not change support.
    }
    return true;
  } catch {
    return false;
  }
}

export interface WebGLContextHandlers {
  onLost: () => void;
  onRestored: () => void;
}

/**
 * Subscribes to context-loss events on a canvas and returns a disposer.
 * `preventDefault()` on `webglcontextlost` tells the browser to restore the
 * context once the GPU/resource issue clears. Handlers run for every event;
 * the component layer maps them to store state.
 */
export function attachWebGLContextGuard(
  target: EventTarget,
  handlers: WebGLContextHandlers,
): () => void {
  const handleLost = (event: Event) => {
    if (typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
    handlers.onLost();
  };
  const handleRestored = () => {
    handlers.onRestored();
  };
  target.addEventListener('webglcontextlost', handleLost);
  target.addEventListener('webglcontextrestored', handleRestored);
  return () => {
    target.removeEventListener('webglcontextlost', handleLost);
    target.removeEventListener('webglcontextrestored', handleRestored);
  };
}
