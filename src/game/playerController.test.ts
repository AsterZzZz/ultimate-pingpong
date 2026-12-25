import { describe, expect, it } from 'vitest';
import { getPreferredMarkerTarget } from './aim';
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

  const contactTick = engine.state.tick + prediction.ticksUntil;
  const idealSwingTick = contactTick - RULES.swingLeadTicks;

  return {
    engine,
    controller,
    prediction,
    contactTick,
    idealSwingTick,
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
  maxTicks = 600,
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

function runUntilPoint(
  engine: MatchEngine,
  controller: PlayerHitController,
  maxTicks = 800,
): GameEvent[] {
  const events: GameEvent[] = [];
  for (let index = 0; index < maxTicks; index += 1) {
    engine.step();
    controller.update(engine);
    const tickEvents = engine.drainEvents();
    events.push(...tickEvents);
    if (tickEvents.some((event) => event.type === 'point')) {
      return events;
    }
  }
  throw new Error('Point was not resolved within the tick budget');
}

describe('PlayerHitController', () => {
  it('auto-positions toward the intercept shifted opposite the aim reticle and returns to idle', () => {
    const { engine, controller, prediction, contactTick, idealSwingTick } = createRig();

    expect(controller.idealContactTick).toBe(contactTick);
    expect(controller.idealSwingTick).toBe(idealSwingTick);
    expect(controller.interceptPoint).not.toBeNull();
    expect(controller.racket.target.z).toBe(TABLE.strikeZoneZ);

    const aim = controller.aim;
    const steeredX = Math.min(
      Math.max(prediction.position.x - aim.x * RACKET.aimCounterSteer, -RACKET.reachX),
      RACKET.reachX,
    );
    const steeredY = Math.min(
      Math.max(prediction.position.y, RACKET.minY),
      RACKET.maxY,
    );
    expect(controller.racket.target.x).toBeCloseTo(steeredX, 8);
    expect(controller.racket.target.y).toBeCloseTo(steeredY, 8);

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

    for (let index = 0; index < 600 && engine.state.phase === 'rally'; index += 1) {
      engine.step();
      controller.update(engine);
      engine.drainEvents();
    }

    expect(engine.state.phase).toBe('point');
    expect(controller.racket.target.x).toBeCloseTo(
      Math.min(
        Math.max(-controller.aim.x * RACKET.aimCounterSteer, -RACKET.reachX),
        RACKET.reachX,
      ),
      8,
    );
    expect(controller.racket.target.y).toBe(RACKET.idleY);
  });

  it('moves the idle racket side to side with aim using the counter-steer mapping', () => {
    const { engine, controller } = createRig({ aim: { x: 0, z: -0.8 } });
    for (let index = 0; index < 400 && engine.state.phase === 'rally'; index += 1) {
      engine.step();
      controller.update(engine);
      engine.drainEvents();
    }
    expect(engine.state.phase).toBe('point');

    controller.setAim({ x: 0.5, z: -0.8 });
    controller.update(engine);
    const rightAimTarget = controller.racket.target.x;
    expect(rightAimTarget).toBeCloseTo(-0.5 * RACKET.aimCounterSteer, 8);

    const startX = controller.racket.pos.x;
    for (let index = 0; index < 20; index += 1) {
      controller.update(engine);
    }
    expect(controller.racket.pos.x).toBeLessThan(startX - 0.05);

    controller.setAim({ x: -0.5, z: -0.8 });
    controller.update(engine);
    expect(controller.racket.target.x).toBeCloseTo(0.5 * RACKET.aimCounterSteer, 8);
    expect(controller.racket.target.x).toBeGreaterThan(rightAimTarget);

    const beforeLeft = controller.racket.pos.x;
    for (let index = 0; index < 60; index += 1) {
      controller.update(engine);
    }
    expect(controller.racket.pos.x).toBeGreaterThan(beforeLeft);
    // Targets remain a pure function of aim (no cumulative offset drift).
    expect(controller.racket.target.x).toBeCloseTo(0.5 * RACKET.aimCounterSteer, 8);
  });

  it('records preferred-marker precision on player hits for the rival miss bonus', () => {
    const centered = createRig({ aim: { x: 0, z: -0.8 } });
    const marker = { ...centered.controller.preferredMarker };
    centered.controller.setAim(marker);
    centered.controller.queueCommand({
      type: 'swingDown',
      atTick: centered.idealSwingTick - 6,
    });
    const centeredResult = runUntilResolved(centered.engine, centered.controller);
    expect(centeredResult.resolution).toMatchObject({ outcome: 'hit' });
    expect(centeredResult.hit?.aimPrecision).toBeCloseTo(1, 6);
    expect(centered.engine.state.ball.aimPrecision).toBeCloseTo(1, 6);

    const offMarker = createRig({ aim: { x: 0, z: -0.8 } });
    const offMarkerTarget = { ...offMarker.controller.preferredMarker };
    const offX = offMarkerTarget.x > 0 ? offMarkerTarget.x - 0.3 : offMarkerTarget.x + 0.3;
    offMarker.controller.setAim({ x: offX, z: offMarkerTarget.z });
    offMarker.controller.queueCommand({
      type: 'swingDown',
      atTick: offMarker.idealSwingTick - 6,
    });
    const offResult = runUntilResolved(offMarker.engine, offMarker.controller);
    expect(offResult.resolution).toMatchObject({ outcome: 'hit' });
    expect(offResult.hit?.aimPrecision).toBe(0);
    expect(offMarker.engine.state.ball.aimPrecision).toBe(0);

    const mishit = createRig({ aim: { x: 0, z: -0.8 } });
    const mishitResult = runUntilResolved(mishit.engine, mishit.controller);
    expect(mishitResult.resolution).toMatchObject({ outcome: 'mishit' });
    expect(mishitResult.hit?.aimPrecision).toBe(0);
    expect(mishit.engine.state.ball.aimPrecision).toBe(0);
  });

  it('moves the preferred marker to the deterministic next spot on each new incoming turn', () => {
    const { engine, controller } = createRig({ aim: { x: 0, z: -0.8 } });
    // createRig advances to the first incoming turn (turn 1) with default seed 1.
    expect(controller.preferredMarker).toEqual(getPreferredMarkerTarget(1, 1));

    engine.step();
    controller.update(engine);
    expect(controller.preferredMarker).toEqual(getPreferredMarkerTarget(1, 1));
  });

  it('shifts the racket opposite the aim reticle as aim changes', () => {
    const { engine, controller, prediction } = createRig({ aim: { x: 0, z: -0.8 } });
    controller.update(engine);
    const targetAtCenter = controller.racket.target.x;
    expect(targetAtCenter).toBeCloseTo(prediction.position.x, 3);

    controller.setAim({ x: 0.6, z: -0.8 });
    controller.update(engine);
    const targetAtRightAim = controller.racket.target.x;

    expect(targetAtRightAim).toBeCloseTo(
      Math.min(
        Math.max(prediction.position.x - 0.6 * RACKET.aimCounterSteer, -RACKET.reachX),
        RACKET.reachX,
      ),
      3,
    );
    expect(targetAtRightAim).toBeLessThan(targetAtCenter);
  });

  const returnCases: { offset: number; grade: TimingGrade; tier: ImpactTier }[] = [
    { offset: -4, grade: 'PERFECT', tier: 'PERFECT_RETURN' },
    { offset: -11, grade: 'GOOD', tier: 'NORMAL' },
    { offset: -20, grade: 'EARLY', tier: 'NORMAL' },
    { offset: 11, grade: 'GOOD', tier: 'NORMAL' },
    { offset: 20, grade: 'LATE', tier: 'NORMAL' },
    { offset: 24, grade: 'LATE', tier: 'NORMAL' },
  ];

  it.each(returnCases)(
    'resolves a return at $offset ticks from ideal swing time as $grade',
    ({ offset, grade, tier }) => {
      const { engine, controller, contactTick, idealSwingTick } = createRig();
      controller.queueCommand({ type: 'swingDown', atTick: idealSwingTick + offset });

      const result = runUntilResolved(engine, controller);

      expect(result.resolution).toMatchObject({
        grade,
        shot: 'RETURN',
        outcome: 'hit',
        contactTick,
      });
      expect(result.hit).toMatchObject({ side: 'player', shot: 'RETURN', grade, tier });
      expect(engine.state.ball.lastHitter).toBe('player');
      expect(engine.state.rallyCount).toBe(2);

      if (grade === 'EARLY' || grade === 'LATE') {
        expect(result.hit?.power).toBeLessThan(0.45);
      }
    },
  );

  it('shanks weakly without input when the racket hitbox meets the ball', () => {
    const { engine, controller, contactTick } = createRig();

    const result = runUntilResolved(engine, controller);

    expect(result.resolution).toMatchObject({
      grade: 'MISS',
      shot: 'RETURN',
      outcome: 'mishit',
      contactTick,
    });
    expect(result.hit).toMatchObject({
      side: 'player',
      grade: 'MISS',
      tier: 'NORMAL',
      shot: 'RETURN',
    });
    expect(engine.state.ball.lastHitter).toBe('player');

    const events = runUntilPoint(engine, controller);
    const point = events.find((event) => event.type === 'point');
    expect(point).toMatchObject({ winner: 'rival' });
    if (point?.type === 'point') {
      expect(['net', 'own_half']).toContain(point.reason);
    }
  });

  it('shanks instead of whiffing when a swing is far outside the timing window', () => {
    const { engine, controller, contactTick, idealSwingTick } = createRig();
    controller.queueCommand({ type: 'swingDown', atTick: idealSwingTick - 30 });

    const result = runUntilResolved(engine, controller);

    expect(result.resolution).toMatchObject({
      grade: 'MISS',
      shot: 'RETURN',
      outcome: 'mishit',
      contactTick,
    });
    expect(result.hit).toMatchObject({ side: 'player', grade: 'MISS', tier: 'NORMAL' });

    const events = runUntilPoint(engine, controller);
    expect(events.find((event) => event.type === 'point')).toMatchObject({
      winner: 'rival',
    });
  });

  it('lets the ball pass untouched when extreme aim pulls the racket out of the hitbox', () => {
    const { engine, controller, contactTick, idealSwingTick, prediction } = createRig({
      aim: { x: 0.72, z: -0.8 },
    });
    controller.queueCommand({ type: 'swingDown', atTick: idealSwingTick - 4 });

    const result = runUntilResolved(engine, controller);

    expect(result.hit).toBeNull();
    expect(result.resolution).toMatchObject({
      grade: 'PERFECT',
      shot: 'RETURN',
      outcome: 'missed_ball',
      contactTick,
    });
    expect(engine.state.ball.lastHitter).toBe('rival');
    expect(
      Math.abs(controller.racket.pos.x - prediction.position.x),
    ).toBeGreaterThan(RACKET.contactRadius);

    const events = runUntilPoint(engine, controller);
    expect(events.find((event) => event.type === 'point')).toMatchObject({
      winner: 'rival',
    });
  });

  it('allows only one swing attempt per incoming ball', () => {
    const { engine, controller, contactTick, idealSwingTick } = createRig();
    controller.queueCommand({ type: 'swingDown', atTick: idealSwingTick - 4 });
    controller.queueCommand({ type: 'swingDown', atTick: idealSwingTick + 4 });

    const result = runUntilResolved(engine, controller);
    expect(result.resolution).toMatchObject({
      grade: 'PERFECT',
      outcome: 'hit',
      contactTick,
    });
    expect(result.hit).not.toBeNull();

    for (let index = 0; index < 20; index += 1) {
      engine.step();
      const update = controller.update(engine);
      engine.drainEvents();
      expect(update.hit).toBeNull();
    }
  });

  it('resolves a charged SMASH released at the ideal swing tick and scales power by charge', () => {
    const { engine, controller, idealSwingTick } = createRig();
    controller.queueCommand({ type: 'smashDown', atTick: idealSwingTick - 24 });
    controller.queueCommand({ type: 'smashUp', atTick: idealSwingTick });

    const result = runUntilResolved(engine, controller);
    const expectedPower =
      0.6 +
      0.4 *
        ((200 - RULES.smashMinChargeMs) /
          (RULES.smashMaxChargeMs - RULES.smashMinChargeMs));

    expect(result.resolution).toMatchObject({
      grade: 'PERFECT',
      shot: 'SMASH',
      outcome: 'hit',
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
    const { engine, controller, idealSwingTick } = createRig();
    controller.queueCommand({ type: 'smashDown', atTick: idealSwingTick - 60 });
    controller.queueCommand({ type: 'smashUp', atTick: idealSwingTick + 20 });

    const result = runUntilResolved(engine, controller);

    expect(result.resolution).toMatchObject({
      grade: 'LATE',
      shot: 'RETURN',
      outcome: 'hit',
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
    const { engine, controller, idealSwingTick } = createRig();
    controller.queueCommand({ type: 'smashDown', atTick: idealSwingTick - 8 });
    controller.queueCommand({ type: 'smashUp', atTick: idealSwingTick });

    const result = runUntilResolved(engine, controller);

    expect(result.resolution).toMatchObject({
      grade: 'PERFECT',
      shot: 'RETURN',
      outcome: 'hit',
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
    const { engine, controller, idealSwingTick } = createRig();
    const downTick = idealSwingTick - 80;
    controller.queueCommand({ type: 'smashDown', atTick: downTick });

    for (let index = 0; index < 400 && engine.state.tick < downTick + 20; index += 1) {
      engine.step();
      controller.update(engine);
      engine.drainEvents();
    }

    expect(controller.racket.smashChargeMs).toBeGreaterThan(150);
    expect(controller.racket.smashChargeMs).toBeLessThanOrEqual(RULES.smashMaxChargeMs);
  });

  it('keeps achieved smash charge through windup so the racket pull-back holds until contact', () => {
    const { engine, controller, idealSwingTick, contactTick } = createRig();
    controller.queueCommand({ type: 'smashDown', atTick: idealSwingTick - 24 });
    controller.queueCommand({ type: 'smashUp', atTick: idealSwingTick });

    for (let index = 0; index < 400 && engine.state.tick < idealSwingTick + 2; index += 1) {
      engine.step();
      controller.update(engine);
      engine.drainEvents();
    }

    expect(controller.racket.swing).toBe('windup');
    expect(controller.racket.smashChargeMs).toBeGreaterThan(150);

    for (let index = 0; index < 400 && engine.state.tick < contactTick; index += 1) {
      engine.step();
      controller.update(engine);
      engine.drainEvents();
    }

    expect(controller.racket.swing).toBe('followThrough');
    expect(controller.racket.smashChargeMs).toBeGreaterThan(150);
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

    const contactTick = engine.state.tick + prediction.ticksUntil;
    const idealSwingTick = contactTick - RULES.swingLeadTicks;
    controller.queueCommand({ type: 'swingDown', atTick: idealSwingTick - 4 });

    const result = runUntilResolved(engine, controller);
    expect(result.resolution).toMatchObject({
      grade: 'PERFECT',
      shot: 'RETURN',
      outcome: 'hit',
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

  it('exposes the timing cue only while awaiting a swing and intercept exists', () => {
    const { engine, controller } = createRig();
    expect(controller.timingCueVisible).toBe(true);
    expect(controller.awaitingContact).toBe(true);

    controller.queueCommand({ type: 'swingDown', atTick: controller.idealSwingTick ?? 0 });
    for (let index = 0; index < 200 && controller.awaitingContact; index += 1) {
      engine.step();
      controller.update(engine);
      engine.drainEvents();
      if (controller.swingTaken) {
        expect(controller.timingCueVisible).toBe(false);
      }
    }
    expect(controller.awaitingContact).toBe(false);
    expect(controller.timingCueVisible).toBe(false);
  });

  it('clamps controller aim to the legal opponent zone', () => {
    const { controller } = createRig();
    controller.setAim({ x: 10, z: 10 });
    expect(controller.aim).toEqual({
      x: 0.72,
      z: -1.25,
    });
  });

  it('drives the rival side for online two-human play (TASK-028)', () => {
    const engine = new MatchEngine({
      seed: 42,
      initialServer: 'player',
      readyTicks: 1,
      pointPauseTicks: 1,
    });
    const controller = new PlayerHitController({ side: 'rival', seed: 42 });
    engine.step();
    engine.drainEvents();

    expect(controller.side).toBe('rival');
    expect(controller.racket.side).toBe('rival');
    expect(controller.racket.target.z).toBe(-TABLE.strikeZoneZ);
    expect(controller.aim.z).toBeGreaterThan(0);
    expect(controller.preferredMarker.z).toBeGreaterThan(0);

    controller.update(engine);
    const prediction = predictIntercept(engine.state.ball, 'rival');
    expect(prediction).not.toBeNull();
    const ideal = engine.state.tick + (prediction?.ticksUntil ?? 0) - RULES.swingLeadTicks;
    // 6 ticks late → GOOD (PERFECT is ±5 ticks).
    controller.queueCommand({ type: 'swingDown', atTick: ideal + 6 });

    const result = runUntilResolved(engine, controller);
    expect(result.resolution).toMatchObject({ outcome: 'hit', grade: 'GOOD' });
    expect(result.hit).toMatchObject({
      side: 'rival',
      grade: 'GOOD',
      tier: 'NORMAL',
    });
    expect(engine.state.racketHp.rival).toBe(100 - 4);
    expect(engine.state.racketHp.player).toBe(100);
    engine.drainEvents();
  });
});
