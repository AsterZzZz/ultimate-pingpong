import { useUiStore } from '../app/store';
import { RULES } from '../game/tuning';

/**
 * [B-14] READY / serve cue.
 * Shown during every `ready` phase (match start and after each point) with
 * who serves and a short sweep bar; hidden while paused or once the match ends.
 */
export function ReadyCue({ rivalLabel = 'RIVAL' }: { rivalLabel?: string } = {}) {
  const phase = useUiStore((state) => state.phase);
  const paused = useUiStore((state) => state.paused);
  const server = useUiStore((state) => state.server);
  const winner = useUiStore((state) => state.winner);
  const matchId = useUiStore((state) => state.matchId);
  const playerScore = useUiStore((state) => state.playerScore);
  const rivalScore = useUiStore((state) => state.rivalScore);

  if (phase !== 'ready' || paused || winner !== null) {
    return null;
  }

  const cueKey = `${matchId}-${playerScore}-${rivalScore}-${server}`;
  const serveText = server === 'player' ? 'YOUR SERVE' : `${rivalLabel} SERVE`;
  const rivalWord = rivalLabel === 'RIVAL' ? 'Rival' : 'Opponent';

  return (
    <div
      className="ready-cue serve-hint"
      role="status"
      aria-live="polite"
      aria-label={`Ready. ${serveText === 'YOUR SERVE' ? 'Your serve' : `${rivalWord} serve`}. Auto-serve.`}
    >
      <span className="ready-cue__eyebrow" aria-hidden="true">
        READY
      </span>
      <span className="ready-cue__serve">{serveText} · AUTO-SERVE</span>
      <span className="ready-cue__track" aria-hidden="true">
        <span
          key={cueKey}
          className="ready-cue__sweep"
          style={{ animationDuration: `${RULES.readyDurationMs}ms` }}
        />
      </span>
    </div>
  );
}
