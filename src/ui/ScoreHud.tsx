import type { HpAnnouncementState, Side } from '../app/store';

// [B-07] Score HUD
interface ScoreHudProps {
  playerScore: number;
  rivalScore: number;
  pointsToWin: number;
  rallyCount: number;
  server: Side;
  /** TASK-026: racket HP (0–100), announced in the SR live summary. */
  playerHp?: number;
  rivalHp?: number;
  /** TASK-027: latest HP/break SR announcement (polite or assertive). */
  hpAnnouncement?: HpAnnouncementState | null;
  /** TASK-029: `OPPONENT` in online play, `RIVAL` in single-player. */
  rivalLabel?: string;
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
  playerHp = 100,
  rivalHp = 100,
  hpAnnouncement = null,
  rivalLabel = 'RIVAL',
}: ScoreHudProps) {
  const rallyLabel = String(rallyCount).padStart(2, '0');
  const serveLabel = server === 'player' ? 'YOU' : rivalLabel;
  const rivalWord = rivalLabel === 'RIVAL' ? 'rival' : 'opponent';
  const rivalCap = rivalLabel === 'RIVAL' ? 'Rival' : 'Opponent';

  return (
    <header className="score-hud" aria-label="Score HUD">
      <p className="sr-only" aria-live="polite">
        Score: you {playerScore}, {rivalWord} {rivalScore}. Rally {rallyCount}.{' '}
        {server === 'player' ? 'Your serve' : `${rivalCap} serve`}. Your racket {playerHp} HP,{' '}
        {rivalWord} racket {rivalHp} HP.
      </p>
      {/* TASK-027: dedicated persistent live regions for HP/break announcements. */}
      <p className="sr-only" aria-live="assertive" aria-atomic="true">
        {hpAnnouncement?.urgent ? hpAnnouncement.text : ''}
      </p>
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {hpAnnouncement && !hpAnnouncement.urgent ? hpAnnouncement.text : ''}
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
        <span className="score-hud__label">{rivalLabel}</span>
      </div>
    </header>
  );
}
