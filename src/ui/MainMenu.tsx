import { useEffect, useRef, useState } from 'react';
import { useUiStore } from '../app/store';
import { ControlsHint } from './ControlsHint';
import { SettingsPanel } from './SettingsPanel';

// [B-12] Main Menu
export function MainMenu() {
  const startMatch = useUiStore((state) => state.startMatch);
  const openOnlineLobby = useUiStore((state) => state.openOnlineLobby);
  const showControls = useUiStore((state) => state.showControls);
  const toggleControls = useUiStore((state) => state.toggleControls);
  const closeControls = useUiStore((state) => state.closeControls);
  const bestStreak = useUiStore((state) => state.bestStreak);
  const wins = useUiStore((state) => state.wins);
  const matchesPlayed = useUiStore((state) => state.matchesPlayed);
  const [showSettings, setShowSettings] = useState(false);
  // TASK-016: return keyboard focus to the menu button that opened a modal.
  const controlsButtonRef = useRef<HTMLButtonElement>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);

  const closeSettingsModal = () => {
    setShowSettings(false);
    settingsButtonRef.current?.focus();
  };

  const closeControlsModal = () => {
    closeControls();
    controlsButtonRef.current?.focus();
  };

  const handleToggleControls = () => {
    if (showControls) {
      closeControlsModal();
    } else {
      toggleControls();
    }
  };

  useEffect(() => {
    if (!showSettings && !showControls) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') {
        return;
      }
      if (showSettings) {
        setShowSettings(false);
        settingsButtonRef.current?.focus();
      } else {
        closeControls();
        controlsButtonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showSettings, showControls, closeControls]);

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
          <button className="btn" type="button" onClick={openOnlineLobby}>
            Play Online
          </button>
          <button
            ref={controlsButtonRef}
            className="btn"
            type="button"
            onClick={handleToggleControls}
            aria-expanded={showControls}
          >
            How to Play
          </button>
          <button
            ref={settingsButtonRef}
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
          <ControlsHint onClose={closeControlsModal} />
        </div>
      )}

      {showSettings && (
        <div className="modal-backdrop">
          <SettingsPanel onClose={closeSettingsModal} />
        </div>
      )}
    </main>
  );
}
