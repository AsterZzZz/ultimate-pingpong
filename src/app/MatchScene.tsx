import type { MatchSession } from '../game/matchSession';
import { AimReticle } from '../render/AimReticle';
import { Arena } from '../render/Arena';
import { Ball } from '../render/Ball';
import { PlayerRacket } from '../render/PlayerRacket';
import { RivalRacket } from '../render/RivalRacket';

/**
 * Live match scene composition. All actors read the MatchSession directly in
 * useFrame; no per-frame React state.
 */
export function MatchScene({ session }: { session: MatchSession }) {
  return (
    <>
      <Arena />
      <Ball session={session} />
      <PlayerRacket session={session} />
      <RivalRacket session={session} />
      <AimReticle session={session} />
    </>
  );
}
