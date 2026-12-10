import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Loader2,
  RotateCcw,
  Sparkles,
  Target,
} from 'lucide-react';
import { Button } from '../Button';
import {
  AssessmentReportRecord,
  AssessmentStudyPlanRecord,
  ResumeAnalysisRecord,
  SkillGapAnalysisRecord,
  STUDY_PLAN_PRESETS,
  StudyPlanPreset,
} from '../../types';
import { ROUTES } from '../../utils/routes';

interface AssessmentResultsViewProps {
  report: AssessmentReportRecord;
  latestResume: ResumeAnalysisRecord | null;
  latestSkillGap: SkillGapAnalysisRecord | null;
  linkedStudyPlans: AssessmentStudyPlanRecord[];
  isGeneratingStudyPlan: boolean;
  studyPlanError: string | null;
  onGenerateStudyPlan: (preset: StudyPlanPreset, durationDays: number) => Promise<void>;
  onToggleStudyPlanDay: (plan: AssessmentStudyPlanRecord, dayNumber: number) => void;
  onOpenSolutionReview: () => void;
  onRetryIncorrect: () => void;
  onDownloadPdf: () => void;
  onBackToDashboard: () => void;
}

function formatSecondsText(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}m ${String(rem).padStart(2, '0')}s`;
}

export function AssessmentResultsView({
  report,
  latestResume,
  latestSkillGap,
  linkedStudyPlans,
  isGeneratingStudyPlan,
  studyPlanError,
  onGenerateStudyPlan,
  onToggleStudyPlanDay,
  onOpenSolutionReview,
  onRetryIncorrect,
  onDownloadPdf,
  onBackToDashboard,
}: AssessmentResultsViewProps) {
  const m = report.metrics;
  const [selectedPreset, setSelectedPreset] = useState<StudyPlanPreset>('7_days');
  const [customDays, setCustomDays] = useState<number>(10);

  const effectiveDurationDays =
    selectedPreset === '7_days'
      ? 7
      : selectedPreset === '15_days'
        ? 15
        : selectedPreset === '30_days'
          ? 30
          : Math.max(3, Math.min(60, customDays));

  const correctPct =
    m.totalQuestions > 0 ? Math.round((m.correctCount / m.totalQuestions) * 100) : 0;
  const incorrectPct =
    m.totalQuestions > 0 ? Math.round((m.incorrectCount / m.totalQuestions) * 100) : 0;
  const unansweredPct = Math.max(0, 100 - correctPct - incorrectPct);

  return (
    <div className="space-y-6">
      {/* Header Summary Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-indigo-700">
              Deterministic Assessment Report &middot; {report.config.mode} &middot;{' '}
              {report.timedOut ? 'Timer Expired Auto-Submission' : 'Submitted'}
            </p>
            <h2 className="font-display text-2xl font-bold text-slate-900">
              {report.title}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              Target Role: {report.config.targetRole} &middot; Track:{' '}
              {report.effectiveCompanyLabel} &middot; Language: {report.config.language}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button type="button" variant="secondary" size="sm" onClick={onBackToDashboard}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Dashboard</span>
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={onDownloadPdf}>
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Download PDF Report</span>
            </Button>
            <Button type="button" variant="primary" size="sm" onClick={onOpenSolutionReview}>
              <Eye className="h-4 w-4" aria-hidden="true" />
              <span>Detailed Solution Review</span>
            </Button>
          </div>
        </div>

        {/* 4 Headline Metrics */}
        <dl className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-6 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <dt className="text-xs font-medium text-slate-500">Final Score</dt>
            <dd className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-indigo-700">
              {m.scorePercentage}%
            </dd>
            <p className="mt-1 font-mono text-xs tabular-nums text-slate-600">
              {m.marksObtained}/{m.totalMarks} marks
              {m.negativeMarksDeducted > 0
                ? ` (-${m.negativeMarksDeducted} negative)`
                : ''}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <dt className="text-xs font-medium text-slate-500">Accuracy</dt>
            <dd className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-emerald-700">
              {m.accuracyPercentage}%
            </dd>
            <p className="mt-1 font-mono text-xs tabular-nums text-slate-600">
              {m.correctCount} correct of {m.attemptedCount} attempted
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <dt className="text-xs font-medium text-slate-500">Time Taken</dt>
            <dd className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-slate-900">
              {formatSecondsText(m.totalTimeSpentSec)}
            </dd>
            <p className="mt-1 font-mono text-xs tabular-nums text-slate-600">
              Avg {m.averageResponseTimeSec}s / attempted question
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <dt className="text-xs font-medium text-slate-500">Completion</dt>
            <dd className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-slate-900">
              {m.completionPercentage}%
            </dd>
            <p className="mt-1 font-mono text-xs tabular-nums text-slate-600">
              {m.attemptedCount}/{m.totalQuestions} attempted &middot; {m.unansweredCount} skipped
            </p>
          </div>
        </dl>
      </section>

      {/* Outcome Distribution Chart & Difficulty Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Response Distribution
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Exact counts computed from locked submission records (no estimated rankings or percentiles).
            </p>
          </div>

          <div className="space-y-2">
            <div
              className="flex h-6 w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
              role="img"
              aria-label={`Correct ${m.correctCount}, Incorrect ${m.incorrectCount}, Unanswered ${m.unansweredCount}`}
            >
              {m.correctCount > 0 && (
                <div
                  className="bg-emerald-600 h-full"
                  style={{ width: `${correctPct}%` }}
                  title={`Correct: ${m.correctCount}`}
                />
              )}
              {m.incorrectCount > 0 && (
                <div
                  className="bg-rose-600 h-full"
                  style={{ width: `${incorrectPct}%` }}
                  title={`Incorrect: ${m.incorrectCount}`}
                />
              )}
              {m.unansweredCount > 0 && (
                <div
                  className="bg-slate-300 h-full"
                  style={{ width: `${unansweredPct}%` }}
                  title={`Unanswered: ${m.unansweredCount}`}
                />
              )}
            </div>

            <div className="grid grid-cols-3 gap-3 pt-2 text-xs">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
                <p className="font-medium text-emerald-900">Correct</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-700">
                  {m.correctCount}
                </p>
              </div>
              <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-3">
                <p className="font-medium text-rose-900">Incorrect</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-rose-700">
                  {m.incorrectCount}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="font-medium text-slate-700">Unanswered</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
                  {m.unansweredCount}
                </p>
              </div>
            </div>
          </div>

          {m.incorrectCount > 0 && (
            <div className="border-t border-slate-100 pt-4 flex items-center justify-between gap-3">
              <p className="text-xs text-slate-600">
                Drill the {m.incorrectCount} missed question{m.incorrectCount === 1 ? '' : 's'} immediately in interactive Solution Review.
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={onRetryIncorrect}
                className="shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry Incorrect</span>
              </Button>
            </div>
          )}
        </section>

        {/* Time Management & Difficulty Table */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900 flex items-center gap-2">
              <Clock className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <span>Time Management &amp; Difficulty Breakdown</span>
            </h3>
            <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-slate-700">
              {m.timeManagementAnalysis.pacingSummary}
            </p>
            <p className="mt-1 font-mono text-xs tabular-nums text-slate-500">
              Actual Avg: {m.timeManagementAnalysis.averageActualTimeSec}s &middot;
              Benchmark Avg: {m.timeManagementAnalysis.averageEstimatedTimeSec}s &middot;
              Rushed Incorrect: {m.timeManagementAnalysis.rushedIncorrectCount}
            </p>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-slate-700">
                <tr>
                  <th className="px-3 py-2 font-semibold">Difficulty</th>
                  <th className="px-3 py-2 font-semibold">Total</th>
                  <th className="px-3 py-2 font-semibold">Correct</th>
                  <th className="px-3 py-2 font-semibold">Wrong</th>
                  <th className="px-3 py-2 font-semibold">Accuracy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {m.difficultyBreakdown.map((d) => (
                  <tr key={d.difficulty}>
                    <td className="px-3 py-2 font-medium text-slate-900">{d.difficulty}</td>
                    <td className="px-3 py-2 font-mono tabular-nums">{d.total}</td>
                    <td className="px-3 py-2 font-mono tabular-nums text-emerald-700">
                      {d.correct}
                    </td>
                    <td className="px-3 py-2 font-mono tabular-nums text-rose-700">
                      {d.incorrect}
                    </td>
                    <td className="px-3 py-2 font-mono tabular-nums font-semibold">
                      {d.accuracyPct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Topic-Wise Performance Breakdown */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Topic-Wise Performance Analysis
            </h3>
            <p className="mt-1 text-xs sm:text-sm text-slate-600">
              Strongest: {m.strongestTopics.join(', ') || 'None >= 70%'} &middot; Weakest:{' '}
              {m.weakestTopics.join(', ') || 'None flagged'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {m.topicBreakdown.map((tb) => (
            <div
              key={tb.topic}
              className="rounded-lg border border-slate-200 bg-slate-50/60 p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {tb.topic}
                  </p>
                  <p className="text-xs text-slate-500">{tb.category}</p>
                </div>
                <span className="font-mono text-sm font-bold tabular-nums text-slate-900 shrink-0">
                  {tb.accuracyPct}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full rounded-full ${
                    tb.accuracyPct >= 75
                      ? 'bg-emerald-600'
                      : tb.accuracyPct >= 50
                        ? 'bg-amber-600'
                        : 'bg-rose-600'
                  }`}
                  style={{ width: `${Math.max(4, tb.accuracyPct)}%` }}
                />
              </div>
              <p className="font-mono text-xs tabular-nums text-slate-600">
                {tb.correct}/{tb.total} correct &middot; {tb.incorrect} wrong &middot;{' '}
                {tb.unanswered} skipped &middot; {tb.avgTimeSec}s avg
              </p>
            </div>
          ))}
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">
            Recommended Improvement Plan
          </p>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm text-slate-700">
            {m.recommendedImprovementPlan.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ul>
        </div>
      </section>

      {/* Personalized Learning Integration & Assessment vs Resume Distinction */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-indigo-700 flex items-center gap-1.5">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>Personalized Study Plan Integration</span>
            </p>
            <h3 className="mt-1 font-display text-lg font-semibold text-slate-900">
              Generate Assessment Improvement Study Plan
            </h3>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 max-w-2xl">
              Creates a focused study plan from your weak assessment topics and connects it alongside your Learning Roadmap without overwriting existing Skill Gap roadmaps.
            </p>
          </div>
          <Link
            to={ROUTES.STUDENT_LEARNING_ROADMAP}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 hover:underline shrink-0"
          >
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            <span>Open Learning Roadmap</span>
          </Link>
        </div>

        {/* Assessment Performance vs Resume Skills Clarity Panel */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
              <Target className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
              <span>Demonstrated in This Assessment</span>
            </p>
            <p className="text-xs text-slate-600">
              Strongest: {m.strongestTopics.join(', ') || 'None at >= 70%'}
            </p>
            <p className="text-xs text-slate-600">
              Needs Practice: {m.weakestTopics.join(', ') || 'All tested topics solid'}
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
              <CalendarDays className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              <span>Evidenced in Latest Resume / Skill Gap</span>
            </p>
            {latestResume ? (
              <>
                <p className="text-xs text-slate-600">
                  Resume Role: {latestResume.targetRole} &middot;{' '}
                  {latestResume.results.technicalSkills.slice(0, 6).join(', ') || 'See Resume Analyzer'}
                </p>
                <p className="text-xs text-slate-600">
                  Skill Gap Priority:{' '}
                  {latestSkillGap
                    ? latestSkillGap.evaluation.skillEvaluations
                        .slice(0, 4)
                        .map((s) => s.skillName)
                        .join(', ') || 'Balanced'
                    : 'No Skill Gap analysis linked'}
                </p>
              </>
            ) : (
              <p className="text-xs text-slate-500">
                No resume analysis saved yet. Assessment scores remain strictly distinct from resume credentials.
              </p>
            )}
          </div>
        </div>

        {/* Study Plan Preset Controls */}
        <div className="flex flex-wrap items-end gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="study-plan-preset"
              className="block text-xs font-semibold text-slate-700"
            >
              Study Plan Duration
            </label>
            <select
              id="study-plan-preset"
              value={selectedPreset}
              onChange={(e) => setSelectedPreset(e.target.value as StudyPlanPreset)}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {STUDY_PLAN_PRESETS.map((p) => (
                <option key={p} value={p}>
                  {p === '7_days'
                    ? '7-Day Improvement Plan'
                    : p === '15_days'
                      ? '15-Day Aptitude Prep Plan'
                      : p === '30_days'
                        ? '30-Day Placement Prep Plan'
                        : 'Custom Study Plan (3–60 Days)'}
                </option>
              ))}
            </select>
          </div>

          {selectedPreset === 'custom' && (
            <div className="space-y-1.5">
              <label
                htmlFor="custom-study-days"
                className="block text-xs font-semibold text-slate-700"
              >
                Custom Days
              </label>
              <input
                id="custom-study-days"
                type="number"
                min={3}
                max={60}
                value={customDays}
                onChange={(e) => setCustomDays(Number(e.target.value) || 7)}
                className="w-24 min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900"
              />
            </div>
          )}

          <Button
            type="button"
            variant="primary"
            size="md"
            disabled={isGeneratingStudyPlan}
            onClick={() =>
              void onGenerateStudyPlan(selectedPreset, effectiveDurationDays)
            }
          >
            {isGeneratingStudyPlan ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Generating {effectiveDurationDays}-Day Plan...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>Create {effectiveDurationDays}-Day Prep Plan</span>
              </>
            )}
          </Button>
        </div>

        {studyPlanError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900"
          >
            <AlertCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{studyPlanError}</span>
          </div>
        )}

        {/* Linked Saved Study Plans */}
        {linkedStudyPlans.map((sp) => (
          <div
            key={sp.planId}
            className="rounded-xl border border-indigo-200 bg-indigo-50/30 p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="font-display text-base font-bold text-slate-900">
                  {sp.plan.title}
                </h4>
                <p className="mt-1 text-xs text-slate-600">{sp.plan.summary}</p>
              </div>
              <span className="font-mono text-xs font-semibold tabular-nums text-indigo-700 shrink-0">
                {sp.completedDays.length}/{sp.durationDays} days done
              </span>
            </div>

            <p className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-700">
              {sp.plan.assessmentVsResumeNote}
            </p>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {sp.plan.days.map((day) => {
                const done = sp.completedDays.includes(day.dayNumber);
                return (
                  <button
                    key={day.dayNumber}
                    type="button"
                    aria-pressed={done}
                    onClick={() => onToggleStudyPlanDay(sp, day.dayNumber)}
                    className={`rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                      done
                        ? 'border-emerald-300 bg-emerald-50/70'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className={done ? 'text-emerald-800' : 'text-indigo-700'}>
                        Day {day.dayNumber} &middot; {day.focusTopic}
                      </span>
                      <CheckCircle2
                        className={`h-4 w-4 ${
                          done ? 'text-emerald-700' : 'text-slate-300'
                        }`}
                        aria-hidden="true"
                      />
                    </div>
                    <p className="mt-1 text-xs font-medium text-slate-900">
                      {day.objective}
                    </p>
                    <p className="mt-1 text-xs text-slate-600">{day.practiceActivity}</p>
                    <p className="mt-1.5 font-mono text-[11px] tabular-nums text-slate-500">
                      {day.targetQuestionCount} questions &middot; {day.estimatedMinutes}m
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
