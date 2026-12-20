import { useEffect } from 'react';
import type { MatchSession } from '../game/matchSession';
import type { ImpactDirector } from './timeController';

declare global {
  interface Window {
    __ultimatePingpong?: { session: MatchSession; director: ImpactDirector };
  }
}

/**
 * Development-only hook for the debug loop and browser smoke tests (TASK-004,
 * extended in TASK-006 with the Impact Director). Stripped in production
 * because `import.meta.env.DEV` is false.
 */
export function useDevDebugBridge(session: MatchSession, director: ImpactDirector): void {
  useEffect(() => {
    if (!import.meta.env.DEV) {
      return;
    }

    window.__ultimatePingpong = { session, director };
    return () => {
      delete window.__ultimatePingpong;
    };
  }, [session, director]);
}
