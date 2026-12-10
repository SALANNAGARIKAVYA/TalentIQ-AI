import { SkillCoverageMetrics } from '../../utils/skillCoverage';

interface SkillCoverageChartProps {
  metrics: SkillCoverageMetrics;
  targetRole: string;
}

export function SkillCoverageChart({
  metrics,
  targetRole,
}: SkillCoverageChartProps) {
  const totalRoleSkills = metrics.matchingCount + metrics.missingCount;
  const matchingShare =
    totalRoleSkills === 0 ? 0 : (metrics.matchingCount / totalRoleSkills) * 100;
  const missingShare =
    totalRoleSkills === 0 ? 0 : (metrics.missingCount / totalRoleSkills) * 100;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-semibold text-slate-900">
            Matching vs. Missing Role Skills
          </h3>
          <p className="mt-1 text-xs sm:text-sm text-slate-600">
            Ratio of evidenced matching skills to total unique role skills evaluated for {targetRole}.
          </p>
        </div>
        <div className="text-left sm:text-right shrink-0">
          <span className="font-display text-2xl font-bold tabular-nums text-indigo-700">
            {metrics.coveragePercentage}%
          </span>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {metrics.matchingCount} / {totalRoleSkills} unique skills
          </p>
        </div>
      </div>

      {/* Stacked Comparison Bar */}
      <div className="space-y-2">
        <div
          className="flex h-4 w-full overflow-hidden rounded-lg bg-slate-100 border border-slate-200"
          role="img"
          aria-label={`Skill coverage ${metrics.coveragePercentage}%: ${metrics.matchingCount} matching skills and ${metrics.missingCount} missing or unverified skills`}
        >
          {totalRoleSkills === 0 ? (
            <div className="h-full w-full bg-slate-200" />
          ) : (
            <>
              {metrics.matchingCount > 0 && (
                <div
                  className="h-full bg-indigo-700 transition-all duration-300"
                  style={{ width: `${matchingShare}%` }}
                />
              )}
              {metrics.missingCount > 0 && (
                <div
                  className="h-full bg-amber-500 transition-all duration-300"
                  style={{ width: `${missingShare}%` }}
                />
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-xs bg-indigo-700 shrink-0" />
              <span>
                Matching Skills:{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {metrics.matchingCount}
                </strong>
              </span>
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-xs bg-amber-500 shrink-0" />
              <span>
                Missing / Unverified:{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {metrics.missingCount}
                </strong>
              </span>
            </span>
          </div>

          <span className="font-mono tabular-nums text-[11px] text-slate-500">
            Formula: {metrics.matchingCount} / ({metrics.matchingCount} + {metrics.missingCount}) &times; 100
          </span>
        </div>
      </div>

      {/* Distinct Metric Bars */}
      <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between text-xs">
            <span className="font-medium text-slate-700">Skill Coverage</span>
            <span className="font-mono tabular-nums font-semibold text-indigo-700">
              {metrics.coveragePercentage}%
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-indigo-700"
              style={{ width: `${metrics.coveragePercentage}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500">Based on unique skill overlap</p>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between text-xs">
            <span className="font-medium text-slate-700">Role Relevance Score</span>
            <span className="font-mono tabular-nums font-semibold text-violet-700">
              {metrics.roleRelevanceScore}/100
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-violet-700"
              style={{ width: `${metrics.roleRelevanceScore}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500">40% weight in resume rubric</p>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between text-xs">
            <span className="font-medium text-slate-700">Overall Resume Quality</span>
            <span className="font-mono tabular-nums font-semibold text-slate-800">
              {metrics.overallResumeScore}/100
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-slate-800"
              style={{ width: `${metrics.overallResumeScore}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500">Includes structure &amp; project depth</p>
        </div>
      </div>
    </div>
  );
}
