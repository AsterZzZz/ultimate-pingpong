import { describe, expect, it } from 'vitest';
import { createRngState, nextRandom } from './rng';

function sequence(seed: number, count: number): number[] {
  let state = createRngState(seed);
  const values: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const result = nextRandom(state);
    state = result.state;
    values.push(result.value);
  }
  return values;
}

describe('seeded rng', () => {
  it('repeats the exact sequence for the same seed', () => {
    expect(sequence(1234, 8)).toEqual(sequence(1234, 8));
  });

  it('produces different sequences for different seeds', () => {
    expect(sequence(1234, 8)).not.toEqual(sequence(4321, 8));
  });

  it('stays in [0, 1) and advances state', () => {
    const first = nextRandom(createRngState(7));
    const second = nextRandom(first.state);
    expect(first.state).not.toBe(second.state);

    for (const value of sequence(7, 100)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});
