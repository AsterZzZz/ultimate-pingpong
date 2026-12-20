export interface RngStep {
  state: number;
  value: number;
}

/** Normalizes any seed to an unsigned 32-bit PRNG state. */
export function createRngState(seed: number): number {
  return (Number.isFinite(seed) ? Math.trunc(seed) : 1) >>> 0;
}

/** Mulberry32 step: deterministic, fast, and dependency-free. */
export function nextRandom(state: number): RngStep {
  const nextState = ((state >>> 0) + 0x6d2b79f5) >>> 0;
  let t = nextState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { state: nextState, value };
}
