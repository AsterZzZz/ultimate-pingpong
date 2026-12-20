import { useUiStore } from '../app/store';
import { ControlsHint } from './ControlsHint';

// [B-12] Main Menu
export function MainMenu() {
  const startMatch = useUiStore((state) => state.startMatch);
  const showControls = useUiStore((state) => state.showControls);
  const toggleControls = useUiStore((state) => state.toggleControls);
  const closeControls = useUiStore((state) => state.closeControls);

  return (
    <main className="screen screen--menu">
      <section className="menu-card" aria-labelledby="game-title">
        <p className="eyebrow">3D ARCADE SPORTS DUEL</p>
        <h1 className="title" id="game-title">
          ULTIMATE
          <br />
          <span>PINGPONG</span>
        </h1>
        <p className="tagline">Every hit is a cutscene.</p>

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
        </div>

        <p className="menu-note">Debug loop online · Toon visuals & impact frames next</p>
      </section>

      {showControls && (
        <div className="modal-backdrop">
          <ControlsHint onClose={closeControls} />
        </div>
      )}
    </main>
  );
}
