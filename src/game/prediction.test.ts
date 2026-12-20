import { describe, expect, it } from 'vitest';
import { MatchEngine } from './engine';
import { predictIntercept } from './prediction';
import { TABLE } from './tuning';
import type { BallState, GameEvent } from './types';

function stepUntil(
  engine: MatchEngine,
  predicate: (event: GameEvent) => boolean,
  maxTicks = 1000,
): GameEvent[] {
  const events: GameEvent[] = [];
  for (let index = 0; index < maxTicks; index += 1) {
    engine.step();
    const tickEvents = engine.drainEvents();
    events.push(...tickEvents);
    if (tickEvents.some(predicate)) {
      return events;
    }
  }
  throw new Error('Condition not reached');
}

describe('predictIntercept', () => {
  it('matches the engine strike-zone tick and intercept for a rival serve', () => {
    const engine = new MatchEngine({
      seed: 42,
      initialServer: 'rival',
      readyTicks: 1,
      pointPauseTicks: 1,
    });
    engine.step();
    engine.drainEvents();

    const ball = engine.state.ball;
    const snapshot = JSON.stringify(ball);
    const prediction = predictIntercept(ball, 'player');

    expect(prediction).not.toBeNull();
    expect(JSON.stringify(ball)).toBe(snapshot);
    if (!prediction) return;

    const predictedTick = engine.state.tick + prediction.ticksUntil;
    expect(prediction.position.z).toBeCloseTo(TABLE.strikeZoneZ, 8);

    const events = stepUntil(engine, (event) => event.type === 'strikeZone');
    const zone = events.find((event) => event.type === 'strikeZone');
    expect(zone).toMatchObject({ type: 'strikeZone', side: 'player' });

    if (zone?.type === 'strikeZone') {
      expect(zone.tick).toBe(predictedTick);
      expect(zone.intercept.x).toBeCloseTo(prediction.position.x, 6);
      expect(zone.intercept.y).toBeCloseTo(prediction.position.y, 6);
      expect(zone.intercept.z).toBeCloseTo(prediction.position.z, 6);
    }
  });

  it('mirrors for a rival intercept of a player serve', () => {
    const engine = new MatchEngine({
      seed: 42,
      initialServer: 'player',
      readyTicks: 1,
    });
    engine.step();
    engine.drainEvents();

    const prediction = predictIntercept(engine.state.ball, 'rival');
    expect(prediction).not.toBeNull();
    expect(prediction?.position.z).toBeCloseTo(-TABLE.strikeZoneZ, 8);
  });

  it('returns null when the ball is heading away, dead, past the plane, or not landable', () => {
    const engine = new MatchEngine({
      seed: 42,
      initialServer: 'rival',
      readyTicks: 1,
    });
    engine.step();
    engine.drainEvents();
    const incoming = engine.state.ball;

    expect(predictIntercept(incoming, 'rival')).toBeNull();
    expect(predictIntercept({ ...incoming, live: false }, 'player')).toBeNull();
    expect(predictIntercept({ ...incoming, strikeZonePassed: true }, 'player')).toBeNull();

    const unlandable: BallState = {
      ...incoming,
      pos: { x: 0, y: 0.5, z: 0.5 },
      vel: { x: 0, y: 1.2, z: 4 },
      spin: { x: 0, y: 0, z: 0 },
      bouncesSinceHit: 0,
      lastBounceSide: null,
      lastHitter: 'rival',
      live: true,
      strikeZonePassed: false,
    };
    expect(predictIntercept(unlandable, 'player')).toBeNull();
  });
});
