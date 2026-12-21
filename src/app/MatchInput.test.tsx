import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MatchSession } from '../game/matchSession';
import { createInitialUiState, useUiStore } from './store';

const threeMock = vi.hoisted(() => ({
  camera: {} as unknown,
  gl: { domElement: null as unknown as HTMLCanvasElement },
}));

vi.mock('@react-three/fiber', () => ({
  useThree: (selector: (state: typeof threeMock) => unknown) => selector(threeMock),
}));

import { MatchInput } from './MatchInput';

interface FakeSession {
  nextTick: number;
  queuePlayerCommand: ReturnType<typeof vi.fn>;
  engine: { state: { phase: string } };
  player: { setAim: ReturnType<typeof vi.fn> };
}

function createFakeSession(): FakeSession {
  return {
    nextTick: 10,
    queuePlayerCommand: vi.fn(),
    engine: { state: { phase: 'rally' } },
    player: { setAim: vi.fn() },
  };
}

describe('MatchInput edge cases (TASK-015)', () => {
  let domElement: HTMLCanvasElement;
  let fake: FakeSession;

  beforeEach(() => {
    window.localStorage.clear();
    useUiStore.setState(createInitialUiState());
    useUiStore.getState().startMatch();
    domElement = document.createElement('canvas');
    threeMock.gl.domElement = domElement;
    threeMock.camera = {};
    fake = createFakeSession();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function renderInput() {
    render(<MatchInput session={fake as unknown as MatchSession} />);
  }

  it('ignores repeated pause keys and releases a held Smash when pausing', () => {
    renderInput();

    window.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'ShiftLeft', bubbles: true, cancelable: true }),
    );
    expect(fake.queuePlayerCommand).toHaveBeenCalledWith({ type: 'smashDown', atTick: 10 });

    // Key auto-repeat must not flicker pause on and off.
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        code: 'KeyP',
        repeat: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(useUiStore.getState().paused).toBe(false);

    window.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'KeyP', bubbles: true, cancelable: true }),
    );
    expect(useUiStore.getState().paused).toBe(true);
    expect(fake.queuePlayerCommand).toHaveBeenCalledWith({ type: 'smashUp', atTick: 10 });

    // Releasing Shift while paused still queues a release.
    fake.queuePlayerCommand.mockClear();
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ShiftLeft', bubbles: true }));
    expect(fake.queuePlayerCommand).toHaveBeenCalledWith({ type: 'smashUp', atTick: 10 });

    // Ctrl+P is a browser shortcut, not a pause toggle.
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        code: 'KeyP',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(useUiStore.getState().paused).toBe(true);

    window.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'KeyP', bubbles: true, cancelable: true }),
    );
    expect(useUiStore.getState().paused).toBe(false);
  });

  it('releases Smash on pointercancel and blocks input while context is lost', () => {
    renderInput();

    domElement.dispatchEvent(
      new MouseEvent('pointerdown', { button: 2, bubbles: true, cancelable: true }),
    );
    expect(fake.queuePlayerCommand).toHaveBeenCalledWith({ type: 'smashDown', atTick: 10 });

    window.dispatchEvent(new Event('pointercancel'));
    expect(fake.queuePlayerCommand).toHaveBeenLastCalledWith({ type: 'smashUp', atTick: 10 });

    fake.queuePlayerCommand.mockClear();
    useUiStore.getState().setContextLost(true);
    expect(fake.queuePlayerCommand).toHaveBeenCalledWith({ type: 'smashUp', atTick: 10 });

    fake.queuePlayerCommand.mockClear();
    domElement.dispatchEvent(
      new MouseEvent('pointerdown', { button: 0, bubbles: true, cancelable: true }),
    );
    domElement.dispatchEvent(
      new MouseEvent('pointerdown', { button: 2, bubbles: true, cancelable: true }),
    );
    window.dispatchEvent(new MouseEvent('pointerup', { button: 2, bubbles: true }));
    window.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true }),
    );
    window.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'ShiftLeft', bubbles: true, cancelable: true }),
    );
    window.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'KeyP', bubbles: true, cancelable: true }),
    );
    expect(fake.queuePlayerCommand).not.toHaveBeenCalled();
    expect(useUiStore.getState().paused).toBe(false);

    useUiStore.getState().setContextLost(false);
    window.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true }),
    );
    expect(fake.queuePlayerCommand).toHaveBeenCalledWith({ type: 'swingDown', atTick: 10 });
  });

  it('auto-pauses on blur and tab hide and ignores zero-size pointer moves', () => {
    renderInput();

    vi.spyOn(domElement, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
      width: 0,
      height: 0,
      toJSON: () => ({}),
    } as DOMRect);
    domElement.dispatchEvent(
      new MouseEvent('pointermove', { clientX: 25, clientY: 25, bubbles: true }),
    );
    expect(fake.player.setAim).not.toHaveBeenCalled();

    window.dispatchEvent(new Event('blur'));
    expect(useUiStore.getState().paused).toBe(true);
    expect(fake.queuePlayerCommand).toHaveBeenCalledWith({ type: 'smashUp', atTick: 10 });

    useUiStore.getState().togglePause();
    expect(useUiStore.getState().paused).toBe(false);

    const visibilitySpy = vi
      .spyOn(document, 'visibilityState', 'get')
      .mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(useUiStore.getState().paused).toBe(true);
    visibilitySpy.mockRestore();
  });

  it('does not pause or queue commands outside an active match', () => {
    useUiStore.getState().returnToMenu();
    renderInput();

    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'KeyP', bubbles: true, cancelable: true }),
    );
    window.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true }),
    );
    expect(useUiStore.getState().paused).toBe(false);
    expect(fake.queuePlayerCommand).not.toHaveBeenCalled();
  });
});
