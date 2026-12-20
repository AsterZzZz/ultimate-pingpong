import { Canvas } from '@react-three/fiber';
import { useState } from 'react';
import { MatchSession } from '../game/matchSession';
import { MainMenu } from '../ui/MainMenu';
import { MatchOverlay } from '../ui/MatchOverlay';
import { Effects } from './Effects';
import { MatchInput } from './MatchInput';
import { MatchScene } from './MatchScene';
import { MatchSimulation } from './MatchSimulation';
import { TimingFlash } from './TimingFlash';
import { useDevDebugBridge } from './debugBridge';
import { useUiStore } from './store';

export function App() {
  const [session] = useState(() => new MatchSession());
  const screen = useUiStore((state) => state.screen);
  useDevDebugBridge(session);

  return (
    <div className="app-shell">
      <div className="scene-layer" aria-hidden="true">
        <Canvas
          dpr={[1, 2]}
          camera={{ position: [-5.1, 3.25, 0.35], fov: 40 }}
          gl={{ antialias: true }}
          onCreated={({ camera }) => {
            camera.lookAt(0, 0.3, 0);
          }}
        >
          <MatchSimulation session={session} />
          <MatchScene session={session} />
          <TimingFlash session={session} />
          <MatchInput session={session} />
          <Effects />
        </Canvas>
      </div>

      <div className="ui-layer">
        {screen === 'menu' ? <MainMenu /> : <MatchOverlay />}
      </div>
    </div>
  );
}
