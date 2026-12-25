import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { AudioManager } from '../audio/AudioManager';
import type { MatchSession } from '../game/matchSession';
import { AI, IMPACT, SIMULATION } from '../game/tuning';
import type { GameEvent, MatchPhase } from '../game/types';
import {
  planRacketBreakFeedback,
  planRacketHpFeedback,
} from './hpFeedback';
import { createMatchStats, recordPlayerHit, type MatchStats } from './matchStats';
import {
  createOnboardingState,
  recordOnboardingEvent,
  type OnboardingState,
} from './onboarding';
import { useUiStore } from './store';
import type { ImpactDirector } from './timeController';

function isHudEvent(event: GameEvent): boolean {
  return (
    event.type === 'serve' ||
    event.type === 'hit' ||
    event.type === 'point' ||
    event.type === 'matchEnd' ||
    event.type === 'racketHp' ||
    event.type === 'racketBreak'
  );
}

function syncMatchUi(
  session: MatchSession,
  stats: MatchStats,
  onboarding: OnboardingState,
): void {
  const state = session.engine.state;
  const lastPoint = state.lastPoint
    ? { ...state.lastPoint, score: { ...state.lastPoint.score } }
    : null;

  useUiStore.getState().syncMatchSnapshot({
    phase: state.phase,
    playerScore: state.score.player,
    rivalScore: state.score.rival,
    rallyCount: state.rallyCount,
    server: state.server,
    aiIntensity: session.rival.profile.skill,
    pointsToWin: state.pointsToWin,
    longestRally: state.longestRally,
    winner: state.winner,
    lastPoint,
    perfectCounters: stats.perfectCounters,
    smashes: stats.smashes,
    onboarding,
    playerHp: state.racketHp.player,
    rivalHp: state.racketHp.rival,
  });
}

/**
 * Drives the fixed-step simulation from R3F's frame loop, gated by the
 * Impact Director's real-ms timeline, and pushes event-driven HUD snapshots
 * into Zustand (never per-frame setState).
 *
 * During freeze/burst the simulation delta is zero (input stays buffered via
 * tick-stamped commands); PERFECT_COUNTER runs its slomo beat at 0.25x.
 */
export function MatchSimulation({
  session,
  director,
  audio,
}: {
  session: MatchSession;
  director: ImpactDirector;
  audio: AudioManager;
}) {
  const syncedMatchId = useRef<number | null>(null);
  const statsRef = useRef<MatchStats>(createMatchStats());
  const onboardingRef = useRef<OnboardingState>(createOnboardingState());
  const lastPhaseRef = useRef<MatchPhase | null>(null);

  useFrame((_, delta) => {
    const ui = useUiStore.getState();

    if (ui.screen !== 'match') {
      if (syncedMatchId.current !== null) {
        syncedMatchId.current = null;
        director.reset();
      }
      return;
    }

    if (syncedMatchId.current !== ui.matchId) {
      syncedMatchId.current = ui.matchId;
      director.reset();
      statsRef.current = createMatchStats();
      onboardingRef.current = createOnboardingState();
      lastPhaseRef.current = null;
      const seed =
        (((Date.now() & 0xffffffff) ^ Math.imul(ui.matchId + 1, 2654435761)) >>> 0) || 1;
      // TASK-014 variants: apply the selected match length and starting AI
      // intensity to the round that is about to begin (fresh series or next
      // round of a best-of-3).
      session.setPointsToWin(ui.pointsToWin);
      session.setInitialDifficulty(AI.startingLevels[ui.startingAi]);
      session.reset(seed);
      syncMatchUi(session, statsRef.current, onboardingRef.current);
      lastPhaseRef.current = session.engine.state.phase;
      return;
    }

    if (ui.paused || ui.contextLost || session.engine.state.phase === 'matchEnd') {
      return;
    }

    // TASK-015: clamp presentation time like the fixed-step accumulator so a
    // long hitch or tab switch cannot advance the impact timeline unfairly.
    const rawFrameDeltaMs = delta * 1000;
    const frameDeltaMs = Number.isFinite(rawFrameDeltaMs)
      ? Math.min(Math.max(rawFrameDeltaMs, 0), SIMULATION.maxFrameDeltaMs)
      : 0;
    const impactUpdate = director.update(frameDeltaMs);
    if (impactUpdate.finished) {
      useUiStore.getState().endImpact();
      if (useUiStore.getState().paused) {
        return;
      }
    }

    const simulationDeltaMs = director.getSimulationDelta(frameDeltaMs);
    if (simulationDeltaMs <= 0) {
      return;
    }

    const result = session.advance(simulationDeltaMs);
    const stats = statsRef.current;
    let hudChanged = false;
    let matchEndEvent: Extract<GameEvent, { type: 'matchEnd' }> | null = null;

    for (const event of result.events) {
      audio.handleGameEvent(event);
      onboardingRef.current = recordOnboardingEvent(onboardingRef.current, event);
      if (event.type === 'racketHp') {
        const before = useUiStore.getState();
        const previousHp = event.side === 'player' ? before.playerHp : before.rivalHp;
        const plan = planRacketHpFeedback(event, previousHp);
        const store = useUiStore.getState();
        store.recordRacketHpEvent(event);
        if (plan.cue) {
          store.showHpCue(plan.cue.text, plan.cue.tone, plan.cue.side);
        }
        if (plan.announcement) {
          store.announceHp(plan.announcement.text, plan.announcement.urgent);
        }
      } else if (event.type === 'racketBreak') {
        const plan = planRacketBreakFeedback(event);
        const store = useUiStore.getState();
        store.recordRacketHpEvent(event);
        store.showImpactCallout(
          plan.callout.text,
          'RIVAL_SMASH',
          plan.callout.side,
          plan.callout.tone,
        );
        store.announceHp(plan.announcement.text, plan.announcement.urgent);
      }
      if (event.type === 'hit') {
        recordPlayerHit(stats, event.hit);
        if (director.trigger(event.hit)) {
          const store = useUiStore.getState();
          store.startImpact(event.hit.tier);
          const callout = IMPACT.tiers[event.hit.tier].callout;
          if (callout) {
            store.showImpactCallout(callout, event.hit.tier, event.hit.side);
          }
        }
      }
      if (event.type === 'matchEnd') {
        matchEndEvent = event;
      }
      if (isHudEvent(event)) {
        hudChanged = true;
      }
    }

    // The point -> ready transition emits no engine event; sync on the phase
    // change so the HUD's READY/serve cue appears before every serve.
    const phase = session.engine.state.phase;
    if (phase !== lastPhaseRef.current) {
      lastPhaseRef.current = phase;
      hudChanged = true;
    }

    if (hudChanged) {
      syncMatchUi(session, stats, onboardingRef.current);
    }

    if (matchEndEvent) {
      useUiStore.getState().recordMatchResult({
        winner: matchEndEvent.winner,
        playerScore: matchEndEvent.score.player,
        rivalScore: matchEndEvent.score.rival,
        longestRally: session.engine.state.longestRally,
        finalAiIntensity: session.rival.profile.skill,
        perfectCounters: stats.perfectCounters,
        smashes: stats.smashes,
      });
    }
  });

  return null;
}
