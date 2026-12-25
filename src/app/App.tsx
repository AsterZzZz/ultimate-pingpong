import { Canvas } from '@react-three/fiber';
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { AudioManager } from '../audio/AudioManager';
import { MatchSession } from '../game/matchSession';
import { OnlineMatchSession } from '../net/onlineMatchSession';
import { buildOnlineOverlayInfo } from '../net/onlineUi';
import { RoomClient } from '../net/roomClient';
import { CameraDirector } from '../render/cameraDirector';
import { CameraRig } from '../render/CameraRig';
import { FreeFlyCamera } from '../render/freeFlyCamera';
import { getQualityPreset } from '../render/performance';
import { DebugFlyOverlay } from '../ui/DebugFlyOverlay';
import { MainMenu } from '../ui/MainMenu';
import { MatchOverlay } from '../ui/MatchOverlay';
import { OnlineLobby } from '../ui/OnlineLobby';
import { AdaptiveDpr } from './AdaptiveDpr';
import { AudioController, AudioDomSync } from './AudioController';
import { DebugFlyInput } from './DebugFlyInput';
import { Effects } from './Effects';
import { MatchInput } from './MatchInput';
import { MatchScene } from './MatchScene';
import { MatchSimulation } from './MatchSimulation';
import { OnlineMatchController } from './OnlineMatchController';
import { OnlineMatchInput } from './OnlineMatchInput';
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
  const [roomClient] = useState(() => new RoomClient());
  const [onlineSession] = useState(
    () =>
      new OnlineMatchSession({
        send: (message) => {
          roomClient.send(message);
        },
      }),
  );
  const roomPublic = useSyncExternalStore(
    roomClient.subscribe,
    roomClient.getPublicState,
    roomClient.getPublicState,
  );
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
  const matchMode = useUiStore((state) => state.matchMode);
  const debugFly = useUiStore((state) => state.debugFly);
  const quality = useUiStore((state) => state.quality);
  const qualityPreset = getQualityPreset(quality);
  const dprRange = useMemo<[number, number]>(
    () => [qualityPreset.dprMin, qualityPreset.dprMax],
    [qualityPreset],
  );
  const reducedMotion = useEffectiveReducedMotion();
  useDevDebugBridge(session, director, cameraDirector, flyCamera, audio);

  const handleOnlinePauseToggle = useCallback(
    (desiredPaused?: boolean) => {
      if (roomClient.status === 'connected') {
        if (typeof desiredPaused === 'boolean') {
          roomClient.requestPause(desiredPaused);
        } else {
          roomClient.requestPauseToggle();
        }
      }
    },
    [roomClient],
  );
  const handleOnlineRematch = useCallback(() => {
    roomClient.requestRematch();
  }, [roomClient]);
  const handleOnlineLeave = useCallback(() => {
    roomClient.leaveRoom();
    useUiStore.getState().returnToMenu();
  }, [roomClient]);
  const handleOnlineLobbyBack = useCallback(() => {
    useUiStore.getState().returnToMenu();
  }, []);

  const onlineOverlay = useMemo(
    () =>
      buildOnlineOverlayInfo(roomPublic, {
        onPauseToggle: handleOnlinePauseToggle,
        onRematch: handleOnlineRematch,
        onLeave: handleOnlineLeave,
      }),
    [roomPublic, handleOnlinePauseToggle, handleOnlineRematch, handleOnlineLeave],
  );

  const isOnline = matchMode === 'online';
  const activeSession = isOnline ? onlineSession : session;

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
                {!isOnline && (
                  <MatchSimulation session={session} director={director} audio={audio} />
                )}
                <OnlineMatchController
                  client={roomClient}
                  session={onlineSession}
                  director={director}
                  audio={audio}
                />
                <AudioController
                  session={activeSession}
                  impact={director}
                  audio={audio}
                  chargeRacket={isOnline ? onlineSession.ownRacket : undefined}
                />
                <CameraRig
                  session={activeSession}
                  impact={director}
                  director={cameraDirector}
                  fly={flyCamera}
                />
                <MatchScene session={activeSession} director={director} />
                <TimingFlash session={activeSession} director={director} />
                {isOnline ? (
                  <OnlineMatchInput client={roomClient} session={onlineSession} />
                ) : (
                  <MatchInput session={session} />
                )}
                <DebugFlyInput fly={flyCamera} />
                <Effects director={director} />
              </Canvas>
            </SceneErrorBoundary>
          </div>

          <div className="ui-layer">
            {!debugFly && (
              screen === 'menu' ? (
                <MainMenu />
              ) : screen === 'online' ? (
                <OnlineLobby client={roomClient} onBack={handleOnlineLobbyBack} />
              ) : (
                <MatchOverlay
                  session={activeSession}
                  online={isOnline ? onlineOverlay ?? undefined : undefined}
                />
              )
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
