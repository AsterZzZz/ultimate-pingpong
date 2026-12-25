import { useEffect, useRef } from 'react';
import { useFocusTrap } from './useFocusTrap';

// [B-14] Controls, serve hint, and how-to-play
interface ControlsHintProps {
  compact?: boolean;
  onClose?: () => void;
}

export function ControlsHint({ compact = false, onClose }: ControlsHintProps) {
  const sectionRef = useRef<HTMLElement>(null);
  // TASK-016: keep keyboard focus inside the How-to-Play dialog while open.
  useFocusTrap(sectionRef, !compact && Boolean(onClose));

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
      ref={sectionRef}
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
          <dd>Watch for the rival's red aura before a Smash, then return that RIVAL SMASH with PERFECT timing.</dd>
        </div>
        <div>
          <dt>Racket HP</dt>
          <dd>Both rackets have 100 HP — shown on the blood vials beside each racket. PERFECT contact heals +8 (capped at 100), GOOD −4, EARLY/LATE −8, a shank or missed return −12, and valid Smash contact costs −6 extra (a PERFECT Smash nets +2). At 0 HP the racket shatters and the opponent wins the point; a fresh 100 HP racket starts the next point, while HP otherwise carries between points.</dd>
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
        First to 7 points wins by default (match length, best-of-3 series, starting AI, and
        arena palette are adjustable in Settings). Serves are automatic and alternate every
        two points. Your first rallies show a short coach hint strip that retires as you land
        each skill, including a reminder that a shattered racket costs the point (hide hints
        in Settings, where you can also resize and restyle the reticle).
      </p>
    </section>
  );
}
