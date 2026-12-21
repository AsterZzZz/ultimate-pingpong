import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import perfectHitUrl from '../assets/audio/melee_parry_success.mp3';
import type { AudioFrameState, AudioManager } from '../audio/AudioManager';
import type { MatchSession } from '../game/matchSession';
import { getSmashChargeRatio } from '../render/racketPose';
import { useUiStore } from './store';
import type { ImpactDirector } from './timeController';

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
      audio.setPaused(state.paused);
    };
    applyStoreState();

    return useUiStore.subscribe((state, previous) => {
      if (
        state.masterVolume !== previous.masterVolume ||
        state.sfxVolume !== previous.sfxVolume
      ) {
        audio.setVolumes(state.masterVolume, state.sfxVolume);
      }
      if (state.paused !== previous.paused) {
        audio.setPaused(state.paused);
      }
    });
  }, [audio]);

  useEffect(() => {
    const handleGesture = () => {
      void audio.unlock().then(() => audio.loadSample('perfectHit', perfectHitUrl));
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
}: {
  session: MatchSession;
  impact: ImpactDirector;
  audio: AudioManager;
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
        ? getSmashChargeRatio(session.player.racket)
        : 0;
    audio.updateFrame(delta, frameState);
  });

  return null;
}
