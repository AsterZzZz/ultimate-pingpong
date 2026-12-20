import { useUiStore } from '../app/store';

// [B-13] Match Result
export function MatchResult() {
  const winner = useUiStore((state) => state.winner);
  const playerScore = useUiStore((state) => state.playerScore);
  const rivalScore = useUiStore((state) => state.rivalScore);
  const longestRally = useUiStore((state) => state.longestRally);
  const aiIntensity = useUiStore((state) => state.aiIntensity);
  const perfectCounters = useUiStore((state) => state.perfectCounters);
  const smashes = useUiStore((state) => state.smashes);
  const bestStreak = useUiStore((state) => state.bestStreak);
  const newBestStreak = useUiStore((state) => state.newBestStreak);
  const startMatch = useUiStore((state) => state.startMatch);
  const returnToMenu = useUiStore((state) => state.returnToMenu);

  if (!winner) {
    return null;
  }

  const won = winner === 'player';

  return (
    <div className="modal-backdrop">
      <section
        className="match-modal match-result"
        role="dialog"
        aria-modal="true"
        aria-labelledby="result-title"
      >
        <p className="eyebrow">MATCH COMPLETE</p>
        <h2 className="match-modal__title" id="result-title">
          {won ? 'VICTORY!' : 'RIVAL WINS'}
        </h2>
        <p className="match-result__score">
          {playerScore} — {rivalScore}
        </p>

        <div className="match-result__stats">
          <p>
            Perfect Counters {perfectCounters} · Smashes {smashes}
          </p>
          <p>
            Longest Rally {longestRally} · Final AI Level {Math.round(aiIntensity * 100)}%
          </p>
        </div>

        <p className="match-result__streak">
          {newBestStreak ? 'NEW BEST STREAK: ' : 'BEST STREAK: '}
          {bestStreak}
        </p>

        <div className="match-modal__actions">
          <button className="btn btn--primary" type="button" onClick={startMatch} autoFocus>
            Rematch
          </button>
          <button className="btn btn--ghost" type="button" onClick={returnToMenu}>
            Main Menu
          </button>
        </div>
      </section>
    </div>
  );
}
