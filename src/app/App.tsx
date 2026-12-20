import { Canvas } from '@react-three/fiber';
import { useState } from 'react';
import { MatchSession } from '../game/matchSession';
import { MainMenu } from '../ui/MainMenu';
import { MatchOverlay } from '../ui/MatchOverlay';
import { MatchInput } from './MatchInput';
import { MatchScene } from './MatchScene';
import { MatchSimulation } from './MatchSimulation';
import { TimingRing } from './TimingRing';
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
          camera={{ position: [-5.0, 3.25, 1.35], fov: 40 }}
          gl={{ antialias: true }}
          onCreated={({ camera }) => {
            camera.lookAt(0, 0.3, 0);
          }}
        >
          <MatchSimulation session={session} />
          <MatchScene session={session} />
          <TimingRing session={session} />
          <MatchInput session={session} />
        </Canvas>
      </div>

      <div className="ui-layer">
        {screen === 'menu' ? <MainMenu /> : <MatchOverlay />}
      </div>
    </div>
  );
}
