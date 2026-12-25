import {
  clampAimTarget,
  getPreferredMarkerTarget,
} from '../game/aim';
import type { MatchViewSession, MatchViewState } from '../game/matchView';
import { predictIntercept } from '../game/prediction';
import {
  createRacket,
  setRacketIdleTarget,
  setRacketTarget,
  stepRacket,
} from '../game/racket';
import { otherSide } from '../game/rules';
import { RACKET, RULES, SIMULATION } from '../game/tuning';
import type {
  BallState,
  PlayerCommand,
  RacketState,
  Side,
  Vec2,
  Vec3,
} from '../game/types';
import {
  PROTOCOL_VERSION,
  SNAPSHOT_HZ,
  ballStateFromSnapshot,
} from './protocol';
import type {
  ClientMessage,
  RacketSnapshot,
  SnapshotMessage,
} from './protocol';

export interface OnlineMatchSessionOptions {
  send?: (message: ClientMessage) => void;
  clock?: () => number;
}

export interface OnlineMatchConfig {
  side: Side;
  seed: number;
}

function defaultClock(): number {
  return Date.now();
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function lerp(from: number, to: number, alpha: number): number {
  return from + (to - from) * alpha;
}

function makeEmptyBall(): BallState {
  return {
    pos: { x: 0, y: 0.55, z: 1.72 },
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

function resetRacket(racket: RacketState, side: Side): void {
  const fresh = createRacket(side);
  racket.side = side;
  racket.pos.x = fresh.pos.x;
  racket.pos.y = fresh.pos.y;
  racket.pos.z = fresh.pos.z;
  racket.vel.x = 0;
  racket.vel.y = 0;
  racket.vel.z = 0;
  racket.target.x = fresh.target.x;
  racket.target.y = fresh.target.y;
  racket.target.z = fresh.target.z;
  racket.swing = 'idle';
  racket.smashChargeMs = 0;
}

function applyRacketSnapshot(
  racket: RacketState,
  snapshot: RacketSnapshot,
  previous: RacketSnapshot | null,
  alpha: number,
  side: Side,
): void {
  racket.side = side;
  if (previous) {
    racket.pos.x = lerp(previous.x, snapshot.x, alpha);
    racket.pos.y = lerp(previous.y, snapshot.y, alpha);
    racket.pos.z = lerp(previous.z, snapshot.z, alpha);
  } else {
    racket.pos.x = snapshot.x;
    racket.pos.y = snapshot.y;
    racket.pos.z = snapshot.z;
  }
  racket.vel.x = snapshot.vx;
  racket.vel.y = snapshot.vy;
  racket.vel.z = 0;
  racket.target.x = racket.pos.x;
  racket.target.y = racket.pos.y;
  racket.target.z = racket.pos.z;
  racket.swing = snapshot.swing;
  racket.smashChargeMs = snapshot.smashChargeMs;
}

/**
 * Online match view + local prediction (`TASK-029`).
 *
 * - Keeps physical server sides (`player` = +Z, `rival` = −Z) for rackets and
 *   the scene, while the local human controls their own `side` (server side
 *   from `joined.side`). Aim/marker/timing cues on `player` always represent
 *   the local human's intent, drawn on the opponent's half.
 * - Interpolates ball + opponent racket between the last two 30 Hz snapshots.
 * - Locally predicts the incoming intercept and steps the own racket with the
 *   pure racket spring/counter-steer model, and stamps outbound swing/smash
 *   inputs with the estimated server tick.
 * - Pure: no DOM/Three/WebSocket access; outbound messages go through the
 *   injected `send` callback.
 */
export class OnlineMatchSession implements MatchViewSession {
  private readonly send: (message: ClientMessage) => void;
  private readonly clock: () => number;

  private ownSideValue: Side = 'player';
  private seedValue = 1;
  private configured = false;

  private readonly viewState: MatchViewState = {
    phase: 'ready',
    tick: 0,
    ball: makeEmptyBall(),
    score: { player: 0, rival: 0 },
    server: 'player',
    initialServer: 'player',
    pointsToWin: RULES.pointsToWin,
    rallyCount: 0,
    longestRally: 0,
    phaseTimerTicks: 0,
    winner: null,
    lastPoint: null,
    racketHp: { player: 100, rival: 100 },
  };
  private readonly engineView: { readonly state: MatchViewState };
  private readonly rackets: Record<Side, RacketState>;
  private readonly aimVec: Vec2;
  private readonly markerVec: Vec2;
  private readonly playerView: MatchViewSession['player'];
  private readonly rivalView: MatchViewSession['rival'];
  private readonly scratchTarget: Vec3 = { x: 0, y: 0, z: 0 };

  private prevSnapshot: SnapshotMessage | null = null;
  private latestSnapshot: SnapshotMessage | null = null;
  private latestReceivedAt = 0;
  private rttMs = 0;

  private incomingKey: number | null = null;
  private incomingActive = false;
  private markerTurn = 0;
  private intercept: Vec3 | null = null;
  private contactTick: number | null = null;
  private idealSwingTickValue: number | null = null;

  private attemptTaken = false;
  private attemptResolved = false;
  private pendingAttemptKind: 'return' | 'smash' | null = null;
  private followThroughTicks = 0;

  private smashHeld = false;
  private smashDownTick: number | null = null;

  private seq = 0;
  private aimDirty = false;
  private lastAimSentMs = -Infinity;
  private lastNowMs = 0;

  constructor(options: OnlineMatchSessionOptions = {}) {
    this.send = options.send ?? (() => undefined);
    this.clock = options.clock ?? defaultClock;
    const playerRacket = createRacket('player');
    const rivalRacket = createRacket('rival');
    this.rackets = { player: playerRacket, rival: rivalRacket };
    this.aimVec = { x: 0, z: -0.8 };
    this.markerVec = { x: 0, z: -0.8 };
    this.engineView = { state: this.viewState };
    const readIdealSwingTick = (): number | null => this.idealSwingTickValue;
    const readTimingCueVisible = (): boolean => this.timingCueVisibleValue();
    this.playerView = {
      racket: playerRacket,
      aim: this.aimVec,
      preferredMarker: this.markerVec,
      get idealSwingTick(): number | null {
        return readIdealSwingTick();
      },
      get timingCueVisible(): boolean {
        return readTimingCueVisible();
      },
    };
    this.rivalView = {
      racket: rivalRacket,
      get smashTelegraph(): boolean {
        return false;
      },
      get smashTelegraphProgress(): number {
        return 0;
      },
    };
  }

  get engine(): { readonly state: MatchViewState } {
    return this.engineView;
  }

  get player(): MatchViewSession['player'] {
    return this.playerView;
  }

  get rival(): MatchViewSession['rival'] {
    return this.rivalView;
  }

  get ownSide(): Side {
    return this.ownSideValue;
  }

  get ownRacket(): RacketState {
    return this.rackets[this.ownSideValue];
  }

  get opponentRacket(): RacketState {
    return this.rackets[otherSide(this.ownSideValue)];
  }

  get idealSwingTick(): number | null {
    return this.idealSwingTickValue;
  }

  get isConfigured(): boolean {
    return this.configured;
  }

  private timingCueVisibleValue(): boolean {
    if (!this.configured || !this.incomingActive || this.attemptTaken) {
      return false;
    }
    if (
      this.idealSwingTickValue === null ||
      this.contactTick === null ||
      !this.latestSnapshot
    ) {
      return false;
    }
    return this.estimatedServerTickPrecise(this.lastNowMs) <= this.contactTick + 1;
  }

  setRtt(rttMs: number): void {
    if (Number.isFinite(rttMs) && rttMs >= 0) {
      this.rttMs = rttMs;
    }
  }

  /** Resets all prediction/interpolation state for a new online match. */
  configure(config: OnlineMatchConfig): void {
    this.ownSideValue = config.side;
    this.seedValue = config.seed;
    this.configured = true;
    this.prevSnapshot = null;
    this.latestSnapshot = null;
    this.latestReceivedAt = this.clock();
    this.lastNowMs = this.latestReceivedAt;
    this.rttMs = 0;
    this.incomingKey = null;
    this.incomingActive = false;
    this.markerTurn = 0;
    this.intercept = null;
    this.contactTick = null;
    this.idealSwingTickValue = null;
    this.attemptTaken = false;
    this.attemptResolved = false;
    this.pendingAttemptKind = null;
    this.followThroughTicks = 0;
    this.smashHeld = false;
    this.smashDownTick = null;
    this.seq = 0;
    this.aimDirty = false;
    this.lastAimSentMs = -Infinity;

    resetRacket(this.rackets.player, 'player');
    resetRacket(this.rackets.rival, 'rival');
    const aim = clampAimTarget(config.side, { x: 0, z: -0.8 });
    this.aimVec.x = aim.x;
    this.aimVec.z = aim.z;
    const marker = getPreferredMarkerTarget(config.seed, 0);
    this.markerVec.x = marker.x;
    this.markerVec.z = config.side === 'player' ? marker.z : -marker.z;

    this.viewState.phase = 'ready';
    this.viewState.tick = 0;
    this.viewState.ball = makeEmptyBall();
    this.viewState.score.player = 0;
    this.viewState.score.rival = 0;
    this.viewState.server = 'player';
    this.viewState.initialServer = 'player';
    this.viewState.pointsToWin = RULES.pointsToWin;
    this.viewState.rallyCount = 0;
    this.viewState.longestRally = 0;
    this.viewState.phaseTimerTicks = 0;
    this.viewState.winner = null;
    this.viewState.lastPoint = null;
    this.viewState.racketHp.player = 100;
    this.viewState.racketHp.rival = 100;
  }

  /** Feeds the latest authoritative snapshot (30 Hz). */
  applySnapshot(snapshot: SnapshotMessage, receivedAt = this.clock()): void {
    if (!this.configured) {
      return;
    }
    if (this.latestSnapshot && snapshot.tick < this.latestSnapshot.tick) {
      return;
    }
    this.prevSnapshot = this.latestSnapshot;
    this.latestSnapshot = snapshot;
    this.latestReceivedAt = receivedAt;
    this.lastNowMs = receivedAt;
    this.updateIncomingFromSnapshot(snapshot);
  }

  /** Marks the local aim target (clamped to the opponent's legal zone). */
  setAim(target: Vec2): void {
    if (!this.configured) {
      return;
    }
    const clamped = clampAimTarget(this.ownSideValue, target);
    if (Math.abs(clamped.x - this.aimVec.x) < 1e-6 && Math.abs(clamped.z - this.aimVec.z) < 1e-6) {
      return;
    }
    this.aimVec.x = clamped.x;
    this.aimVec.z = clamped.z;
    this.aimDirty = true;
  }

  /** Sends a throttled aim update when the local aim changed. */
  flushAim(nowMs = this.clock()): void {
    if (!this.configured || !this.aimDirty) {
      return;
    }
    if (nowMs - this.lastAimSentMs < 16) {
      return;
    }
    this.aimDirty = false;
    this.lastAimSentMs = nowMs;
    this.send({
      v: PROTOCOL_VERSION,
      t: 'aim',
      x: this.aimVec.x,
      z: this.aimVec.z,
      seq: (this.seq += 1),
    });
  }

  /**
   * Mirrors the local PlayerCommand contract used by MatchInput: aim updates
   * immediately; swing/smash commands are stamped with the estimated
   * authoritative server tick and sent to the room server.
   */
  queuePlayerCommand(command: PlayerCommand, nowMs = this.clock()): void {
    if (!this.configured) {
      return;
    }
    switch (command.type) {
      case 'aim':
        this.setAim(command.target);
        return;
      case 'swingDown': {
        if (!this.canAttempt()) {
          return;
        }
        const atTick = this.estimatedServerTickForInput(nowMs);
        this.seq += 1;
        this.send({
          v: PROTOCOL_VERSION,
          t: 'swing',
          atTick,
          seq: this.seq,
        });
        this.registerAttempt('return');
        return;
      }
      case 'smashDown': {
        if (this.smashHeld) {
          return;
        }
        const atTick = this.estimatedServerTickForInput(nowMs);
        this.smashHeld = true;
        this.smashDownTick = atTick;
        this.seq += 1;
        this.send({
          v: PROTOCOL_VERSION,
          t: 'smashDown',
          atTick,
          seq: this.seq,
        });
        return;
      }
      case 'smashUp': {
        if (!this.smashHeld || this.smashDownTick === null) {
          return;
        }
        const atTick = this.estimatedServerTickForInput(nowMs);
        this.smashHeld = false;
        this.smashDownTick = null;
        this.seq += 1;
        this.send({
          v: PROTOCOL_VERSION,
          t: 'smashUp',
          atTick,
          seq: this.seq,
        });
        if (this.canAttempt()) {
          this.registerAttempt('smash');
        }
        return;
      }
    }
  }

  /** Advances interpolation + local prediction (call once per rendered frame). */
  update(deltaSeconds: number, nowMs = this.clock()): void {
    if (!this.configured) {
      return;
    }
    this.lastNowMs = nowMs;
    const dt = clamp(Number.isFinite(deltaSeconds) ? deltaSeconds : 0, 0, 0.05);
    this.syncViewStateFromSnapshots(nowMs);
    this.stepOwnRacket(dt, nowMs);
  }

  private updateIncomingFromSnapshot(snapshot: SnapshotMessage): void {
    const rawBall = ballStateFromSnapshot(snapshot.ball);
    const incoming =
      snapshot.phase === 'rally' &&
      rawBall.live &&
      rawBall.lastHitter !== null &&
      rawBall.lastHitter !== this.ownSideValue;
    this.incomingActive = incoming;

    if (!incoming) {
      this.incomingKey = null;
      this.intercept = null;
      this.contactTick = null;
      this.idealSwingTickValue = null;
      this.attemptTaken = false;
      this.attemptResolved = false;
      this.pendingAttemptKind = null;
      return;
    }

    if (this.incomingKey !== snapshot.rallyCount) {
      this.incomingKey = snapshot.rallyCount;
      this.markerTurn += 1;
      const marker = getPreferredMarkerTarget(this.seedValue, this.markerTurn);
      this.markerVec.x = marker.x;
      this.markerVec.z = this.ownSideValue === 'player' ? marker.z : -marker.z;
      this.attemptTaken = false;
      this.attemptResolved = false;
      this.pendingAttemptKind = null;
      this.intercept = null;
      this.contactTick = null;
      this.idealSwingTickValue = null;
    }

    if (this.contactTick === null) {
      const prediction = predictIntercept(rawBall, this.ownSideValue);
      if (prediction) {
        this.intercept = prediction.position;
        this.contactTick = snapshot.tick + prediction.ticksUntil;
        this.idealSwingTickValue = this.contactTick - RULES.swingLeadTicks;
      }
    }
  }

  private canAttempt(): boolean {
    return (
      this.incomingActive &&
      this.attemptTaken === false &&
      this.attemptResolved === false &&
      this.contactTick !== null
    );
  }

  private registerAttempt(kind: 'return' | 'smash'): void {
    this.attemptTaken = true;
    this.pendingAttemptKind = kind;
    this.ownRacket.swing = 'windup';
  }

  private syncViewStateFromSnapshots(nowMs: number): void {
    const latest = this.latestSnapshot;
    const state = this.viewState;
    const preciseTick = this.estimatedServerTickPrecise(nowMs);
    state.tick = preciseTick;
    if (!latest) {
      return;
    }
    const prev = this.prevSnapshot;
    const alpha = clamp(
      (nowMs - this.latestReceivedAt) / (1000 / SNAPSHOT_HZ),
      0,
      1,
    );

    state.phase = latest.phase;
    state.score.player = latest.score.player;
    state.score.rival = latest.score.rival;
    state.server = latest.server;
    state.pointsToWin = latest.pointsToWin;
    state.rallyCount = latest.rallyCount;
    if (latest.rallyCount > state.longestRally) {
      state.longestRally = latest.rallyCount;
    }
    state.winner = latest.winner;
    state.racketHp.player = latest.racketHp.player;
    state.racketHp.rival = latest.racketHp.rival;

    // Ball (interpolated position, latest velocity/flags). lastHitter is mapped
    // to local presentation perspective so the rival-Smash cue reads correctly.
    const lb = latest.ball;
    const pb = prev?.ball ?? null;
    const ball = state.ball;
    if (pb) {
      ball.pos.x = lerp(pb.x, lb.x, alpha);
      ball.pos.y = lerp(pb.y, lb.y, alpha);
      ball.pos.z = lerp(pb.z, lb.z, alpha);
    } else {
      ball.pos.x = lb.x;
      ball.pos.y = lb.y;
      ball.pos.z = lb.z;
    }
    ball.vel.x = lb.vx;
    ball.vel.y = lb.vy;
    ball.vel.z = lb.vz;
    ball.spin.x = lb.spinX;
    ball.spin.y = lb.spinY;
    ball.spin.z = lb.spinZ;
    ball.live = lb.live;
    ball.lastHitter = this.toLocalSide(lb.lastHitter);
    ball.bouncesSinceHit = lb.bouncesSinceHit;
    ball.lastBounceSide = this.toLocalSide(lb.lastBounceSide);
    ball.isSmash = lb.isSmash;
    ball.strikeZonePassed = lb.strikeZonePassed;
    ball.power = lb.power;
    ball.aimPrecision = lb.aimPrecision;

    // Opponent racket interpolates from snapshots; the own racket is stepped
    // locally in `stepOwnRacket`.
    const oppSide = otherSide(this.ownSideValue);
    const oppSnapshot = latest.rackets[oppSide];
    const prevOpp = prev?.rackets[oppSide] ?? null;
    applyRacketSnapshot(
      this.rackets[oppSide],
      oppSnapshot,
      prevOpp,
      alpha,
      oppSide,
    );
  }

  private stepOwnRacket(dt: number, nowMs: number): void {
    const racket = this.ownRacket;
    const estimatedTick = this.estimatedServerTickPrecise(nowMs);

    if (this.followThroughTicks > 0) {
      this.followThroughTicks = Math.max(0, this.followThroughTicks - dt * SIMULATION.hz);
      if (this.followThroughTicks <= 0 && racket.swing === 'followThrough') {
        racket.swing = 'idle';
      }
    }

    if (this.smashHeld && this.smashDownTick !== null) {
      const elapsedMs = Math.max(0, (estimatedTick - this.smashDownTick) * SIMULATION.fixedDt * 1000);
      racket.smashChargeMs = Math.min(Math.max(elapsedMs, 0), RULES.smashMaxChargeMs);
    } else if (racket.swing === 'idle') {
      racket.smashChargeMs = 0;
    }

    // Local visual contact: swing to strike + follow-through once the estimated
    // tick reaches the predicted contact tick.
    if (
      this.contactTick !== null &&
      !this.attemptResolved &&
      estimatedTick >= this.contactTick
    ) {
      this.attemptResolved = true;
      if (this.attemptTaken && this.pendingAttemptKind !== null) {
        racket.swing = 'strike';
        this.followThroughTicks = RACKET.followThroughTicks;
        this.pendingAttemptKind = null;
      }
    }

    const tracking = this.incomingActive && !this.attemptResolved && this.intercept !== null;
    if (tracking && this.intercept) {
      const target = this.scratchTarget;
      target.x = this.intercept.x - this.aimVec.x * RACKET.aimCounterSteer;
      target.y = this.intercept.y;
      target.z = this.intercept.z;
      setRacketTarget(racket, target);
    } else {
      setRacketIdleTarget(racket, -this.aimVec.x * RACKET.aimCounterSteer);
    }
    stepRacket(racket, dt);
  }

  private toLocalSide(side: Side | null): Side | null {
    if (side === null) {
      return null;
    }
    return side === this.ownSideValue ? 'player' : 'rival';
  }

  private estimatedServerTickPrecise(nowMs: number): number {
    const latest = this.latestSnapshot;
    if (!latest) {
      return 0;
    }
    const elapsed = Math.max(0, nowMs - this.latestReceivedAt);
    const oneWayMs = this.rttMs / 2;
    const tick = latest.tick + (elapsed + oneWayMs) / (1000 / SIMULATION.hz);
    return Math.max(latest.tick, tick);
  }

  private estimatedServerTickForInput(nowMs: number): number {
    const latest = this.latestSnapshot;
    if (!latest) {
      return 1;
    }
    return Math.max(latest.tick + 1, Math.round(this.estimatedServerTickPrecise(nowMs)));
  }
}
