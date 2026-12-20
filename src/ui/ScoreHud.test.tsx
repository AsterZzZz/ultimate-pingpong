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
  });
});
