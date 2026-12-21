import { Canvas } from '@react-three/fiber';
import { useMemo, useState } from 'react';
import { AudioManager } from '../audio/AudioManager';
import { MatchSession } from '../game/matchSession';
import { CameraDirector } from '../render/cameraDirector';
import { CameraRig } from '../render/CameraRig';
import { getQualityPreset } from '../render/performance';
import { MainMenu } from '../ui/MainMenu';
import { MatchOverlay } from '../ui/MatchOverlay';
import { AdaptiveDpr } from './AdaptiveDpr';
import { AudioController, AudioDomSync } from './AudioController';
import { Effects } from './Effects';
import { MatchInput } from './MatchInput';
import { MatchScene } from './MatchScene';
import { MatchSimulation } from './MatchSimulation';
import { TimingFlash } from './TimingFlash';
import { useDevDebugBridge } from './debugBridge';
import { useUiStore } from './store';
import { ImpactDirector } from './timeController';
import { useEffectiveReducedMotion } from './useReducedMotion';

export function App() {
  const [session] = useState(() => new MatchSession());
  const [director] = useState(() => new ImpactDirector());
  const [cameraDirector] = useState(() => new CameraDirector());
  const [audio] = useState(() => new AudioManager());
  const screen = useUiStore((state) => state.screen);
  const quality = useUiStore((state) => state.quality);
  const qualityPreset = getQualityPreset(quality);
  const dprRange = useMemo<[number, number]>(
    () => [qualityPreset.dprMin, qualityPreset.dprMax],
    [qualityPreset],
  );
  const reducedMotion = useEffectiveReducedMotion();
  useDevDebugBridge(session, director, cameraDirector, audio);

  return (
    <div
      className={reducedMotion ? 'app-shell app-shell--reduced-motion' : 'app-shell'}
    >
      <AudioDomSync audio={audio} />
      <div className="scene-layer" aria-hidden="true">
        <Canvas
          dpr={dprRange}
          camera={{ position: [-5.1, 3.25, 0.35], fov: 40 }}
          gl={{ antialias: true }}
          onCreated={({ camera }) => {
            camera.lookAt(0, 0.3, 0);
          }}
        >
          <AdaptiveDpr director={director} />
          <MatchSimulation session={session} director={director} audio={audio} />
          <AudioController session={session} impact={director} audio={audio} />
          <CameraRig session={session} impact={director} director={cameraDirector} />
          <MatchScene session={session} director={director} />
          <TimingFlash session={session} director={director} />
          <MatchInput session={session} />
          <Effects director={director} />
        </Canvas>
      </div>

      <div className="ui-layer">
        {screen === 'menu' ? <MainMenu /> : <MatchOverlay session={session} />}
      </div>
    </div>
  );
}
