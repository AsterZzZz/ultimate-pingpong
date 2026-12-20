import { useEffect } from 'react';
import type { MatchSession } from '../game/matchSession';
import type { CameraDirector } from '../render/cameraDirector';
import type { ImpactDirector } from './timeController';

declare global {
  interface Window {
    __ultimatePingpong?: {
      session: MatchSession;
      director: ImpactDirector;
      cameraDirector: CameraDirector;
    };
  }
}

/**
 * Development-only hook for the debug loop and browser smoke tests (TASK-004,
 * extended in TASK-006 with the Impact Director and TASK-007 with the Camera
 * Director). Stripped in production because `import.meta.env.DEV` is false.
 */
export function useDevDebugBridge(
  session: MatchSession,
  director: ImpactDirector,
  cameraDirector: CameraDirector,
): void {
  useEffect(() => {
    if (!import.meta.env.DEV) {
      return;
    }

    window.__ultimatePingpong = { session, director, cameraDirector };
    return () => {
      delete window.__ultimatePingpong;
    };
  }, [session, director, cameraDirector]);
}
