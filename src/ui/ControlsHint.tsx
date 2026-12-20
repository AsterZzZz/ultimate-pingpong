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
          <button className="btn controls-panel__close" type="button" onClick={onClose}>
            Close
          </button>
        )}
      </div>

      <dl className="controls-list">
        <div>
          <dt>Move mouse</dt>
          <dd>Aim the reticle on the rival half. Your racket auto-positions.</dd>
        </div>
        <div>
          <dt>Click / Space</dt>
          <dd>Swing as the ball reaches your strike zone. Timing sets the grade.</dd>
        </div>
        <div>
          <dt>Hold RMB / Shift</dt>
          <dd>Charge a Smash, then release as the timing ring closes. Charge scales power.</dd>
        </div>
        <div>
          <dt>Timing ring</dt>
          <dd>The outer circle contracts onto the inner circle as the swing window opens. Press or release in the gold flash for a PERFECT hit.</dd>
        </div>
        <div>
          <dt>Perfect Counter</dt>
          <dd>Return a telegraphed RIVAL SMASH with PERFECT timing.</dd>
        </div>
        <div>
          <dt>Esc / P</dt>
          <dd>Pause the match.</dd>
        </div>
      </dl>

      <p className="controls-panel__note">
        Serves are automatic and alternate every two points. First to 7 wins.
      </p>
    </section>
  );
}
