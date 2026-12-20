import { Canvas } from '@react-three/fiber';
import { useState } from 'react';
import { MatchSession } from '../game/matchSession';
import { CameraDirector } from '../render/cameraDirector';
import { CameraRig } from '../render/CameraRig';
import { MainMenu } from '../ui/MainMenu';
import { MatchOverlay } from '../ui/MatchOverlay';
import { Effects } from './Effects';
import { MatchInput } from './MatchInput';
import { MatchScene } from './MatchScene';
import { MatchSimulation } from './MatchSimulation';
import { TimingFlash } from './TimingFlash';
import { useDevDebugBridge } from './debugBridge';
import { useUiStore } from './store';
import { ImpactDirector } from './timeController';

export function App() {
  const [session] = useState(() => new MatchSession());
  const [director] = useState(() => new ImpactDirector());
  const [cameraDirector] = useState(() => new CameraDirector());
  const screen = useUiStore((state) => state.screen);
  useDevDebugBridge(session, director, cameraDirector);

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
          <MatchSimulation session={session} director={director} />
          <CameraRig session={session} impact={director} director={cameraDirector} />
          <MatchScene session={session} director={director} />
          <TimingFlash session={session} director={director} />
          <MatchInput session={session} />
          <Effects director={director} />
        </Canvas>
      </div>

      <div className="ui-layer">
        {screen === 'menu' ? <MainMenu /> : <MatchOverlay />}
      </div>
    </div>
  );
}
