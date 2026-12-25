import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RECORDS,
  DEFAULT_SETTINGS,
  FOG_DISTANCE_MAX,
  FOG_DISTANCE_MIN,
  RECORDS_STORAGE_KEY,
  RETICLE_SIZE_MAX,
  SETTINGS_STORAGE_KEY,
  STORAGE_VERSION,
  loadRecords,
  loadSettings,
  sanitizeRecords,
  sanitizeSettings,
  saveRecords,
  saveSettings,
} from './storage';

function createMemoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => Array.from(data.keys())[index] ?? null,
    removeItem: (key: string) => {
      data.delete(key);
    },
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

function createThrowingStorage(): Storage {
  return {
    get length() {
      return 0;
    },
    clear: () => {
      throw new Error('storage unavailable');
    },
    getItem: () => {
      throw new Error('storage unavailable');
    },
    key: () => {
      throw new Error('storage unavailable');
    },
    removeItem: () => {
      throw new Error('storage unavailable');
    },
    setItem: () => {
      throw new Error('storage unavailable');
    },
  };
}

describe('persistence storage', () => {
  it('returns defaults when no data is stored', () => {
    const storage = createMemoryStorage();
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
    expect(loadRecords(storage)).toEqual(DEFAULT_RECORDS);
  });

  it('round-trips settings and records with clamping and sanitization', () => {
    const storage = createMemoryStorage();
    saveSettings(
      {
        version: STORAGE_VERSION,
        masterVolume: 5,
        sfxVolume: -2,
        reducedMotion: true,
        timingFlash: false,
        quality: 'high',
        reticleStyle: 'bold',
        reticleSize: 5,
        coachHints: false,
        fogDistance: 99,
        startingAi: 'legend',
        arenaPalette: 'ember',
        matchLength: 'marathon',
        matchFormat: 'best-of-3',
      },
      storage,
    );
    saveRecords(
      {
        version: STORAGE_VERSION,
        winStreak: 3,
        bestStreak: 2,
        matchesPlayed: 5,
        wins: 9,
      },
      storage,
    );

    expect(loadSettings(storage)).toEqual({
      version: STORAGE_VERSION,
      masterVolume: 1,
      sfxVolume: 0,
      reducedMotion: true,
      timingFlash: false,
      quality: 'high',
      reticleStyle: 'bold',
      reticleSize: RETICLE_SIZE_MAX,
      coachHints: false,
      fogDistance: FOG_DISTANCE_MAX,
      startingAi: 'legend',
      arenaPalette: 'ember',
      matchLength: 'marathon',
      matchFormat: 'best-of-3',
    });
    expect(loadRecords(storage)).toEqual({
      version: STORAGE_VERSION,
      winStreak: 3,
      bestStreak: 3,
      matchesPlayed: 5,
      wins: 5,
    });
  });

  it('falls back safely on corrupt JSON, wrong versions, and invalid fields', () => {
    const storage = createMemoryStorage();

    storage.setItem(SETTINGS_STORAGE_KEY, '{not valid json');
    storage.setItem(RECORDS_STORAGE_KEY, '"not an object"');
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
    expect(loadRecords(storage)).toEqual(DEFAULT_RECORDS);

    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ version: 99, masterVolume: 0.2 }));
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);

    storage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        version: STORAGE_VERSION,
        masterVolume: 0.3,
        sfxVolume: 'loud',
        reducedMotion: 'yes',
        quality: 'ultra',
      }),
    );
    expect(loadSettings(storage)).toEqual({
      ...DEFAULT_SETTINGS,
      masterVolume: 0.3,
    });

    expect(
      sanitizeSettings({
        version: STORAGE_VERSION,
        masterVolume: Number.NaN,
        quality: 'low',
      }),
    ).toEqual({ ...DEFAULT_SETTINGS, quality: 'low' });

    expect(
      sanitizeSettings({
        version: STORAGE_VERSION,
        reticleStyle: 'fancy',
        reticleSize: Number.NaN,
        coachHints: 'yes',
      }),
    ).toEqual(DEFAULT_SETTINGS);

    expect(
      sanitizeRecords({
        version: STORAGE_VERSION,
        winStreak: -4,
        bestStreak: 'many',
        matchesPlayed: 2.9,
        wins: -1,
      }),
    ).toEqual({
      version: STORAGE_VERSION,
      winStreak: 0,
      bestStreak: 0,
      matchesPlayed: 2,
      wins: 0,
    });

    // TASK-022B: Fog Distance clamps to its slider range and falls back on junk.
    expect(
      sanitizeSettings({ version: STORAGE_VERSION, fogDistance: 0.01 }),
    ).toEqual({ ...DEFAULT_SETTINGS, fogDistance: FOG_DISTANCE_MIN });
    expect(sanitizeSettings({ version: STORAGE_VERSION, fogDistance: 'long' })).toEqual(
      DEFAULT_SETTINGS,
    );

    // TASK-014 variants fall back to defaults when unknown.
    expect(
      sanitizeSettings({
        version: STORAGE_VERSION,
        startingAi: 'grandmaster',
        arenaPalette: 'neon',
        matchLength: 'eternal',
        matchFormat: 'best-of-99',
      }),
    ).toEqual(DEFAULT_SETTINGS);
    expect(
      sanitizeSettings({
        version: STORAGE_VERSION,
        startingAi: 'veteran',
        arenaPalette: 'twilight',
        matchLength: 'rapid',
        matchFormat: 'best-of-3',
      }),
    ).toEqual({
      ...DEFAULT_SETTINGS,
      startingAi: 'veteran',
      arenaPalette: 'twilight',
      matchLength: 'rapid',
      matchFormat: 'best-of-3',
    });
  });

  it('never throws when localStorage is unavailable', () => {
    const storage = createThrowingStorage();
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
    expect(loadRecords(storage)).toEqual(DEFAULT_RECORDS);
    expect(() => saveSettings(DEFAULT_SETTINGS, storage)).not.toThrow();
    expect(() => saveRecords(DEFAULT_RECORDS, storage)).not.toThrow();
  });

  it('keeps previously saved values readable when later writes fail (quota)', () => {
    const base = createMemoryStorage();
    saveSettings({ ...DEFAULT_SETTINGS, quality: 'low' }, base);
    saveRecords({ ...DEFAULT_RECORDS, bestStreak: 2 }, base);

    const failingWrites = {
      ...base,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(loadSettings(failingWrites).quality).toBe('low');
    expect(loadRecords(failingWrites).bestStreak).toBe(2);
    expect(() =>
      saveSettings({ ...DEFAULT_SETTINGS, quality: 'high' }, failingWrites),
    ).not.toThrow();
    expect(loadSettings(failingWrites).quality).toBe('low');
  });

  it('falls back to defaults when the localStorage getter itself throws', () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('storage disabled');
      },
    });
    try {
      expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
      expect(loadRecords()).toEqual(DEFAULT_RECORDS);
      expect(() => saveSettings(DEFAULT_SETTINGS)).not.toThrow();
      expect(() => saveRecords(DEFAULT_RECORDS)).not.toThrow();
    } finally {
      if (descriptor) {
        Object.defineProperty(window, 'localStorage', descriptor);
      } else {
        delete (window as unknown as { localStorage?: Storage }).localStorage;
      }
    }
  });

  it('rejects non-object and null payloads without throwing', () => {
    const storage = createMemoryStorage();
    storage.setItem(SETTINGS_STORAGE_KEY, 'null');
    storage.setItem(RECORDS_STORAGE_KEY, '[1,2,3]');
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
    expect(loadRecords(storage)).toEqual(DEFAULT_RECORDS);
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeRecords([])).toEqual(DEFAULT_RECORDS);
  });
});
