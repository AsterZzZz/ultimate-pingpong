import { Canvas } from '@react-three/fiber';
import { useCallback, useMemo, useState } from 'react';
import { AudioManager } from '../audio/AudioManager';
import { MatchSession } from '../game/matchSession';
import { CameraDirector } from '../render/cameraDirector';
import { CameraRig } from '../render/CameraRig';
import { FreeFlyCamera } from '../render/freeFlyCamera';
import { getQualityPreset } from '../render/performance';
import { DebugFlyOverlay } from '../ui/DebugFlyOverlay';
import { MainMenu } from '../ui/MainMenu';
import { MatchOverlay } from '../ui/MatchOverlay';
import { AdaptiveDpr } from './AdaptiveDpr';
import { AudioController, AudioDomSync } from './AudioController';
import { DebugFlyInput } from './DebugFlyInput';
import { Effects } from './Effects';
import { MatchInput } from './MatchInput';
import { MatchScene } from './MatchScene';
import { MatchSimulation } from './MatchSimulation';
import { TimingFlash } from './TimingFlash';
import { WebGLContextGuard } from './WebGLContextGuard';
import {
  ContextLostOverlay,
  SceneErrorBoundary,
  WebGLFallback,
} from './WebGLSupport';
import { useDevDebugBridge } from './debugBridge';
import { useUiStore } from './store';
import { ImpactDirector } from './timeController';
import { useEffectiveReducedMotion } from './useReducedMotion';
import { probeWebGL2Support } from './webglCapability';

export function App() {
  const [session] = useState(() => new MatchSession());
  const [director] = useState(() => new ImpactDirector());
  const [cameraDirector] = useState(() => new CameraDirector());
  const [flyCamera] = useState(() => new FreeFlyCamera());
  const [audio] = useState(() => new AudioManager());
  // TASK-015: Three.js 0.187 requires WebGL 2. Probe before mounting the
  // Canvas so unsupported browsers get the B-16 fallback instead of a crash.
  const [webglAvailable, setWebglAvailable] = useState(() => probeWebGL2Support());
  const retryWebGL = useCallback(() => {
    setWebglAvailable(probeWebGL2Support());
  }, []);
  const screen = useUiStore((state) => state.screen);
  const debugFly = useUiStore((state) => state.debugFly);
  const quality = useUiStore((state) => state.quality);
  const qualityPreset = getQualityPreset(quality);
  const dprRange = useMemo<[number, number]>(
    () => [qualityPreset.dprMin, qualityPreset.dprMax],
    [qualityPreset],
  );
  const reducedMotion = useEffectiveReducedMotion();
  useDevDebugBridge(session, director, cameraDirector, flyCamera, audio);

  return (
    <div
      className={reducedMotion ? 'app-shell app-shell--reduced-motion' : 'app-shell'}
    >
      {webglAvailable ? (
        <>
          <AudioDomSync audio={audio} />
          <div className="scene-layer" aria-hidden="true">
            <SceneErrorBoundary onRetry={retryWebGL}>
              <Canvas
                dpr={dprRange}
                camera={{ position: [-5.1, 3.25, 0.35], fov: 40 }}
                gl={{ antialias: true }}
                onCreated={({ camera }) => {
                  camera.lookAt(0, 0.3, 0);
                }}
              >
                <WebGLContextGuard />
                <AdaptiveDpr director={director} />
                <MatchSimulation session={session} director={director} audio={audio} />
                <AudioController session={session} impact={director} audio={audio} />
                <CameraRig
                  session={session}
                  impact={director}
                  director={cameraDirector}
                  fly={flyCamera}
                />
                <MatchScene session={session} director={director} />
                <TimingFlash session={session} director={director} />
                <MatchInput session={session} />
                <DebugFlyInput fly={flyCamera} />
                <Effects director={director} />
              </Canvas>
            </SceneErrorBoundary>
          </div>

          <div className="ui-layer">
            {!debugFly && (
              screen === 'menu' ? <MainMenu /> : <MatchOverlay session={session} />
            )}
            {debugFly && <DebugFlyOverlay />}
            <ContextLostOverlay />
          </div>
        </>
      ) : (
        <WebGLFallback onRetry={retryWebGL} />
      )}
    </div>
  );
}
