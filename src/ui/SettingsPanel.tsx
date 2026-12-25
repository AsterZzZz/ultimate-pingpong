import { useRef } from 'react';
import {
  useUiStore,
  type ArenaPalette,
  type MatchFormat,
  type MatchLength,
  type QualitySetting,
  type ReticleStyle,
  type StartingAiLevel,
} from '../app/store';
import {
  FOG_DISTANCE_MAX,
  FOG_DISTANCE_MIN,
  RETICLE_SIZE_MAX,
  RETICLE_SIZE_MIN,
} from '../persistence/storage';
import { useFocusTrap } from './useFocusTrap';

// [B-11] Settings panel — shared by the pause panel and the main menu.
interface SettingsPanelProps {
  onClose?: () => void;
}

export function SettingsPanel({ onClose }: SettingsPanelProps) {
  const sectionRef = useRef<HTMLElement>(null);
  // TASK-016: trap focus only when rendered as its own modal (menu Settings).
  useFocusTrap(sectionRef, Boolean(onClose));
  const masterVolume = useUiStore((state) => state.masterVolume);
  const sfxVolume = useUiStore((state) => state.sfxVolume);
  const reducedMotion = useUiStore((state) => state.reducedMotion);
  const timingFlash = useUiStore((state) => state.timingFlash);
  const quality = useUiStore((state) => state.quality);
  const reticleStyle = useUiStore((state) => state.reticleStyle);
  const reticleSize = useUiStore((state) => state.reticleSize);
  const coachHints = useUiStore((state) => state.coachHints);
  const fogDistance = useUiStore((state) => state.fogDistance);
  const startingAi = useUiStore((state) => state.startingAi);
  const arenaPalette = useUiStore((state) => state.arenaPalette);
  const matchLength = useUiStore((state) => state.matchLength);
  const matchFormat = useUiStore((state) => state.matchFormat);
  const setStartingAi = useUiStore((state) => state.setStartingAi);
  const setArenaPalette = useUiStore((state) => state.setArenaPalette);
  const setMatchLength = useUiStore((state) => state.setMatchLength);
  const setMatchFormat = useUiStore((state) => state.setMatchFormat);
  const setMasterVolume = useUiStore((state) => state.setMasterVolume);
  const setSfxVolume = useUiStore((state) => state.setSfxVolume);
  const toggleReducedMotion = useUiStore((state) => state.toggleReducedMotion);
  const toggleTimingFlash = useUiStore((state) => state.toggleTimingFlash);
  const setQuality = useUiStore((state) => state.setQuality);
  const setReticleStyle = useUiStore((state) => state.setReticleStyle);
  const setReticleSize = useUiStore((state) => state.setReticleSize);
  const toggleCoachHints = useUiStore((state) => state.toggleCoachHints);
  const setFogDistance = useUiStore((state) => state.setFogDistance);

  return (
    <section
      ref={sectionRef}
      className={onClose ? 'settings-panel settings-panel--modal' : 'settings-panel'}
      role={onClose ? 'dialog' : undefined}
      aria-modal={onClose ? true : undefined}
      aria-labelledby="settings-title"
    >
      <div className="settings-panel__header">
        <h3 className="settings-panel__title" id="settings-title">
          Settings
        </h3>
        {onClose && (
          <button
            className="btn controls-panel__close"
            type="button"
            onClick={onClose}
            autoFocus
          >
            Close
          </button>
        )}
      </div>

      <div className="volume-controls">
        <label className="volume-control">
          <span className="volume-control__label">Master Volume</span>
          <input
            className="volume-control__slider"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={masterVolume}
            onChange={(event) => setMasterVolume(Number(event.target.value))}
            aria-label="Master Volume"
          />
          <span className="volume-control__value">
            {Math.round(masterVolume * 100)}%
          </span>
        </label>
        <label className="volume-control">
          <span className="volume-control__label">SFX Volume</span>
          <input
            className="volume-control__slider"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={sfxVolume}
            onChange={(event) => setSfxVolume(Number(event.target.value))}
            aria-label="SFX Volume"
          />
          <span className="volume-control__value">
            {Math.round(sfxVolume * 100)}%
          </span>
        </label>
      </div>

      <div className="volume-controls">
        <label className="volume-control">
          <span className="volume-control__label">Reticle Size</span>
          <input
            className="volume-control__slider"
            type="range"
            min={RETICLE_SIZE_MIN}
            max={RETICLE_SIZE_MAX}
            step={0.05}
            value={reticleSize}
            onChange={(event) => setReticleSize(Number(event.target.value))}
            aria-label="Reticle Size"
          />
          <span className="volume-control__value">
            {Math.round(reticleSize * 100)}%
          </span>
        </label>
        <label className="volume-control">
          <span className="volume-control__label">Fog Distance</span>
          <input
            className="volume-control__slider"
            type="range"
            min={FOG_DISTANCE_MIN}
            max={FOG_DISTANCE_MAX}
            step={0.05}
            value={fogDistance}
            onChange={(event) => setFogDistance(Number(event.target.value))}
            aria-label="Fog Distance"
          />
          <span className="volume-control__value">
            {Math.round(fogDistance * 100)}%
          </span>
        </label>
      </div>

      {/* TASK-014 optional variants (match options apply at the next round). */}
      <div className="settings-toggles">
        <label className="settings-toggle">
          <span className="settings-toggle__label">Starting AI</span>
          <select
            className="settings-select"
            value={startingAi}
            onChange={(event) => setStartingAi(event.target.value as StartingAiLevel)}
            aria-label="Starting AI"
          >
            <option value="rookie">Rookie · 25%</option>
            <option value="balanced">Balanced · 45%</option>
            <option value="veteran">Veteran · 70%</option>
            <option value="legend">Legend · 90%</option>
          </select>
        </label>
        <label className="settings-toggle">
          <span className="settings-toggle__label">Match Length</span>
          <select
            className="settings-select"
            value={matchLength}
            onChange={(event) => setMatchLength(event.target.value as MatchLength)}
            aria-label="Match Length"
          >
            <option value="rapid">Rapid · First to 5</option>
            <option value="standard">Standard · First to 7</option>
            <option value="marathon">Marathon · First to 11</option>
          </select>
        </label>
        <label className="settings-toggle">
          <span className="settings-toggle__label">Match Format</span>
          <select
            className="settings-select"
            value={matchFormat}
            onChange={(event) => setMatchFormat(event.target.value as MatchFormat)}
            aria-label="Match Format"
          >
            <option value="single">Single Match</option>
            <option value="best-of-3">Best of 3</option>
          </select>
        </label>
        <label className="settings-toggle">
          <span className="settings-toggle__label">Arena Palette</span>
          <select
            className="settings-select"
            value={arenaPalette}
            onChange={(event) => setArenaPalette(event.target.value as ArenaPalette)}
            aria-label="Arena Palette"
          >
            <option value="classic">Nordic Classic</option>
            <option value="twilight">Violet Dusk</option>
            <option value="ember">Ember Dawn</option>
          </select>
        </label>
      </div>
      <p className="settings-note">
        Starting AI, match length, and match format apply from the next round; the arena
        palette applies immediately.
      </p>

      <div className="settings-toggles">
        <label className="settings-toggle">
          <span className="settings-toggle__label">Reticle Style</span>
          <select
            className="settings-select"
            value={reticleStyle}
            onChange={(event) => setReticleStyle(event.target.value as ReticleStyle)}
            aria-label="Reticle Style"
          >
            <option value="minimal">Minimal</option>
            <option value="bold">Bold</option>
          </select>
        </label>
        <label className="settings-toggle">
          <span className="settings-toggle__label">Coach Hints</span>
          <input
            className="settings-toggle__input"
            type="checkbox"
            checked={coachHints}
            onChange={() => toggleCoachHints()}
            aria-label="Coach Hints"
          />
        </label>
        <label className="settings-toggle">
          <span className="settings-toggle__label">Reduced Motion</span>
          <input
            className="settings-toggle__input"
            type="checkbox"
            checked={reducedMotion}
            onChange={() => toggleReducedMotion()}
            aria-label="Reduced Motion"
          />
        </label>
        <label className="settings-toggle">
          <span className="settings-toggle__label">Timing Flash</span>
          <input
            className="settings-toggle__input"
            type="checkbox"
            checked={timingFlash}
            onChange={() => toggleTimingFlash()}
            aria-label="Timing Flash"
          />
        </label>
        <label className="settings-toggle">
          <span className="settings-toggle__label">Quality</span>
          <select
            className="settings-select"
            value={quality}
            onChange={(event) => setQuality(event.target.value as QualitySetting)}
            aria-label="Quality"
          >
            <option value="auto">Auto</option>
            <option value="low">Low</option>
            <option value="high">High</option>
          </select>
        </label>
      </div>
    </section>
  );
}
