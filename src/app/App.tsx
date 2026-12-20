import { Canvas } from '@react-three/fiber';
import { AiIntensityMeter } from '../ui/AiIntensityMeter';
import { ControlsHint } from '../ui/ControlsHint';
import { MainMenu } from '../ui/MainMenu';
import { ScoreHud } from '../ui/ScoreHud';
import { PlaceholderScene } from './PlaceholderScene';
import { useUiStore } from './store';

export function App() {
  const screen = useUiStore((state) => state.screen);
  const playerScore = useUiStore((state) => state.playerScore);
  const rivalScore = useUiStore((state) => state.rivalScore);
  const rallyCount = useUiStore((state) => state.rallyCount);
  const server = useUiStore((state) => state.server);
  const pointsToWin = useUiStore((state) => state.pointsToWin);
  const aiIntensity = useUiStore((state) => state.aiIntensity);
  const returnToMenu = useUiStore((state) => state.returnToMenu);

  return (
    <div className="app-shell">
      <div className="scene-layer" aria-hidden="true">
        <Canvas
          dpr={[1, 2]}
          camera={{ position: [0, 2.6, 5.4], fov: 42 }}
          gl={{ antialias: true }}
        >
          <PlaceholderScene />
        </Canvas>
      </div>

      <div className="ui-layer">
        {screen === 'menu' ? (
          <MainMenu />
        ) : (
          <main className="match-shell">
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

            <div className="match-shell__placeholder">
              <span>MATCH SHELL</span>
              <p>Simulation, input, and AI arrive in TASK-002 through TASK-004.</p>
            </div>

            <div className="match-shell__footer">
              <ControlsHint compact />
              <button
                className="btn btn--ghost match-shell__back"
                type="button"
                onClick={returnToMenu}
              >
                Back to Menu
              </button>
            </div>
          </main>
        )}
      </div>
    </div>
  );
}
