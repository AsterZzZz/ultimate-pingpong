import { useEffect } from 'react';
import type { AudioManager } from '../audio/AudioManager';
import type { MatchSession } from '../game/matchSession';
import type { CameraDirector } from '../render/cameraDirector';
import type { FreeFlyCamera } from '../render/freeFlyCamera';
import { useUiStore } from './store';
import type { ImpactDirector } from './timeController';

declare global {
  interface Window {
    __ultimatePingpong?: {
      session: MatchSession;
      director: ImpactDirector;
      cameraDirector: CameraDirector;
      flyCamera: FreeFlyCamera;
      setDebugFly: (enabled: boolean) => void;
      audio: AudioManager;
    };
    /** DEV-only day-night seek hook (TASK-021, registered by `NordicWorld`). */
    __ultimatePingpongDayNight?: {
      seek: (phase: number) => void;
      state: () => {
        elapsed: number;
        phaseOffset: number;
        night: number;
        day: number;
        dusk: number;
        sunIntensity: number;
        fog: number[];
      };
    };
  }
}

/**
 * Development-only hook for the debug loop and browser smoke tests (TASK-004,
 * extended with the Impact Director in TASK-006, Camera Director in TASK-007,
 * Audio Manager in TASK-008, and the free-fly debug camera in TASK-023).
 * Stripped in production because `import.meta.env.DEV` is false.
 */
export function useDevDebugBridge(
  session: MatchSession,
  director: ImpactDirector,
  cameraDirector: CameraDirector,
  flyCamera: FreeFlyCamera,
  audio: AudioManager,
): void {
  useEffect(() => {
    if (!import.meta.env.DEV) {
      return;
    }

    window.__ultimatePingpong = {
      session,
      director,
      cameraDirector,
      flyCamera,
      setDebugFly: (enabled: boolean) => useUiStore.getState().setDebugFly(enabled),
      audio,
    };
    return () => {
      delete window.__ultimatePingpong;
    };
  }, [session, director, cameraDirector, flyCamera, audio]);
}
