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
  aiSkill?: number;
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
 * baseline rival AI + frame-time accumulator. Contains no React, DOM, or
 * Three.js dependencies so the whole loop is testable in Node.
 */
export class MatchSession {
  engine: MatchEngine;
  player: PlayerHitController;
  rival: AiController;
  private readonly options: MatchSessionOptions;
  private readonly accumulator = new FixedStepAccumulator();

  constructor(options: MatchSessionOptions = {}) {
    this.options = { ...options };
    const seed = options.seed ?? 1;
    this.engine = this.createEngine(seed);
    this.player = this.createPlayer(seed);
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

      events.push(...this.engine.drainEvents());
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
    return new AiController({
      seed: (seed ^ AI_SEED_SALT) >>> 0,
      skill: this.options.aiSkill ?? AI.baseSkill,
    });
  }
}
