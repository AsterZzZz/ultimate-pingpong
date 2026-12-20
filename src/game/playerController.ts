import { clampAimTarget } from './aim';
import type { MatchEngine } from './engine';
import { predictIntercept } from './prediction';
import { createRacket, setRacketTarget, stepRacket } from './racket';
import { gradeTiming, smashPowerFromCharge, VALID_WINDOW_TICKS } from './timing';
import { RACKET, RULES, SIMULATION } from './tuning';
import type {
  HitEvent,
  ImpactTier,
  MatchState,
  PlayerCommand,
  RacketState,
  ShotType,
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

export interface AttemptResolution {
  grade: TimingGrade;
  shot: ShotType;
  wasWhiff: boolean;
  atTick: number;
  contactTick: number | null;
}

export interface PlayerUpdateResult {
  hit: HitEvent | null;
  resolution: AttemptResolution | null;
}

export interface PlayerControllerOptions {
  aim?: Vec2;
  autoPosition?: boolean;
}

const DEFAULT_AIM: Vec2 = { x: 0, z: -0.8 };

/**
 * Player-side racket, aim, and timing model.
 *
 * Call `update(engine)` once per fixed tick, immediately after `engine.step()`.
 * Inputs are queued with `queueCommand`; swing commands are tick-stamped and
 * resolved against the predicted ideal contact tick. One swing attempt is
 * allowed per incoming ball.
 */
export class PlayerHitController {
  readonly racket: RacketState;
  aim: Vec2;
  private readonly autoPosition: boolean;
  private queuedCommands: TickCommand[] = [];
  private smashHeld = false;
  private smashDownTick: number | null = null;
  private incomingKey: number | null = null;
  private contactTick: number | null = null;
  private intercept: Vec3 | null = null;
  private attemptTaken = false;
  private attemptResolved = false;
  private incomingExpired = false;
  private pendingAttempt: SwingAttempt | null = null;
  private followThroughTicks = 0;

  constructor(options: PlayerControllerOptions = {}) {
    this.racket = createRacket('player');
    this.autoPosition = options.autoPosition ?? true;
    this.aim = clampAimTarget('player', options.aim ?? DEFAULT_AIM);
  }

  /** Predicted ideal contact tick for the current incoming ball, if known. */
  get idealContactTick(): number | null {
    return this.contactTick;
  }

  /** Predicted strike-plane intercept for the current incoming ball, if known. */
  get interceptPoint(): Vec3 | null {
    return this.intercept ? { ...this.intercept } : null;
  }

  /** True once the single swing attempt for the current incoming ball is used. */
  get swingTaken(): boolean {
    return this.attemptTaken;
  }

  setAim(target: Vec2): void {
    this.aim = clampAimTarget('player', target);
  }

  queueCommand(command: PlayerCommand): void {
    if (command.type === 'aim') {
      this.setAim(command.target);
      return;
    }
    this.queuedCommands.push(command);
  }

  update(engine: MatchEngine): PlayerUpdateResult {
    const result: PlayerUpdateResult = { hit: null, resolution: null };
    const state = engine.state;
    const isIncoming = this.isIncoming(state);

    // 1. Track the incoming ball and predict its strike-plane intercept.
    if (isIncoming) {
      if (this.incomingKey !== state.rallyCount) {
        this.incomingKey = state.rallyCount;
        this.contactTick = null;
        this.intercept = null;
        this.attemptTaken = false;
        this.attemptResolved = false;
        this.incomingExpired = false;
        this.pendingAttempt = null;
      }

      if (this.contactTick === null && !this.incomingExpired) {
        const prediction = predictIntercept(state.ball, 'player');
        if (prediction) {
          this.contactTick = state.tick + prediction.ticksUntil;
          this.intercept = prediction.position;
        }
      }
    } else {
      this.incomingKey = null;
      this.contactTick = null;
      this.intercept = null;
      this.attemptTaken = false;
      this.attemptResolved = false;
      this.incomingExpired = false;
      this.pendingAttempt = null;
    }

    // 2. Process tick-stamped commands that are due.
    this.processDueCommands(engine);

    // 3. Swing timer and smash charge indicator.
    if (this.followThroughTicks > 0) {
      this.followThroughTicks -= 1;
      if (this.followThroughTicks === 0 && this.pendingAttempt === null) {
        this.racket.swing = 'idle';
      }
    }

    if (this.smashHeld && this.smashDownTick !== null) {
      const elapsedMs = ((state.tick - this.smashDownTick) * 1000) / SIMULATION.hz;
      this.racket.smashChargeMs = Math.min(Math.max(elapsedMs, 0), RULES.smashMaxChargeMs);
    } else {
      this.racket.smashChargeMs = 0;
    }

    // 4. Resolve a pending attempt once its timing can be judged.
    this.evaluatePendingAttempt(engine, result);

    // 5. Expire the incoming ball if no attempt lands inside the late window.
    if (
      isIncoming &&
      !this.attemptTaken &&
      !this.incomingExpired &&
      this.contactTick !== null &&
      state.tick - this.contactTick > VALID_WINDOW_TICKS
    ) {
      this.incomingExpired = true;
      this.attemptResolved = true;
    }

    // 6. Auto-position the racket toward the intercept (or back to idle).
    if (this.autoPosition) {
      const tracking =
        isIncoming &&
        !this.attemptResolved &&
        !this.incomingExpired &&
        this.intercept !== null;
      setRacketTarget(this.racket, tracking ? this.intercept : null);
    }
    stepRacket(this.racket, SIMULATION.fixedDt);

    return result;
  }

  private isIncoming(state: Readonly<MatchState>): boolean {
    return (
      state.phase === 'rally' &&
      state.ball.live &&
      state.ball.lastHitter === 'rival'
    );
  }

  private canAttempt(state: Readonly<MatchState>): boolean {
    return (
      this.isIncoming(state) &&
      !this.attemptTaken &&
      !this.incomingExpired &&
      !this.attemptResolved
    );
  }

  private processDueCommands(engine: MatchEngine): void {
    if (this.queuedCommands.length === 0) {
      return;
    }

    const tick = engine.state.tick;
    const due: { command: TickCommand; order: number }[] = [];
    const remaining: TickCommand[] = [];

    this.queuedCommands.forEach((command, order) => {
      if (command.atTick <= tick) {
        due.push({ command, order });
      } else {
        remaining.push(command);
      }
    });
    this.queuedCommands = remaining;

    due.sort((a, b) => a.command.atTick - b.command.atTick || a.order - b.order);
    for (const entry of due) {
      this.handleTickCommand(entry.command, engine);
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
    this.racket.swing =
      this.contactTick !== null && attempt.atTick >= this.contactTick
        ? 'strike'
        : 'windup';
  }

  private evaluatePendingAttempt(
    engine: MatchEngine,
    result: PlayerUpdateResult,
  ): void {
    const attempt = this.pendingAttempt;
    if (!attempt) {
      return;
    }

    const state = engine.state;
    const contactTick = this.contactTick;

    if (contactTick === null) {
      // No legal intercept exists for this ball (e.g., it is going out or into the net).
      this.resolveWhiff(attempt, 'MISS', null, result);
      return;
    }

    const timing = gradeTiming(attempt.atTick, contactTick);
    if (timing.grade === 'MISS') {
      this.resolveWhiff(attempt, 'MISS', contactTick, result);
      return;
    }

    if (attempt.atTick < contactTick && state.tick < contactTick) {
      // Early/Good/Perfect pre-swing: hold until the ideal contact tick.
      return;
    }

    if (!this.isIncoming(state)) {
      this.resolveWhiff(attempt, timing.grade, contactTick, result);
      return;
    }

    this.racket.swing = 'strike';

    let shot: ShotType = attempt.kind === 'smash' ? 'SMASH' : 'RETURN';
    let tier: ImpactTier | undefined;
    let power: number | undefined;

    if (attempt.kind === 'smash') {
      const weakSmash =
        attempt.chargeMs < RULES.smashMinChargeMs ||
        timing.grade === 'EARLY' ||
        timing.grade === 'LATE';
      if (weakSmash) {
        shot = 'RETURN';
        tier = 'NORMAL';
      } else {
        power = smashPowerFromCharge(attempt.chargeMs);
      }
    }

    const hit = engine.applyHit({
      side: 'player',
      aimTarget: this.aim,
      shot,
      grade: timing.grade,
      tier,
      power,
    });

    this.pendingAttempt = null;
    this.attemptResolved = true;
    result.hit = hit;
    result.resolution = {
      grade: timing.grade,
      shot,
      wasWhiff: hit === null,
      atTick: attempt.atTick,
      contactTick,
    };
    this.startFollowThrough();
  }

  private resolveWhiff(
    attempt: SwingAttempt,
    grade: TimingGrade,
    contactTick: number | null,
    result: PlayerUpdateResult,
  ): void {
    this.pendingAttempt = null;
    this.attemptResolved = true;
    result.resolution = {
      grade,
      shot: attempt.kind === 'smash' ? 'SMASH' : 'RETURN',
      wasWhiff: true,
      atTick: attempt.atTick,
      contactTick,
    };
    this.racket.swing = 'strike';
    this.startFollowThrough();
  }

  private startFollowThrough(): void {
    this.racket.swing = 'followThrough';
    this.followThroughTicks = RACKET.followThroughTicks;
  }
}
