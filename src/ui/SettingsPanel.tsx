import { useUiStore, type QualitySetting } from '../app/store';

// [B-11] Settings panel — shared by the pause panel and the main menu.
interface SettingsPanelProps {
  onClose?: () => void;
}

export function SettingsPanel({ onClose }: SettingsPanelProps) {
  const masterVolume = useUiStore((state) => state.masterVolume);
  const sfxVolume = useUiStore((state) => state.sfxVolume);
  const reducedMotion = useUiStore((state) => state.reducedMotion);
  const timingFlash = useUiStore((state) => state.timingFlash);
  const quality = useUiStore((state) => state.quality);
  const setMasterVolume = useUiStore((state) => state.setMasterVolume);
  const setSfxVolume = useUiStore((state) => state.setSfxVolume);
  const toggleReducedMotion = useUiStore((state) => state.toggleReducedMotion);
  const toggleTimingFlash = useUiStore((state) => state.toggleTimingFlash);
  const setQuality = useUiStore((state) => state.setQuality);

  return (
    <section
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

      <div className="settings-toggles">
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
