import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ScoreHud } from './ScoreHud';

afterEach(cleanup);

describe('ScoreHud', () => {
  it('renders both sides, rally count, serve indicator, and filled pips', () => {
    const { container } = render(
      <ScoreHud
        playerScore={2}
        rivalScore={1}
        pointsToWin={7}
        rallyCount={4}
        server="player"
      />,
    );

    expect(container.textContent).toContain('YOU');
    expect(container.textContent).toContain('RIVAL');
    expect(container.textContent).toContain('RALLY 04');
    expect(container.textContent).toContain('SERVE: YOU');
    expect(container.querySelectorAll('.pip--filled')).toHaveLength(3);
    expect(container.querySelectorAll('.score-hud__score .score-hud__value')).toHaveLength(2);
  });

  it('announces score state to assistive tech via a polite live region', () => {
    const { container } = render(
      <ScoreHud
        playerScore={2}
        rivalScore={1}
        pointsToWin={7}
        rallyCount={4}
        server="rival"
      />,
    );

    const live = container.querySelector('.sr-only[aria-live="polite"]');
    expect(live?.textContent).toContain('Score: you 2, rival 1.');
    expect(live?.textContent).toContain('Rally 4.');
    expect(live?.textContent).toContain('Rival serve.');
    expect(live?.textContent).toContain('Your racket 100 HP, rival racket 100 HP.');
    expect(container.querySelector('.score-hud__score')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
  });

  it('announces both racket HP values in the live summary (TASK-026)', () => {
    const { container } = render(
      <ScoreHud
        playerScore={3}
        rivalScore={2}
        pointsToWin={7}
        rallyCount={5}
        server="player"
        playerHp={84}
        rivalHp={0}
      />,
    );
    const live = container.querySelector('.sr-only[aria-live="polite"]');
    expect(live?.textContent).toContain('Your racket 84 HP, rival racket 0 HP.');
  });
});
