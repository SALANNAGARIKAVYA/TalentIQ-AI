import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import type { CareerPerformanceChartsData, TrendChartPoint } from '../../utils/studentDashboardAnalytics';
import { ROUTES } from '../../utils/routes';

interface CareerPerformanceAnalyticsChartsProps {
  data: CareerPerformanceChartsData;
}

function EmptyChartBox({
  title,
  message,
  actionLabel,
  actionPath,
}: {
  title: string;
  message: string;
  actionLabel: string;
  actionPath: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between">
      <div>
        <h4 className="font-display text-sm font-semibold text-slate-900">{title}</h4>
        <p className="mt-2 text-xs leading-relaxed text-slate-500">{message}</p>
      </div>
      <div className="mt-4 pt-3 border-t border-slate-100">
        <Link
          to={actionPath}
          className="text-xs font-semibold text-indigo-700 hover:underline"
        >
          {actionLabel}
        </Link>
      </div>
    </div>
  );
}

function InteractiveLineChart({
  title,
  subtitle,
  points,
  strokeColor,
  unitSuffix = '%',
  emptyTitle,
  emptyActionLabel,
  emptyActionPath,
}: {
  title: string;
  subtitle: string;
  points: TrendChartPoint[];
  strokeColor: string;
  unitSuffix?: string;
  emptyTitle: string;
  emptyActionLabel: string;
  emptyActionPath: string;
}) {
  const [selectedIdx, setSelectedIdx] = useState<number>(Math.max(0, points.length - 1));

  if (points.length === 0) {
    return (
      <EmptyChartBox
        title={title}
        message={emptyTitle}
        actionLabel={emptyActionLabel}
        actionPath={emptyActionPath}
      />
    );
  }

  const width = 320;
  const height = 140;
  const padX = 24;
  const padY = 18;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const coords = points.map((pt, idx) => {
    const x =
      points.length === 1
        ? padX + innerW / 2
        : padX + (idx / (points.length - 1)) * innerW;
    const clamped = Math.max(0, Math.min(100, pt.value));
    const y = padY + innerH - (clamped / 100) * innerH;
    return { x, y, pt };
  });

  const polylinePts = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const active = coords[Math.min(selectedIdx, coords.length - 1)];

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h4 className="font-display text-sm font-semibold text-slate-900">{title}</h4>
          <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
        </div>
        {active && (
          <span className="font-mono text-xs font-bold text-slate-900 tabular-nums shrink-0">
            {active.pt.value}
            {unitSuffix}
          </span>
        )}
      </div>

      <div className="mt-3">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-36" role="img" aria-label={title}>
          {[25, 50, 75, 100].map((lvl) => {
            const gy = padY + innerH - (lvl / 100) * innerH;
            return (
              <g key={lvl}>
                <line x1={padX} y1={gy} x2={width - padX} y2={gy} stroke="#e2e8f0" strokeWidth={1} />
                <text x={4} y={gy + 3} className="fill-slate-400 font-mono text-[8px]">
                  {lvl}
                </text>
              </g>
            );
          })}
          {coords.length > 1 && (
            <polyline
              fill="none"
              stroke={strokeColor}
              strokeWidth={2}
              strokeLinejoin="round"
              points={polylinePts}
            />
          )}
          {coords.map((c, idx) => (
            <circle
              key={c.pt.id}
              cx={c.x}
              cy={c.y}
              r={idx === Math.min(selectedIdx, coords.length - 1) ? 5 : 3.5}
              fill={idx === Math.min(selectedIdx, coords.length - 1) ? strokeColor : '#ffffff'}
              stroke={strokeColor}
              strokeWidth={2}
              className="cursor-pointer"
              onMouseEnter={() => setSelectedIdx(idx)}
              onClick={() => setSelectedIdx(idx)}
            />
          ))}
        </svg>
      </div>

      {active && (
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-600">
          <span className="truncate font-medium">{active.pt.meta}</span>
          <span className="font-mono text-slate-500 shrink-0">{active.pt.label}</span>
        </div>
      )}
    </div>
  );
}

export const CareerPerformanceAnalyticsCharts: React.FC<
  CareerPerformanceAnalyticsChartsProps
> = ({ data }) => {
  const [hoveredRadarIdx, setHoveredRadarIdx] = useState<number | null>(null);

  const radar = data.skillCompetencyRadar;
  const cx = 150;
  const cy = 128;
  const maxR = 82;
  const radarCount = Math.max(3, radar.length);

  const radarPoint = (idx: number, val: number, extra = 0) => {
    const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / radarCount;
    const r = (Math.max(0, Math.min(100, val)) / 100) * maxR + extra;
    return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle), angle };
  };

  return (
    <section
      aria-label="Career Performance Analytics Charts"
      className="space-y-4"
    >
      <div>
        <h3 className="font-display text-lg font-semibold text-slate-900">
          Career Performance Analytics
        </h3>
        <p className="mt-1 text-xs text-slate-600">
          Interactive diagnostics rendered strictly from your saved assessments, resume scans, mock interviews, study plans, applications, and readiness snapshots.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {/* 1. Skill Competency Radar Chart */}
        {radar.length < 3 ? (
          <EmptyChartBox
            title="1. Skill Competency Radar"
            message="Complete at least 3 evaluated competencies across Skill Gap Analysis, Assessments, or Mock Interviews to render your competency radar."
            actionLabel="Open Skill Gap Analysis"
            actionPath={ROUTES.STUDENT_SKILL_GAP}
          />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="font-display text-sm font-semibold text-slate-900">
                  1. Skill Competency Radar
                </h4>
                <p className="mt-0.5 text-xs text-slate-500">
                  Actual subject &amp; competency proficiency across modules.
                </p>
              </div>
              {hoveredRadarIdx !== null && radar[hoveredRadarIdx] && (
                <span className="font-mono text-xs font-semibold text-indigo-700 tabular-nums">
                  {radar[hoveredRadarIdx].subject}: {radar[hoveredRadarIdx].score}%
                </span>
              )}
            </div>
            <div className="mt-2 flex justify-center">
              <svg viewBox="0 0 300 256" className="w-full max-w-[290px] h-auto" role="img" aria-label="Skill competency radar chart">
                {[25, 50, 75, 100].map((lvl) => (
                  <polygon
                    key={lvl}
                    fill="none"
                    stroke="#e2e8f0"
                    strokeWidth={1}
                    points={radar
                      .map((_, idx) => {
                        const p = radarPoint(idx, lvl);
                        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                      })
                      .join(' ')}
                  />
                ))}
                <polygon
                  fill="#4f46e5"
                  fillOpacity={0.16}
                  stroke="#4338ca"
                  strokeWidth={2}
                  points={radar
                    .map((item, idx) => {
                      const p = radarPoint(idx, item.score);
                      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                    })
                    .join(' ')}
                />
                {radar.map((item, idx) => {
                  const pt = radarPoint(idx, item.score);
                  const lbl = radarPoint(idx, 100, 18);
                  const cos = Math.cos(pt.angle);
                  const anchor = Math.abs(cos) < 0.2 ? 'middle' : cos > 0 ? 'start' : 'end';
                  return (
                    <g key={item.subject}>
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={hoveredRadarIdx === idx ? 5 : 3.5}
                        fill="#4338ca"
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredRadarIdx(idx)}
                      />
                      <text
                        x={lbl.x}
                        y={lbl.y}
                        textAnchor={anchor}
                        dominantBaseline="central"
                        className="fill-slate-700 text-[9px] font-medium"
                      >
                        {item.subject.slice(0, 14)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
        )}

        {/* 2. Assessment Performance Trends */}
        <InteractiveLineChart
          title="2. Assessment Performance Trends"
          subtitle="Score progression across completed Placement Assessments"
          points={data.assessmentTrends}
          strokeColor="#4338ca"
          unitSuffix="%"
          emptyTitle="No completed Placement Assessments yet. Finish an assessment session to track score trends."
          emptyActionLabel="Start Placement Assessment"
          emptyActionPath={ROUTES.STUDENT_ASSESSMENTS}
        />

        {/* 3. Resume Improvement History */}
        <InteractiveLineChart
          title="3. Resume Improvement History"
          subtitle="Overall advisory resume scores across analyzed uploads"
          points={data.resumeHistory}
          strokeColor="#047857"
          unitSuffix="/100"
          emptyTitle="No resume evaluations saved yet. Upload a PDF resume to track structural and relevance progress."
          emptyActionLabel="Analyze Resume"
          emptyActionPath={ROUTES.STUDENT_RESUME_ANALYZER}
        />

        {/* 4. Interview Performance Trends */}
        <InteractiveLineChart
          title="4. Interview Performance Trends"
          subtitle="Rubric scores across completed AI Mock Interviews"
          points={data.interviewTrends}
          strokeColor="#0369a1"
          unitSuffix="/100"
          emptyTitle="No Mock Interview evaluations recorded yet. Complete a session to track interview readiness trends."
          emptyActionLabel="Start Mock Interview"
          emptyActionPath={ROUTES.STUDENT_MOCK_INTERVIEW}
        />

        {/* 5. Learning Completion Chart */}
        {data.learningCompletion.length === 0 ? (
          <EmptyChartBox
            title="5. Learning & Study Plan Completion"
            message="No Learning Roadmaps or Personalized Study Plans created yet. Generate one to visualize task completion."
            actionLabel="Open Learning Roadmap"
            actionPath={ROUTES.STUDENT_LEARNING_ROADMAP}
          />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <div>
              <h4 className="font-display text-sm font-semibold text-slate-900">
                5. Learning &amp; Study Plan Completion
              </h4>
              <p className="mt-0.5 text-xs text-slate-500">
                Verified task completion across saved roadmaps and study schedules.
              </p>
            </div>
            <div className="space-y-3 pt-1">
              {data.learningCompletion.map((bar) => (
                <div key={bar.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-slate-800">
                      {bar.kind}: {bar.label}
                    </span>
                    <span className="font-mono font-semibold text-indigo-700 tabular-nums shrink-0">
                      {bar.completionPct}% ({bar.completedCount}/{bar.totalCount})
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-sm bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 transition-all"
                      style={{ width: `${Math.max(2, bar.completionPct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 6. Subject-wise Assessment Accuracy */}
        {data.subjectAssessmentAccuracy.length === 0 ? (
          <EmptyChartBox
            title="6. Subject-Wise Assessment Accuracy"
            message="Complete Aptitude or Technical MCQ tests to compare subject accuracy."
            actionLabel="Practice Subject Tests"
            actionPath={ROUTES.STUDENT_ASSESSMENTS}
          />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <div>
              <h4 className="font-display text-sm font-semibold text-slate-900">
                6. Subject-Wise Assessment Accuracy
              </h4>
              <p className="mt-0.5 text-xs text-slate-500">
                Correct answer rate across Quantitative, Logical, Verbal, DI &amp; Technical tracks.
              </p>
            </div>
            <div className="space-y-3 pt-1">
              {data.subjectAssessmentAccuracy.map((subj) => (
                <div key={subj.subject} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-slate-800">
                      {subj.subject}
                    </span>
                    <span className="font-mono font-semibold text-emerald-700 tabular-nums shrink-0">
                      {subj.accuracyPct}% ({subj.correctCount}/{subj.attemptedCount})
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-sm bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 transition-all"
                      style={{ width: `${Math.max(2, subj.accuracyPct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 7. Application Status Distribution */}
        {data.applicationStatusDistribution.length === 0 ? (
          <EmptyChartBox
            title="7. Application Status Distribution"
            message="No internal or tracked external job applications submitted yet."
            actionLabel="Browse Open Jobs"
            actionPath={ROUTES.STUDENT_JOB_MATCHING}
          />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <div>
              <h4 className="font-display text-sm font-semibold text-slate-900">
                7. Application Status Distribution
              </h4>
              <p className="mt-0.5 text-xs text-slate-500">
                Live stage breakdown across submitted &amp; tracked opportunities.
              </p>
            </div>
            <div className="space-y-2.5 pt-1">
              {data.applicationStatusDistribution.map((slice) => {
                const total = data.applicationStatusDistribution.reduce(
                  (acc, s) => acc + s.count,
                  0,
                );
                const pct = total > 0 ? Math.round((slice.count / total) * 100) : 0;
                return (
                  <div key={slice.status} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800">{slice.status}</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {slice.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-sm bg-slate-100 overflow-hidden">
                      <div
                        className="h-full bg-slate-800 transition-all"
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 8. Placement Readiness History */}
        <InteractiveLineChart
          title="8. Placement Readiness History"
          subtitle="Saved historical Placement Readiness snapshots over time"
          points={data.readinessHistory}
          strokeColor="#6d28d9"
          unitSuffix="/100"
          emptyTitle="No readiness snapshots saved yet. Click 'Save Snapshot' below to record timeline checkpoints."
          emptyActionLabel="View Readiness Actions"
          emptyActionPath={ROUTES.STUDENT_PLACEMENT_READINESS}
        />
      </div>
    </section>
  );
};
