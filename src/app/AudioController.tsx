import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import bellScoreUrl from '../assets/audio/bell_score.mp3';
import floorBounceUrl from '../assets/audio/floor_bounce.mp3';
import glassSmashUrl from '../assets/audio/glass_smash.mp3';
import matchLoseUrl from '../assets/audio/match_lose.mp3';
import matchWinUrl from '../assets/audio/match_win.mp3';
import netHitUrl from '../assets/audio/net_hit.mp3';
import paddleHitUrl from '../assets/audio/paddle_hit.mp3';
import perfectUrl from '../assets/audio/perfect.mp3';
import perfectCounterUrl from '../assets/audio/perfect_counter.mp3';
import shankUrl from '../assets/audio/shank.mp3';
import smashUrl from '../assets/audio/smash.mp3';
import tableBounceUrl from '../assets/audio/table_bounce.mp3';
import uiBackUrl from '../assets/audio/ui_back.mp3';
import uiClickUrl from '../assets/audio/ui_click.mp3';
import type { AudioFrameState, AudioManager } from '../audio/AudioManager';
import type { MatchViewSession } from '../game/matchView';
import type { RacketState } from '../game/types';
import { getSmashChargeRatio } from '../render/racketPose';
import { useUiStore } from './store';
import type { ImpactDirector } from './timeController';

/**
 * Bundled local recordings (`TASK-020G`), imported at build time and decoded
 * after the first user gesture. Each entry either overrides an `SfxId` recipe
 * or registers a special sample (`smash`, `perfectHit`, `perfectCounter`);
 * the synthesized recipes stay as decode-race fallbacks.
 */
const BUNDLED_SAMPLES: ReadonlyArray<readonly [string, string]> = [
  ['smash', smashUrl],
  ['perfectHit', perfectUrl],
  ['perfectCounter', perfectCounterUrl],
  ['paddlePop', paddleHitUrl],
  ['serve', paddleHitUrl],
  ['tableBounce', tableBounceUrl],
  ['floorBounce', floorBounceUrl],
  ['netHit', netHitUrl],
  ['shank', shankUrl],
  ['uiClick', uiClickUrl],
  ['uiBack', uiBackUrl],
  ['scorePlayer', bellScoreUrl],
  ['scoreRival', bellScoreUrl],
  ['matchWin', matchWinUrl],
  ['matchLose', matchLoseUrl],
  ['shatterBurst', glassSmashUrl],
  ['racketShatter', glassSmashUrl],
];

/**
 * DOM-level audio bridge (`TASK-008`), mounted outside the R3F Canvas so the
 * first pointer/keyboard gesture unlocks audio even on the very first click.
 * - Unlocks the AudioContext on the first pointer/keyboard gesture.
 * - Plays synthesized UI clicks for button activation.
 * - Syncs paused + volume settings from the Zustand store to the manager.
 */
export function AudioDomSync({ audio }: { audio: AudioManager }) {
  useEffect(() => {
    const applyStoreState = () => {
      const state = useUiStore.getState();
      audio.setVolumes(state.masterVolume, state.sfxVolume);
      audio.setPaused(state.paused || state.contextLost);
    };
    applyStoreState();

    return useUiStore.subscribe((state, previous) => {
      if (
        state.masterVolume !== previous.masterVolume ||
        state.sfxVolume !== previous.sfxVolume
      ) {
        audio.setVolumes(state.masterVolume, state.sfxVolume);
      }
      if (
        state.paused !== previous.paused ||
        state.contextLost !== previous.contextLost
      ) {
        // TASK-015: suspend audio alongside the frozen match while the WebGL
        // context is lost; it resumes automatically when rendering returns.
        audio.setPaused(state.paused || state.contextLost);
      }
    });
  }, [audio]);

  useEffect(() => {
    const handleGesture = () => {
      void audio.unlock().then((unlocked) => {
        if (!unlocked) {
          return;
        }
        for (const [id, url] of BUNDLED_SAMPLES) {
          void audio.loadSample(id, url);
        }
      });
    };
    const handleClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      const button = target.closest('button');
      if (button && !button.hasAttribute('disabled')) {
        audio.play('uiClick', { bus: 'ui', volume: 0.5 });
      }
    };

    window.addEventListener('pointerdown', handleGesture, true);
    window.addEventListener('keydown', handleGesture, true);
    window.addEventListener('click', handleClick, true);
    return () => {
      window.removeEventListener('pointerdown', handleGesture, true);
      window.removeEventListener('keydown', handleGesture, true);
      window.removeEventListener('click', handleClick, true);
    };
  }, [audio]);

  return null;
}

/**
 * Per-frame audio sync inside the R3F Canvas: feeds the Impact Director
 * timeline (freeze ducking, burst layer) and the Smash charge riser ratio to
 * the AudioManager. Mounted after MatchSimulation so hit events are handled
 * before the new impact phase is observed.
 */
export function AudioController({
  session,
  impact,
  audio,
  chargeRacket,
}: {
  session: MatchViewSession;
  impact: ImpactDirector;
  audio: AudioManager;
  /** TASK-029: in online play the local human may control the physical rival racket. */
  chargeRacket?: RacketState;
}) {
  // TASK-013: reusable frame state (no per-frame object allocation).
  const frameStateRef = useRef<AudioFrameState>({
    impactActive: false,
    impactPhase: 'idle',
    impactTier: 'NORMAL',
    impactShank: false,
    impactSequence: 0,
    chargeRatio: 0,
  });

  useFrame((_, delta) => {
    const ui = useUiStore.getState();
    const frameState = frameStateRef.current;
    frameState.impactActive = impact.active;
    frameState.impactPhase = impact.phase;
    frameState.impactTier = impact.tier;
    frameState.impactShank = impact.shank;
    frameState.impactSequence = impact.sequence;
    frameState.chargeRatio =
      ui.screen === 'match' && !ui.paused
        ? getSmashChargeRatio(chargeRacket ?? session.player.racket)
        : 0;
    audio.updateFrame(delta, frameState);
  });

  return null;
}
