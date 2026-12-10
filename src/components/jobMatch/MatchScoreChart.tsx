import { CriterionMatchStatus, CriterionScoreDetail } from '../../types';

interface MatchScoreChartProps {
  criteria: readonly CriterionScoreDetail[];
  overallScore: number;
  evidenceCoverage: number;
}

const STATUS_META: Record<
  CriterionMatchStatus,
  { label: string; barColor: string; textColor: string }
> = {
  matched: {
    label: 'Strong Match',
    barColor: '#047857', // emerald-700
    textColor: 'text-emerald-800',
  },
  partial: {
    label: 'Partial Match',
    barColor: '#4338ca', // indigo-700
    textColor: 'text-indigo-800',
  },
  mismatch: {
    label: 'Gap / Mismatch',
    barColor: '#b91c1c', // red-700
    textColor: 'text-red-800',
  },
  missing_evidence: {
    label: 'Missing Evidence',
    barColor: '#b45309', // amber-700
    textColor: 'text-amber-800',
  },
  not_specified: {
    label: 'Not Listed by Role',
    barColor: '#94a3b8', // slate-400
    textColor: 'text-slate-600',
  },
};

export function MatchScoreChart({
  criteria,
  overallScore,
  evidenceCoverage,
}: MatchScoreChartProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>
          Weighted Criteria Breakdown (Score:{' '}
          <strong className="font-mono tabular-nums text-slate-900">
            {overallScore}/100
          </strong>
          )
        </span>
        <span>
          Evidence Coverage:{' '}
          <strong className="font-mono tabular-nums text-slate-900">
            {evidenceCoverage}%
          </strong>
        </span>
      </div>

      {/* Accessible SVG Bar Visualization */}
      <svg
        role="img"
        aria-label={`Weighted compatibility breakdown across six criteria with overall score ${overallScore} out of 100`}
        viewBox="0 0 640 216"
        className="w-full h-auto rounded-lg border border-slate-200 bg-slate-50/70 p-2"
      >
        <title>
          Job compatibility weighted criteria chart ({overallScore}/100)
        </title>
        {criteria.map((criterion, index) => {
          const rowY = 14 + index * 34;
          const barX = 210;
          const barMaxW = 310;
          const ratio =
            criterion.applicable && criterion.maxPoints > 0
              ? Math.max(0, Math.min(1, criterion.earnedPoints / criterion.maxPoints))
              : 0;
          const fillW = Math.round(ratio * barMaxW);
          const meta = STATUS_META[criterion.status];

          return (
            <g key={criterion.key}>
              <text
                x={8}
                y={rowY + 15}
                fontSize="11.5"
                fontWeight="600"
                fill="#0f172a"
              >
                {criterion.label.length > 26
                  ? `${criterion.label.slice(0, 25)}…`
                  : criterion.label}
              </text>
              <rect
                x={barX}
                y={rowY + 4}
                width={barMaxW}
                height={12}
                rx={4}
                fill="#e2e8f0"
              />
              {fillW > 0 && (
                <rect
                  x={barX}
                  y={rowY + 4}
                  width={fillW}
                  height={12}
                  rx={4}
                  fill={meta.barColor}
                />
              )}
              <text
                x={532}
                y={rowY + 15}
                fontSize="11"
                fontFamily="monospace"
                fill="#334155"
              >
                {criterion.applicable
                  ? `${criterion.earnedPoints}/${criterion.maxPoints} pts`
                  : `N/A (${criterion.weight}%)`}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Detailed Criteria Table Rows */}
      <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
        {criteria.map((criterion) => {
          const meta = STATUS_META[criterion.status];
          return (
            <div
              key={criterion.key}
              className="p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs"
            >
              <div className="space-y-0.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-900">
                    {criterion.label}
                  </span>
                  <span className="font-mono tabular-nums text-slate-500">
                    ({criterion.weight}% weight)
                  </span>
                </div>
                <p className="text-slate-600 leading-relaxed">
                  {criterion.evidenceSummary}
                </p>
              </div>
              <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0">
                <span className={`font-semibold ${meta.textColor}`}>
                  {meta.label}
                </span>
                <span className="font-mono tabular-nums text-slate-700">
                  {criterion.applicable
                    ? `${criterion.earnedPoints} / ${criterion.maxPoints}`
                    : 'Excluded'}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
