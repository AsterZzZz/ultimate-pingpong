import type { MatchSession } from '../game/matchSession';
import { AimReticle } from '../render/AimReticle';
import { Arena } from '../render/Arena';
import { Ball } from '../render/Ball';
import { CometTrail } from '../render/CometTrail';
import { GodRays } from '../render/GodRays';
import { ImpactLayer } from '../render/ImpactLayer';
import { NordicWorld } from '../render/NordicWorld';
import { PlayerRacket } from '../render/PlayerRacket';
import { PreferredAimMarker } from '../render/PreferredAimMarker';
import { RivalRacket } from '../render/RivalRacket';
import { WindAmbient } from '../render/WindAmbient';
import type { ImpactDirector } from './timeController';

/**
 * Live match scene composition. All actors read the MatchSession directly in
 * useFrame; no per-frame React state. `Arena` (`B-01`) holds the table/net,
 * `NordicWorld` (`B-01`, TASK-021) adds the miniature Nordic diorama plus the
 * sun/moon day-night rig, `GodRays` (`B-01`) adds additive sun shafts, and
 * `ImpactLayer` (`B-06`) renders pooled burst FX from the Impact Director.
 */
export function MatchScene({
  session,
  director,
}: {
  session: MatchSession;
  director: ImpactDirector;
}) {
  return (
    <>
      <Arena />
      <NordicWorld />
      <GodRays />
      <WindAmbient />
      <Ball session={session} />
      <CometTrail session={session} />
      <PlayerRacket session={session} />
      <RivalRacket session={session} />
      <PreferredAimMarker session={session} />
      <AimReticle session={session} />
      <ImpactLayer director={director} />
    </>
  );
}
