import { describe, expect, it, vi } from 'vitest';
import { AUDIO } from '../game/tuning';
import type { GameEvent, HitEvent, ImpactTier } from '../game/types';
import { AudioManager } from './AudioManager';
import type { AudioFrameState } from './AudioManager';
import { SFX_DURATION_SECONDS } from './synth';

class FakeParam {
  value = 0;
  calls: Array<{ type: string; value: number }> = [];

  cancelScheduledValues(): void {
    this.calls.push({ type: 'cancel', value: 0 });
  }

  setValueAtTime(value: number): FakeParam {
    this.value = value;
    this.calls.push({ type: 'set', value });
    return this;
  }

  setTargetAtTime(value: number): FakeParam {
    this.value = value;
    this.calls.push({ type: 'target', value });
    return this;
  }

  get lastValue(): number | null {
    return this.calls.length > 0 ? this.calls[this.calls.length - 1].value : null;
  }
}

class FakeNode {
  connections: unknown[] = [];
  disconnected = false;

  connect(node: unknown): void {
    this.connections.push(node);
  }

  disconnect(): void {
    this.disconnected = true;
  }
}

class FakeGain extends FakeNode {
  gain = new FakeParam();
}

class FakeCompressor extends FakeNode {
  threshold = new FakeParam();
  knee = new FakeParam();
  ratio = new FakeParam();
  attack = new FakeParam();
  release = new FakeParam();
}

class FakeBuffer {
  numberOfChannels: number;
  length: number;
  sampleRate: number;
  duration: number;
  private readonly channel: Float32Array;

  constructor(channels: number, length: number, sampleRate: number) {
    this.numberOfChannels = channels;
    this.length = length;
    this.sampleRate = sampleRate;
    this.duration = length / sampleRate;
    this.channel = new Float32Array(length);
  }

  getChannelData(): Float32Array {
    return this.channel;
  }
}

class FakeSource extends FakeNode {
  buffer: FakeBuffer | null = null;
  playbackRate = new FakeParam();
  onended: (() => void) | null = null;
  startedAt: number | null = null;
  stopped = false;

  start(when: number): void {
    this.startedAt = when;
  }

  stop(): void {
    this.stopped = true;
  }
}

class FakeOscillator extends FakeNode {
  type = 'sine';
  frequency = new FakeParam();
  started = false;
  stopped = false;

  start(): void {
    this.started = true;
  }

  stop(): void {
    this.stopped = true;
  }
}

class FakePanner extends FakeNode {
  pan = new FakeParam();
}

class FakeAudioContext {
  state: AudioContextState = 'suspended';
  sampleRate = 48000;
  currentTime = 0;
  destination = new FakeNode();
  gains: FakeGain[] = [];
  compressors: FakeCompressor[] = [];
  sources: FakeSource[] = [];
  oscillators: FakeOscillator[] = [];
  panners: FakePanner[] = [];
  bufferLengths: number[] = [];
  resumeCalls = 0;
  suspendCalls = 0;
  closeCalls = 0;

  createGain(): FakeGain {
    const node = new FakeGain();
    this.gains.push(node);
    return node;
  }

  createDynamicsCompressor(): FakeCompressor {
    const node = new FakeCompressor();
    this.compressors.push(node);
    return node;
  }

  createBufferSource(): FakeSource {
    const node = new FakeSource();
    this.sources.push(node);
    return node;
  }

  createBuffer(_channels: number, length: number, sampleRate: number): FakeBuffer {
    this.bufferLengths.push(length);
    return new FakeBuffer(_channels, length, sampleRate);
  }

  createOscillator(): FakeOscillator {
    const node = new FakeOscillator();
    this.oscillators.push(node);
    return node;
  }

  createStereoPanner(): FakePanner {
    const node = new FakePanner();
    this.panners.push(node);
    return node;
  }

  resume(): Promise<void> {
    this.resumeCalls += 1;
    this.state = 'running';
    return Promise.resolve();
  }

  suspend(): Promise<void> {
    this.suspendCalls += 1;
    this.state = 'suspended';
    return Promise.resolve();
  }

  close(): Promise<void> {
    this.closeCalls += 1;
    this.state = 'closed';
    return Promise.resolve();
  }
}

function createManager(): { manager: AudioManager; ctx: FakeAudioContext } {
  const ctx = new FakeAudioContext();
  const manager = new AudioManager({
    contextFactory: () => ctx as unknown as AudioContext,
  });
  return { manager, ctx };
}

function busGains(ctx: FakeAudioContext) {
  return {
    master: ctx.gains[0],
    sfx: ctx.gains[1],
    ui: ctx.gains[2],
    music: ctx.gains[3],
    charge: ctx.gains[ctx.gains.length - 1],
  };
}

function frameState(overrides: Partial<AudioFrameState> = {}): AudioFrameState {
  return {
    impactActive: false,
    impactPhase: 'idle',
    impactTier: 'NORMAL',
    impactShank: false,
    impactSequence: 0,
    chargeRatio: 0,
    ...overrides,
  };
}

function hitEvent(overrides: Partial<HitEvent> = {}): HitEvent {
  return {
    tick: 10,
    side: 'player',
    shot: 'RETURN',
    grade: 'GOOD',
    tier: 'NORMAL',
    power: 0.5,
    contact: { x: 0, y: 0.6, z: 1.9 },
    aimTarget: { x: 0, y: 0, z: -0.8 },
    incomingSmash: false,
    aimPrecision: 0,
    ...overrides,
  };
}

function hitEventForTier(tier: ImpactTier): HitEvent {
  if (tier === 'SMASH') {
    return hitEvent({ tier, shot: 'SMASH', grade: 'GOOD' });
  }
  if (tier === 'RIVAL_SMASH') {
    return hitEvent({ tier, side: 'rival', shot: 'SMASH', grade: 'PERFECT' });
  }
  if (tier === 'PERFECT_RETURN' || tier === 'PERFECT_COUNTER') {
    return hitEvent({ tier, grade: 'PERFECT', incomingSmash: tier === 'PERFECT_COUNTER' });
  }
  return hitEvent({ tier });
}

describe('AudioManager', () => {
  it('stays silent without Web Audio support', async () => {
    const manager = new AudioManager({ contextFactory: () => null });
    expect(await manager.unlock()).toBe(false);
    manager.play('uiClick');
    manager.handleGameEvent({ type: 'serve', server: 'player', tick: 0 });
    expect(manager.getDebugState().unlocked).toBe(false);
    expect(manager.getDebugState().plays).toBe(0);
  });

  it('builds the limiter graph and applies default volumes on unlock', async () => {
    const { manager, ctx } = createManager();

    expect(await manager.unlock()).toBe(true);
    expect(manager.isUnlocked).toBe(true);
    expect(ctx.resumeCalls).toBe(1);
    expect(ctx.state).toBe('running');

    expect(ctx.compressors).toHaveLength(1);
    const limiter = ctx.compressors[0];
    expect(limiter.threshold.value).toBe(AUDIO.limiter.threshold);
    expect(limiter.knee.value).toBe(AUDIO.limiter.knee);
    expect(limiter.ratio.value).toBe(AUDIO.limiter.ratio);
    expect(limiter.attack.value).toBe(AUDIO.limiter.attack);
    expect(limiter.release.value).toBe(AUDIO.limiter.release);
    expect(limiter.connections).toContain(ctx.destination);

    // Buses (master, sfx, ui, music) + pooled voice gains + charge gain.
    expect(ctx.gains).toHaveLength(
      4 + AUDIO.voices.sfx + AUDIO.voices.ui + 1,
    );
    expect(ctx.panners).toHaveLength(AUDIO.voices.sfx + AUDIO.voices.ui);
    expect(ctx.oscillators).toHaveLength(1);
    expect(ctx.oscillators[0].started).toBe(true);

    const buses = busGains(ctx);
    expect(buses.master.gain.value).toBeCloseTo(
      AUDIO.defaults.masterVolume * AUDIO.masterHeadroom,
      5,
    );
    expect(buses.sfx.gain.value).toBeCloseTo(AUDIO.defaults.sfxVolume, 5);
    expect(buses.ui.gain.value).toBeCloseTo(AUDIO.defaults.sfxVolume, 5);
    expect(buses.music.gain.value).toBeCloseTo(AUDIO.defaults.musicVolume, 5);
    expect(buses.sfx.connections).toContain(buses.master);
    expect(buses.ui.connections).toContain(buses.master);
    expect(buses.music.connections).toContain(buses.master);
    expect(buses.master.connections).toContain(limiter);

    // Unlocking again reuses the same graph.
    await manager.unlock();
    expect(ctx.gains).toHaveLength(4 + AUDIO.voices.sfx + AUDIO.voices.ui + 1);
  });

  it('plays buffered recipes through a fixed pooled voice set', async () => {
    const { manager, ctx } = createManager();
    await manager.unlock();
    const buses = busGains(ctx);
    const initialGains = ctx.gains.length;

    manager.play('paddlePop', { volume: 0.6, rate: 1.2, pan: 0.3 });
    expect(ctx.sources).toHaveLength(1);
    const first = ctx.sources[0];
    expect(first.buffer?.length).toBe(
      Math.floor(SFX_DURATION_SECONDS.paddlePop * ctx.sampleRate),
    );
    expect(first.playbackRate.value).toBe(1.2);
    expect(first.startedAt).toBe(0);
    expect(first.connections).toContain(ctx.panners[0]);
    expect(ctx.panners[0].pan.value).toBe(0.3);
    expect(ctx.gains[4].gain.value).toBe(0.6);
    expect(ctx.gains[4].connections).toContain(buses.sfx);
    expect(manager.getDebugState().plays).toBe(1);
    expect(manager.getDebugState().lastSfx).toBe('paddlePop');

    // Same recipe reuses the cached AudioBuffer.
    manager.play('paddlePop');
    expect(ctx.bufferLengths).toHaveLength(1);
    manager.play('subBoom', { delaySeconds: 0.05 });
    expect(ctx.bufferLengths).toHaveLength(2);
    expect(ctx.sources[2].startedAt).toBeCloseTo(0.05, 5);

    for (let index = 0; index < 40; index += 1) {
      manager.play('tableBounce');
    }
    expect(ctx.gains).toHaveLength(initialGains);
    expect(ctx.sources).toHaveLength(43);
    expect(manager.getDebugState().plays).toBe(43);
  });

  it('routes the synthesized palette from game events and hit tiers', async () => {
    const { manager } = createManager();
    await manager.unlock();

    const expectEvent = (event: GameEvent, expected: string, playsAdded: number) => {
      const before = manager.getDebugState().plays;
      manager.handleGameEvent(event);
      expect(manager.getDebugState().lastSfx).toBe(expected);
      expect(manager.getDebugState().plays).toBe(before + playsAdded);
    };

    expectEvent({ type: 'serve', server: 'player', tick: 1 }, 'serve', 1);
    expectEvent(
      { type: 'bounce', surface: 'table', side: 'rival', pos: { x: 0, y: 0, z: 0 }, tick: 2 },
      'tableBounce',
      1,
    );
    expectEvent(
      { type: 'bounce', surface: 'net', side: null, pos: { x: 0, y: 0, z: 0 }, tick: 3 },
      'netHit',
      1,
    );
    expectEvent(
      { type: 'bounce', surface: 'floor', side: null, pos: { x: 0, y: 0, z: 0 }, tick: 4 },
      'floorBounce',
      1,
    );

    expectEvent({ type: 'hit', hit: hitEvent() }, 'paddlePop', 2);
    expectEvent(
      { type: 'hit', hit: hitEvent({ grade: 'MISS', tier: 'NORMAL' }) },
      'shank',
      1,
    );
    expectEvent({ type: 'hit', hit: hitEventForTier('SMASH') }, 'smashCrack', 2);
    expectEvent({ type: 'hit', hit: hitEventForTier('PERFECT_RETURN') }, 'perfectClash', 2);
    expectEvent({ type: 'hit', hit: hitEventForTier('PERFECT_COUNTER') }, 'counterClash', 2);
    expectEvent({ type: 'hit', hit: hitEventForTier('RIVAL_SMASH') }, 'smashCrack', 3);

    expectEvent(
      {
        type: 'point',
        winner: 'player',
        reason: 'floor',
        score: { player: 1, rival: 0 },
        tick: 5,
      },
      'scorePlayer',
      1,
    );
    expectEvent(
      {
        type: 'point',
        winner: 'rival',
        reason: 'out',
        score: { player: 1, rival: 1 },
        tick: 6,
      },
      'scoreRival',
      1,
    );
    expectEvent(
      {
        type: 'matchEnd',
        winner: 'player',
        score: { player: 7, rival: 3 },
        tick: 7,
      },
      'matchWin',
      1,
    );
    expectEvent(
      {
        type: 'matchEnd',
        winner: 'rival',
        score: { player: 2, rival: 7 },
        tick: 8,
      },
      'matchLose',
      1,
    );
  });

  it('cues racket HP heal, drain, refill, and shatter events (TASK-027)', async () => {
    const { manager, ctx } = createManager();
    await manager.unlock();

    const plays = () => manager.getDebugState().plays;
    const before = plays();
    manager.handleGameEvent({
      type: 'racketHp',
      side: 'player',
      hp: 100,
      delta: 8,
      cause: 'perfect',
      tick: 1,
    });
    expect(manager.getDebugState().lastSfx).toBe('hpHeal');
    expect(plays()).toBe(before + 1);

    manager.handleGameEvent({
      type: 'racketHp',
      side: 'player',
      hp: 88,
      delta: -12,
      cause: 'missed_return',
      tick: 2,
    });
    expect(manager.getDebugState().lastSfx).toBe('hpDrain');
    expect(plays()).toBe(before + 2);

    manager.handleGameEvent({
      type: 'racketHp',
      side: 'rival',
      hp: 100,
      delta: 100,
      cause: 'break_reset',
      tick: 3,
    });
    expect(manager.getDebugState().lastSfx).toBe('hpHeal');
    expect(plays()).toBe(before + 3);

    manager.handleGameEvent({
      type: 'racketBreak',
      side: 'rival',
      tick: 4,
      cause: 'shank',
    });
    expect(manager.getDebugState().lastSfx).toBe('racketShatter');
    expect(plays()).toBe(before + 4);

    // No cue for a zero-delta round reset.
    manager.handleGameEvent({
      type: 'racketHp',
      side: 'player',
      hp: 100,
      delta: 0,
      cause: 'round_reset',
      tick: 5,
    });
    expect(plays()).toBe(before + 4);

    // A decoded glass-smash sample overrides the synth fallback for the shatter.
    const decoded = { id: 'decoded' } as unknown as AudioBuffer;
    manager.registerSample('racketShatter', decoded);
    manager.handleGameEvent({
      type: 'racketBreak',
      side: 'player',
      tick: 6,
      cause: 'good',
    });
    expect(manager.getDebugState().lastSfx).toBe('racketShatter');
    expect(ctx.sources[ctx.sources.length - 1].buffer).toBe(decoded);
  });

  it('layers the paddle-body thump under every valid hit but not under shanks', async () => {
    const { manager, ctx } = createManager();
    await manager.unlock();

    manager.handleGameEvent({ type: 'hit', hit: hitEvent({ tier: 'NORMAL' }) });
    expect(ctx.sources.map((source) => source.playbackRate.value)).toEqual([1, 1]);

    manager.handleGameEvent({ type: 'hit', hit: hitEventForTier('SMASH') });
    expect(manager.getDebugState().plays).toBe(4);

    const playsBeforeShank = manager.getDebugState().plays;
    manager.handleGameEvent({
      type: 'hit',
      hit: hitEvent({ grade: 'MISS', tier: 'NORMAL' }),
    });
    expect(manager.getDebugState().plays).toBe(playsBeforeShank + 1);
    expect(manager.getDebugState().lastSfx).toBe('shank');

    // Each valid hit starts with the thump layer before the signature sound.
    const thumpVolumes = AUDIO.hitThump;
    expect(thumpVolumes.PERFECT_COUNTER).toBeGreaterThan(thumpVolumes.PERFECT_RETURN);
    expect(thumpVolumes.SMASH).toBeGreaterThan(thumpVolumes.NORMAL);
  });

  it('lowers the perfect-hit signature and burst volumes (TASK-020B)', async () => {
    const { manager, ctx } = createManager();
    await manager.unlock();

    manager.handleGameEvent({ type: 'hit', hit: hitEventForTier('PERFECT_RETURN') });
    const returnVolumes = ctx.gains.slice(4, 6).map((gain) => gain.gain.value);
    expect(returnVolumes[0]).toBeCloseTo(AUDIO.hitThump.PERFECT_RETURN, 6);
    expect(returnVolumes[1]).toBeLessThanOrEqual(0.5);
    expect(returnVolumes[1]).toBeGreaterThan(0.2);

    const { manager: counterManager, ctx: counterCtx } = createManager();
    await counterManager.unlock();
    counterManager.handleGameEvent({
      type: 'hit',
      hit: hitEventForTier('PERFECT_COUNTER'),
    });
    const counterVolumes = counterCtx.gains.slice(4, 6).map((gain) => gain.gain.value);
    expect(counterVolumes[0]).toBeCloseTo(AUDIO.hitThump.PERFECT_COUNTER, 6);
    expect(counterVolumes[1]).toBeLessThanOrEqual(0.55);
    expect(counterVolumes[1]).toBeGreaterThan(0.2);

    expect(AUDIO.burst.PERFECT_RETURN.boom).toBeLessThanOrEqual(0.4);
    expect(AUDIO.burst.PERFECT_COUNTER.boom).toBeLessThanOrEqual(0.75);
    expect(AUDIO.burst.PERFECT_COUNTER.shatter).toBeLessThanOrEqual(0.65);
    expect(AUDIO.burst.PERFECT_COUNTER.chime).toBeLessThanOrEqual(0.22);
  });

  it('plays the bundled Smash and perfect samples once loaded (TASK-020G)', async () => {
    const { manager, ctx } = createManager();
    await manager.unlock();

    // No samples yet: fall back to the synthesized clashes/crack.
    manager.handleGameEvent({ type: 'hit', hit: hitEventForTier('PERFECT_RETURN') });
    expect(manager.getDebugState().lastSfx).toBe('perfectClash');

    const smashSample = { id: 'smash' } as unknown as AudioBuffer;
    const perfectSample = { id: 'perfectHit' } as unknown as AudioBuffer;
    const counterSample = { id: 'perfectCounter' } as unknown as AudioBuffer;
    manager.registerSample('smash', smashSample);
    manager.registerSample('perfectHit', perfectSample);
    manager.registerSample('perfectCounter', counterSample);

    const before = ctx.sources.length;
    manager.handleGameEvent({ type: 'hit', hit: hitEventForTier('PERFECT_RETURN') });
    expect(ctx.sources.length).toBe(before + 2); // thump + perfect sample
    expect(ctx.sources[ctx.sources.length - 1].buffer).toBe(perfectSample);
    expect(manager.getDebugState().lastSfx).toBe('perfectHit');

    const beforeCounter = ctx.sources.length;
    manager.handleGameEvent({ type: 'hit', hit: hitEventForTier('PERFECT_COUNTER') });
    expect(ctx.sources.length).toBe(beforeCounter + 2); // thump + counter sample
    expect(ctx.sources[ctx.sources.length - 1].buffer).toBe(counterSample);
    expect(manager.getDebugState().lastSfx).toBe('perfectCounter');

    const beforeSmash = ctx.sources.length;
    manager.handleGameEvent({ type: 'hit', hit: hitEventForTier('SMASH') });
    expect(ctx.sources.length).toBe(beforeSmash + 2); // thump + smash sample
    expect(ctx.sources[ctx.sources.length - 1].buffer).toBe(smashSample);
    expect(manager.getDebugState().lastSfx).toBe('smash');

    const beforeRivalSmash = ctx.sources.length;
    manager.handleGameEvent({ type: 'hit', hit: hitEventForTier('RIVAL_SMASH') });
    expect(ctx.sources.length).toBe(beforeRivalSmash + 2); // thump + smash sample
    expect(ctx.sources[ctx.sources.length - 1].buffer).toBe(smashSample);
  });

  it('overrides synthesized SfxIDs with recorded samples and shares URL loads (TASK-020G)', async () => {
    const { manager, ctx } = createManager();
    await manager.unlock();

    const decoded = { id: 'decoded' } as unknown as AudioBuffer;
    Object.assign(ctx, {
      decodeAudioData: vi.fn(async () => decoded),
    });
    const fetchMock = vi.fn(async () => ({
      ok: true,
      arrayBuffer: async () => new ArrayBuffer(8),
    }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await Promise.all([
        manager.loadSample('paddlePop', 'http://localhost/hit.mp3'),
        manager.loadSample('serve', 'http://localhost/hit.mp3'),
      ]);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(manager.getDebugState().lastSfx).toBeNull();

      manager.play('paddlePop');
      expect(ctx.sources[ctx.sources.length - 1].buffer).toBe(decoded);
      expect(ctx.bufferLengths).toHaveLength(0);
      manager.play('serve');
      expect(ctx.sources[ctx.sources.length - 1].buffer).toBe(decoded);

      manager.registerSample('tableBounce', decoded);
      manager.handleGameEvent({
        type: 'bounce',
        surface: 'table',
        side: 'rival',
        pos: { x: 0, y: 0, z: 0 },
        tick: 1,
      });
      expect(ctx.sources[ctx.sources.length - 1].buffer).toBe(decoded);
      expect(manager.getDebugState().lastSfx).toBe('tableBounce');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('skips loading a sample when the context cannot decode audio data', async () => {
    const { manager } = createManager();
    await manager.unlock();
    await expect(
      manager.loadSample('perfectHit', 'http://example.invalid/parry.mp3'),
    ).resolves.toBe(false);
  });

  it('ducks during freeze and fires the tier burst layer when the burst begins', async () => {
    const { manager, ctx } = createManager();
    await manager.unlock();
    const buses = busGains(ctx);
    const sfxUnducked = AUDIO.defaults.sfxVolume;
    const sfxDucked = sfxUnducked * AUDIO.duck.gain;

    manager.updateFrame(0.016, frameState({ impactActive: true, impactPhase: 'freeze', impactSequence: 1, impactTier: 'PERFECT_COUNTER' }));
    expect(manager.isDucked).toBe(true);
    expect(buses.sfx.gain.lastValue).toBeCloseTo(sfxDucked, 5);
    expect(buses.ui.gain.lastValue).toBeCloseTo(sfxUnducked, 5);
    expect(manager.getDebugState().plays).toBe(0);

    manager.updateFrame(0.016, frameState({ impactActive: true, impactPhase: 'burst', impactSequence: 1, impactTier: 'PERFECT_COUNTER' }));
    expect(manager.isDucked).toBe(false);
    expect(buses.sfx.gain.lastValue).toBeCloseTo(sfxUnducked, 5);
    expect(manager.getDebugState().plays).toBe(3);
    expect(manager.getDebugState().lastSfx).toBe('perfectClash');

    manager.updateFrame(0.016, frameState({ impactActive: true, impactPhase: 'slomo', impactSequence: 1, impactTier: 'PERFECT_COUNTER' }));
    expect(manager.getDebugState().plays).toBe(3);

    manager.updateFrame(0.016, frameState({ impactSequence: 1 }));
    expect(manager.isDucked).toBe(false);

    manager.updateFrame(0.016, frameState({ impactActive: true, impactPhase: 'burst', impactSequence: 2, impactTier: 'NORMAL' }));
    expect(manager.isDucked).toBe(false);
    expect(manager.getDebugState().plays).toBe(4);
    expect(manager.getDebugState().lastSfx).toBe('subBoom');
  });

  it('drives the charge riser from the Smash charge ratio and releases cleanly', async () => {
    const { manager, ctx } = createManager();
    await manager.unlock();
    const oscillator = ctx.oscillators[0];
    const charge = busGains(ctx).charge;

    manager.updateFrame(0.016, frameState({ chargeRatio: 0.5 }));
    expect(oscillator.frequency.value).toBeGreaterThan(AUDIO.charge.minFrequency);
    expect(oscillator.frequency.value).toBeLessThan(AUDIO.charge.maxFrequency);
    expect(charge.gain.value).toBeCloseTo(
      AUDIO.charge.minGain + (AUDIO.charge.maxGain - AUDIO.charge.minGain) * 0.5,
      5,
    );
    const callsAfterCharge = oscillator.frequency.calls.length;

    manager.updateFrame(0.016, frameState({ chargeRatio: 0.5 }));
    expect(oscillator.frequency.calls.length).toBe(callsAfterCharge);

    manager.updateFrame(0.016, frameState({ chargeRatio: 0 }));
    expect(oscillator.frequency.value).toBe(AUDIO.charge.minFrequency);
    expect(charge.gain.value).toBe(0);
  });

  it('suspends audio while paused and restores it on resume', async () => {
    const { manager, ctx } = createManager();
    await manager.unlock();
    manager.play('uiClick');
    const playsBeforePause = manager.getDebugState().plays;

    manager.setPaused(true);
    expect(manager.isPaused).toBe(true);
    expect(ctx.suspendCalls).toBe(1);
    expect(ctx.state).toBe('suspended');

    manager.play('subBoom');
    expect(manager.getDebugState().plays).toBe(playsBeforePause);

    manager.setPaused(false);
    expect(manager.isPaused).toBe(false);
    expect(ctx.resumeCalls).toBe(2);
    expect(ctx.state).toBe('running');

    manager.play('subBoom');
    expect(manager.getDebugState().plays).toBe(playsBeforePause + 1);
  });

  it('clamps volume settings and applies the duck multiplier to SFX', async () => {
    const { manager, ctx } = createManager();
    await manager.unlock();
    const buses = busGains(ctx);

    manager.setDucked(true);
    manager.setVolumes(2, -1);
    expect(manager.getDebugState().masterVolume).toBe(1);
    expect(manager.getDebugState().sfxVolume).toBe(0);
    expect(buses.master.gain.lastValue).toBeCloseTo(AUDIO.masterHeadroom, 5);
    expect(buses.sfx.gain.lastValue).toBeCloseTo(0, 5);

    manager.setVolumes(0.5, 0.8);
    expect(buses.master.gain.lastValue).toBeCloseTo(0.5 * AUDIO.masterHeadroom, 5);
    expect(buses.sfx.gain.lastValue).toBeCloseTo(0.8 * AUDIO.duck.gain, 5);
    expect(buses.ui.gain.lastValue).toBeCloseTo(0.8, 5);
    expect(buses.music.gain.lastValue).toBeCloseTo(
      AUDIO.defaults.musicVolume * AUDIO.duck.gain,
      5,
    );
  });

  it('stops voices and closes the context on dispose', async () => {
    const { manager, ctx } = createManager();
    await manager.unlock();
    manager.play('tableBounce');
    manager.dispose();
    expect(ctx.closeCalls).toBe(1);
    expect(ctx.oscillators[0].stopped).toBe(true);
    expect(manager.getDebugState().unlocked).toBe(false);
  });
});
