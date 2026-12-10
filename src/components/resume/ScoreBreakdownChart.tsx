interface BreakdownMetric {
  label: string;
  score: number;
  weightLabel: string;
  barClassName: string;
}

interface ScoreBreakdownChartProps {
  roleRelevanceScore: number;
  resumeStructureScore: number;
  projectExperienceScore: number;
}

export function ScoreBreakdownChart({
  roleRelevanceScore,
  resumeStructureScore,
  projectExperienceScore,
}: ScoreBreakdownChartProps) {
  const metrics: BreakdownMetric[] = [
    {
      label: 'Role Relevance',
      score: roleRelevanceScore,
      weightLabel: '40% weight',
      barClassName: 'bg-indigo-700',
    },
    {
      label: 'Resume Structure & Clarity',
      score: resumeStructureScore,
      weightLabel: '30% weight',
      barClassName: 'bg-slate-800',
    },
    {
      label: 'Project & Experience Depth',
      score: projectExperienceScore,
      weightLabel: '30% weight',
      barClassName: 'bg-violet-700',
    },
  ];

  return (
    <div className="space-y-5">
      {metrics.map((metric) => {
        const clamped = Math.max(0, Math.min(100, Math.round(metric.score)));
        return (
          <div key={metric.label} className="space-y-2">
            <div className="flex items-baseline justify-between gap-4">
              <div>
                <span className="text-sm font-medium text-slate-900">
                  {metric.label}
                </span>
                <span className="ml-2 text-xs text-slate-500">
                  ({metric.weightLabel})
                </span>
              </div>
              <span className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                {clamped}/100
              </span>
            </div>

            <div
              className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden"
              role="progressbar"
              aria-label={metric.label}
              aria-valuenow={clamped}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ${metric.barClassName}`}
                style={{ width: `${clamped}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
