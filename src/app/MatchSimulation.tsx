import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { AudioManager } from '../audio/AudioManager';
import type { MatchSession } from '../game/matchSession';
import { IMPACT } from '../game/tuning';
import type { GameEvent } from '../game/types';
import { createMatchStats, recordPlayerHit, type MatchStats } from './matchStats';
import { useUiStore } from './store';
import type { ImpactDirector } from './timeController';

function isHudEvent(event: GameEvent): boolean {
  return (
    event.type === 'serve' ||
    event.type === 'hit' ||
    event.type === 'point' ||
    event.type === 'matchEnd'
  );
}

function syncMatchUi(session: MatchSession, stats: MatchStats): void {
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
    longestRally: state.longestRally,
    winner: state.winner,
    lastPoint,
    perfectCounters: stats.perfectCounters,
    smashes: stats.smashes,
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
      const seed =
        (((Date.now() & 0xffffffff) ^ Math.imul(ui.matchId + 1, 2654435761)) >>> 0) || 1;
      session.reset(seed);
      syncMatchUi(session, statsRef.current);
      return;
    }

    if (ui.paused || session.engine.state.phase === 'matchEnd') {
      return;
    }

    const frameDeltaMs = delta * 1000;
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

    if (hudChanged) {
      syncMatchUi(session, stats);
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
