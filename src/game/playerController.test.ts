import { describe, expect, it } from 'vitest';
import { MatchEngine } from './engine';
import { PlayerHitController } from './playerController';
import type { AttemptResolution } from './playerController';
import { predictIntercept } from './prediction';
import { RACKET, RULES, TABLE } from './tuning';
import type {
  GameEvent,
  HitEvent,
  ImpactTier,
  Side,
  TimingGrade,
  Vec2,
} from './types';

function createRig(options: { seed?: number; initialServer?: Side; aim?: Vec2 } = {}) {
  const engine = new MatchEngine({
    seed: options.seed ?? 42,
    initialServer: options.initialServer ?? 'rival',
    readyTicks: 1,
    pointPauseTicks: 1,
  });
  const controller = new PlayerHitController({
    aim: options.aim ?? { x: 0.2, z: -0.8 },
  });

  engine.step();
  engine.drainEvents();
  controller.update(engine);

  const prediction = predictIntercept(engine.state.ball, 'player');
  if (!prediction) {
    throw new Error('Test rig expected an incoming serve prediction');
  }

  return {
    engine,
    controller,
    prediction,
    idealTick: engine.state.tick + prediction.ticksUntil,
  };
}

interface RunResult {
  hit: HitEvent | null;
  resolution: AttemptResolution | null;
  events: GameEvent[];
}

function runUntilResolved(
  engine: MatchEngine,
  controller: PlayerHitController,
  maxTicks = 500,
): RunResult {
  let hit: HitEvent | null = null;
  let resolution: AttemptResolution | null = null;
  const events: GameEvent[] = [];

  for (let index = 0; index < maxTicks && resolution === null; index += 1) {
    engine.step();
    const result = controller.update(engine);
    events.push(...engine.drainEvents());
    if (result.hit) {
      hit = result.hit;
    }
    if (result.resolution) {
      resolution = result.resolution;
    }
  }
  engine.drainEvents();
  return { hit, resolution, events };
}

describe('PlayerHitController', () => {
  it('auto-positions toward the predicted intercept and returns to idle after the point', () => {
    const { engine, controller, prediction, idealTick } = createRig();

    expect(controller.idealContactTick).toBe(idealTick);
    expect(controller.interceptPoint).not.toBeNull();
    expect(controller.racket.target.z).toBe(TABLE.strikeZoneZ);

    const expectedX = Math.min(Math.max(prediction.position.x, -RACKET.reachX), RACKET.reachX);
    const expectedY = Math.min(Math.max(prediction.position.y, RACKET.minY), RACKET.maxY);
    expect(controller.racket.target.x).toBeCloseTo(expectedX, 8);
    expect(controller.racket.target.y).toBeCloseTo(expectedY, 8);

    const distanceToTarget = () =>
      Math.hypot(
        controller.racket.target.x - controller.racket.pos.x,
        controller.racket.target.y - controller.racket.pos.y,
      );
    const initialDistance = distanceToTarget();

    for (let index = 0; index < 20; index += 1) {
      engine.step();
      controller.update(engine);
      engine.drainEvents();
    }
    expect(distanceToTarget()).toBeLessThan(initialDistance);

    for (let index = 0; index < 400 && engine.state.phase === 'rally'; index += 1) {
      engine.step();
      controller.update(engine);
      engine.drainEvents();
    }

    expect(engine.state.phase).toBe('point');
    expect(controller.racket.target.x).toBe(0);
    expect(controller.racket.target.y).toBe(RACKET.idleY);
  });

  const returnCases: { offset: number; grade: TimingGrade; tier: ImpactTier }[] = [
    { offset: -6, grade: 'PERFECT', tier: 'PERFECT_RETURN' },
    { offset: -12, grade: 'GOOD', tier: 'NORMAL' },
    { offset: -20, grade: 'EARLY', tier: 'NORMAL' },
    { offset: 12, grade: 'GOOD', tier: 'NORMAL' },
    { offset: 20, grade: 'LATE', tier: 'NORMAL' },
    { offset: 27, grade: 'LATE', tier: 'NORMAL' },
  ];

  it.each(returnCases)(
    'resolves a return at $offset ticks from contact as $grade',
    ({ offset, grade, tier }) => {
      const { engine, controller, idealTick } = createRig();
      controller.queueCommand({ type: 'swingDown', atTick: idealTick + offset });

      const result = runUntilResolved(engine, controller);

      expect(result.resolution).not.toBeNull();
      expect(result.resolution).toMatchObject({
        grade,
        shot: 'RETURN',
        wasWhiff: false,
        contactTick: idealTick,
      });
      expect(result.hit).toMatchObject({ side: 'player', shot: 'RETURN', grade, tier });
      expect(engine.state.ball.lastHitter).toBe('player');
      expect(engine.state.rallyCount).toBe(2);

      if (grade === 'EARLY' || grade === 'LATE') {
        expect(result.hit?.power).toBeLessThan(0.45);
      }
    },
  );

  it('consumes swings outside the valid window as miss/whiff attempts', () => {
    const earlyRig = createRig();
    earlyRig.controller.queueCommand({ type: 'swingDown', atTick: earlyRig.idealTick - 30 });
    const early = runUntilResolved(earlyRig.engine, earlyRig.controller);

    expect(early.hit).toBeNull();
    expect(early.resolution).toMatchObject({ grade: 'MISS', wasWhiff: true });
    expect(earlyRig.engine.state.ball.lastHitter).toBe('rival');

    const lateRig = createRig();
    lateRig.controller.queueCommand({ type: 'swingDown', atTick: lateRig.idealTick + 28 });
    const late = runUntilResolved(lateRig.engine, lateRig.controller);

    expect(late.hit).toBeNull();
    expect(late.resolution).toMatchObject({ grade: 'MISS', wasWhiff: true });
    expect(lateRig.engine.state.ball.lastHitter).toBe('rival');
  });

  it('allows only one swing attempt per incoming ball', () => {
    const { engine, controller, idealTick } = createRig();
    controller.queueCommand({ type: 'swingDown', atTick: idealTick - 6 });
    controller.queueCommand({ type: 'swingDown', atTick: idealTick + 6 });

    const result = runUntilResolved(engine, controller);
    expect(result.resolution?.grade).toBe('PERFECT');
    expect(result.hit).not.toBeNull();

    for (let index = 0; index < 20; index += 1) {
      engine.step();
      const update = controller.update(engine);
      engine.drainEvents();
      expect(update.hit).toBeNull();
    }
  });

  it('resolves a charged SMASH released at contact and scales power by charge', () => {
    const { engine, controller, idealTick } = createRig();
    controller.queueCommand({ type: 'smashDown', atTick: idealTick - 24 });
    controller.queueCommand({ type: 'smashUp', atTick: idealTick });

    const result = runUntilResolved(engine, controller);
    const expectedPower = 0.6 + 0.4 * ((200 - RULES.smashMinChargeMs) / (RULES.smashMaxChargeMs - RULES.smashMinChargeMs));

    expect(result.resolution).toMatchObject({
      grade: 'PERFECT',
      shot: 'SMASH',
      wasWhiff: false,
    });
    expect(result.hit).toMatchObject({
      side: 'player',
      shot: 'SMASH',
      grade: 'PERFECT',
      tier: 'SMASH',
    });
    expect(result.hit?.power).toBeCloseTo(expectedPower, 6);
    expect(engine.state.ball.isSmash).toBe(true);
  });

  it('converts a late Smash release into a weak RETURN', () => {
    const { engine, controller, idealTick } = createRig();
    controller.queueCommand({ type: 'smashDown', atTick: idealTick - 60 });
    controller.queueCommand({ type: 'smashUp', atTick: idealTick + 20 });

    const result = runUntilResolved(engine, controller);

    expect(result.resolution).toMatchObject({
      grade: 'LATE',
      shot: 'RETURN',
      wasWhiff: false,
    });
    expect(result.hit).toMatchObject({
      side: 'player',
      shot: 'RETURN',
      grade: 'LATE',
      tier: 'NORMAL',
    });
    expect(result.hit?.power).toBeLessThan(0.45);
  });

  it('treats an under-charged Smash release as a weak RETURN', () => {
    const { engine, controller, idealTick } = createRig();
    controller.queueCommand({ type: 'smashDown', atTick: idealTick - 8 });
    controller.queueCommand({ type: 'smashUp', atTick: idealTick });

    const result = runUntilResolved(engine, controller);

    expect(result.resolution).toMatchObject({
      grade: 'PERFECT',
      shot: 'RETURN',
      wasWhiff: false,
    });
    expect(result.hit).toMatchObject({
      side: 'player',
      shot: 'RETURN',
      grade: 'PERFECT',
      tier: 'NORMAL',
    });
    expect(result.hit?.power).toBeCloseTo(0.45, 8);
  });

  it('tracks smash charge while held and caps it at the tuning maximum', () => {
    const { engine, controller, idealTick } = createRig();
    const downTick = idealTick - 80;
    controller.queueCommand({ type: 'smashDown', atTick: downTick });

    for (let index = 0; index < 400 && engine.state.tick < downTick + 20; index += 1) {
      engine.step();
      controller.update(engine);
      engine.drainEvents();
    }

    expect(controller.racket.smashChargeMs).toBeGreaterThan(150);
    expect(controller.racket.smashChargeMs).toBeLessThanOrEqual(RULES.smashMaxChargeMs);
  });

  it('resolves a PERFECT return against an incoming rival Smash as PERFECT_COUNTER', () => {
    const engine = new MatchEngine({
      seed: 9,
      initialServer: 'player',
      readyTicks: 1,
      pointPauseTicks: 1,
    });
    const controller = new PlayerHitController({ aim: { x: -0.2, z: -0.8 } });

    engine.step();
    engine.drainEvents();

    let rivalSmashApplied = false;
    for (let index = 0; index < 500; index += 1) {
      engine.step();
      const events = engine.drainEvents();
      controller.update(engine);

      if (events.some((event) => event.type === 'strikeZone' && event.side === 'rival')) {
        const rivalSmash = engine.applyHit({
          side: 'rival',
          aimTarget: { x: 0, z: 0.8 },
          shot: 'SMASH',
          grade: 'GOOD',
          power: 1,
        });
        expect(rivalSmash).toMatchObject({
          side: 'rival',
          shot: 'SMASH',
          tier: 'RIVAL_SMASH',
        });
        rivalSmashApplied = true;
        engine.drainEvents();
        controller.update(engine);
        break;
      }
    }

    expect(rivalSmashApplied).toBe(true);
    expect(engine.state.ball.lastHitter).toBe('rival');
    expect(engine.state.ball.isSmash).toBe(true);

    const prediction = predictIntercept(engine.state.ball, 'player');
    expect(prediction).not.toBeNull();
    if (!prediction) return;

    const idealTick = engine.state.tick + prediction.ticksUntil;
    controller.queueCommand({ type: 'swingDown', atTick: idealTick - 6 });

    const result = runUntilResolved(engine, controller);
    expect(result.resolution).toMatchObject({
      grade: 'PERFECT',
      shot: 'RETURN',
      wasWhiff: false,
    });
    expect(result.hit).toMatchObject({
      side: 'player',
      shot: 'RETURN',
      grade: 'PERFECT',
      tier: 'PERFECT_COUNTER',
      incomingSmash: true,
      power: 1,
    });
    expect(engine.state.ball.isSmash).toBe(true);
  });

  it('clamps controller aim to the legal opponent zone', () => {
    const { controller } = createRig();
    controller.setAim({ x: 10, z: 10 });
    expect(controller.aim).toEqual({
      x: 0.72,
      z: -1.25,
    });
  });
});
