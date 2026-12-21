import type { MatchEngine } from './engine';
import { clamp, lerp } from './math';
import { predictIntercept } from './prediction';
import {
  createRacket,
  isWithinRacketReach,
  setRacketTarget,
  stepRacket,
} from './racket';
import { createRngState, nextRandom } from './rng';
import {
  GOOD_WINDOW_TICKS,
  gradeTiming,
  PERFECT_WINDOW_TICKS,
  smashPowerFromCharge,
  VALID_WINDOW_TICKS,
} from './timing';
import { AI, RACKET, RULES, SIMULATION } from './tuning';
import type {
  AiProfile,
  HitEvent,
  RacketState,
  ShotType,
  TimingGrade,
  Vec2,
  Vec3,
} from './types';

/**
 * Effective miss chance for the next rival return. Landing a player hit with
 * the reticle on the preferred marker adds an absolute 5–10% miss chance,
 * graded from the marker edge (5%) to dead-center (10%).
 */
export function getEffectiveAiMissChance(
  baseMissChance: number,
  aimPrecision: number,
): number {
  const base = clamp(baseMissChance, 0, 1);
  const precision = clamp(aimPrecision, 0, 1);
  if (precision <= 0) {
    return base;
  }
  const bonus = lerp(AI.preferredMissBonusMin, AI.preferredMissBonusMax, precision);
  return clamp(base + bonus, 0, 1);
}

export function createAiProfile(skill: number): AiProfile {
  const s = clamp(skill, 0, 1);
  return {
    skill: s,
    reactionDelayTicks: Math.round(
      (lerp(AI.reactionDelayMsAtSkill0, AI.reactionDelayMsAtSkill1, s) * SIMULATION.hz) / 1000,
    ),
    missChance: lerp(AI.missChanceAtSkill0, AI.missChanceAtSkill1, s),
    weakChance: lerp(AI.weakChanceAtSkill0, AI.weakChanceAtSkill1, s),
    perfectChance: lerp(AI.perfectChanceAtSkill0, AI.perfectChanceAtSkill1, s),
    smashChance: lerp(AI.smashChanceAtSkill0, AI.smashChanceAtSkill1, s),
    predictionNoise: 0,
    maxSpeed: RACKET.maxSpeed,
    cornerAggression: 0,
  };
}

export interface AiControllerOptions {
  seed?: number;
  skill?: number;
  /** Optional profile overrides, primarily for deterministic tests and TASK-009. */
  profile?: Partial<AiProfile>;
}

export interface AiUpdateResult {
  hit: HitEvent | null;
}

interface AiPlan {
  contactTick: number;
  swingTick: number;
  grade: TimingGrade;
  miss: boolean;
  shot: ShotType;
  power: number;
  aimTarget: Vec2;
}

/**
 * Rival AI controller.
 *
 * Reacts after `reactionDelayTicks`, predicts the intercept with the shared
 * predictor, auto-positions the rival racket using the perceived (optionally
 * noisy) intercept at `maxSpeed`, and executes a planned swing with seeded
 * timing/aim/shot choices. The hitbox check always uses the true intercept, so
 * perception noise can cause fair misses but never teleports a hit. Adaptive
 * difficulty (`TASK-009`) drives the profile via `setProfile` at point end.
 */
export class AiController {
  readonly racket: RacketState;
  profile: AiProfile;
  private rngState: number;
  private incomingKey: number | null = null;
  private reactAtTick: number | null = null;
  private plan: AiPlan | null = null;
  /** True predicted intercept; the hitbox check always uses this. */
  private intercept: Vec3 | null = null;
  /** Perceived intercept (true + seeded prediction noise) used for targeting. */
  private perceivedIntercept: Vec3 | null = null;
  private resolved = false;
  private followThroughTicks = 0;
  private telegraphActive = false;
  private telegraphProgress = 0;
  private planStartTick = 0;
  // TASK-013: reused per-tick result (zero-GC hot loop).
  private readonly updateResult: AiUpdateResult = { hit: null };

  constructor(options: AiControllerOptions = {}) {
    this.profile = {
      ...createAiProfile(options.skill ?? AI.baseSkill),
      ...options.profile,
    };
    this.racket = createRacket('rival');
    this.rngState = createRngState(options.seed ?? 1);
  }

  /** Applies a new profile, e.g. after a point-end adaptive difficulty update. */
  setProfile(profile: AiProfile): void {
    this.profile = { ...profile };
  }

  /** True after a Smash plan is chosen and before contact (telegraph window). */
  get smashTelegraph(): boolean {
    return this.telegraphActive;
  }

  /** Telegraph urgency 0..1 across the windup (0 while inactive). */
  get smashTelegraphProgress(): number {
    return this.telegraphProgress;
  }

  update(engine: MatchEngine): AiUpdateResult {
    const state = engine.state;
    const result = this.updateResult;
    result.hit = null;
    const isIncoming =
      state.phase === 'rally' && state.ball.live && state.ball.lastHitter === 'player';

    if (this.followThroughTicks > 0) {
      this.followThroughTicks -= 1;
      if (this.followThroughTicks === 0 && this.racket.swing === 'followThrough') {
        this.racket.swing = 'idle';
      }
    }

    if (!isIncoming) {
      this.incomingKey = null;
      this.reactAtTick = null;
      this.plan = null;
      this.intercept = null;
      this.perceivedIntercept = null;
      this.resolved = false;
      this.telegraphActive = false;
      this.telegraphProgress = 0;
      setRacketTarget(this.racket, null);
      stepRacket(this.racket, SIMULATION.fixedDt, this.profile.maxSpeed);
      return result;
    }

    if (this.incomingKey !== state.rallyCount) {
      this.incomingKey = state.rallyCount;
      this.reactAtTick = state.tick + this.profile.reactionDelayTicks;
      this.plan = null;
      this.intercept = null;
      this.perceivedIntercept = null;
      this.resolved = false;
      this.telegraphActive = false;
      this.telegraphProgress = 0;
    }

    if (
      !this.plan &&
      !this.resolved &&
      this.reactAtTick !== null &&
      state.tick >= this.reactAtTick
    ) {
      const prediction = predictIntercept(state.ball, 'rival');
      if (prediction) {
        this.intercept = prediction.position;
        this.perceivedIntercept = this.applyPredictionNoise(prediction.position);
        const contactTick = state.tick + prediction.ticksUntil;
        this.plan = this.createPlan(contactTick, state.ball.aimPrecision);
        if (!this.plan.miss) {
          this.racket.swing = 'windup';
        }
        if (this.plan.shot === 'SMASH' && !this.plan.miss) {
          this.telegraphActive = true;
          this.telegraphProgress = 0;
          this.planStartTick = state.tick;
        }
      }
    }

    if (this.telegraphActive && this.plan) {
      const span = Math.max(this.plan.contactTick - this.planStartTick, 1);
      this.telegraphProgress = clamp((state.tick - this.planStartTick) / span, 0, 1);
    }

    if (this.plan && !this.resolved && state.tick >= this.plan.contactTick) {
      const plan = this.plan;
      this.resolved = true;
      this.telegraphActive = false;
      this.telegraphProgress = 0;
      this.racket.swing = 'strike';

      const racketContact =
        this.intercept !== null && isWithinRacketReach(this.racket, this.intercept);

      if (racketContact) {
        if (plan.miss) {
          result.hit = engine.applyMishit('rival');
        } else {
          result.hit = engine.applyHit({
            side: 'rival',
            aimTarget: plan.aimTarget,
            shot: plan.shot,
            grade: plan.grade,
            power: plan.shot === 'SMASH' ? plan.power : undefined,
          });
        }
      }

      this.racket.swing = 'followThrough';
      this.followThroughTicks = RACKET.followThroughTicks;
    }

    const tracking =
      !this.resolved && this.plan !== null && this.perceivedIntercept !== null;
    setRacketTarget(this.racket, tracking ? this.perceivedIntercept : null);
    stepRacket(this.racket, SIMULATION.fixedDt, this.profile.maxSpeed);

    return result;
  }

  /**
   * Adds seeded perception noise to the predicted intercept. Zero noise skips
   * the RNG so the fixed-skill baseline keeps its original random stream.
   */
  private applyPredictionNoise(position: Vec3): Vec3 {
    const noise = this.profile.predictionNoise;
    if (!(noise > 0)) {
      return { ...position };
    }
    const dx = (this.random() * 2 - 1) * noise;
    const dy = (this.random() * 2 - 1) * noise;
    return { x: position.x + dx, y: position.y + dy, z: position.z };
  }

  private createPlan(contactTick: number, aimPrecision: number): AiPlan {
    const profile = this.profile;
    const missRoll = this.random();
    const missChance = getEffectiveAiMissChance(profile.missChance, aimPrecision);

    // Corner aggression biases lateral aim toward the edges and depth toward
    // the opponent's end while consuming the same two seeded rolls as before.
    const aggression = clamp(profile.cornerAggression, 0, 1);
    const xRoll = this.random() * 2 - 1;
    const zRoll = this.random();
    const lateralRoll = Math.pow(Math.abs(xRoll), lerp(1, 0.4, aggression));
    const depthRoll = Math.pow(zRoll, lerp(1, 0.55, aggression));
    const aimTarget: Vec2 = {
      x: (xRoll < 0 ? -1 : 1) * lateralRoll * AI.aimMaxX,
      z: lerp(AI.aimMinDepth, AI.aimMaxDepth, depthRoll),
    };

    if (missRoll < missChance) {
      return {
        contactTick,
        swingTick: contactTick,
        grade: 'MISS',
        miss: true,
        shot: 'RETURN',
        power: 0,
        aimTarget,
      };
    }

    const weak = missRoll < missChance + profile.weakChance;
    let offsetTicks: number;

    if (weak) {
      const magnitude = this.randomInt(GOOD_WINDOW_TICKS + 1, VALID_WINDOW_TICKS);
      offsetTicks = this.random() < 0.5 ? -magnitude : magnitude;
    } else {
      const perfect = this.random() < profile.perfectChance;
      const magnitude = perfect
        ? this.randomInt(0, PERFECT_WINDOW_TICKS)
        : this.randomInt(PERFECT_WINDOW_TICKS + 1, GOOD_WINDOW_TICKS);
      offsetTicks = magnitude === 0 ? 0 : this.random() < 0.5 ? -magnitude : magnitude;
    }

    const idealSwingTick = contactTick - RULES.swingLeadTicks;
    const swingTick = idealSwingTick + offsetTicks;
    const grade = gradeTiming(swingTick, idealSwingTick).grade;
    const wantsSmash =
      !weak &&
      (grade === 'GOOD' || grade === 'PERFECT') &&
      this.random() < profile.smashChance;

    let power = 0;
    if (wantsSmash) {
      const chargeTicks = this.randomInt(AI.smashChargeMinTicks, AI.smashChargeMaxTicks);
      power = smashPowerFromCharge((chargeTicks * 1000) / SIMULATION.hz);
    }

    return {
      contactTick,
      swingTick,
      grade,
      miss: false,
      shot: wantsSmash ? 'SMASH' : 'RETURN',
      power,
      aimTarget,
    };
  }

  private random(): number {
    const result = nextRandom(this.rngState);
    this.rngState = result.state;
    return result.value;
  }

  private randomInt(min: number, max: number): number {
    if (max <= min) {
      return min;
    }
    return min + Math.floor(this.random() * (max - min + 1));
  }
}
