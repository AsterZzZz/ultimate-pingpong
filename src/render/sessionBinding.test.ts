import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * TASK-031 regression guard for the local ↔ online session swap.
 *
 * Scene/HUD render components stay mounted across local/online mode changes,
 * so they must read the current `session` prop inside `useFrame`/effects
 * (R3F refreshes callbacks every render) instead of freezing it in
 * `useRef(session)`, which would keep rendering the stale local session during
 * online matches.
 */
const SESSION_CONSUMERS = [
  'src/render/AimReticle.tsx',
  'src/render/Ball.tsx',
  'src/render/CometTrail.tsx',
  'src/render/PlayerRacket.tsx',
  'src/render/RivalRacket.tsx',
  'src/render/RacketHealthBar.tsx',
  'src/render/RacketHpFeedbackLayer.tsx',
  'src/render/PreferredAimMarker.tsx',
  'src/app/TimingFlash.tsx',
  'src/ui/TimingGauge.tsx',
];

describe('session prop binding regression (TASK-031)', () => {
  it('does not freeze the session prop in a one-time ref', () => {
    for (const relative of SESSION_CONSUMERS) {
      const source = readFileSync(resolve(process.cwd(), relative), 'utf8');
      expect(source, `${relative} must not capture session in useRef(session)`).not.toMatch(
        /useRef\s*\(\s*session\s*\)/,
      );
    }
  });

  it('keeps the timing gauge loop bound to the current session', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'src/ui/TimingGauge.tsx'),
      'utf8',
    );
    expect(source).toMatch(/requestAnimationFrame\(tick\)[\s\S]*\},\s*\[session\]\s*\);/);
  });
});
