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

  reset(seed: number = this.options.seed ?? 1): void {
    this.engine = this.createEngine(seed);
    this.player = this.createPlayer(seed);
    this.adaptive?.reset(this.options.initialDifficulty ?? AI.adaptive.startDifficulty);
    this.rival = this.createRival(seed);
    this.accumulator.reset();
  }

  advance(frameDeltaMs: number): MatchAdvanceResult {
    const events: GameEvent[] = [];
    let playerHit: HitEvent | null = null;
    let rivalHit: HitEvent | null = null;

    const stepResult = this.accumulator.advance(frameDeltaMs, (dtSeconds) => {
      this.engine.step(dtSeconds);

      const playerResult = this.player.update(this.engine);
      if (playerResult.hit) {
        playerHit = playerResult.hit;
      }

      const rivalResult = this.rival.update(this.engine);
      if (rivalResult.hit) {
        rivalHit = rivalResult.hit;
      }

      for (const event of this.engine.drainEvents()) {
        const update = this.adaptive?.processEvent(event) ?? null;
        if (update) {
          this.rival.setProfile(createAdaptiveAiProfile(update.difficulty));
        }
        events.push(event);
      }
    });

    return {
      steps: stepResult.steps,
      alpha: stepResult.alpha,
      events,
      playerHit,
      rivalHit,
    };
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
