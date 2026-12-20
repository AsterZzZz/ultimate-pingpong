import { useUiStore } from '../app/store';
import { AiIntensityMeter } from './AiIntensityMeter';
import { ControlsHint } from './ControlsHint';
import { ImpactCallout } from './ImpactCallout';
import { ScoreHud } from './ScoreHud';

/**
 * Minimal in-match HUD and provisional pause/result overlays for the
 * TASK-004 debug loop. Full menu/settings/result UX is polished in TASK-010.
 */
export function MatchOverlay() {
  const phase = useUiStore((state) => state.phase);
  const paused = useUiStore((state) => state.paused);
  const playerScore = useUiStore((state) => state.playerScore);
  const rivalScore = useUiStore((state) => state.rivalScore);
  const pointsToWin = useUiStore((state) => state.pointsToWin);
  const rallyCount = useUiStore((state) => state.rallyCount);
  const server = useUiStore((state) => state.server);
  const aiIntensity = useUiStore((state) => state.aiIntensity);
  const longestRally = useUiStore((state) => state.longestRally);
  const winner = useUiStore((state) => state.winner);
  const impactActive = useUiStore((state) => state.impactActive);
  const masterVolume = useUiStore((state) => state.masterVolume);
  const sfxVolume = useUiStore((state) => state.sfxVolume);
  const startMatch = useUiStore((state) => state.startMatch);
  const returnToMenu = useUiStore((state) => state.returnToMenu);
  const setMasterVolume = useUiStore((state) => state.setMasterVolume);
  const setSfxVolume = useUiStore((state) => state.setSfxVolume);
  const togglePause = useUiStore((state) => state.togglePause);

  const matchOver = phase === 'matchEnd' && winner !== null;

  return (
    <main className={impactActive ? 'match-shell match-shell--impact' : 'match-shell'}>
      <ScoreHud
        playerScore={playerScore}
        rivalScore={rivalScore}
        pointsToWin={pointsToWin}
        rallyCount={rallyCount}
        server={server}
      />

      <div className="match-shell__meter">
        <AiIntensityMeter intensity={aiIntensity} />
      </div>

      <ImpactCallout />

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

      {paused && !matchOver && (
        // [B-11] Pause panel (minimal TASK-004 version + TASK-008 audio volumes)
        <div className="modal-backdrop">
          <section
            className="match-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pause-title"
          >
            <p className="eyebrow">DEBUG MATCH PAUSED</p>
            <h2 className="match-modal__title" id="pause-title">
              PAUSED
            </h2>
            <p className="match-modal__meta">
              Mouse aim · Click/Space swing · Hold RMB/Shift smash · Esc/P pause
            </p>
            <div className="volume-controls">
              <label className="volume-control">
                <span className="volume-control__label">Master Volume</span>
                <input
                  className="volume-control__slider"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={masterVolume}
                  onChange={(event) => setMasterVolume(Number(event.target.value))}
                  aria-label="Master Volume"
                />
                <span className="volume-control__value">
                  {Math.round(masterVolume * 100)}%
                </span>
              </label>
              <label className="volume-control">
                <span className="volume-control__label">SFX Volume</span>
                <input
                  className="volume-control__slider"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={sfxVolume}
                  onChange={(event) => setSfxVolume(Number(event.target.value))}
                  aria-label="SFX Volume"
                />
                <span className="volume-control__value">
                  {Math.round(sfxVolume * 100)}%
                </span>
              </label>
            </div>
            <div className="match-modal__actions">
              <button className="btn btn--primary" type="button" onClick={togglePause}>
                Resume
              </button>
              <button className="btn" type="button" onClick={startMatch}>
                Restart Match
              </button>
              <button className="btn btn--ghost" type="button" onClick={returnToMenu}>
                Quit to Menu
              </button>
            </div>
          </section>
        </div>
      )}

      {matchOver && winner && (
        // [B-13] Match result (minimal TASK-004 version)
        <div className="modal-backdrop">
          <section
            className="match-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="result-title"
          >
            <p className="eyebrow">MATCH COMPLETE</p>
            <h2 className="match-modal__title" id="result-title">
              {winner === 'player' ? 'VICTORY!' : 'RIVAL WINS'}
            </h2>
            <p className="match-result__score">
              {playerScore} — {rivalScore}
            </p>
            <p className="match-modal__meta">
              Longest rally: {longestRally} {longestRally === 1 ? 'hit' : 'hits'} · Final AI
              level: {Math.round(aiIntensity * 100)}%
            </p>
            <div className="match-modal__actions">
              <button className="btn btn--primary" type="button" onClick={startMatch}>
                Rematch
              </button>
              <button className="btn btn--ghost" type="button" onClick={returnToMenu}>
                Main Menu
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
