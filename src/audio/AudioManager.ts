import { AUDIO } from '../game/tuning';
import type { GameEvent, HitEvent, ImpactTier } from '../game/types';
import { renderSfx } from './synth';
import type { SfxId } from './synth';

export type AudioImpactPhase = 'idle' | 'freeze' | 'burst' | 'slomo';
export type AudioBus = 'sfx' | 'ui';

export interface AudioFrameState {
  impactActive: boolean;
  impactPhase: AudioImpactPhase;
  impactTier: ImpactTier;
  impactShank: boolean;
  impactSequence: number;
  chargeRatio: number;
}

export interface PlaySfxOptions {
  volume?: number;
  rate?: number;
  pan?: number;
  bus?: AudioBus;
  delaySeconds?: number;
}

export interface AudioDebugState {
  unlocked: boolean;
  paused: boolean;
  ducked: boolean;
  contextState: AudioContextState | 'unavailable' | null;
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
  plays: number;
  lastSfx: string | null;
  activeVoices: number;
  charging: boolean;
  chargeRatio: number;
}

export interface AudioManagerOptions {
  contextFactory?: () => AudioContext | null;
}

interface VoiceSlot {
  gain: GainNode;
  panner: StereoPannerNode | null;
  source: AudioBufferSourceNode | null;
  busy: boolean;
  startedAt: number;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(Math.max(value, 0), 1);
}

function clampPan(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(Math.max(value, -1), 1);
}

function clampRate(value: number): number {
  if (!Number.isFinite(value)) {
    return 1;
  }
  return Math.min(Math.max(value, 0.5), 2);
}

function swallow(result: Promise<unknown> | void): void {
  if (result && typeof result.catch === 'function') {
    void result.catch(() => undefined);
  }
}

function defaultContextFactory(): AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const host = window as typeof window & { webkitAudioContext?: typeof AudioContext };
  const Ctor = window.AudioContext ?? host.webkitAudioContext;
  if (!Ctor) {
    return null;
  }
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

/**
 * Web Audio manager: master limiter, SFX/UI/music buses, pooled one-shot
 * voices with cached synthesized buffers, freeze ducking, burst layer,
 * Smash charge riser, pause suspend/resume, and volume settings.
 *
 * Bundled local recordings (same-origin build assets, no runtime network/CDN
 * calls) decode into reusable buffers via `loadSample` and override their
 * recipes; the procedural synth remains as a decode-race fallback. The
 * context is created lazily on the first user gesture via `unlock()`.
 */
export class AudioManager {
  private readonly contextFactory: () => AudioContext | null;
  private context: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private uiGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private sfxVoices: VoiceSlot[] = [];
  private uiVoices: VoiceSlot[] = [];
  private readonly buffers = new Map<SfxId, AudioBuffer>();
  private readonly sampleBuffers = new Map<string, AudioBuffer>();
  private readonly sampleLoads = new Map<string, Promise<AudioBuffer | null>>();
  private chargeOscillator: OscillatorNode | null = null;
  private chargeGain: GainNode | null = null;
  private chargeLastRatio = -1;
  private chargeActive = false;

  private unlocked = false;
  private paused = false;
  private ducked = false;
  private volumes = {
    master: AUDIO.defaults.masterVolume,
    sfx: AUDIO.defaults.sfxVolume,
    music: AUDIO.defaults.musicVolume,
  };

  private frameImpactSequence = 0;
  private frameDuckHeld = false;
  private frameBurstPlayed = false;

  private plays = 0;
  private lastSfx: string | null = null;

  constructor(options: AudioManagerOptions = {}) {
    this.contextFactory = options.contextFactory ?? defaultContextFactory;
  }

  get isUnlocked(): boolean {
    return this.unlocked;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  get isDucked(): boolean {
    return this.ducked;
  }

  /** Creates/resumes the AudioContext and graph. Call from a user gesture. */
  async unlock(): Promise<boolean> {
    if (this.unlocked && this.context) {
      if (!this.paused && this.context.state === 'suspended') {
        try {
          await this.context.resume();
        } catch {
          // Ignore resume failures; audio stays silent until the next gesture.
        }
      }
      return true;
    }

    let context: AudioContext | null = null;
    try {
      context = this.contextFactory();
    } catch {
      // Unavailable or blocked context stays null.
    }
    if (!context) {
      return false;
    }

    try {
      this.buildGraph(context);
    } catch {
      try {
        swallow(context.close());
      } catch {
        // Ignore close failures for partially built contexts.
      }
      this.context = null;
      return false;
    }

    this.context = context;
    this.unlocked = true;
    this.applyGains(false);
    if (!this.paused && context.state === 'suspended') {
      try {
        await context.resume();
      } catch {
        // Ignore resume failures; the next gesture retries.
      }
    }
    return true;
  }

  setVolumes(masterVolume: number, sfxVolume: number, musicVolume?: number): void {
    this.volumes.master = clamp01(masterVolume);
    this.volumes.sfx = clamp01(sfxVolume);
    if (musicVolume !== undefined) {
      this.volumes.music = clamp01(musicVolume);
    }
    if (this.unlocked) {
      this.applyGains(true);
    }
  }

  /** Freeze ducking: ramp gameplay SFX + music buses down/up. */
  setDucked(ducked: boolean): void {
    if (this.ducked === ducked) {
      return;
    }
    this.ducked = ducked;
    if (this.unlocked) {
      this.applyGains(true);
    }
  }

  /** Pause suspends the AudioContext; resume restores it and bus gains. */
  setPaused(paused: boolean): void {
    if (this.paused === paused) {
      return;
    }
    this.paused = paused;
    const context = this.context;
    if (!context || !this.unlocked) {
      return;
    }

    if (paused) {
      if (this.chargeGain) {
        this.chargeGain.gain.setTargetAtTime(0, context.currentTime, 0.02);
      }
      this.chargeActive = false;
      this.chargeLastRatio = -1;
      if (context.state === 'running') {
        swallow(context.suspend());
      }
    } else {
      if (context.state === 'suspended') {
        swallow(context.resume());
      }
      this.applyGains(true);
    }
  }

  play(id: SfxId, options: PlaySfxOptions = {}): void {
    if (!this.unlocked || !this.context || this.paused) {
      return;
    }
    const buffer = this.getBuffer(this.context, id);
    if (!buffer) {
      return;
    }
    this.playBuffer(buffer, options);
    this.lastSfx = id;
  }

  /** Plays a decoded external sample (e.g. the bundled Smash MP3). */
  playSample(id: string, options: PlaySfxOptions = {}): void {
    if (!this.unlocked || !this.context || this.paused) {
      return;
    }
    const buffer = this.sampleBuffers.get(id);
    if (!buffer) {
      return;
    }
    this.playBuffer(buffer, options);
    this.lastSfx = id;
  }

  /** Registers a pre-decoded sample buffer (also used by `loadSample`). */
  registerSample(id: string, buffer: AudioBuffer): void {
    this.sampleBuffers.set(id, buffer);
  }

  /**
   * Fetches and decodes a bundled local asset into a reusable sample buffer.
   * The asset is imported at build time and served same-origin, so there is no
   * runtime network/CDN fetch. Returns false when the context is unavailable,
   * the fetch fails, or decoding throws.
   */
  async loadSample(id: string, url: string): Promise<boolean> {
    const context = this.context;
    if (!context || !this.unlocked) {
      return false;
    }
    if (this.sampleBuffers.has(id)) {
      return true;
    }
    const buffer = await this.fetchSample(context, url);
    if (!buffer) {
      return false;
    }
    this.sampleBuffers.set(id, buffer);
    return true;
  }

  /**
   * Fetches and decodes one local asset, sharing the in-flight/decoded buffer
   * between aliases (e.g. serve + paddle use the same ping-pong hit recording).
   */
  private fetchSample(
    context: AudioContext,
    url: string,
  ): Promise<AudioBuffer | null> {
    if (typeof context.decodeAudioData !== 'function') {
      return Promise.resolve(null);
    }
    const cached = this.sampleLoads.get(url);
    if (cached) {
      return cached;
    }
    const load = (async (): Promise<AudioBuffer | null> => {
      try {
        const response = await fetch(url);
        if (!response.ok) {
          return null;
        }
        const arrayBuffer = await response.arrayBuffer();
        return await context.decodeAudioData(arrayBuffer);
      } catch {
        return null;
      }
    })();
    this.sampleLoads.set(url, load);
    return load;
  }

  private playBuffer(buffer: AudioBuffer, options: PlaySfxOptions): void {
    const context = this.context;
    if (!context) {
      return;
    }

    const pool = options.bus === 'ui' ? this.uiVoices : this.sfxVoices;
    if (pool.length === 0) {
      return;
    }
    const slot = this.acquireVoice(pool, context.currentTime);
    const delay = Math.max(options.delaySeconds ?? 0, 0);
    const when = context.currentTime + delay;

    let source: AudioBufferSourceNode;
    try {
      source = context.createBufferSource();
    } catch {
      return;
    }
    source.buffer = buffer;
    source.playbackRate.value = clampRate(options.rate ?? 1);

    if (slot.panner) {
      slot.panner.pan.value = clampPan(options.pan ?? 0);
    }

    const gainParam = slot.gain.gain;
    const volume = Math.max(options.volume ?? 1, 0);
    gainParam.cancelScheduledValues(context.currentTime);
    gainParam.setValueAtTime(volume, context.currentTime);

    slot.source = source;
    slot.busy = true;
    slot.startedAt = when;
    source.onended = () => {
      if (slot.source === source) {
        slot.source = null;
        slot.busy = false;
      }
    };

    if (slot.panner) {
      source.connect(slot.panner);
    } else {
      source.connect(slot.gain);
    }
    source.start(when);

    this.plays += 1;
  }

  handleGameEvent(event: GameEvent): void {
    switch (event.type) {
      case 'serve':
        this.play('serve', {
          volume: 0.44,
          pan: event.server === 'player' ? 0.18 : -0.18,
        });
        break;
      case 'bounce': {
        const pan = clampPan((event.pos.x / 1.2) * 0.5);
        if (event.surface === 'table') {
          this.play('tableBounce', { volume: 0.4, pan });
        } else if (event.surface === 'net') {
          this.play('netHit', { volume: 0.72 });
        } else {
          this.play('floorBounce', { volume: 0.35, pan });
        }
        break;
      }
      case 'hit':
        this.playHit(event.hit);
        break;
      case 'point':
        this.play(event.winner === 'player' ? 'scorePlayer' : 'scoreRival', {
          volume: 0.6,
          rate: event.winner === 'player' ? 1 : 0.78,
          delaySeconds: 0.02,
        });
        break;
      case 'matchEnd':
        this.play(event.winner === 'player' ? 'matchWin' : 'matchLose', {
          volume: 0.68,
          delaySeconds: 0.05,
        });
        break;
      case 'racketHp': {
        // TASK-027: heal / drain cues layered softly under hit sounds.
        const pan = event.side === 'player' ? 0.18 : -0.18;
        if (event.cause === 'perfect') {
          if (event.delta > 0) {
            this.play('hpHeal', {
              volume: 0.28 + Math.min(event.delta, 8) * 0.012,
              pan,
            });
          } else {
            this.play('hpHeal', { volume: 0.2, rate: 1.06, pan });
          }
        } else if (event.cause === 'break_reset' || event.cause === 'round_reset') {
          if (event.delta > 0) {
            this.play('hpHeal', { volume: 0.4, rate: 0.82, pan });
          }
        } else if (event.delta < 0) {
          const amount = Math.min(-event.delta, 12);
          const volume =
            event.cause === 'smash_cost' ? 0.26 : 0.27 + amount * 0.014;
          this.play('hpDrain', { volume, pan });
        }
        break;
      }
      case 'racketBreak':
        this.play('racketShatter', {
          volume: 0.88,
          pan: event.side === 'player' ? 0.18 : -0.18,
        });
        break;
      default:
        break;
    }
  }

  /**
   * Per-frame sync: freeze ducking, burst layer on freeze end, and the
   * continuous Smash charge riser. Call once per rendered frame.
   */
  updateFrame(_deltaSeconds: number, state: AudioFrameState): void {
    if (state.impactSequence !== this.frameImpactSequence) {
      this.frameImpactSequence = state.impactSequence;
      this.frameBurstPlayed = false;
    }

    if (state.impactActive) {
      if (state.impactPhase === 'freeze') {
        if (!this.frameDuckHeld) {
          this.frameDuckHeld = true;
          this.setDucked(true);
        }
      } else if (state.impactPhase === 'burst' || state.impactPhase === 'slomo') {
        if (this.frameDuckHeld) {
          this.frameDuckHeld = false;
          this.setDucked(false);
        }
        if (!this.frameBurstPlayed) {
          this.frameBurstPlayed = true;
          this.playBurst(state.impactTier, state.impactShank);
        }
      }
    } else if (this.frameDuckHeld) {
      this.frameDuckHeld = false;
      this.setDucked(false);
    }

    this.updateCharge(state.chargeRatio);
  }

  getDebugState(): AudioDebugState {
    return {
      unlocked: this.unlocked,
      paused: this.paused,
      ducked: this.ducked,
      contextState: this.context ? this.context.state : null,
      masterVolume: this.volumes.master,
      sfxVolume: this.volumes.sfx,
      musicVolume: this.volumes.music,
      plays: this.plays,
      lastSfx: this.lastSfx,
      activeVoices:
        this.sfxVoices.filter((voice) => voice.busy).length +
        this.uiVoices.filter((voice) => voice.busy).length,
      charging: this.chargeActive,
      chargeRatio: Math.max(this.chargeLastRatio, 0),
    };
  }

  dispose(): void {
    if (this.chargeOscillator) {
      try {
        this.chargeOscillator.stop();
      } catch {
        // Already stopped.
      }
      this.chargeOscillator.disconnect();
      this.chargeOscillator = null;
    }
    if (this.chargeGain) {
      this.chargeGain.disconnect();
      this.chargeGain = null;
    }
    for (const pool of [this.sfxVoices, this.uiVoices]) {
      for (const slot of pool) {
        if (slot.source) {
          slot.source.onended = null;
          try {
            slot.source.stop();
          } catch {
            // Already stopped.
          }
          slot.source = null;
        }
        slot.gain.disconnect();
        slot.panner?.disconnect();
      }
    }
    this.sfxVoices = [];
    this.uiVoices = [];
    this.buffers.clear();
    this.sampleBuffers.clear();
    this.sampleLoads.clear();
    this.masterGain?.disconnect();
    this.sfxGain?.disconnect();
    this.uiGain?.disconnect();
    this.musicGain?.disconnect();
    this.limiter?.disconnect();
    this.masterGain = null;
    this.sfxGain = null;
    this.uiGain = null;
    this.musicGain = null;
    this.limiter = null;
    if (this.context) {
      try {
        swallow(this.context.close());
      } catch {
        // Ignore close failures.
      }
      this.context = null;
    }
    this.unlocked = false;
    this.paused = false;
    this.ducked = false;
  }

  private buildGraph(context: AudioContext): void {
    const master = context.createGain();
    const sfx = context.createGain();
    const ui = context.createGain();
    const music = context.createGain();
    const limiter = context.createDynamicsCompressor();

    limiter.threshold.value = AUDIO.limiter.threshold;
    limiter.knee.value = AUDIO.limiter.knee;
    limiter.ratio.value = AUDIO.limiter.ratio;
    limiter.attack.value = AUDIO.limiter.attack;
    limiter.release.value = AUDIO.limiter.release;

    master.connect(limiter);
    limiter.connect(context.destination);
    sfx.connect(master);
    ui.connect(master);
    music.connect(master);

    this.masterGain = master;
    this.sfxGain = sfx;
    this.uiGain = ui;
    this.musicGain = music;
    this.limiter = limiter;

    this.sfxVoices = this.createVoicePool(context, sfx, AUDIO.voices.sfx);
    this.uiVoices = this.createVoicePool(context, ui, AUDIO.voices.ui);

    const oscillator = context.createOscillator();
    oscillator.type = 'triangle';
    oscillator.frequency.value = AUDIO.charge.minFrequency;
    const chargeGain = context.createGain();
    chargeGain.gain.value = 0;
    oscillator.connect(chargeGain);
    chargeGain.connect(sfx);
    oscillator.start();
    this.chargeOscillator = oscillator;
    this.chargeGain = chargeGain;
  }

  private createVoicePool(
    context: AudioContext,
    bus: GainNode,
    count: number,
  ): VoiceSlot[] {
    const slots: VoiceSlot[] = [];
    const supportsPanner = typeof context.createStereoPanner === 'function';
    for (let index = 0; index < count; index += 1) {
      const gain = context.createGain();
      gain.gain.value = 1;
      gain.connect(bus);

      let panner: StereoPannerNode | null = null;
      if (supportsPanner) {
        try {
          panner = context.createStereoPanner();
          panner.pan.value = 0;
          panner.connect(gain);
        } catch {
          panner = null;
        }
      }

      slots.push({
        gain,
        panner,
        source: null,
        busy: false,
        startedAt: 0,
      });
    }
    return slots;
  }

  private acquireVoice(pool: VoiceSlot[], now: number): VoiceSlot {
    let chosen: VoiceSlot | null = null;
    let oldestBusy: VoiceSlot = pool[0];

    for (const slot of pool) {
      if (!slot.busy) {
        chosen = slot;
        break;
      }
      if (slot.startedAt < oldestBusy.startedAt) {
        oldestBusy = slot;
      }
    }

    if (chosen) {
      return chosen;
    }

    // Pool exhausted: steal the oldest voice.
    if (oldestBusy.source) {
      oldestBusy.source.onended = null;
      try {
        oldestBusy.source.stop(now);
      } catch {
        // Source may already be ending.
      }
      oldestBusy.source.disconnect();
      oldestBusy.source = null;
    }
    oldestBusy.busy = false;
    return oldestBusy;
  }

  private getBuffer(context: AudioContext, id: SfxId): AudioBuffer | null {
    // Bundled recorded assets override the synthesized recipe for this ID;
    // the synth stays as the decode-race/offline fallback.
    const sample = this.sampleBuffers.get(id);
    if (sample) {
      return sample;
    }
    const cached = this.buffers.get(id);
    if (cached) {
      return cached;
    }
    const samples = renderSfx(id, context.sampleRate);
    let buffer: AudioBuffer;
    try {
      buffer = context.createBuffer(1, samples.length, context.sampleRate);
    } catch {
      return null;
    }
    buffer.getChannelData(0).set(samples);
    this.buffers.set(id, buffer);
    return buffer;
  }

  private applyGains(smooth: boolean): void {
    const context = this.context;
    if (!context) {
      return;
    }
    const now = context.currentTime;
    const duckFactor = this.ducked ? AUDIO.duck.gain : 1;

    this.setGain(
      this.masterGain,
      this.volumes.master * AUDIO.masterHeadroom,
      now,
      smooth,
      0.015,
    );
    this.setGain(
      this.sfxGain,
      this.volumes.sfx * duckFactor,
      now,
      smooth,
      AUDIO.duck.smoothSeconds,
    );
    this.setGain(this.uiGain, this.volumes.sfx, now, smooth, 0.015);
    this.setGain(
      this.musicGain,
      this.volumes.music * duckFactor,
      now,
      smooth,
      AUDIO.duck.smoothSeconds,
    );
  }

  private setGain(
    node: GainNode | null,
    value: number,
    when: number,
    smooth: boolean,
    timeConstant: number,
  ): void {
    if (!node) {
      return;
    }
    const param = node.gain;
    param.cancelScheduledValues(when);
    if (smooth) {
      param.setTargetAtTime(value, when, timeConstant);
    } else {
      param.setValueAtTime(value, when);
    }
  }

  private playHit(hit: HitEvent): void {
    const pan = hit.side === 'player' ? 0.28 : -0.28;
    const sideRate = hit.side === 'player' ? 1 : 0.82;

    if (hit.grade === 'MISS') {
      this.play('shank', { volume: 0.55, pan, rate: sideRate * 0.84 });
      return;
    }

    // Low paddle-body layer under every valid hit (TASK-012): gives normal
    // returns more weight and keeps power hits from sounding thin.
    const thumpRate = sideRate * (hit.tier === 'SMASH' || hit.tier === 'PERFECT_COUNTER' ? 0.92 : 1);
    this.play('paddleThump', {
      volume: AUDIO.hitThump[hit.tier],
      rate: thumpRate,
      pan,
    });

    switch (hit.tier) {
      case 'PERFECT_RETURN':
        this.playPerfectSample(
          'perfectHit',
          0.72,
          0.46,
          pan * 0.5,
          'perfectClash',
        );
        break;
      case 'SMASH':
        this.playSmash(0.62, pan, false);
        break;
      case 'PERFECT_COUNTER':
        this.playPerfectSample('perfectCounter', 0.42, 0.54, 0, 'counterClash');
        break;
      case 'RIVAL_SMASH':
        this.playSmash(0.56, -0.3, true);
        break;
      default: {
        let rate = 0.88;
        if (hit.grade === 'PERFECT') {
          rate = 1.16;
        } else if (hit.grade === 'GOOD') {
          rate = 1;
        }
        const power = Math.min(Math.max(hit.power, 0), 1);
        this.play('paddlePop', {
          volume: 0.42 + power * 0.3,
          rate: rate * sideRate,
          pan,
        });
        break;
      }
    }
  }

  /**
   * Perfect hits play the Master-provided bundled samples (`TASK-020G`):
   * `perfectHit` for a normal perfect return and `perfectCounter` for a
   * Perfect Counter. Until the sample finishes decoding we fall back to the
   * synthesized metallic clashes so a perfect hit is never silent.
   */
  private playPerfectSample(
    sampleId: 'perfectHit' | 'perfectCounter',
    sampleVolume: number,
    fallbackVolume: number,
    pan: number,
    fallback: SfxId,
  ): void {
    if (this.sampleBuffers.has(sampleId)) {
      this.playSample(sampleId, { volume: sampleVolume, pan });
    } else {
      this.play(fallback, { volume: fallbackVolume, pan });
    }
  }

  /**
   * Player and rival Smashes share the bundled Smash sample (`TASK-020G`),
   * with the pre-TASK-020G synthesized crack/rival sting kept as fallback.
   */
  private playSmash(volume: number, pan: number, rival: boolean): void {
    if (this.sampleBuffers.has('smash')) {
      this.playSample('smash', { volume, pan });
      return;
    }
    if (rival) {
      this.play('rivalSmash', { volume: 0.85, pan });
      this.play('smashCrack', { volume: 0.55, rate: 0.8, pan });
    } else {
      this.play('smashCrack', { volume: 0.9, pan });
    }
  }

  private playBurst(tier: ImpactTier, shank: boolean): void {
    const mix = shank ? AUDIO.shankBurst : AUDIO.burst[tier];
    if (mix.boom > 0) {
      this.play('subBoom', {
        volume: mix.boom,
        rate: tier === 'PERFECT_COUNTER' ? 1.05 : 1,
      });
    }
    if (mix.shatter > 0) {
      this.play('shatterBurst', { volume: mix.shatter });
    }
    if (mix.chime > 0) {
      this.play('perfectClash', {
        volume: mix.chime,
        rate: 1.3,
        delaySeconds: 0.02,
      });
    }
  }

  private updateCharge(ratioInput: number): void {
    const context = this.context;
    if (
      !context ||
      !this.unlocked ||
      !this.chargeOscillator ||
      !this.chargeGain
    ) {
      return;
    }

    const ratio = this.paused
      ? 0
      : clamp01(Number.isFinite(ratioInput) ? ratioInput : 0);
    const active = ratio > 0.015;
    if (
      Math.abs(ratio - this.chargeLastRatio) < 0.004 &&
      active === this.chargeActive
    ) {
      return;
    }

    this.chargeLastRatio = ratio;
    this.chargeActive = active;
    const config = AUDIO.charge;
    const now = context.currentTime;
    const frequency = active
      ? config.minFrequency + (config.maxFrequency - config.minFrequency) * ratio ** 1.3
      : config.minFrequency;
    const gain = active
      ? config.minGain + (config.maxGain - config.minGain) * ratio
      : 0;

    this.chargeOscillator.frequency.setTargetAtTime(
      frequency,
      now,
      config.smoothSeconds,
    );
    this.chargeGain.gain.setTargetAtTime(gain, now, config.smoothSeconds);
  }
}
