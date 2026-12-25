import { useEffect, useRef } from 'react';
import { getTimingGaugeState } from '../app/timingGauge';
import { useUiStore } from '../app/store';
import type { MatchViewSession } from '../game/matchView';

/**
 * [B-07] Bottom timing gauge (`TASK-020F`, presentation-only).
 *
 * A horizontal gold→cyan gradient bar that appears when the golden `B-08`
 * flash sequence starts. A slider sweeps left→right and turns gold at the
 * centre — exactly `idealSwingTick` — so the player can time the press on the
 * gauge instead of the flash alone. Only shown for the golden cue (hidden for
 * rival-Smash red flashes) and driven per frame by requestAnimationFrame with
 * direct DOM writes (no per-frame React state).
 */
export function TimingGauge({ session }: { session: MatchViewSession }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const sliderRef = useRef<HTMLDivElement>(null);
  const sessionRef = useRef(session);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      return;
    }

    let raf = 0;

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const root = rootRef.current;
      const slider = sliderRef.current;
      if (!root || !slider) {
        return;
      }

      const ui = useUiStore.getState();
      const ball = sessionRef.current.engine.state.ball;
      const player = sessionRef.current.player;
      const golden = !(ball.isSmash && ball.lastHitter === 'rival');
      const state = getTimingGaugeState(
        player.idealSwingTick,
        sessionRef.current.engine.state.tick,
        player.timingCueVisible,
        golden,
      );

      const gated =
        ui.screen === 'match' &&
        !ui.paused &&
        !ui.impactActive &&
        ui.winner === null &&
        ui.timingFlash;

      const show = gated && state.visible;
      root.classList.toggle('timing-gauge--hidden', !show);
      if (show) {
        slider.style.left = `${(state.position * 100).toFixed(3)}%`;
        root.classList.toggle('timing-gauge--perfect', state.perfect);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div
      ref={rootRef}
      className="timing-gauge timing-gauge--hidden"
      aria-hidden="true"
    >
      <div className="timing-gauge__track">
        <div ref={sliderRef} className="timing-gauge__slider" />
      </div>
    </div>
  );
}
