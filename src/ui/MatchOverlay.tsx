import { useUiStore } from '../app/store';
import type { MatchViewSession } from '../game/matchView';
import type { OnlineOverlayInfo } from '../net/onlineUi';
import { AiIntensityMeter } from './AiIntensityMeter';
import { CoachHint } from './CoachHint';
import { ControlsHint } from './ControlsHint';
import { ImpactCallout } from './ImpactCallout';
import { MatchResult } from './MatchResult';
import { OnlineConnectionOverlay, OnlineStatusChip } from './OnlineStatusChip';
import { PausePanel } from './PausePanel';
import { ReadyCue } from './ReadyCue';
import { ScoreHud } from './ScoreHud';
import { TimingGauge } from './TimingGauge';

/**
 * [B-07]/[B-18] In-match HUD shell composing the live HUD, the B-09 impact
 * callout, the B-11 pause & settings panel, and the B-13 match result screen.
 * In online play the B-10 AI meter is replaced by the online ping/status chip,
 * the HUD relabels the opponent, pause/leave go through the room server, and
 * reconnect/forfeit notices use the online overlay.
 */
export function MatchOverlay({
  session,
  online,
}: {
  session: MatchViewSession;
  online?: OnlineOverlayInfo;
}) {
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

  const isOnline = Boolean(online);
  const matchOver = phase === 'matchEnd' && winner !== null;
  const connectionIssue = online?.connectionIssue ?? 'none';
  const showConnectionOverlay = isOnline && !matchOver && connectionIssue !== 'none';

  // Store HP is physical (server player/rival) for the B-17 vials; the HUD and
  // SR summary present it from the local player's perspective.
  const ownHp = online?.ownSide === 'rival' ? rivalHp : playerHp;
  const oppHp = online?.ownSide === 'rival' ? playerHp : rivalHp;
  const rivalLabel = isOnline ? 'OPPONENT' : 'RIVAL';

  const handlePauseToggle = (desiredPaused?: boolean): void => {
    if (online) {
      online.onPauseToggle(desiredPaused);
    } else {
      togglePause();
    }
  };

  const handleLeaveOrMenu = (): void => {
    if (online) {
      online.onLeave();
    } else {
      returnToMenu();
    }
  };

  return (
    <main className={impactActive ? 'match-shell match-shell--impact' : 'match-shell'}>
      <p className="sr-only" id="match-instructions">
        {isOnline
          ? 'Online match. Aim with the mouse. Click or Space to swing. Hold right click or Shift to charge a Smash, then release. Escape or P pauses for both players.'
          : 'Aim with the mouse. Click or Space to swing. Hold right click or Shift to charge a Smash, then release. Escape or P pauses.'}
      </p>
      <ScoreHud
        playerScore={playerScore}
        rivalScore={rivalScore}
        pointsToWin={pointsToWin}
        rallyCount={rallyCount}
        server={server}
        playerHp={ownHp}
        rivalHp={oppHp}
        hpAnnouncement={hpAnnouncement}
        rivalLabel={rivalLabel}
      />

      <div className="match-shell__meter">
        {online ? <OnlineStatusChip online={online} /> : <AiIntensityMeter intensity={aiIntensity} />}
      </div>

      <ReadyCue rivalLabel={rivalLabel} />
      {!isOnline && <CoachHint />}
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
              onClick={() => handlePauseToggle(!paused)}
              aria-pressed={paused}
              disabled={isOnline && online?.status !== 'connected'}
            >
              {paused ? 'Resume' : 'Pause'}
            </button>
          )}
          <button className="btn btn--ghost" type="button" onClick={handleLeaveOrMenu}>
            {isOnline ? (matchOver ? 'Leave' : 'Leave Match') : 'Menu'}
          </button>
        </div>
      </div>

      {paused && !matchOver && !showConnectionOverlay && (
        <PausePanel online={online} />
      )}

      {showConnectionOverlay && online && <OnlineConnectionOverlay online={online} />}

      {matchOver && <MatchResult online={online} />}
    </main>
  );
}
