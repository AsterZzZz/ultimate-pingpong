import { AUDIO } from '../game/tuning';

/**
 * Versioned local persistence for settings and records (TASK-010).
 * Reads/writes go through `localStorage` with schema validation and try/catch
 * guards so corrupt or unavailable storage always falls back to defaults.
 */

export const STORAGE_VERSION = 1 as const;

export const SETTINGS_STORAGE_KEY = 'ultimate-pingpong.settings';
export const RECORDS_STORAGE_KEY = 'ultimate-pingpong.records';

export type QualitySetting = 'auto' | 'low' | 'high';
export type ReticleStyle = 'minimal' | 'bold';

export const RETICLE_SIZE_MIN = 0.6;
export const RETICLE_SIZE_MAX = 1.6;
/** TASK-022B: Fog Distance multiplier range (1 = base fog range 11–40). */
export const FOG_DISTANCE_MIN = 0.65;
export const FOG_DISTANCE_MAX = 1.35;

export interface PersistedSettings {
  version: typeof STORAGE_VERSION;
  masterVolume: number;
  sfxVolume: number;
  reducedMotion: boolean;
  timingFlash: boolean;
  quality: QualitySetting;
  reticleStyle: ReticleStyle;
  reticleSize: number;
  coachHints: boolean;
  fogDistance: number;
}

export interface PersistedRecords {
  version: typeof STORAGE_VERSION;
  winStreak: number;
  bestStreak: number;
  matchesPlayed: number;
  wins: number;
}

export const DEFAULT_SETTINGS: PersistedSettings = {
  version: STORAGE_VERSION,
  masterVolume: AUDIO.defaults.masterVolume,
  sfxVolume: AUDIO.defaults.sfxVolume,
  reducedMotion: false,
  timingFlash: true,
  quality: 'auto',
  reticleStyle: 'minimal',
  reticleSize: 1,
  coachHints: true,
  fogDistance: 1,
};

export const DEFAULT_RECORDS: PersistedRecords = {
  version: STORAGE_VERSION,
  winStreak: 0,
  bestStreak: 0,
  matchesPlayed: 0,
  wins: 0,
};

const QUALITY_VALUES: readonly QualitySetting[] = ['auto', 'low', 'high'];
const RETICLE_STYLE_VALUES: readonly ReticleStyle[] = ['minimal', 'bold'];

function getLocalStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') {
      return null;
    }
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampUnit(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(Math.max(value, 0), 1);
}

function readBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function readQuality(value: unknown, fallback: QualitySetting): QualitySetting {
  return typeof value === 'string' && QUALITY_VALUES.includes(value as QualitySetting)
    ? (value as QualitySetting)
    : fallback;
}

function readReticleStyle(value: unknown, fallback: ReticleStyle): ReticleStyle {
  return typeof value === 'string' && RETICLE_STYLE_VALUES.includes(value as ReticleStyle)
    ? (value as ReticleStyle)
    : fallback;
}

function clampRange(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(Math.max(value, min), max);
}

function readCount(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(0, Math.trunc(value));
}

function readVersioned(storage: Storage | null, key: string): Record<string, unknown> | null {
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(key);
    if (raw === null) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== STORAGE_VERSION) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeVersioned(storage: Storage | null, key: string, value: unknown): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be unavailable (private mode/quota); keep runtime defaults.
  }
}

export function sanitizeSettings(value: unknown): PersistedSettings {
  if (!isRecord(value)) {
    return { ...DEFAULT_SETTINGS };
  }
  return {
    version: STORAGE_VERSION,
    masterVolume: clampUnit(value.masterVolume, DEFAULT_SETTINGS.masterVolume),
    sfxVolume: clampUnit(value.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
    reducedMotion: readBoolean(value.reducedMotion, DEFAULT_SETTINGS.reducedMotion),
    timingFlash: readBoolean(value.timingFlash, DEFAULT_SETTINGS.timingFlash),
    quality: readQuality(value.quality, DEFAULT_SETTINGS.quality),
    reticleStyle: readReticleStyle(value.reticleStyle, DEFAULT_SETTINGS.reticleStyle),
    reticleSize: clampRange(
      value.reticleSize,
      RETICLE_SIZE_MIN,
      RETICLE_SIZE_MAX,
      DEFAULT_SETTINGS.reticleSize,
    ),
    coachHints: readBoolean(value.coachHints, DEFAULT_SETTINGS.coachHints),
    fogDistance: clampRange(
      value.fogDistance,
      FOG_DISTANCE_MIN,
      FOG_DISTANCE_MAX,
      DEFAULT_SETTINGS.fogDistance,
    ),
  };
}

export function sanitizeRecords(value: unknown): PersistedRecords {
  if (!isRecord(value)) {
    return { ...DEFAULT_RECORDS };
  }
  const winStreak = readCount(value.winStreak, DEFAULT_RECORDS.winStreak);
  const bestStreak = Math.max(readCount(value.bestStreak, DEFAULT_RECORDS.bestStreak), winStreak);
  const matchesPlayed = readCount(value.matchesPlayed, DEFAULT_RECORDS.matchesPlayed);
  const wins = Math.min(readCount(value.wins, DEFAULT_RECORDS.wins), matchesPlayed);
  return {
    version: STORAGE_VERSION,
    winStreak,
    bestStreak,
    matchesPlayed,
    wins,
  };
}

export function loadSettings(storage: Storage | null = getLocalStorage()): PersistedSettings {
  return sanitizeSettings(readVersioned(storage, SETTINGS_STORAGE_KEY));
}

export function saveSettings(
  settings: PersistedSettings,
  storage: Storage | null = getLocalStorage(),
): void {
  writeVersioned(storage, SETTINGS_STORAGE_KEY, sanitizeSettings(settings));
}

export function loadRecords(storage: Storage | null = getLocalStorage()): PersistedRecords {
  return sanitizeRecords(readVersioned(storage, RECORDS_STORAGE_KEY));
}

export function saveRecords(
  records: PersistedRecords,
  storage: Storage | null = getLocalStorage(),
): void {
  writeVersioned(storage, RECORDS_STORAGE_KEY, sanitizeRecords(records));
}
