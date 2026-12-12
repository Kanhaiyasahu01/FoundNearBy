const SIZE = 84;
const STROKE = 8;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

type ScoreRingProps = {
  /** 0 to 100, or null when there is no score to show yet. */
  value: number | null;
};

/**
 * The Local Visibility Score ring for the home card. Presentational (server-rendered SVG,
 * no JS). With no score it shows an empty ring and a dash, never 0.
 */
export function ScoreRing({ value }: ScoreRingProps) {
  const offset = CIRCUMFERENCE * (1 - (value ?? 0) / 100);

  return (
    <div
      role={value === null ? "img" : "progressbar"}
      aria-label={value === null ? "Local Visibility Score not available yet" : "Local Visibility Score"}
      aria-valuemin={value === null ? undefined : 0}
      aria-valuemax={value === null ? undefined : 100}
      aria-valuenow={value ?? undefined}
      className="relative shrink-0"
      style={{ width: SIZE, height: SIZE }}
    >
      <svg width={SIZE} height={SIZE} className="-rotate-90" aria-hidden>
        <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" strokeWidth={STROKE} className="stroke-paper-deep" />
        {value === null ? null : (
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={offset}
            className="stroke-primary"
          />
        )}
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="font-display text-2xl font-semibold text-ink">{value ?? "—"}</span>
        <span className="mt-0.5 text-[10px] font-medium text-brand-muted">of 100</span>
      </span>
    </div>
  );
}
