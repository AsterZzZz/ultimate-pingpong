import { useUiStore } from '../app/store';
import type { MatchSession } from '../game/matchSession';
import { AiIntensityMeter } from './AiIntensityMeter';
import { CoachHint } from './CoachHint';
import { ControlsHint } from './ControlsHint';
import { ImpactCallout } from './ImpactCallout';
import { MatchResult } from './MatchResult';
import { PausePanel } from './PausePanel';
import { ReadyCue } from './ReadyCue';
import { ScoreHud } from './ScoreHud';
import { TimingGauge } from './TimingGauge';

/**
 * [B-07] In-match HUD shell composing the live HUD, the B-09 impact callout,
 * the B-11 pause & settings panel, and the B-13 match result screen.
 */
export function MatchOverlay({ session }: { session: MatchSession }) {
  const phase = useUiStore((state) => state.phase);
  const paused = useUiStore((state) => state.paused);
  const playerScore = useUiStore((state) => state.playerScore);
  const rivalScore = useUiStore((state) => state.rivalScore);
  const pointsToWin = useUiStore((state) => state.pointsToWin);
  const rallyCount = useUiStore((state) => state.rallyCount);
  const server = useUiStore((state) => state.server);
  const playerHp = useUiStore((state) => state.playerHp);
  const rivalHp = useUiStore((state) => state.rivalHp);
  const hpAnnouncement = useUiStore((state) => state.hpAnnouncement);
  const aiIntensity = useUiStore((state) => state.aiIntensity);
  const winner = useUiStore((state) => state.winner);
  const impactActive = useUiStore((state) => state.impactActive);
  const togglePause = useUiStore((state) => state.togglePause);
  const returnToMenu = useUiStore((state) => state.returnToMenu);

  const matchOver = phase === 'matchEnd' && winner !== null;

  return (
    <main className={impactActive ? 'match-shell match-shell--impact' : 'match-shell'}>
      <p className="sr-only" id="match-instructions">
        Aim with the mouse. Click or Space to swing. Hold right click or Shift to charge a
        Smash, then release. Escape or P pauses.
      </p>
      <ScoreHud
        playerScore={playerScore}
        rivalScore={rivalScore}
        pointsToWin={pointsToWin}
        rallyCount={rallyCount}
        server={server}
        playerHp={playerHp}
        rivalHp={rivalHp}
        hpAnnouncement={hpAnnouncement}
      />

      <div className="match-shell__meter">
        <AiIntensityMeter intensity={aiIntensity} />
      </div>

      <ReadyCue />
      <CoachHint />
      <ImpactCallout />
      <TimingGauge session={session} />

      <div className="match-shell__spacer" />

      <div className="match-shell__footer">
        <ControlsHint compact />
        <div className="match-shell__actions">
          {!matchOver && (
            <button
              className="btn btn--ghost"
              type="button"
              onClick={togglePause}
              aria-pressed={paused}
            >
              {paused ? 'Resume' : 'Pause'}
            </button>
          )}
          <button className="btn btn--ghost" type="button" onClick={returnToMenu}>
            Menu
          </button>
        </div>
      </div>

      {paused && !matchOver && <PausePanel />}

      {matchOver && <MatchResult />}
    </main>
  );
}
