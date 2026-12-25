import { solveBallisticVelocity } from './ballistics';
import {
  findNetHitInto,
  findPlaneCrossingInto,
  findTableBounceInto,
  integrateBall,
  resolveTableBounce,
  stopBallAtPoint,
} from './physics';
import type { CollisionPoint } from './physics';
import { createRngState, nextRandom } from './rng';
import {
  applyRacketHpChange,
  createRacketHpState,
  getGradeHpDelta,
  isMissedReturnReason,
  isSmashContact,
  RACKET_HP_SIDES,
} from './racketHp';
import {
  getMatchWinner,
  getReceiver,
  getTableSide,
  judgeTableBounce,
  judgeTerminalFault,
  otherSide,
  resolveImpactTier,
  serverForPoint,
} from './rules';
import { solveMishit, solveShot } from './shot';
import { PHYSICS, RACKET_HP, RULES, SIMULATION, TABLE } from './tuning';
import type {
  BallState,
  GameEvent,
  HitEvent,
  HitInput,
  MatchState,
  PointReason,
  PointResult,
  RacketHpCause,
  RacketHpState,
  Side,
  Vec3,
} from './types';

export const DEFAULT_SEED = 1;

export interface MatchEngineOptions {
  seed?: number;
  pointsToWin?: number;
  initialServer?: Side;
  readyTicks?: number;
  pointPauseTicks?: number;
}

interface ResolvedOptions {
  seed: number;
  pointsToWin: number;
  initialServer: Side;
  readyTicks: number;
  pointPauseTicks: number;
}

function createRestingBall(server: Side): BallState {
  return {
    pos: {
      x: 0,
      y: PHYSICS.serve.originY,
      z: server === 'player' ? PHYSICS.serve.originZ : -PHYSICS.serve.originZ,
    },
    vel: { x: 0, y: 0, z: 0 },
    spin: { x: 0, y: 0, z: 0 },
    live: false,
    lastHitter: null,
    bouncesSinceHit: 0,
    lastBounceSide: null,
    isSmash: false,
    strikeZonePassed: false,
    power: 0,
    aimPrecision: 0,
  };
}

function normalizeAimPrecision(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) {
    return 0;
  }
  return Math.min(Math.max(value, 0), 1);
}

/**
 * Deterministic ping pong match simulation.
 *
 * Pure TypeScript: no React, Three.js, DOM, timers, or wall-clock access.
 * One call to `step()` advances exactly one 120 Hz simulation tick.
 * Events are queued and drained with `drainEvents()`.
 */
export class MatchEngine {
  private readonly options: ResolvedOptions;
  private matchState: MatchState;
  private pendingEvents: GameEvent[] = [];
  // TASK-013: reusable hot-loop scratch (no per-tick allocations in stepRally).
  private readonly prevPos: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly netCollision: CollisionPoint = {
    point: { x: 0, y: 0, z: 0 },
    fraction: 0,
  };
  private readonly tableCollision: CollisionPoint = {
    point: { x: 0, y: 0, z: 0 },
    fraction: 0,
  };
  private readonly planeCollision: CollisionPoint = {
    point: { x: 0, y: 0, z: 0 },
    fraction: 0,
  };

  constructor(options: MatchEngineOptions = {}) {
    this.options = {
      seed: createRngState(options.seed ?? DEFAULT_SEED),
      pointsToWin: options.pointsToWin ?? RULES.pointsToWin,
      initialServer: options.initialServer ?? 'player',
      readyTicks: options.readyTicks ?? RULES.readyTicks,
      pointPauseTicks: options.pointPauseTicks ?? RULES.pointPauseTicks,
    };
    this.matchState = this.createInitialState(this.options.seed);
  }

  get state(): Readonly<MatchState> {
    return this.matchState;
  }

  drainEvents(): GameEvent[] {
    if (this.pendingEvents.length === 0) {
      return [];
    }
    const events = this.pendingEvents;
    this.pendingEvents = [];
    return events;
  }

  /**
   * Moves queued events into `target` and clears the queue without allocating
   * (used by `MatchSession.advance` for the zero-GC hot loop).
   */
  drainEventsInto(target: GameEvent[]): void {
    if (this.pendingEvents.length === 0) {
      return;
    }
    for (let index = 0; index < this.pendingEvents.length; index += 1) {
      target.push(this.pendingEvents[index]);
    }
    this.pendingEvents.length = 0;
  }

  reset(seed: number = this.matchState.seed): void {
    const previousHp: RacketHpState = {
      player: this.matchState.racketHp.player,
      rival: this.matchState.racketHp.rival,
    };
    this.matchState = this.createInitialState(createRngState(seed));
    this.pendingEvents = [];
    this.emitRoundReset(previousHp);
  }

  /**
   * Queues the two `round_reset` HP events for a fresh engine created by
   * `MatchSession.reset` (keeps the session's reset event stream complete).
   */
  queueRoundResetEvents(previousHp?: Readonly<RacketHpState>): void {
    this.emitRoundReset(previousHp);
  }

  step(dtSeconds: number = SIMULATION.fixedDt): void {
    this.matchState.tick += 1;

    switch (this.matchState.phase) {
      case 'ready':
        this.stepReady();
        break;
      case 'rally':
        this.stepRally(dtSeconds);
        break;
      case 'point':
        this.stepPoint();
        break;
      case 'matchEnd':
        break;
    }
  }

  /**
   * Applies a return/smash for the receiving side.
   * Returns null when the hit is illegal (wrong phase, wrong side, no valid bounce,
   * or a MISS grade). Handles timing-grade shot resolution, seeded EARLY/LATE error,
   * arcade arcs, and impact-tier mapping.
   */
  applyHit(input: HitInput): HitEvent | null {
    const ball = this.matchState.ball;
    const lastHitter = ball.lastHitter;

    if (this.matchState.phase !== 'rally' || !ball.live || !lastHitter) {
      return null;
    }
    if (input.side === lastHitter) {
      return null;
    }
    if (ball.bouncesSinceHit !== 1 || ball.lastBounceSide !== input.side) {
      return null;
    }

    const grade = input.grade ?? 'GOOD';
    if (grade === 'MISS') {
      return null;
    }

    const incomingSmash = ball.isSmash;
    let shot = input.shot;
    let tier = input.tier;

    // A Smash released outside GOOD/PERFECT becomes a weak return.
    if (shot === 'SMASH' && (grade === 'EARLY' || grade === 'LATE')) {
      shot = 'RETURN';
      if (tier === 'SMASH' || tier === 'RIVAL_SMASH' || tier === 'PERFECT_COUNTER') {
        tier = 'NORMAL';
      }
    }

    const resolvedTier = tier ?? resolveImpactTier(input.side, shot, grade, incomingSmash);
    const power = input.power ?? (shot === 'SMASH' ? 1 : 0.45);
    const needsTimingError = grade === 'EARLY' || grade === 'LATE';
    const errorX = needsTimingError ? this.randomValue() * 2 - 1 : 0;
    const errorZ = needsTimingError ? this.randomValue() * 2 - 1 : 0;
    const solution = solveShot({
      from: ball.pos,
      side: input.side,
      aimTarget: input.aimTarget,
      shot,
      grade,
      tier: resolvedTier,
      power,
      errorX,
      errorZ,
    });

    const aimPrecision = normalizeAimPrecision(input.aimPrecision);
    const hit: HitEvent = {
      tick: this.matchState.tick,
      side: input.side,
      shot,
      grade,
      tier: resolvedTier,
      power: solution.power,
      contact: { ...ball.pos },
      aimTarget: { ...solution.target },
      incomingSmash,
      aimPrecision,
    };

    ball.vel.x = solution.velocity.x;
    ball.vel.y = solution.velocity.y;
    ball.vel.z = solution.velocity.z;
    ball.spin.x = solution.spin.x;
    ball.spin.y = solution.spin.y;
    ball.spin.z = solution.spin.z;
    ball.lastHitter = input.side;
    ball.bouncesSinceHit = 0;
    ball.lastBounceSide = null;
    ball.isSmash = solution.isSmash;
    ball.strikeZonePassed = false;
    ball.power = solution.power;
    ball.aimPrecision = aimPrecision;

    this.matchState.rallyCount += 1;
    this.emit({ type: 'hit', hit });

    // TASK-025: every graded contact changes the hitter's racket HP; a valid
    // Smash pays an extra cost. Reaching 0 immediately breaks the racket and
    // awards the point to the opponent.
    const gradeChange = getGradeHpDelta(grade);
    let broke = this.applyHpDelta(input.side, gradeChange.cause, gradeChange.delta);
    if (!broke && isSmashContact(shot, resolvedTier)) {
      broke = this.applyHpDelta(input.side, 'smash_cost', -RACKET_HP.smashCost);
    }
    if (broke) {
      this.resolvePoint(otherSide(input.side), 'racket_break');
    }
    return hit;
  }

  /**
   * Mistimed racket contact (no valid swing timing, but the racket hitbox met
   * the ball). The ball is still struck, weakly, into the net or the hitter's
   * own half. Emits a `hit` event with grade `MISS` and `NORMAL` tier.
   */
  applyMishit(side: Side): HitEvent | null {
    const ball = this.matchState.ball;
    const lastHitter = ball.lastHitter;

    if (this.matchState.phase !== 'rally' || !ball.live || !lastHitter) {
      return null;
    }
    if (side === lastHitter) {
      return null;
    }
    if (ball.bouncesSinceHit !== 1 || ball.lastBounceSide !== side) {
      return null;
    }

    const incomingSmash = ball.isSmash;
    const solution = solveMishit({
      from: ball.pos,
      side,
      kindRoll: this.randomValue(),
      lateralRoll: this.randomValue(),
      depthRoll: this.randomValue(),
    });

    const hit: HitEvent = {
      tick: this.matchState.tick,
      side,
      shot: 'RETURN',
      grade: 'MISS',
      tier: 'NORMAL',
      power: 0.1,
      contact: { ...ball.pos },
      aimTarget: { ...solution.target },
      incomingSmash,
      aimPrecision: 0,
    };

    ball.vel.x = solution.velocity.x;
    ball.vel.y = solution.velocity.y;
    ball.vel.z = solution.velocity.z;
    ball.spin.x = solution.spin.x;
    ball.spin.y = solution.spin.y;
    ball.spin.z = solution.spin.z;
    ball.lastHitter = side;
    ball.bouncesSinceHit = 0;
    ball.lastBounceSide = null;
    ball.isSmash = false;
    ball.strikeZonePassed = false;
    ball.power = 0.1;
    ball.aimPrecision = 0;

    this.matchState.rallyCount += 1;
    this.emit({ type: 'hit', hit });

    // TASK-025: a shank drains HP like any failed hit; a break ends the rally.
    const shankChange = getGradeHpDelta('MISS');
    if (this.applyHpDelta(side, shankChange.cause, shankChange.delta)) {
      this.resolvePoint(otherSide(side), 'racket_break');
    }
    return hit;
  }

  private createInitialState(seed: number): MatchState {
    const initialServer = this.options.initialServer;

    return {
      phase: 'ready',
      tick: 0,
      seed,
      rngState: seed,
      score: { player: 0, rival: 0 },
      server: initialServer,
      initialServer,
      pointsToWin: this.options.pointsToWin,
      rallyCount: 0,
      longestRally: 0,
      phaseTimerTicks: this.options.readyTicks,
      winner: null,
      lastPoint: null,
      ball: createRestingBall(initialServer),
      racketHp: createRacketHpState(),
    };
  }

  private stepReady(): void {
    if (this.matchState.phaseTimerTicks > 0) {
      this.matchState.phaseTimerTicks -= 1;
    }
    if (this.matchState.phaseTimerTicks <= 0) {
      this.launchServe();
    }
  }

  private stepPoint(): void {
    if (this.matchState.phaseTimerTicks > 0) {
      this.matchState.phaseTimerTicks -= 1;
    }
    if (this.matchState.phaseTimerTicks > 0) {
      return;
    }

    if (this.matchState.winner) {
      this.matchState.phase = 'matchEnd';
      this.emit({
        type: 'matchEnd',
        winner: this.matchState.winner,
        score: { ...this.matchState.score },
        tick: this.matchState.tick,
      });
      return;
    }

    this.beginNextPoint();
  }

  private beginNextPoint(): void {
    // TASK-025: only a shattered racket is replaced; HP otherwise carries over.
    for (const side of RACKET_HP_SIDES) {
      const current = this.matchState.racketHp[side];
      if (current <= 0) {
        const hp = RACKET_HP.maxHp;
        this.matchState.racketHp[side] = hp;
        this.emit({
          type: 'racketHp',
          side,
          hp,
          delta: hp - current,
          cause: 'break_reset',
          tick: this.matchState.tick,
        });
      }
    }

    const totalPoints = this.matchState.score.player + this.matchState.score.rival;
    this.matchState.server = serverForPoint(totalPoints, this.matchState.initialServer);
    this.matchState.rallyCount = 0;
    this.matchState.ball = createRestingBall(this.matchState.server);
    this.matchState.phase = 'ready';
    this.matchState.phaseTimerTicks = this.options.readyTicks;
  }

  private launchServe(): void {
    const server = this.matchState.server;
    const originX = (this.randomValue() - 0.5) * PHYSICS.serve.originSpreadX;
    const targetX = (this.randomValue() - 0.5) * 2 * PHYSICS.serve.targetSpreadX;
    const direction = server === 'player' ? -1 : 1;

    const origin: Vec3 = {
      x: originX,
      y: PHYSICS.serve.originY,
      z: server === 'player' ? PHYSICS.serve.originZ : -PHYSICS.serve.originZ,
    };
    const target: Vec3 = {
      x: targetX,
      y: TABLE.topY + TABLE.ballRadius,
      z: direction * PHYSICS.serve.targetDepth,
    };
    const velocity = solveBallisticVelocity(
      origin,
      target,
      PHYSICS.serve.flightTime,
      PHYSICS.gravity,
    );

    this.matchState.ball = {
      pos: origin,
      vel: velocity,
      spin: { x: 0, y: 0, z: 0 },
      live: true,
      lastHitter: server,
      bouncesSinceHit: 0,
      lastBounceSide: null,
      isSmash: false,
      strikeZonePassed: false,
      power: 0,
      aimPrecision: 0,
    };
    this.matchState.phase = 'rally';
    this.matchState.rallyCount = 1;
    this.emit({ type: 'serve', server, tick: this.matchState.tick });
  }

  private stepRally(dtSeconds: number): void {
    const ball = this.matchState.ball;
    if (!ball.live) {
      return;
    }

    const prev = this.prevPos;
    prev.x = ball.pos.x;
    prev.y = ball.pos.y;
    prev.z = ball.pos.z;
    integrateBall(ball, dtSeconds);
    const next: Vec3 = ball.pos;

    const netHit = findNetHitInto(prev, next, this.netCollision)
      ? this.netCollision
      : null;
    const tableHit = findTableBounceInto(prev, next, this.tableCollision)
      ? this.tableCollision
      : null;

    if (netHit && (!tableHit || netHit.fraction <= tableHit.fraction)) {
      this.handleNetHit(netHit.point);
      return;
    }

    if (tableHit) {
      this.handleTableBounce(tableHit.point);
      return;
    }

    const floorContactY = TABLE.floorY + TABLE.ballRadius;
    if (ball.pos.y <= floorContactY) {
      ball.pos.y = floorContactY;
      this.handleFloorHit();
      return;
    }

    this.emitStrikeZoneCrossing(prev, next);
    if (this.matchState.phase !== 'rally') {
      return;
    }

    this.emitMissLineCrossing(prev, next);
    if (this.matchState.phase !== 'rally') {
      return;
    }

    this.checkWorldBounds();
  }

  private handleTableBounce(point: Vec3): void {
    const ball = this.matchState.ball;
    const bounceSide = getTableSide(point.z);

    ball.bouncesSinceHit += 1;
    ball.lastBounceSide = bounceSide;
    resolveTableBounce(ball, point);

    this.emit({
      type: 'bounce',
      surface: 'table',
      side: bounceSide,
      pos: { ...point },
      tick: this.matchState.tick,
    });

    if (!ball.lastHitter) {
      return;
    }
    const outcome = judgeTableBounce(ball.lastHitter, bounceSide, ball.bouncesSinceHit);
    if (outcome) {
      this.resolvePoint(outcome.winner, outcome.reason);
    }
  }

  private handleNetHit(point: Vec3): void {
    const ball = this.matchState.ball;
    stopBallAtPoint(ball, point);

    this.emit({
      type: 'bounce',
      surface: 'net',
      side: null,
      pos: { ...point },
      tick: this.matchState.tick,
    });

    if (!ball.lastHitter) {
      return;
    }
    const outcome = judgeTerminalFault('net', ball.lastHitter, false);
    this.resolvePoint(outcome.winner, outcome.reason);
  }

  private handleFloorHit(): void {
    const ball = this.matchState.ball;
    const pos: Vec3 = { ...ball.pos };
    const validBounce = this.hasValidBounceForReceiver();
    stopBallAtPoint(ball, pos);

    this.emit({
      type: 'bounce',
      surface: 'floor',
      side: null,
      pos,
      tick: this.matchState.tick,
    });

    if (!ball.lastHitter) {
      return;
    }
    const outcome = judgeTerminalFault('floor', ball.lastHitter, validBounce);
    this.resolvePoint(outcome.winner, outcome.reason);
  }

  private emitStrikeZoneCrossing(prev: Vec3, next: Vec3): void {
    const ball = this.matchState.ball;
    if (!ball.lastHitter || ball.strikeZonePassed) {
      return;
    }

    const receiver = getReceiver(ball.lastHitter);
    if (!this.hasValidBounceForReceiver()) {
      return;
    }

    const planeZ = receiver === 'player' ? TABLE.strikeZoneZ : -TABLE.strikeZoneZ;
    const direction = receiver === 'player' ? 1 : -1;
    const crossing = this.planeCollision;
    if (!findPlaneCrossingInto(prev, next, planeZ, direction, crossing)) {
      return;
    }
    if (crossing.point.y < TABLE.strikeZoneMinY || crossing.point.y > TABLE.strikeZoneMaxY) {
      return;
    }

    ball.strikeZonePassed = true;
    this.emit({
      type: 'strikeZone',
      side: receiver,
      tick: this.matchState.tick,
      intercept: { ...crossing.point },
    });
  }

  private emitMissLineCrossing(prev: Vec3, next: Vec3): void {
    const ball = this.matchState.ball;
    if (!ball.lastHitter) {
      return;
    }

    const receiver = getReceiver(ball.lastHitter);
    const planeZ = receiver === 'player' ? TABLE.missLineZ : -TABLE.missLineZ;
    const direction = receiver === 'player' ? 1 : -1;
    const crossing = this.planeCollision;
    if (!findPlaneCrossingInto(prev, next, planeZ, direction, crossing)) {
      return;
    }

    const validBounce = this.hasValidBounceForReceiver();
    const outcome = judgeTerminalFault(
      validBounce ? 'whiff' : 'out',
      ball.lastHitter,
      validBounce,
    );
    this.resolvePoint(outcome.winner, outcome.reason);
  }

  private checkWorldBounds(): void {
    const ball = this.matchState.ball;
    const outside =
      Math.abs(ball.pos.x) > TABLE.worldBoundsX ||
      ball.pos.y > TABLE.worldBoundsY ||
      Math.abs(ball.pos.z) > TABLE.worldBoundsZ;

    if (!outside || !ball.lastHitter) {
      return;
    }

    const validBounce = this.hasValidBounceForReceiver();
    const outcome = judgeTerminalFault(
      validBounce ? 'whiff' : 'out',
      ball.lastHitter,
      validBounce,
    );
    this.resolvePoint(outcome.winner, outcome.reason);
  }

  private hasValidBounceForReceiver(): boolean {
    const ball = this.matchState.ball;
    if (!ball.lastHitter) {
      return false;
    }
    return (
      ball.bouncesSinceHit === 1 &&
      ball.lastBounceSide === otherSide(ball.lastHitter)
    );
  }

  private resolvePoint(winner: Side, reason: PointReason): void {
    if (this.matchState.phase !== 'rally') {
      return;
    }

    const loser = otherSide(winner);
    let resolvedReason = reason;

    // TASK-025: failing to return a valid ball drains the receiver's racket;
    // a point already lost by the hitter's own fault takes no extra penalty.
    if (isMissedReturnReason(reason)) {
      if (
        this.applyHpDelta(
          loser,
          'missed_return',
          -RACKET_HP.missedReturnCost,
        )
      ) {
        resolvedReason = 'racket_break';
      }
    }

    const ball = this.matchState.ball;
    stopBallAtPoint(ball, ball.pos);
    ball.live = false;

    this.matchState.score[winner] += 1;
    this.matchState.longestRally = Math.max(this.matchState.longestRally, this.matchState.rallyCount);

    const score = {
      player: this.matchState.score.player,
      rival: this.matchState.score.rival,
    };
    const pointResult: PointResult = {
      winner,
      loser,
      reason: resolvedReason,
      score,
      rallyCount: this.matchState.rallyCount,
    };

    this.matchState.lastPoint = pointResult;
    this.matchState.phase = 'point';
    this.matchState.phaseTimerTicks = this.options.pointPauseTicks;
    this.matchState.winner = getMatchWinner(this.matchState.score, this.matchState.pointsToWin);

    this.emit({
      type: 'point',
      winner,
      reason: resolvedReason,
      score: { ...score },
      tick: this.matchState.tick,
    });
  }

  /** Applies one clamped HP delta, emits `racketHp` (+ `racketBreak` at 0), and reports a break. */
  private applyHpDelta(side: Side, cause: RacketHpCause, delta: number): boolean {
    const current = this.matchState.racketHp[side];
    const change = applyRacketHpChange(current, delta);
    this.matchState.racketHp[side] = change.hp;
    this.emit({
      type: 'racketHp',
      side,
      hp: change.hp,
      delta: change.delta,
      cause,
      tick: this.matchState.tick,
    });
    if (change.broke && current > 0) {
      this.emit({
        type: 'racketBreak',
        side,
        tick: this.matchState.tick,
        cause,
      });
      return true;
    }
    return change.broke;
  }

  private emitRoundReset(previousHp?: Readonly<RacketHpState>): void {
    const tick = this.matchState.tick;
    for (const side of RACKET_HP_SIDES) {
      const hp = this.matchState.racketHp[side];
      const previous = previousHp ? previousHp[side] : hp;
      this.emit({
        type: 'racketHp',
        side,
        hp,
        delta: hp - previous,
        cause: 'round_reset',
        tick,
      });
    }
  }

  private randomValue(): number {
    const result = nextRandom(this.matchState.rngState);
    this.matchState.rngState = result.state;
    return result.value;
  }

  private emit(event: GameEvent): void {
    this.pendingEvents.push(event);
  }
}
