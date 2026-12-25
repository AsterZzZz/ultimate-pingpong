import {
  clampAimTarget,
  getPreferredAimPrecision,
  getPreferredMarkerTarget,
} from './aim';
import type { MatchEngine } from './engine';
import { predictIntercept } from './prediction';
import {
  createRacket,
  isWithinRacketReach,
  setRacketIdleTarget,
  setRacketTarget,
  stepRacket,
} from './racket';
import { otherSide } from './rules';
import { gradeTiming, smashPowerFromCharge } from './timing';
import { RACKET, RULES, SIMULATION } from './tuning';
import type {
  HitEvent,
  ImpactTier,
  MatchState,
  PlayerCommand,
  RacketState,
  ShotType,
  Side,
  TimingGrade,
  Vec2,
  Vec3,
} from './types';

type TickCommand = Exclude<PlayerCommand, { type: 'aim' }>;

interface SwingAttempt {
  kind: 'return' | 'smash';
  atTick: number;
  chargeMs: number;
}

export type AttemptOutcome = 'hit' | 'mishit' | 'missed_ball';

export interface AttemptResolution {
  grade: TimingGrade;
  shot: ShotType;
  outcome: AttemptOutcome;
  atTick: number | null;
  contactTick: number | null;
}

export interface PlayerUpdateResult {
  hit: HitEvent | null;
  resolution: AttemptResolution | null;
}

export interface PlayerControllerOptions {
  aim?: Vec2;
  autoPosition?: boolean;
  /** Seed for the deterministic per-turn preferred-marker placement. */
  seed?: number;
  /**
   * Which side this human controller drives (default `player`).
   * `TASK-028` uses `rival` for the second human in online 1v1.
   */
  side?: Side;
}

const DEFAULT_AIM: Vec2 = { x: 0, z: -0.8 };

/**
 * Player-side racket, aim, and timing model.
 *
 * - Racket auto-tracks the predicted intercept, shifted opposite the aim
 *   reticle (`aimCounterSteer`). Pulling aim too far can take the racket off
 *   the ball and cause a true miss.
 * - Timing is graded against `idealSwingTick = contactTick - swingLeadTicks`,
 *   so valid LATE presses still arrive before the physical contact tick.
 * - At contact, if the ball is inside the racket hitbox:
 *     valid timing -> engine.applyHit; bad/no timing -> engine.applyMishit.
 *   If the ball is outside the hitbox, it passes the racket untouched.
 *
 * Call `update(engine)` once per fixed tick, immediately after `engine.step()`.
 */
export class PlayerHitController {
  readonly side: Side;
  readonly racket: RacketState;
  /** Current preferred marker target on the opponent's half (moves each turn). */
  readonly preferredMarker: Vec2;
  aim: Vec2;
  private readonly autoPosition: boolean;
  private readonly markerSeed: number;
  private markerTurn = 0;
  private queuedCommands: TickCommand[] = [];
  private smashHeld = false;
  private smashDownTick: number | null = null;
  private incomingKey: number | null = null;
  private contactTick: number | null = null;
  private swingTick: number | null = null;
  private intercept: Vec3 | null = null;
  private attemptTaken = false;
  private attemptResolved = false;
  private pendingAttempt: SwingAttempt | null = null;
  private followThroughTicks = 0;
  // TASK-013: reused hot-loop results/scratch (zero per-tick allocations).
  private readonly updateResult: PlayerUpdateResult = {
    hit: null,
    resolution: null,
  };
  private readonly steeredTarget: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly dueCommands: TickCommand[] = [];
  private readonly remainingCommands: TickCommand[] = [];

  constructor(options: PlayerControllerOptions = {}) {
    this.side = options.side ?? 'player';
    this.racket = createRacket(this.side);
    this.autoPosition = options.autoPosition ?? true;
    this.aim = clampAimTarget(this.side, options.aim ?? DEFAULT_AIM);
    this.markerSeed = options.seed ?? 1;
    const initialMarker = getPreferredMarkerTarget(this.markerSeed, 0);
    if (this.side === 'rival') {
      initialMarker.z = -initialMarker.z;
    }
    this.preferredMarker = initialMarker;
  }

  /** Predicted physical contact tick for the current incoming ball. */
  get idealContactTick(): number | null {
    return this.contactTick;
  }

  /** Tick the timing ring closes / the player should press (contactTick - swingLead). */
  get idealSwingTick(): number | null {
    return this.swingTick;
  }

  /** Predicted strike-plane intercept for the current incoming ball. */
  get interceptPoint(): Vec3 | null {
    return this.intercept ? { ...this.intercept } : null;
  }

  /** True once the single swing attempt for the current incoming ball is used. */
  get swingTaken(): boolean {
    return this.attemptTaken;
  }

  /** True while an incoming ball is still awaiting its contact tick. */
  get awaitingContact(): boolean {
    return this.incomingKey !== null && this.contactTick !== null && !this.attemptResolved;
  }

  /** Whether the golden ball timing flash should be visible this tick. */
  get timingCueVisible(): boolean {
    return this.awaitingContact && !this.attemptTaken && this.intercept !== null;
  }

  setAim(target: Vec2): void {
    this.aim = clampAimTarget(this.side, target);
  }

  queueCommand(command: PlayerCommand): void {
    if (command.type === 'aim') {
      this.setAim(command.target);
      return;
    }
    this.queuedCommands.push(command);
  }

  update(engine: MatchEngine): PlayerUpdateResult {
    const result = this.updateResult;
    result.hit = null;
    result.resolution = null;
    const state = engine.state;
    const isIncoming = this.isIncoming(state);

    // 1. Track the incoming ball and predict its intercept and contact tick.
    if (isIncoming) {
      if (this.incomingKey !== state.rallyCount) {
        this.incomingKey = state.rallyCount;
        this.contactTick = null;
        this.swingTick = null;
        this.intercept = null;
        this.attemptTaken = false;
        this.attemptResolved = false;
        this.pendingAttempt = null;
        // Each new incoming ball is a new player turn: relocate the preferred
        // marker deterministically so every return has a fresh precision spot.
        this.markerTurn += 1;
        const nextMarker = getPreferredMarkerTarget(this.markerSeed, this.markerTurn);
        this.preferredMarker.x = nextMarker.x;
        this.preferredMarker.z =
          this.side === 'player' ? nextMarker.z : -nextMarker.z;
      }

      if (this.contactTick === null) {
        const prediction = predictIntercept(state.ball, this.side);
        if (prediction) {
          this.contactTick = state.tick + prediction.ticksUntil;
          this.swingTick = this.contactTick - RULES.swingLeadTicks;
          this.intercept = prediction.position;
        }
      }
    } else {
      this.incomingKey = null;
      this.contactTick = null;
      this.swingTick = null;
      this.intercept = null;
      this.attemptTaken = false;
      this.attemptResolved = false;
      this.pendingAttempt = null;
    }

    // 2. Process tick-stamped commands that are due.
    this.processDueCommands(engine);

    // 3. Follow-through timer and smash charge indicator.
    if (this.followThroughTicks > 0) {
      this.followThroughTicks -= 1;
      if (this.followThroughTicks === 0 && this.racket.swing === 'followThrough') {
        this.racket.swing = 'idle';
      }
    }

    if (this.smashHeld && this.smashDownTick !== null) {
      const elapsedMs = ((state.tick - this.smashDownTick) * 1000) / SIMULATION.hz;
      this.racket.smashChargeMs = Math.min(Math.max(elapsedMs, 0), RULES.smashMaxChargeMs);
    } else if (this.racket.swing === 'idle') {
      // Keep the achieved charge through windup so the racket stays pulled
      // back until the strike, then clear it once the swing fully settles.
      this.racket.smashChargeMs = 0;
    }

    // 4. Auto-position the racket: intercept shifted opposite the aim reticle.
    if (this.autoPosition) {
      const tracking =
        isIncoming && !this.attemptResolved && this.intercept !== null;
      if (tracking && this.intercept) {
        const steered = this.steeredTarget;
        steered.x = this.intercept.x - this.aim.x * RACKET.aimCounterSteer;
        steered.y = this.intercept.y;
        steered.z = this.intercept.z;
        setRacketTarget(this.racket, steered);
      } else {
        // Idle hover keeps the same counter-steer mapping as an incoming ball
        // (minus the intercept offset), so the racket stays tied to the mouse
        // between rallies instead of freezing at center.
        setRacketIdleTarget(this.racket, -this.aim.x * RACKET.aimCounterSteer);
      }
    }
    stepRacket(this.racket, SIMULATION.fixedDt);

    // 5. Resolve racket/ball contact at the physical contact tick.
    this.resolveContactIfDue(engine, result);

    return result;
  }

  private isIncoming(state: Readonly<MatchState>): boolean {
    return (
      state.phase === 'rally' &&
      state.ball.live &&
      state.ball.lastHitter === otherSide(this.side)
    );
  }

  private canAttempt(state: Readonly<MatchState>): boolean {
    return this.isIncoming(state) && !this.attemptTaken && !this.attemptResolved;
  }

  private processDueCommands(engine: MatchEngine): void {
    if (this.queuedCommands.length === 0) {
      return;
    }

    const tick = engine.state.tick;
    const due = this.dueCommands;
    const remaining = this.remainingCommands;
    due.length = 0;
    remaining.length = 0;

    for (const command of this.queuedCommands) {
      if (command.atTick <= tick) {
        due.push(command);
      } else {
        remaining.push(command);
      }
    }
    this.queuedCommands.length = 0;
    for (const command of remaining) {
      this.queuedCommands.push(command);
    }

    // Stable sort keeps insertion order for commands stamped on the same tick.
    due.sort((a, b) => a.atTick - b.atTick);
    for (const command of due) {
      this.handleTickCommand(command, engine);
    }
  }

  private handleTickCommand(command: TickCommand, engine: MatchEngine): void {
    const state = engine.state;

    switch (command.type) {
      case 'swingDown':
        if (this.canAttempt(state)) {
          this.registerAttempt({
            kind: 'return',
            atTick: command.atTick,
            chargeMs: 0,
          });
        }
        break;

      case 'smashDown':
        if (!this.smashHeld) {
          this.smashHeld = true;
          this.smashDownTick = command.atTick;
        }
        break;

      case 'smashUp': {
        const downTick = this.smashDownTick;
        const wasHeld = this.smashHeld;
        this.smashHeld = false;
        this.smashDownTick = null;

        if (!wasHeld || downTick === null || !this.canAttempt(state)) {
          break;
        }

        const chargeMs = Math.max(
          0,
          ((command.atTick - downTick) * 1000) / SIMULATION.hz,
        );
        this.registerAttempt({
          kind: 'smash',
          atTick: command.atTick,
          chargeMs,
        });
        break;
      }
    }
  }

  private registerAttempt(attempt: SwingAttempt): void {
    this.attemptTaken = true;
    this.pendingAttempt = attempt;
    this.racket.swing = 'windup';
  }

  private resolveContactIfDue(
    engine: MatchEngine,
    result: PlayerUpdateResult,
  ): void {
    if (this.attemptResolved || this.contactTick === null) {
      return;
    }

    const state = engine.state;
    if (state.tick < this.contactTick) {
      return;
    }

    const attempt = this.pendingAttempt;
    const contactTick = this.contactTick;
    const idealSwingTick = this.swingTick ?? contactTick;
    const grade: TimingGrade = attempt
      ? gradeTiming(attempt.atTick, idealSwingTick).grade
      : 'MISS';
    const racketContact =
      this.intercept !== null && isWithinRacketReach(this.racket, this.intercept);

    this.pendingAttempt = null;
    this.attemptResolved = true;

    if (!racketContact) {
      // Racket was pulled away or could not reach: ball passes untouched.
      if (attempt) {
        this.racket.swing = 'strike';
        this.startFollowThrough();
      }
      result.resolution = {
        grade: attempt ? grade : 'MISS',
        shot: attempt?.kind === 'smash' ? 'SMASH' : 'RETURN',
        outcome: 'missed_ball',
        atTick: attempt?.atTick ?? null,
        contactTick,
      };
      return;
    }

    this.racket.swing = 'strike';

    if (!attempt || grade === 'MISS') {
      const mishit = engine.applyMishit(this.side);
      this.startFollowThrough();
      result.hit = mishit;
      result.resolution = {
        grade: 'MISS',
        shot: 'RETURN',
        outcome: 'mishit',
        atTick: attempt?.atTick ?? null,
        contactTick,
      };
      return;
    }

    let shot: ShotType = attempt.kind === 'smash' ? 'SMASH' : 'RETURN';
    let tier: ImpactTier | undefined;
    let power: number | undefined;

    if (attempt.kind === 'smash') {
      const weakSmash =
        attempt.chargeMs < RULES.smashMinChargeMs ||
        grade === 'EARLY' ||
        grade === 'LATE';
      if (weakSmash) {
        shot = 'RETURN';
        tier = 'NORMAL';
      } else {
        power = smashPowerFromCharge(attempt.chargeMs);
      }
    }

    const hit = engine.applyHit({
      side: this.side,
      aimTarget: this.aim,
      shot,
      grade,
      tier,
      power,
      aimPrecision: getPreferredAimPrecision(this.aim, this.preferredMarker),
    });

    this.startFollowThrough();
    result.hit = hit;
    result.resolution = {
      grade,
      shot,
      outcome: hit ? 'hit' : 'missed_ball',
      atTick: attempt.atTick,
      contactTick,
    };
  }

  private startFollowThrough(): void {
    this.racket.swing = 'followThrough';
    this.followThroughTicks = RACKET.followThroughTicks;
  }
}
