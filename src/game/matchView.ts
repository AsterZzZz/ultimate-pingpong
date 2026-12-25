import type {
  BallState,
  MatchPhase,
  PointResult,
  RacketState,
  Side,
  Vec2,
} from './types';

/**
 * Structural view of a match for presentation components (`TASK-029`).
 *
 * Both the local `MatchSession` (engine + controllers) and the online
 * `OnlineMatchSession` (snapshot interpolation + local prediction) satisfy
 * this interface, so the existing scene, camera, timing, HP bars, and audio
 * wiring can render single-player and online matches without branching.
 */
export interface MatchViewState {
  phase: MatchPhase;
  tick: number;
  ball: BallState;
  score: Record<Side, number>;
  server: Side;
  initialServer: Side;
  pointsToWin: number;
  rallyCount: number;
  longestRally: number;
  phaseTimerTicks: number;
  winner: Side | null;
  lastPoint: PointResult | null;
  racketHp: Record<Side, number>;
}

export interface MatchViewSession {
  engine: { readonly state: MatchViewState };
  player: {
    readonly racket: RacketState;
    readonly aim: Vec2;
    readonly preferredMarker: Vec2;
    readonly idealSwingTick: number | null;
    readonly timingCueVisible: boolean;
  };
  rival: {
    readonly racket: RacketState;
    readonly smashTelegraph: boolean;
    readonly smashTelegraphProgress: number;
  };
}
