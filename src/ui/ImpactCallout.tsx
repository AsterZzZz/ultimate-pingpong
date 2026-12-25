import { useEffect } from 'react';
import { HP_CUE_DURATION_MS } from '../app/hpFeedback';
import { useUiStore } from '../app/store';
import { IMPACT } from '../game/tuning';

/**
 * [B-09] Impact callout banner ("PERFECT!", "SMASH!", "PERFECT COUNTER!",
 * "RIVAL SMASH!", "RACKET BROKE!") plus the compact HP cue strip (`TASK-027`:
 * +HP / −HP / RACKET LOW!). Event-driven from the Zustand store; each banner
 * pops in on a new id and clears itself after its display window.
 */
export function ImpactCallout() {
  const callout = useUiStore((state) => state.callout);
  const clearImpactCallout = useUiStore((state) => state.clearImpactCallout);
  const hpCue = useUiStore((state) => state.hpCue);
  const clearHpCue = useUiStore((state) => state.clearHpCue);

  useEffect(() => {
    if (!callout) {
      return;
    }
    const timer = window.setTimeout(() => {
      clearImpactCallout(callout.id);
    }, IMPACT.calloutMs);
    return () => window.clearTimeout(timer);
  }, [callout, clearImpactCallout]);

  useEffect(() => {
    if (!hpCue) {
      return;
    }
    const timer = window.setTimeout(() => {
      clearHpCue(hpCue.id);
    }, HP_CUE_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [hpCue, clearHpCue]);

  const toneClass =
    callout && callout.tone !== 'default'
      ? ` impact-callout__banner--tone-${callout.tone}`
      : '';

  return (
    <>
      <div className="impact-callout" role="status" aria-live="polite">
        {callout && (
          <span
            key={callout.id}
            className={`impact-callout__banner impact-callout__banner--${callout.tier} impact-callout__banner--${callout.side}${toneClass}`}
          >
            {callout.text}
          </span>
        )}
      </div>
      <div className="hp-cue" aria-hidden="true">
        {hpCue && (
          <span
            key={hpCue.id}
            className={`hp-cue__banner hp-cue__banner--${hpCue.tone} hp-cue__banner--${hpCue.side}`}
          >
            {hpCue.text}
          </span>
        )}
      </div>
    </>
  );
}
