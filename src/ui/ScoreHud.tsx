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
    <div className={`pips pips--${tone}`} aria-label={`${score} of ${total} points`}>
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
      <div className="score-hud__side score-hud__side--player">
        <span className="score-hud__label">YOU</span>
        <ScorePips score={playerScore} total={pointsToWin} tone="player" />
      </div>

      <div className="score-hud__center">
        <div className="score-hud__score">
          {playerScore} <span aria-hidden="true">—</span> {rivalScore}
        </div>
        <div className="score-hud__meta">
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
