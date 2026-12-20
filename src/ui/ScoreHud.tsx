import type { Side } from '../app/store';

// [B-07] Score HUD
interface ScoreHudProps {
  playerScore: number;
  rivalScore: number;
  pointsToWin: number;
  rallyCount: number;
  server: Side;
}

interface ScorePipsProps {
  score: number;
  total: number;
  tone: Side;
}

function ScorePips({ score, total, tone }: ScorePipsProps) {
  return (
    <div
      className={`pips pips--${tone}`}
      role="img"
      aria-label={`${score} of ${total} points`}
    >
      {Array.from({ length: total }, (_, index) => (
        <span
          key={index}
          className={index < score ? 'pip pip--filled' : 'pip'}
          aria-hidden="true"
        />
      ))}
    </div>
  );
}

export function ScoreHud({
  playerScore,
  rivalScore,
  pointsToWin,
  rallyCount,
  server,
}: ScoreHudProps) {
  const rallyLabel = String(rallyCount).padStart(2, '0');
  const serveLabel = server === 'player' ? 'YOU' : 'RIVAL';

  return (
    <header className="score-hud" aria-label="Score HUD">
      <p className="sr-only" aria-live="polite">
        Score: you {playerScore}, rival {rivalScore}. Rally {rallyCount}.{' '}
        {server === 'player' ? 'Your serve' : 'Rival serve'}.
      </p>
      <div className="score-hud__side score-hud__side--player">
        <span className="score-hud__label">YOU</span>
        <ScorePips score={playerScore} total={pointsToWin} tone="player" />
      </div>

      <div className="score-hud__center">
        <div className="score-hud__score" aria-hidden="true">
          <span key={`player-${playerScore}`} className="score-hud__value">
            {playerScore}
          </span>{' '}
          <span className="score-hud__dash">—</span>{' '}
          <span key={`rival-${rivalScore}`} className="score-hud__value">
            {rivalScore}
          </span>
        </div>
        <div className="score-hud__meta" aria-hidden="true">
          RALLY {rallyLabel} · SERVE: {serveLabel}
        </div>
      </div>

      <div className="score-hud__side score-hud__side--rival">
        <ScorePips score={rivalScore} total={pointsToWin} tone="rival" />
        <span className="score-hud__label">RIVAL</span>
      </div>
    </header>
  );
}
