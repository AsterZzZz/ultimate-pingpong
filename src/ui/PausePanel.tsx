import { useRef } from 'react';
import { useUiStore } from '../app/store';
import { SettingsPanel } from './SettingsPanel';
import { useFocusTrap } from './useFocusTrap';

// [B-11] Pause and settings panel
export function PausePanel() {
  const sectionRef = useRef<HTMLElement>(null);
  // TASK-016: keep Tab focus inside the pause modal while it is open.
  useFocusTrap(sectionRef, true);
  const togglePause = useUiStore((state) => state.togglePause);
  const startMatch = useUiStore((state) => state.startMatch);
  const returnToMenu = useUiStore((state) => state.returnToMenu);

  return (
    <div className="modal-backdrop">
      <section
        ref={sectionRef}
        className="match-modal pause-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pause-title"
      >
        <p className="eyebrow">MATCH PAUSED</p>
        <h2 className="match-modal__title" id="pause-title">
          PAUSED
        </h2>

        <div className="pause-panel__top-actions">
          <button className="btn btn--primary" type="button" onClick={togglePause} autoFocus>
            Resume
          </button>
          <button className="btn" type="button" onClick={startMatch}>
            Restart Match
          </button>
        </div>

        <SettingsPanel />

        <div className="match-modal__actions">
          <button className="btn btn--ghost" type="button" onClick={returnToMenu}>
            Quit to Menu
          </button>
        </div>
      </section>
    </div>
  );
}
