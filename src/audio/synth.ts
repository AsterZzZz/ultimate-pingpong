export const SFX_IDS = [
  'paddlePop',
  'paddleThump',
  'smashCrack',
  'subBoom',
  'shatterBurst',
  'perfectChime',
  'counterChime',
  'rivalSmash',
  'tableBounce',
  'netHit',
  'floorBounce',
  'shank',
  'scorePlayer',
  'scoreRival',
  'matchWin',
  'matchLose',
  'uiClick',
  'uiBack',
  'serve',
] as const;

export type SfxId = (typeof SFX_IDS)[number];

export const SFX_DURATION_SECONDS: Record<SfxId, number> = {
  paddlePop: 0.09,
  paddleThump: 0.11,
  smashCrack: 0.2,
  subBoom: 0.45,
  shatterBurst: 0.36,
  perfectChime: 0.55,
  counterChime: 0.78,
  rivalSmash: 0.28,
  tableBounce: 0.075,
  netHit: 0.17,
  floorBounce: 0.12,
  shank: 0.15,
  scorePlayer: 0.55,
  scoreRival: 0.45,
  matchWin: 1.0,
  matchLose: 0.9,
  uiClick: 0.055,
  uiBack: 0.085,
  serve: 0.2,
};

const PEAK_TARGET: Record<SfxId, number> = {
  paddlePop: 0.82,
  paddleThump: 0.7,
  smashCrack: 0.95,
  subBoom: 0.95,
  shatterBurst: 0.85,
  perfectChime: 0.8,
  counterChime: 0.85,
  rivalSmash: 0.85,
  tableBounce: 0.7,
  netHit: 0.75,
  floorBounce: 0.65,
  shank: 0.55,
  scorePlayer: 0.78,
  scoreRival: 0.72,
  matchWin: 0.85,
  matchLose: 0.8,
  uiClick: 0.5,
  uiBack: 0.45,
  serve: 0.55,
};

const TWO_PI = Math.PI * 2;

function makeNoise(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state / 0xffffffff) * 2 - 1;
  };
}

function normalize(samples: Float32Array, peak: number, sampleRate: number): void {
  const fadeSamples = Math.min(samples.length, Math.max(1, Math.floor(sampleRate * 0.004)));
  const fadeStart = samples.length - fadeSamples;
  for (let index = fadeStart; index < samples.length; index += 1) {
    const fade = 1 - (index - fadeStart + 1) / fadeSamples;
    samples[index] *= fade;
  }

  let max = 0;
  for (let index = 0; index < samples.length; index += 1) {
    const value = Math.abs(samples[index]);
    if (value > max) {
      max = value;
    }
  }
  if (max > 1e-6) {
    const scale = peak / max;
    for (let index = 0; index < samples.length; index += 1) {
      samples[index] *= scale;
    }
  }
}

function addBell(
  out: Float32Array,
  sampleRate: number,
  frequency: number,
  startSeconds: number,
  decaySeconds: number,
  amplitude: number,
  overtone = 0.28,
): void {
  const startIndex = Math.max(0, Math.floor(startSeconds * sampleRate));
  const omega = TWO_PI * frequency;
  for (let index = startIndex; index < out.length; index += 1) {
    const t = (index - startIndex) / sampleRate;
    const attack = 1 - Math.exp(-t / 0.0009);
    const env = attack * Math.exp(-t / decaySeconds);
    const partial =
      Math.sin(omega * t) + overtone * Math.sin(omega * 2 * t) * Math.exp(-t / (decaySeconds * 0.55));
    out[index] += partial * env * amplitude;
  }
}

/**
 * Pure deterministic SFX synthesis. Every recipe renders a mono Float32Array
 * normalized to its target peak with a short fade-out, independent of Web
 * Audio so recipes can be unit-tested in Node.
 */
export function renderSfx(id: SfxId, sampleRate = 44100): Float32Array {
  const sr = Math.max(8000, Math.floor(sampleRate));
  const duration = SFX_DURATION_SECONDS[id];
  const length = Math.max(1, Math.floor(duration * sr));
  const samples = new Float32Array(length);

  switch (id) {
    case 'paddlePop': {
      const rand = makeNoise(0x1a2b3c4d);
      let phase = 0;
      for (let index = 0; index < length; index += 1) {
        const t = index / sr;
        const frequency = 230 + 330 * Math.exp(-t / 0.018);
        phase += (TWO_PI * frequency) / sr;
        const env = (1 - Math.exp(-t / 0.0007)) * Math.exp(-t / 0.024);
        const click = rand() * Math.exp(-t / 0.003) * 0.18;
        samples[index] = Math.sin(phase) * env + Math.sin(phase * 2) * env * 0.16 + click;
      }
      break;
    }
    case 'paddleThump': {
      const rand = makeNoise(0x1b3c4d5e);
      let phase = 0;
      for (let index = 0; index < length; index += 1) {
        const t = index / sr;
        const frequency = 62 + 46 * Math.exp(-t / 0.026);
        phase += (TWO_PI * frequency) / sr;
        const env = (1 - Math.exp(-t / 0.0015)) * Math.exp(-t / 0.032);
        const body = Math.sin(phase) * env;
        const knock = rand() * Math.exp(-t / 0.006) * 0.14;
        samples[index] = body + Math.sin(phase * 2) * env * 0.12 + knock;
      }
      break;
    }
    case 'smashCrack': {
      const rand = makeNoise(0x2b3c4d5e);
      let phase = 0;
      let prevNoise = 0;
      for (let index = 0; index < length; index += 1) {
        const t = index / sr;
        const frequency = 48 + 190 * Math.exp(-t / 0.045);
        phase += (TWO_PI * frequency) / sr;
        const noise = rand();
        const highPass = noise - prevNoise;
        prevNoise = noise;
        const crackEnv = (1 - Math.exp(-t / 0.0004)) * Math.exp(-t / 0.045);
        const bodyEnv = (1 - Math.exp(-t / 0.0006)) * Math.exp(-t / 0.075);
        samples[index] =
          Math.sin(phase) * bodyEnv * 0.85 +
          highPass * crackEnv * 0.5 +
          noise * Math.exp(-t / 0.012) * 0.22;
      }
      break;
    }
    case 'subBoom': {
      let phase = 0;
      for (let index = 0; index < length; index += 1) {
        const t = index / sr;
        const frequency = 32 + 70 * Math.exp(-t / 0.075);
        phase += (TWO_PI * frequency) / sr;
        const env = (1 - Math.exp(-t / 0.004)) * Math.exp(-t / 0.17);
        samples[index] =
          Math.sin(phase) * env +
          Math.sin(phase * 2) * env * 0.22 * Math.exp(-t / 0.08) +
          Math.sin(phase * 0.5) * env * 0.08;
      }
      break;
    }
    case 'shatterBurst': {
      const rand = makeNoise(0x3c4d5e6f);
      let prevNoise = 0;
      for (let index = 0; index < length; index += 1) {
        const t = index / sr;
        const noise = rand();
        const highPass = noise - prevNoise;
        prevNoise = noise;
        const env = (1 - Math.exp(-t / 0.002)) * Math.exp(-t / 0.1);
        const grain = 0.75 + 0.25 * Math.sin(TWO_PI * 26 * t + 1.3);
        const glass =
          Math.sin(TWO_PI * 2350 * t + 3 * Math.sin(TWO_PI * 37 * t)) * Math.exp(-t / 0.045) * 0.16 +
          Math.sin(TWO_PI * 1720 * t) * Math.exp(-t / 0.07) * 0.12;
        samples[index] = highPass * env * 0.75 * grain + glass;
      }
      break;
    }
    case 'perfectChime': {
      addBell(samples, sr, 880, 0, 0.16, 0.5, 0.24);
      addBell(samples, sr, 1318.5, 0.012, 0.12, 0.28, 0.22);
      addBell(samples, sr, 1760, 0.024, 0.09, 0.18, 0.2);
      addBell(samples, sr, 2637, 0.04, 0.04, 0.08, 0.1);
      break;
    }
    case 'counterChime': {
      addBell(samples, sr, 659.25, 0, 0.22, 0.42, 0.26);
      addBell(samples, sr, 987.77, 0.075, 0.22, 0.4, 0.26);
      addBell(samples, sr, 1318.5, 0.15, 0.22, 0.4, 0.24);
      addBell(samples, sr, 1760, 0.23, 0.26, 0.44, 0.24);
      addBell(samples, sr, 2637, 0.3, 0.12, 0.12, 0.1);
      break;
    }
    case 'rivalSmash': {
      const rand = makeNoise(0x4d5e6f70);
      let phaseA = 0;
      let phaseB = 0;
      for (let index = 0; index < length; index += 1) {
        const t = index / sr;
        const frequency = 240 - 82 * (t / duration);
        phaseA += (TWO_PI * frequency) / sr;
        phaseB += (TWO_PI * (frequency * 1.06)) / sr;
        const env = (1 - Math.exp(-t / 0.004)) * Math.exp(-t / 0.11);
        const tremolo = 0.68 + 0.32 * Math.sin(TWO_PI * 24 * t);
        const grit = Math.sin(phaseA) * 0.7 + Math.sin(phaseA * 3) * 0.14 + Math.sin(phaseB) * 0.35;
        samples[index] = grit * env * tremolo + rand() * env * 0.1;
      }
      break;
    }
    case 'tableBounce': {
      const rand = makeNoise(0x5e6f7081);
      let phase = 0;
      for (let index = 0; index < length; index += 1) {
        const t = index / sr;
        const frequency = 250 + 420 * Math.exp(-t / 0.018);
        phase += (TWO_PI * frequency) / sr;
        const env = (1 - Math.exp(-t / 0.0004)) * Math.exp(-t / 0.012);
        samples[index] = Math.sin(phase) * env + rand() * Math.exp(-t / 0.0025) * 0.14;
      }
      break;
    }
    case 'netHit': {
      const rand = makeNoise(0x6f708192);
      let lowPass = 0;
      let phase = 0;
      for (let index = 0; index < length; index += 1) {
        const t = index / sr;
        const noise = rand();
        lowPass += 0.12 * (noise - lowPass);
        const frequency = 60 + 70 * Math.exp(-t / 0.03);
        phase += (TWO_PI * frequency) / sr;
        const env = (1 - Math.exp(-t / 0.002)) * Math.exp(-t / 0.05);
        samples[index] = lowPass * env * 0.65 + Math.sin(phase) * env * 0.5;
      }
      break;
    }
    case 'floorBounce': {
      const rand = makeNoise(0x708192a3);
      let lowPass = 0;
      let phase = 0;
      for (let index = 0; index < length; index += 1) {
        const t = index / sr;
        lowPass += 0.1 * (rand() - lowPass);
        const frequency = 55 + 60 * Math.exp(-t / 0.03);
        phase += (TWO_PI * frequency) / sr;
        const env = (1 - Math.exp(-t / 0.002)) * Math.exp(-t / 0.04);
        samples[index] = Math.sin(phase) * env + lowPass * env * 0.35;
      }
      break;
    }
    case 'shank': {
      const rand = makeNoise(0x8192a3b4);
      let lowPass = 0;
      let phaseA = 0;
      let phaseB = 0;
      for (let index = 0; index < length; index += 1) {
        const t = index / sr;
        lowPass += 0.08 * (rand() - lowPass);
        const frequency = 170 - 55 * (t / duration);
        phaseA += (TWO_PI * frequency) / sr;
        phaseB += (TWO_PI * (frequency * 0.81)) / sr;
        const env = (1 - Math.exp(-t / 0.004)) * Math.exp(-t / 0.045);
        samples[index] =
          (Math.sin(phaseA) * 0.7 + Math.sin(phaseB) * 0.45 + lowPass * 0.4) * env;
      }
      break;
    }
    case 'scorePlayer': {
      addBell(samples, sr, 523.25, 0, 0.2, 0.45, 0.26);
      addBell(samples, sr, 783.99, 0.085, 0.2, 0.45, 0.24);
      addBell(samples, sr, 1046.5, 0.085, 0.12, 0.14, 0.18);
      break;
    }
    case 'scoreRival': {
      addBell(samples, sr, 329.63, 0, 0.16, 0.45, 0.32);
      addBell(samples, sr, 261.63, 0.085, 0.18, 0.45, 0.3);
      break;
    }
    case 'matchWin': {
      addBell(samples, sr, 523.25, 0, 0.24, 0.4, 0.28);
      addBell(samples, sr, 659.25, 0.1, 0.24, 0.4, 0.28);
      addBell(samples, sr, 783.99, 0.2, 0.24, 0.42, 0.26);
      addBell(samples, sr, 1046.5, 0.32, 0.32, 0.45, 0.26);
      addBell(samples, sr, 1318.5, 0.32, 0.24, 0.16, 0.2);
      break;
    }
    case 'matchLose': {
      addBell(samples, sr, 392, 0, 0.22, 0.42, 0.3);
      addBell(samples, sr, 329.63, 0.13, 0.22, 0.42, 0.3);
      addBell(samples, sr, 261.63, 0.26, 0.24, 0.42, 0.3);
      addBell(samples, sr, 196, 0.4, 0.3, 0.46, 0.26);
      break;
    }
    case 'uiClick': {
      const rand = makeNoise(0x92a3b4c5);
      let phase = 0;
      for (let index = 0; index < length; index += 1) {
        const t = index / sr;
        const frequency = 660 + 260 * Math.exp(-t / 0.01);
        phase += (TWO_PI * frequency) / sr;
        const env = (1 - Math.exp(-t / 0.0003)) * Math.exp(-t / 0.008);
        samples[index] = Math.sin(phase) * env + rand() * Math.exp(-t / 0.0015) * 0.12;
      }
      break;
    }
    case 'uiBack': {
      let phase = 0;
      for (let index = 0; index < length; index += 1) {
        const t = index / sr;
        const frequency = 360 + 180 * Math.exp(-t / 0.02);
        phase += (TWO_PI * frequency) / sr;
        const env = (1 - Math.exp(-t / 0.0005)) * Math.exp(-t / 0.018);
        samples[index] = Math.sin(phase) * env;
      }
      break;
    }
    case 'serve': {
      const rand = makeNoise(0xa3b4c5d6);
      let phase = 0;
      for (let index = 0; index < length; index += 1) {
        const t = index / sr;
        const progress = Math.min(t / duration, 1);
        const swell = Math.sin(Math.PI * progress) ** 2;
        const frequency = 420 + 160 * progress;
        phase += (TWO_PI * frequency) / sr;
        samples[index] = (rand() * 0.65 + Math.sin(phase) * 0.2) * swell;
      }
      break;
    }
  }

  normalize(samples, PEAK_TARGET[id], sr);
  return samples;
}
