import type { MatchViewSession } from '../game/matchView';
import { AimReticle } from '../render/AimReticle';
import { Arena } from '../render/Arena';
import { Ball } from '../render/Ball';
import { CometTrail } from '../render/CometTrail';
import { GodRays } from '../render/GodRays';
import { ImpactLayer } from '../render/ImpactLayer';
import { NordicWorld } from '../render/NordicWorld';
import { PlayerRacket } from '../render/PlayerRacket';
import { PreferredAimMarker } from '../render/PreferredAimMarker';
import { RacketHealthBar } from '../render/RacketHealthBar';
import { RacketHpFeedbackLayer } from '../render/RacketHpFeedbackLayer';
import { RivalRacket } from '../render/RivalRacket';
import { WindAmbient } from '../render/WindAmbient';
import type { ImpactDirector } from './timeController';

/**
 * Live match scene composition. All actors read the MatchViewSession directly in
 * useFrame; no per-frame React state. `Arena` (`B-01`) holds the table/net,
 * `NordicWorld` (`B-01`, TASK-021) adds the miniature Nordic diorama plus the
 * sun/moon day-night rig, `GodRays` (`B-01`) adds additive sun shafts,
 * `RacketHealthBar` (`B-17`, TASK-026) adds the two liquid HP vials, and
 * `ImpactLayer` (`B-06`) renders pooled burst FX from the Impact Director.
 */
export function MatchScene({
  session,
  director,
}: {
  session: MatchViewSession;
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
      <RacketHealthBar session={session} />
      <RacketHpFeedbackLayer session={session} />
      <PreferredAimMarker session={session} />
      <AimReticle session={session} />
      <ImpactLayer director={director} />
    </>
  );
}
