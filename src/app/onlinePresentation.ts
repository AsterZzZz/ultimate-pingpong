import { resolveImpactTier } from '../game/rules';
import type { GameEvent, HitEvent, Side } from '../game/types';

export function mapSideToLocal(side: Side, ownSide: Side): Side {
  return side === ownSide ? 'player' : 'rival';
}

/**
 * Re-labels a server hit into the local player's perspective and resolves its
 * presentation tier from that side (so the rival-side human still gets
 * Perfect Return / Perfect Counter / Smash cinematics, and the opponent's
 * Smash uses the rival-smash telegraph tier).
 */
export function mapHitForPresentation(hit: HitEvent, ownSide: Side): HitEvent {
  const side = mapSideToLocal(hit.side, ownSide);
  return {
    ...hit,
    side,
    tier: resolveImpactTier(side, hit.shot, hit.grade, hit.incomingSmash),
  };
}

/** Maps side-bearing audio events into local perspective for win/lose/serve SFX. */
export function mapEventForAudio(event: GameEvent, ownSide: Side): GameEvent {
  switch (event.type) {
    case 'serve':
      return { ...event, server: mapSideToLocal(event.server, ownSide) };
    case 'point':
      return { ...event, winner: mapSideToLocal(event.winner, ownSide) };
    case 'matchEnd':
      return { ...event, winner: mapSideToLocal(event.winner, ownSide) };
    default:
      return event;
  }
}
