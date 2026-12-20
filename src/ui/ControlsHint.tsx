import { useEffect } from 'react';

// [B-14] Controls, serve hint, and how-to-play
interface ControlsHintProps {
  compact?: boolean;
  onClose?: () => void;
}

export function ControlsHint({ compact = false, onClose }: ControlsHintProps) {
  useEffect(() => {
    if (compact || !onClose) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [compact, onClose]);

  if (compact) {
    return (
      <p className="controls-hint controls-hint--compact">
        <b>Mouse</b> aim · <b>Click / Space</b> swing · <b>Hold RMB / Shift</b> smash
      </p>
    );
  }

  return (
    <section
      className="controls-panel"
      role="dialog"
      aria-modal="true"
      aria-labelledby="controls-title"
    >
      <div className="controls-panel__header">
        <div>
          <p className="eyebrow">HOW TO PLAY</p>
          <h2 className="controls-panel__title" id="controls-title">
            Timing is everything
          </h2>
        </div>
        {onClose && (
          <button
            className="btn controls-panel__close"
            type="button"
            onClick={onClose}
            autoFocus
          >
            Close
          </button>
        )}
      </div>

      <dl className="controls-list">
        <div>
          <dt>Move mouse</dt>
          <dd>Aim the reticle on the rival half. Your racket auto-positions and counter-steers opposite the cursor.</dd>
        </div>
        <div>
          <dt>Preferred spot</dt>
          <dd>The gold diamond jumps to a new spot on the table each turn. Land the reticle on it as you hit and the rival is 5–10% more likely to miss (dead-centre gives the full 10%).</dd>
        </div>
        <div>
          <dt>Click / Space</dt>
          <dd>Swing as the ball reaches your strike zone. Timing sets the grade.</dd>
        </div>
        <div>
          <dt>Hold RMB / Shift</dt>
          <dd>Charge a Smash — the racket pulls back — then release a beat after the gold flash. Charge scales power.</dd>
        </div>
        <div>
          <dt>Timing flash</dt>
          <dd>Gold streaks flash from the ball about a fifth of a second early — press or release a beat later for a PERFECT hit. Against a rival Smash, the flash turns red.</dd>
        </div>
        <div>
          <dt>Perfect Counter</dt>
          <dd>Watch for the rival's glowing red hex aura before a Smash, then return that RIVAL SMASH with PERFECT timing.</dd>
        </div>
        <div>
          <dt>Esc / P</dt>
          <dd>Pause the match. Losing window focus also pauses automatically.</dd>
        </div>
        <div>
          <dt>Serve</dt>
          <dd>Automatic; the server's racket launches the ball and service alternates every two points.</dd>
        </div>
      </dl>

      <p className="controls-panel__note">
        First to 7 points wins. Serves are automatic and alternate every two points. Your
        first rallies show a short coach hint strip that retires as you land each skill
        (hide it in Settings, where you can also resize and restyle the reticle).
      </p>
    </section>
  );
}
