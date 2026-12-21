import { describe, expect, it } from 'vitest';
import { ImpactDirector } from '../app/timeController';
import {
  getCometTrailProfile,
  writeCometTrailProfile,
} from '../render/cometTrailStyle';
import { AiController } from './ai';
import { MatchEngine } from './engine';
import { FixedStepAccumulator } from './loop';
import { MatchSession } from './matchSession';
import {
  findNetHit,
  findNetHitInto,
  findPlaneCrossing,
  findPlaneCrossingInto,
  findTableBounce,
  findTableBounceInto,
} from './physics';
import type { CollisionPoint } from './physics';
import { PlayerHitController } from './playerController';
import { TABLE } from './tuning';
import type { GameEvent, Vec3 } from './types';

function makeCollisionPoint(): CollisionPoint {
  return { point: { x: 9, y: 9, z: 9 }, fraction: -1 };
}

function makeVec(x: number, y: number, z: number): Vec3 {
  return { x, y, z };
}

describe('zero-GC hot loop helpers (TASK-013)', () => {
  it('writes the same swept collisions into reusable output buffers', () => {
    const contactY = TABLE.topY + TABLE.ballRadius;
    const tablePrev = makeVec(0.2, contactY + 0.12, 0.5);
    const tableNext = makeVec(0.3, contactY - 0.08, 0.7);
    const tableExpected = findTableBounce(tablePrev, tableNext);
    expect(tableExpected).not.toBeNull();
    const tableOut = makeCollisionPoint();
    expect(findTableBounceInto(tablePrev, tableNext, tableOut)).toBe(true);
    expect(tableOut).toEqual(tableExpected);

    const netY = TABLE.topY + TABLE.netHeight * 0.5;
    const netPrev = makeVec(0.1, netY, 0.06);
    const netNext = makeVec(0.2, netY, -0.06);
    const netExpected = findNetHit(netPrev, netNext);
    expect(netExpected).not.toBeNull();
    const netOut = makeCollisionPoint();
    expect(findNetHitInto(netPrev, netNext, netOut)).toBe(true);
    expect(netOut).toEqual(netExpected);

    const planePrev = makeVec(-0.3, 0.2, TABLE.strikeZoneZ - 0.1);
    const planeNext = makeVec(-0.1, 0.24, TABLE.strikeZoneZ + 0.1);
    const planeExpected = findPlaneCrossing(planePrev, planeNext, TABLE.strikeZoneZ, 1);
    expect(planeExpected).not.toBeNull();
    const planeOut = makeCollisionPoint();
    expect(
      findPlaneCrossingInto(planePrev, planeNext, TABLE.strikeZoneZ, 1, planeOut),
    ).toBe(true);
    expect(planeOut).toEqual(planeExpected);

    // Negative cases stay false and the scratch object is reused safely.
    expect(
      findTableBounceInto(
        makeVec(0, contactY - 0.05, 0),
        makeVec(0, contactY + 0.05, 0),
        tableOut,
      ),
    ).toBe(false);
    expect(
      findNetHitInto(
        makeVec(0, TABLE.topY + TABLE.netHeight + 1, 0.05),
        makeVec(0, TABLE.topY + TABLE.netHeight + 1, -0.05),
        netOut,
      ),
    ).toBe(false);
    expect(
      findPlaneCrossingInto(
        planePrev,
        planeNext,
        TABLE.strikeZoneZ,
        -1,
        planeOut,
      ),
    ).toBe(false);
  });

  it('drains engine events into a reusable target without duplicating them', () => {
    const engine = new MatchEngine({ seed: 3, readyTicks: 1 });
    engine.step();

    const target: GameEvent[] = [];
    engine.drainEventsInto(target);
    expect(target).toHaveLength(1);
    expect(target[0].type).toBe('serve');
    engine.drainEventsInto(target);
    expect(target).toHaveLength(1);
    expect(engine.drainEvents()).toEqual([]);

    const second = new MatchEngine({ seed: 3, readyTicks: 1 });
    second.step();
    expect(second.drainEvents()).toHaveLength(1);
    expect(second.drainEvents()).toEqual([]);
  });

  it('reuses frame results in the accumulator, session, controllers, and impact timeline', () => {
    const accumulator = new FixedStepAccumulator();
    const acc1 = accumulator.advance(1000 / 60, () => {});
    const acc2 = accumulator.advance(1000 / 60, () => {});
    expect(acc2).toBe(acc1);

    const session = new MatchSession({ seed: 7, readyTicks: 1 });
    const frame1 = session.advance(1000 / 60);
    const eventsRef = frame1.events;
    const frame2 = session.advance(1000 / 60);
    expect(frame2).toBe(frame1);
    expect(frame2.events).toBe(eventsRef);

    const engine = new MatchEngine({ seed: 11, readyTicks: 1 });
    const player = new PlayerHitController({ seed: 11 });
    const player1 = player.update(engine);
    const player2 = player.update(engine);
    expect(player2).toBe(player1);

    const rival = new AiController({ seed: 11 });
    const ai1 = rival.update(engine);
    const ai2 = rival.update(engine);
    expect(ai2).toBe(ai1);

    const director = new ImpactDirector();
    const impact1 = director.update(16);
    const impact2 = director.update(16);
    expect(impact2).toBe(impact1);
  });

  it('writes the comet trail profile into a reused object', () => {
    const expected = getCometTrailProfile(6, 0.7);
    const out = { visible: false, length: 0, intensity: 0, heat: 0 };
    const result = writeCometTrailProfile(6, 0.7, out);
    expect(result).toBe(out);
    expect(out).toEqual(expected);
  });
});
