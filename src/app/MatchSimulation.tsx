import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { MatchSession } from '../game/matchSession';
import type { GameEvent } from '../game/types';
import { useUiStore } from './store';

function isHudEvent(event: GameEvent): boolean {
  return (
    event.type === 'serve' ||
    event.type === 'hit' ||
    event.type === 'point' ||
    event.type === 'matchEnd'
  );
}

function syncMatchUi(session: MatchSession): void {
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
  });
}

/**
 * Drives the fixed-step simulation from R3F's frame loop and pushes
 * event-driven HUD snapshots into Zustand (never per-frame setState).
 */
export function MatchSimulation({ session }: { session: MatchSession }) {
  const syncedMatchId = useRef<number | null>(null);

  useFrame((_, delta) => {
    const ui = useUiStore.getState();

    if (ui.screen !== 'match') {
      syncedMatchId.current = null;
      return;
    }

    if (syncedMatchId.current !== ui.matchId) {
      syncedMatchId.current = ui.matchId;
      const seed =
        (((Date.now() & 0xffffffff) ^ Math.imul(ui.matchId + 1, 2654435761)) >>> 0) || 1;
      session.reset(seed);
      syncMatchUi(session);
      return;
    }

    if (ui.paused || session.engine.state.phase === 'matchEnd') {
      return;
    }

    const result = session.advance(delta * 1000);
    if (result.events.some(isHudEvent)) {
      syncMatchUi(session);
    }
  });

  return null;
}
