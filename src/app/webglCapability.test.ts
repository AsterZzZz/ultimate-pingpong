import { describe, expect, it, vi } from 'vitest';
import {
  attachWebGLContextGuard,
  probeWebGL2Support,
  type WebGLProbeCanvas,
} from './webglCapability';

function canvasReturning(getContext: (type: string) => unknown): WebGLProbeCanvas {
  return { getContext } as unknown as WebGLProbeCanvas;
}

describe('webgl support', () => {
  it('reports support when a WebGL 2 context is created and releases the probe context', () => {
    const loseContext = vi.fn();
    const getExtension = vi.fn(() => ({ loseContext }));
    const getContext = vi.fn(() => ({ getExtension }));
    const canvas = canvasReturning(getContext);

    expect(probeWebGL2Support(() => canvas)).toBe(true);
    expect(getContext).toHaveBeenCalledWith('webgl2');
    expect(getExtension).toHaveBeenCalledWith('WEBGL_lose_context');
    expect(loseContext).toHaveBeenCalledTimes(1);
  });

  it('treats missing, null, or throwing contexts/canvases as unsupported', () => {
    expect(probeWebGL2Support(() => canvasReturning(() => null))).toBe(false);
    expect(
      probeWebGL2Support(() =>
        canvasReturning(() => {
          throw new Error('blocked');
        }),
      ),
    ).toBe(false);
    expect(
      probeWebGL2Support(() => {
        throw new Error('no DOM');
      }),
    ).toBe(false);
    expect(probeWebGL2Support(() => null)).toBe(false);
  });

  it('still reports support when probe-context cleanup fails', () => {
    const canvas = canvasReturning(() => ({
      getExtension: () => {
        throw new Error('extension blocked');
      },
    }));
    expect(probeWebGL2Support(() => canvas)).toBe(true);
  });

  it('guards context loss/restore events and unsubscribes cleanly', () => {
    const target = new EventTarget();
    const onLost = vi.fn();
    const onRestored = vi.fn();
    const dispose = attachWebGLContextGuard(target, { onLost, onRestored });

    const lost = new Event('webglcontextlost', { cancelable: true });
    expect(target.dispatchEvent(lost)).toBe(false);
    expect(lost.defaultPrevented).toBe(true);
    expect(onLost).toHaveBeenCalledTimes(1);

    target.dispatchEvent(new Event('webglcontextrestored'));
    expect(onRestored).toHaveBeenCalledTimes(1);

    dispose();
    target.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    target.dispatchEvent(new Event('webglcontextrestored'));
    expect(onLost).toHaveBeenCalledTimes(1);
    expect(onRestored).toHaveBeenCalledTimes(1);
  });
});
