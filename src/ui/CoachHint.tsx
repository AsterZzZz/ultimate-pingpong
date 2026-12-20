import { getCoachHint } from '../app/onboarding';
import { useUiStore } from '../app/store';

/**
 * [B-14] First-rally coach hint.
 * One short, non-blocking tip during early rally play; retires as the player
 * demonstrates timing, marker aim, and Smash, or after the first few points.
 */
export function CoachHint() {
  const onboarding = useUiStore((state) => state.onboarding);
  const phase = useUiStore((state) => state.phase);
  const playerScore = useUiStore((state) => state.playerScore);
  const rivalScore = useUiStore((state) => state.rivalScore);
  const paused = useUiStore((state) => state.paused);
  const impactActive = useUiStore((state) => state.impactActive);
  const winner = useUiStore((state) => state.winner);
  const coachHints = useUiStore((state) => state.coachHints);

  if (!coachHints || paused || impactActive || winner !== null) {
    return null;
  }

  const hint = getCoachHint(onboarding, { phase, playerScore, rivalScore });
  if (!hint) {
    return null;
  }

  return (
    <aside
      key={hint.id}
      className={`coach-hint coach-hint--${hint.id}`}
      role="status"
      aria-live="polite"
    >
      <span className="coach-hint__label">{hint.label}</span>
      <span className="coach-hint__text">{hint.text}</span>
    </aside>
  );
}
