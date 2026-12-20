import { describe, expect, it } from 'vitest';
import { MatchSession } from './matchSession';
import type { GameEvent } from './types';

function advanceFrames(session: MatchSession, frames: number, events: GameEvent[] = []): GameEvent[] {
  for (let index = 0; index < frames; index += 1) {
    events.push(...session.advance(1000 / 60).events);
  }
  return events;
}

function runNoInputSession(seed: number, frames: number) {
  const session = new MatchSession({
    seed,
    readyTicks: 1,
    pointPauseTicks: 1,
    aiSkill: 0.5,
  });
  const events = advanceFrames(session, frames);
  return { state: session.engine.state, events };
}

describe('MatchSession', () => {
  it('advances the fixed-step engine, player, and rival and returns ordered events', () => {
    const session = new MatchSession({
      seed: 42,
      readyTicks: 1,
      pointPauseTicks: 1,
      aiSkill: 1,
    });

    const events = advanceFrames(session, 30);

    expect(events.some((event) => event.type === 'serve')).toBe(true);
    expect(session.currentTick).toBeGreaterThanOrEqual(55);
    expect(session.nextTick).toBe(session.currentTick + 1);
  });

  it('queues player commands on the current player controller', () => {
    const session = new MatchSession({ seed: 42 });
    session.queuePlayerCommand({ type: 'aim', target: { x: 9, z: -9 } });
    expect(session.player.aim).toEqual({ x: 0.72, z: -1.25 });
  });

  it('plays a complete first-to-7 match with no player input', () => {
    const session = new MatchSession({
      seed: 99,
      readyTicks: 1,
      pointPauseTicks: 1,
      aiSkill: 0.5,
    });
    const events: GameEvent[] = [];

    for (
      let frame = 0;
      frame < 60 * 240 && session.engine.state.phase !== 'matchEnd';
      frame += 1
    ) {
      events.push(...session.advance(1000 / 60).events);
    }

    const state = session.engine.state;
    expect(state.phase).toBe('matchEnd');
    expect(Math.max(state.score.player, state.score.rival)).toBe(7);
    expect(state.winner).not.toBeNull();
    expect(events.filter((event) => event.type === 'matchEnd')).toHaveLength(1);
    expect(events.filter((event) => event.type === 'point').length).toBeGreaterThanOrEqual(7);
    expect(events.filter((event) => event.type === 'serve').length).toBeGreaterThanOrEqual(7);
  });

  it('resets to a fresh ready state and new controllers', () => {
    const session = new MatchSession({
      seed: 42,
      readyTicks: 1,
      pointPauseTicks: 1,
    });
    advanceFrames(session, 20);

    const oldEngine = session.engine;
    const oldPlayer = session.player;
    const oldRival = session.rival;

    session.reset(123);

    expect(session.engine).not.toBe(oldEngine);
    expect(session.player).not.toBe(oldPlayer);
    expect(session.rival).not.toBe(oldRival);
    expect(session.engine.state.phase).toBe('ready');
    expect(session.engine.state.tick).toBe(0);
    expect(session.engine.state.seed).toBe(123);
    expect(session.currentTick).toBe(0);
    expect(session.nextTick).toBe(1);
  });

  it('is deterministic for the same seed and diverges for a different seed', () => {
    const a = runNoInputSession(123, 240);
    const b = runNoInputSession(123, 240);
    const c = runNoInputSession(456, 240);

    expect(a.state).toEqual(b.state);
    expect(a.events).toEqual(b.events);
    expect(a.state).not.toEqual(c.state);
  });
});
