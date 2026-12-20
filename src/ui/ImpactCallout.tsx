import { useEffect } from 'react';
import { useUiStore } from '../app/store';
import { IMPACT } from '../game/tuning';

/**
 * [B-09] Impact callout banner ("PERFECT!", "SMASH!", "PERFECT COUNTER!",
 * "RIVAL SMASH!"). Event-driven from the Zustand store; the banner pops in on
 * a new callout id and clears itself after IMPACT.calloutMs.
 */
export function ImpactCallout() {
  const callout = useUiStore((state) => state.callout);
  const clearImpactCallout = useUiStore((state) => state.clearImpactCallout);

  useEffect(() => {
    if (!callout) {
      return;
    }
    const timer = window.setTimeout(() => {
      clearImpactCallout(callout.id);
    }, IMPACT.calloutMs);
    return () => window.clearTimeout(timer);
  }, [callout, clearImpactCallout]);

  return (
    <div className="impact-callout" role="status" aria-live="polite">
      {callout && (
        <span
          key={callout.id}
          className={`impact-callout__banner impact-callout__banner--${callout.tier} impact-callout__banner--${callout.side}`}
        >
          {callout.text}
        </span>
      )}
    </div>
  );
}
