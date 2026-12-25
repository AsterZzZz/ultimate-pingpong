import { AdaptiveDifficultyTracker, createAdaptiveAiProfile } from './adaptiveAi';
import { AiController } from './ai';
import { MatchEngine } from './engine';
import { FixedStepAccumulator } from './loop';
import { PlayerHitController } from './playerController';
import { AI } from './tuning';
import type { GameEvent, HitEvent, PlayerCommand, Side } from './types';

const AI_SEED_SALT = 0x9e3779b9;

export interface MatchSessionOptions {
  seed?: number;
  pointsToWin?: number;
  initialServer?: Side;
  readyTicks?: number;
  pointPauseTicks?: number;
  /** Fixed skill profile; when provided, adaptive difficulty is disabled by default. */
  aiSkill?: number;
  /** Enable point-end adaptive difficulty updates (default: true unless `aiSkill` is set). */
  adaptive?: boolean;
  /** Initial adaptive difficulty scalar D (default `AI.adaptive.startDifficulty`). */
  initialDifficulty?: number;
  autoPosition?: boolean;
}

export interface MatchAdvanceResult {
  steps: number;
  /** Render interpolation factor in [0, 1). */
  alpha: number;
  /** Events emitted this frame, in simulation order. */
  events: GameEvent[];
  playerHit: HitEvent | null;
  rivalHit: HitEvent | null;
}

/**
 * Pure session orchestration: fixed-step engine + player hit controller +
 * rival AI + frame-time accumulator. Contains no React, DOM, or Three.js
 * dependencies so the whole loop is testable in Node. With adaptive mode on
 * (default), engine events feed `AdaptiveDifficultyTracker` and the rival
 * profile is remapped only when a point event arrives.
 */
export class MatchSession {
  engine: MatchEngine;
  player: PlayerHitController;
  rival: AiController;
  adaptive: AdaptiveDifficultyTracker | null;
  private readonly options: MatchSessionOptions;
  private readonly accumulator = new FixedStepAccumulator();
  // TASK-013: reusable frame result/events + bound step callback so `advance`
  // performs no per-frame allocations on the hot path.
  private readonly frameEvents: GameEvent[] = [];
  private readonly advanceResult: MatchAdvanceResult = {
    steps: 0,
    alpha: 0,
    events: this.frameEvents,
    playerHit: null,
    rivalHit: null,
  };
  private readonly stepCallback = (dtSeconds: number): void => {
    this.engine.step(dtSeconds);

    const playerResult = this.player.update(this.engine);
    if (playerResult.hit) {
      this.advanceResult.playerHit = playerResult.hit;
    }

    const rivalResult = this.rival.update(this.engine);
    if (rivalResult.hit) {
      this.advanceResult.rivalHit = rivalResult.hit;
    }

    const firstNewEvent = this.frameEvents.length;
    this.engine.drainEventsInto(this.frameEvents);
    for (
      let index = firstNewEvent;
      index < this.frameEvents.length;
      index += 1
    ) {
      const update =
        this.adaptive?.processEvent(this.frameEvents[index]) ?? null;
      if (update) {
        this.rival.setProfile(createAdaptiveAiProfile(update.difficulty));
      }
    }
  };

  constructor(options: MatchSessionOptions = {}) {
    this.options = { ...options };
    const seed = options.seed ?? 1;
    const adaptiveEnabled = options.adaptive ?? options.aiSkill === undefined;
    this.engine = this.createEngine(seed);
    this.player = this.createPlayer(seed);
    this.adaptive = adaptiveEnabled
      ? new AdaptiveDifficultyTracker(
          options.initialDifficulty ?? AI.adaptive.startDifficulty,
        )
      : null;
    this.rival = this.createRival(seed);
  }

  get currentTick(): number {
    return this.engine.state.tick;
  }

  /** Tick that live DOM input should stamp onto swing commands. */
  get nextTick(): number {
    return this.engine.state.tick + 1;
  }

  queuePlayerCommand(command: PlayerCommand): void {
    this.player.queueCommand(command);
  }

  /**
   * TASK-014: match-stat variant — target score for the next engine created
   * on `reset`. Gameplay rules/timing are unchanged.
   */
  setPointsToWin(pointsToWin: number): void {
    if (!Number.isFinite(pointsToWin)) {
      return;
    }
    this.options.pointsToWin = Math.min(Math.max(Math.trunc(pointsToWin), 1), 99);
  }

  /**
   * TASK-014: starting AI intensity selector — scalar D used when the adaptive
   * tracker is reset for the next round/match.
   */
  setInitialDifficulty(difficulty: number): void {
    if (!Number.isFinite(difficulty)) {
      return;
    }
    this.options.initialDifficulty = Math.min(
      Math.max(difficulty, AI.adaptive.minDifficulty),
      AI.adaptive.maxDifficulty,
    );
  }

  reset(seed: number = this.options.seed ?? 1): void {
    const previousHp = {
      player: this.engine.state.racketHp.player,
      rival: this.engine.state.racketHp.rival,
    };
    this.engine = this.createEngine(seed);
    this.engine.queueRoundResetEvents(previousHp);
    this.player = this.createPlayer(seed);
    this.adaptive?.reset(this.options.initialDifficulty ?? AI.adaptive.startDifficulty);
    this.rival = this.createRival(seed);
    this.accumulator.reset();
    this.frameEvents.length = 0;
    this.advanceResult.playerHit = null;
    this.advanceResult.rivalHit = null;
  }

  /** Returns a reused result object valid until the next `advance` call. */
  advance(frameDeltaMs: number): MatchAdvanceResult {
    const result = this.advanceResult;
    result.playerHit = null;
    result.rivalHit = null;
    this.frameEvents.length = 0;

    const stepResult = this.accumulator.advance(frameDeltaMs, this.stepCallback);
    result.steps = stepResult.steps;
    result.alpha = stepResult.alpha;
    return result;
  }

  private createEngine(seed: number): MatchEngine {
    return new MatchEngine({
      seed,
      pointsToWin: this.options.pointsToWin,
      initialServer: this.options.initialServer,
      readyTicks: this.options.readyTicks,
      pointPauseTicks: this.options.pointPauseTicks,
    });
  }

  private createPlayer(seed: number): PlayerHitController {
    return new PlayerHitController({
      autoPosition: this.options.autoPosition,
      seed,
    });
  }

  private createRival(seed: number): AiController {
    const rivalSeed = (seed ^ AI_SEED_SALT) >>> 0;
    if (this.adaptive) {
      return new AiController({
        seed: rivalSeed,
        profile: createAdaptiveAiProfile(this.adaptive.difficulty),
      });
    }
    return new AiController({
      seed: rivalSeed,
      skill: this.options.aiSkill ?? AI.baseSkill,
    });
  }
}
