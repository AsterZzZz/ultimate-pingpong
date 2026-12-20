// [B-10] AI Intensity Meter
interface AiIntensityMeterProps {
  intensity: number;
}

const SEGMENT_COUNT = 5;

export function AiIntensityMeter({ intensity }: AiIntensityMeterProps) {
  const clamped = Math.max(0, Math.min(1, intensity));
  const percent = Math.round(clamped * 100);
  const activeSegments = Math.round(clamped * SEGMENT_COUNT);

  return (
    <div
      className="ai-meter"
      role="meter"
      aria-label="Rival intensity"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
    >
      <span className="ai-meter__label">AI INTENSITY</span>
      <div className="ai-meter__bars" aria-hidden="true">
        {Array.from({ length: SEGMENT_COUNT }, (_, index) => (
          <span
            key={index}
            className={
              index < activeSegments ? 'ai-meter__bar ai-meter__bar--on' : 'ai-meter__bar'
            }
          />
        ))}
      </div>
      <span className="ai-meter__value">{percent}%</span>
    </div>
  );
}
