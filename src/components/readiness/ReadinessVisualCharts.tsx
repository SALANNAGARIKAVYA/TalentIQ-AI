import { ReadinessDimensionSummary } from '../../schemas/placementReadinessSchema';

interface ReadinessVisualChartsProps {
  dimensions: ReadinessDimensionSummary[];
}

const SHORT_AXIS_LABELS: Record<string, string> = {
  resume_quality: 'Resume',
  skill_coverage: 'Skill Coverage',
  roadmap_completion: 'Roadmap',
  technical_assessments: 'Technical',
  aptitude_assessments: 'Aptitude',
  mock_interviews: 'Interviews',
  job_readiness: 'Job Pipeline',
};

function getScoreColor(score: number | null): {
  bar: string;
  text: string;
} {
  if (score === null) {
    return { bar: 'bg-slate-200', text: 'text-slate-500' };
  }
  if (score >= 75) {
    return { bar: 'bg-emerald-600', text: 'text-emerald-700' };
  }
  if (score >= 55) {
    return { bar: 'bg-amber-600', text: 'text-amber-700' };
  }
  return { bar: 'bg-rose-600', text: 'text-rose-700' };
}

export function ReadinessVisualCharts({ dimensions }: ReadinessVisualChartsProps) {
  const cx = 180;
  const cy = 152;
  const maxRadius = 104;
  const ringLevels = [25, 50, 75, 100];
  const count = dimensions.length || 7;

  const pointAt = (index: number, valuePct: number, radiusOffset = 0) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
    const r = (Math.max(0, Math.min(100, valuePct)) / 100) * maxRadius + radiusOffset;
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
      angle,
    };
  };

  const radarVertices = dimensions.map((dim, idx) => {
    const val = dim.score ?? 0;
    const pt = pointAt(idx, val);
    return {
      ...dim,
      ...pt,
      started: dim.score !== null,
      shortLabel: SHORT_AXIS_LABELS[dim.id] ?? dim.label,
    };
  });

  const polygonPoints = radarVertices
    .map((v) => `${v.x.toFixed(1)},${v.y.toFixed(1)}`)
    .join(' ');

  const target75Polygon = dimensions
    .map((_, idx) => {
      const p = pointAt(idx, 75);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <section
      aria-label="Placement readiness visual diagnostics"
      className="grid grid-cols-1 gap-6 lg:grid-cols-12"
    >
      {/* 7-Axis Career Readiness Radar */}
      <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              7-Dimension Readiness Profile
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Solid points reflect saved module scores; open rings mark modules with no records yet.
            </p>
          </div>
        </div>

        <div className="mt-4 flex justify-center">
          <svg
            viewBox="0 0 360 310"
            className="w-full max-w-[340px] h-auto"
            role="img"
            aria-label="Seven-dimension placement readiness radar chart"
          >
            {/* Concentric heptagon grid */}
            {ringLevels.map((lvl) => {
              const ringPts = dimensions
                .map((_, idx) => {
                  const p = pointAt(idx, lvl);
                  return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                })
                .join(' ');
              return (
                <polygon
                  key={lvl}
                  points={ringPts}
                  fill="none"
                  stroke={lvl === 75 ? '#c7d2fe' : '#e2e8f0'}
                  strokeWidth={lvl === 75 ? 1.25 : 1}
                  strokeDasharray={lvl === 75 ? '3 3' : undefined}
                />
              );
            })}

            {/* Axis spokes */}
            {radarVertices.map((v) => {
              const outer = pointAt(
                dimensions.findIndex((d) => d.id === v.id),
                100,
              );
              return (
                <line
                  key={`axis-${v.id}`}
                  x1={cx}
                  y1={cy}
                  x2={outer.x}
                  y2={outer.y}
                  stroke="#e2e8f0"
                  strokeWidth={1}
                />
              );
            })}

            {/* 75% Target Reference Polygon */}
            <polygon
              points={target75Polygon}
              fill="none"
              stroke="#6366f1"
              strokeOpacity={0.35}
              strokeWidth={1}
              strokeDasharray="4 3"
            />

            {/* Student Actual Polygon */}
            <polygon
              points={polygonPoints}
              fill="#4f46e5"
              fillOpacity={0.14}
              stroke="#4338ca"
              strokeWidth={2}
              strokeLinejoin="round"
            />

            {/* Data vertices */}
            {radarVertices.map((v) => (
              <circle
                key={`dot-${v.id}`}
                cx={v.x}
                cy={v.y}
                r={v.started ? 4.5 : 4}
                fill={v.started ? '#4338ca' : '#ffffff'}
                stroke={v.started ? '#ffffff' : '#94a3b8'}
                strokeWidth={v.started ? 1.5 : 1.5}
              />
            ))}

            {/* Axis Labels */}
            {radarVertices.map((v, idx) => {
              const labelPt = pointAt(idx, 100, 20);
              const cos = Math.cos(v.angle);
              const anchor =
                Math.abs(cos) < 0.2 ? 'middle' : cos > 0 ? 'start' : 'end';
              return (
                <g key={`label-${v.id}`}>
                  <text
                    x={labelPt.x}
                    y={labelPt.y}
                    textAnchor={anchor}
                    dominantBaseline="central"
                    className="fill-slate-700 text-[11px] font-medium"
                  >
                    {v.shortLabel}
                  </text>
                  <text
                    x={labelPt.x}
                    y={labelPt.y + 12}
                    textAnchor={anchor}
                    dominantBaseline="central"
                    className="fill-slate-500 font-mono text-[10px]"
                  >
                    {v.score !== null ? `${v.score}%` : '—'}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-center gap-5 border-t border-slate-100 pt-3 text-xs text-slate-600">
          <span className="inline-flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-sm bg-indigo-700" aria-hidden="true" />
            <span>Your Profile</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span
              className="h-0.5 w-4 border-t-2 border-dashed border-indigo-400"
              aria-hidden="true"
            />
            <span>75% Ready Benchmark</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 rounded-full border border-slate-400 bg-white"
              aria-hidden="true"
            />
            <span>Not Started</span>
          </span>
        </div>
      </div>

      {/* Weighted Dimension Score Breakdown Bars */}
      <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between">
        <div>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Weighted Signal Comparison
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Composite readiness weights each module strictly by verified evidence coverage. Vertical dashed marker indicates the 75% Placement Ready benchmark.
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-4">
            {dimensions.map((dim) => {
              const colors = getScoreColor(dim.score);
              const widthPct = dim.score !== null ? Math.max(2, dim.score) : 0;

              return (
                <div key={dim.id} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-medium text-slate-900 truncate">
                        {dim.label}
                      </span>
                      <span className="text-xs text-slate-400 font-mono tabular-nums shrink-0">
                        {dim.weightPct}% wt
                      </span>
                    </div>
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${colors.text}`}
                    >
                      {dim.score !== null ? `${dim.score}/100` : 'Not Started'}
                    </span>
                  </div>

                  <div className="relative h-2.5 w-full rounded-sm bg-slate-100 overflow-hidden">
                    {/* 75% benchmark hairline */}
                    <div
                      className="absolute inset-y-0 left-[75%] w-px bg-slate-400/70 z-10"
                      aria-hidden="true"
                    />
                    {dim.score !== null ? (
                      <div
                        className={`h-full rounded-sm transition-all duration-300 ${colors.bar}`}
                        style={{ width: `${widthPct}%` }}
                      />
                    ) : (
                      <div className="h-full w-full border border-dashed border-slate-300 rounded-sm" />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <p className="mt-6 border-t border-slate-100 pt-3 text-xs text-slate-500">
          Weight Allocation: Resume (20%) &middot; Skill Coverage (15%) &middot; Roadmap (15%) &middot; Technical Tests (15%) &middot; Aptitude Tests (15%) &middot; Mock Interviews (10%) &middot; Job Pipeline (10%).
        </p>
      </div>
    </section>
  );
}
