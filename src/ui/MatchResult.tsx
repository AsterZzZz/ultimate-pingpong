import { useRef } from 'react';
import { useUiStore } from '../app/store';
import { useFocusTrap } from './useFocusTrap';

// [B-13] Match Result (TASK-014 adds the best-of-3 series hook)
export function MatchResult() {
  const sectionRef = useRef<HTMLElement>(null);
  // TASK-016: keep Tab focus inside the result modal while it is open.
  useFocusTrap(sectionRef, true);
  const winner = useUiStore((state) => state.winner);
  const playerScore = useUiStore((state) => state.playerScore);
  const rivalScore = useUiStore((state) => state.rivalScore);
  const longestRally = useUiStore((state) => state.longestRally);
  const aiIntensity = useUiStore((state) => state.aiIntensity);
  const perfectCounters = useUiStore((state) => state.perfectCounters);
  const smashes = useUiStore((state) => state.smashes);
  const bestStreak = useUiStore((state) => state.bestStreak);
  const newBestStreak = useUiStore((state) => state.newBestStreak);
  const matchFormat = useUiStore((state) => state.matchFormat);
  const seriesRoundsPlayer = useUiStore((state) => state.seriesRoundsPlayer);
  const seriesRoundsRival = useUiStore((state) => state.seriesRoundsRival);
  const seriesWinner = useUiStore((state) => state.seriesWinner);
  const startMatch = useUiStore((state) => state.startMatch);
  const startNextRound = useUiStore((state) => state.startNextRound);
  const returnToMenu = useUiStore((state) => state.returnToMenu);

  if (!winner) {
    return null;
  }

  const isSeries = matchFormat === 'best-of-3';
  // Between rounds of a best-of-3: the round is over but the series is not.
  const betweenRounds = isSeries && seriesWinner === null;
  const won = betweenRounds ? winner === 'player' : isSeries ? seriesWinner === 'player' : winner === 'player';
  const roundsPlayed = seriesRoundsPlayer + seriesRoundsRival;

  return (
    <div className="modal-backdrop">
      <section
        ref={sectionRef}
        className="match-modal match-result"
        role="dialog"
        aria-modal="true"
        aria-labelledby="result-title"
      >
        <p className="eyebrow">
          {betweenRounds
            ? `BEST OF 3 · ROUND ${roundsPlayed}`
            : isSeries
              ? 'SERIES COMPLETE · BEST OF 3'
              : 'MATCH COMPLETE'}
        </p>
        <h2 className="match-modal__title" id="result-title">
          {betweenRounds
            ? won
              ? 'ROUND WON!'
              : 'ROUND LOST'
            : won
              ? 'VICTORY!'
              : 'RIVAL WINS'}
        </h2>
        <p className="match-result__score">
          {playerScore} — {rivalScore}
        </p>

        {isSeries && (
          <p className="match-result__series">
            {betweenRounds ? 'ROUNDS' : won ? 'SERIES WON' : 'SERIES LOST'} ·{' '}
            {seriesRoundsPlayer} — {seriesRoundsRival}
          </p>
        )}

        <div className="match-result__stats">
          <p>
            Perfect Counters {perfectCounters} · Smashes {smashes}
          </p>
          <p>
            Longest Rally {longestRally} · Final AI Level {Math.round(aiIntensity * 100)}%
          </p>
        </div>

        {!betweenRounds && (
          <p className="match-result__streak">
            {newBestStreak ? 'NEW BEST STREAK: ' : 'BEST STREAK: '}
            {bestStreak}
          </p>
        )}

        <div className="match-modal__actions">
          {betweenRounds ? (
            <button
              className="btn btn--primary"
              type="button"
              onClick={startNextRound}
              autoFocus
            >
              Next Round
            </button>
          ) : (
            <button className="btn btn--primary" type="button" onClick={startMatch} autoFocus>
              Rematch
            </button>
          )}
          <button className="btn btn--ghost" type="button" onClick={returnToMenu}>
            Main Menu
          </button>
        </div>
      </section>
    </div>
  );
}
