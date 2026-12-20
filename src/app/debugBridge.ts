import { useEffect } from 'react';
import type { MatchSession } from '../game/matchSession';

declare global {
  interface Window {
    __ultimatePingpong?: { session: MatchSession };
  }
}

/**
 * Development-only hook for the TASK-004 debug loop and browser smoke tests.
 * Stripped of effect in production because `import.meta.env.DEV` is false.
 */
export function useDevDebugBridge(session: MatchSession): void {
  useEffect(() => {
    if (!import.meta.env.DEV) {
      return;
    }

    window.__ultimatePingpong = { session };
    return () => {
      delete window.__ultimatePingpong;
    };
  }, [session]);
}
