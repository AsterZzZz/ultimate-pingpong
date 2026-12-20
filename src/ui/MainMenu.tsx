import { useEffect, useState } from 'react';
import { useUiStore } from '../app/store';
import { ControlsHint } from './ControlsHint';
import { SettingsPanel } from './SettingsPanel';

// [B-12] Main Menu
export function MainMenu() {
  const startMatch = useUiStore((state) => state.startMatch);
  const showControls = useUiStore((state) => state.showControls);
  const toggleControls = useUiStore((state) => state.toggleControls);
  const closeControls = useUiStore((state) => state.closeControls);
  const bestStreak = useUiStore((state) => state.bestStreak);
  const wins = useUiStore((state) => state.wins);
  const matchesPlayed = useUiStore((state) => state.matchesPlayed);
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    if (!showSettings) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowSettings(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showSettings]);

  return (
    <main className="screen screen--menu">
      <section className="menu-card" aria-labelledby="game-title">
        <h1 className="title" id="game-title">
          ULTIMATE
          <br />
          <span>PINGPONG</span>
        </h1>

        <div className="menu-actions">
          <button className="btn btn--primary" type="button" onClick={startMatch}>
            Start Match
          </button>
          <button
            className="btn"
            type="button"
            onClick={toggleControls}
            aria-expanded={showControls}
          >
            How to Play
          </button>
          <button
            className="btn btn--ghost"
            type="button"
            onClick={() => setShowSettings(true)}
            aria-expanded={showSettings}
          >
            Settings
          </button>
        </div>

        <p className="menu-records" aria-label="Local records">
          <span className="menu-records__item">
            <span className="menu-records__label">Best Streak</span>
            <strong className="menu-records__value">{bestStreak}</strong>
          </span>
          <span className="menu-records__item">
            <span className="menu-records__label">Wins</span>
            <strong className="menu-records__value">
              {wins} / {matchesPlayed}
            </strong>
          </span>
        </p>
      </section>

      {showControls && (
        <div className="modal-backdrop">
          <ControlsHint onClose={closeControls} />
        </div>
      )}

      {showSettings && (
        <div className="modal-backdrop">
          <SettingsPanel onClose={() => setShowSettings(false)} />
        </div>
      )}
    </main>
  );
}
