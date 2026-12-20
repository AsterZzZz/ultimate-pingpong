import { useEffect, useState } from 'react';
import { useUiStore } from './store';

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Tracks the OS Reduced Motion preference (live updates). */
export function useReducedMotionPreference(): boolean {
  const [reduced, setReduced] = useState(prefersReducedMotion);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(query.matches);
    query.addEventListener?.('change', onChange);
    return () => query.removeEventListener?.('change', onChange);
  }, []);

  return reduced;
}

/**
 * Effective Reduced Motion state: the OS preference OR the in-game Settings
 * toggle (persisted, TASK-010). Render layers should use this hook.
 */
export function useEffectiveReducedMotion(): boolean {
  const system = useReducedMotionPreference();
  const setting = useUiStore((state) => state.reducedMotion);
  return system || setting;
}
