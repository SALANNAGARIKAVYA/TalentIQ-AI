interface ScoreCircularGaugeProps {
  score: number;
  label?: string;
}

export function ScoreCircularGauge({
  score,
  label = 'Overall Resume Quality',
}: ScoreCircularGaugeProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  const getBandText = (val: number) => {
    if (val >= 80) return { label: 'Strong Alignment', colorClass: 'text-emerald-700', strokeClass: 'stroke-indigo-700' };
    if (val >= 60) return { label: 'Moderate Alignment', colorClass: 'text-indigo-700', strokeClass: 'stroke-indigo-600' };
    return { label: 'Needs Focused Improvement', colorClass: 'text-amber-700', strokeClass: 'stroke-violet-700' };
  };

  const band = getBandText(clamped);

  return (
    <div className="flex flex-col items-center justify-center text-center">
      <div
        className="relative inline-flex items-center justify-center"
        role="img"
        aria-label={`${label}: ${clamped} out of 100 advisory estimate`}
      >
        <svg className="h-36 w-36 -rotate-90" viewBox="0 0 140 140">
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            strokeWidth="10"
            className="stroke-slate-100"
          />
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className={band.strokeClass}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-3xl font-bold tabular-nums text-slate-900">
            {clamped}
          </span>
          <span className="text-xs font-mono text-slate-500">/ 100</span>
        </div>
      </div>

      <p className="mt-3 font-display text-sm font-semibold text-slate-900">
        {label}
      </p>
      <p className={`mt-0.5 text-xs font-medium ${band.colorClass}`}>
        {band.label} &middot; Advisory Estimate
      </p>
    </div>
  );
}
