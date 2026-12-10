import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BarChart3,
  Bookmark,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Compass,
  Download,
  Eye,
  Play,
  RotateCcw,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import { Button } from '../Button';
import {
  AssessmentCategory,
  AssessmentDifficulty,
  AssessmentReportRecord,
  AssessmentSessionRecord,
  AssessmentStudyPlanRecord,
  BookmarkedQuestionRecord,
} from '../../types';
import { AssessmentDashboardStats } from '../../utils/assessmentAnalytics';
import { ROUTES } from '../../utils/routes';

interface AssessmentDashboardPanelProps {
  stats: AssessmentDashboardStats;
  reports: AssessmentReportRecord[];
  bookmarksCount: number;
  studyPlans: AssessmentStudyPlanRecord[];
  isLoading: boolean;
  deletingSessionId: string | null;
  onStartNewClick: () => void;
  onResumeSession: (session: AssessmentSessionRecord) => void;
  onPracticeTopic: (params: {
    topic: string;
    category: AssessmentCategory;
    difficulty: AssessmentDifficulty;
  }) => void;
  onViewReport: (report: AssessmentReportRecord) => void;
  onDownloadReportPdf: (report: AssessmentReportRecord) => void;
  onDeleteSession: (sessionId: string) => void;
  onOpenBookmarks: () => void;
  bookmarkedPreview?: BookmarkedQuestionRecord[];
}

function formatDateLabel(ms: number): string {
  if (!ms) return 'Saved';
  return new Date(ms).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatDurationSec(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}m ${String(r).padStart(2, '0')}s`;
}

export function AssessmentDashboardPanel({
  stats,
  reports,
  bookmarksCount,
  studyPlans,
  isLoading,
  deletingSessionId,
  onStartNewClick,
  onResumeSession,
  onPracticeTopic,
  onViewReport,
  onDownloadReportPdf,
  onDeleteSession,
  onOpenBookmarks,
}: AssessmentDashboardPanelProps) {
  return (
    <div className="space-y-8">
      {/* Hero Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium text-indigo-700">
              Module 04 &middot; Stage 4.4 &middot; Placement Assessment Studio
            </p>
            <h2 className="font-display text-2xl font-bold text-slate-900">
              Aptitude &amp; Placement Assessment Dashboard
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Practice Quantitative Aptitude, Logical Reasoning, Verbal Ability, Data Interpretation, Technical MCQs, and Company-Oriented placement tracks in Practice or Examination mode. Every metric below is computed strictly from your real saved sessions.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              to={ROUTES.STUDENT_PLACEMENT_READINESS}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <BarChart3 className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <span>Career Readiness</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={onOpenBookmarks}
            >
              <Bookmark className="h-4 w-4" aria-hidden="true" />
              <span className="tabular-nums">Bookmarked ({bookmarksCount})</span>
            </Button>
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={onStartNewClick}
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              <span>Start New Assessment</span>
            </Button>
          </div>
        </div>

        {/* 7 Real KPI Metrics */}
        <dl className="mt-8 grid grid-cols-1 gap-4 border-t border-slate-200 pt-6 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <dt className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <ClipboardCheck className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <span>Total Attempted</span>
            </dt>
            <dd className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {isLoading ? '—' : stats.totalAssessmentsAttempted}
            </dd>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {stats.completedAssessmentsCount} completed &middot;{' '}
              {stats.unfinishedSessions.length} in progress
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <dt className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <span>Average Score</span>
            </dt>
            <dd className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {stats.averageScorePercentage !== null
                ? `${stats.averageScorePercentage}%`
                : '—'}
            </dd>
            <p className="mt-1 text-xs text-slate-500">
              {stats.averageScorePercentage !== null
                ? 'Mean normalized marks %'
                : 'Complete an assessment to view'}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <dt className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <Target className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <span>Overall Accuracy</span>
            </dt>
            <dd className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {stats.overallAccuracyPercentage !== null
                ? `${stats.overallAccuracyPercentage}%`
                : '—'}
            </dd>
            <p className="mt-1 text-xs text-slate-500">
              {stats.overallAccuracyPercentage !== null
                ? 'Correct / Attempted questions'
                : 'Awaiting scored attempts'}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <dt className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <Clock className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <span>Avg Response Time</span>
            </dt>
            <dd className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {stats.averageResponseTimeSec !== null
                ? `${stats.averageResponseTimeSec}s`
                : '—'}
            </dd>
            <p className="mt-1 text-xs text-slate-500">
              {stats.averageResponseTimeSec !== null
                ? 'Seconds per attempted question'
                : 'Recorded upon submission'}
            </p>
          </div>
        </dl>

        {/* Subject Strength Summary Strip */}
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-4 py-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">Best-Performing Subject</p>
              <p className="mt-0.5 text-sm font-semibold text-emerald-700 truncate">
                {stats.bestPerformingSubject ?? 'Not evaluated yet'}
              </p>
            </div>
            <Award className="h-5 w-5 text-emerald-700 shrink-0" aria-hidden="true" />
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-4 py-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">Weakest Subject (Priority Focus)</p>
              <p className="mt-0.5 text-sm font-semibold text-amber-700 truncate">
                {stats.weakestSubject ?? 'No weak subject flagged yet'}
              </p>
            </div>
            <Compass className="h-5 w-5 text-amber-700 shrink-0" aria-hidden="true" />
          </div>
        </div>
      </section>

      {/* Unfinished Assessment Recovery Cards */}
      {stats.unfinishedSessions.length > 0 && (
        <section className="rounded-xl border border-amber-300 bg-amber-50/70 p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-amber-950">
                Continue Unfinished Assessment
              </h3>
              <p className="mt-0.5 text-xs text-amber-900">
                Your saved responses and question cursor are stored in Cloud Firestore. Resume or submit expired timers immediately.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {stats.unfinishedSessions.map((session) => {
              const remainingMs = Math.max(0, session.deadlineAtMs - Date.now());
              const isPastDeadline = remainingMs === 0;
              return (
                <div
                  key={session.sessionId}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-lg border border-amber-200 bg-white p-4"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-medium text-indigo-700">
                      {session.config.mode} &middot; {session.config.difficulty} &middot;{' '}
                      {session.config.questionCount} questions
                    </p>
                    <h4 className="font-display text-sm font-semibold text-slate-900 truncate">
                      {session.title}
                    </h4>
                    <p className="text-xs text-slate-600 tabular-nums">
                      Started {formatDateLabel(session.startedAtMs)} &middot;{' '}
                      {isPastDeadline
                        ? 'Timer deadline reached — finalize to receive scored report'
                        : `${Math.ceil(remainingMs / 60000)}m remaining`}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => onResumeSession(session)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isPastDeadline ? 'Review & Finalize' : 'Continue Assessment'}</span>
                    </Button>
                    <button
                      type="button"
                      aria-label={`Discard unfinished assessment ${session.title}`}
                      disabled={deletingSessionId === session.sessionId}
                      onClick={() => onDeleteSession(session.sessionId)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-rose-300 hover:text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Recommended Practice Topics & Subject Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-lg font-semibold text-slate-900">
                Recommended Practice Topics
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                Derived directly from topics under 75% accuracy across your completed attempts.
              </p>
            </div>
            <Sparkles className="h-5 w-5 text-indigo-700 shrink-0" aria-hidden="true" />
          </div>

          {stats.recommendedPracticeTopics.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-600">
              Complete an assessment to surface weak or unattempted topics for targeted practice drills.
            </div>
          ) : (
            <div className="space-y-3">
              {stats.recommendedPracticeTopics.map((rec) => (
                <div
                  key={`${rec.category}-${rec.topic}`}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">{rec.topic}</p>
                    <p className="mt-0.5 text-xs text-slate-600">{rec.reason}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {rec.category} &middot; Suggested: {rec.suggestedDifficulty} Practice
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      onPracticeTopic({
                        topic: rec.topic,
                        category: rec.category as AssessmentCategory,
                        difficulty: rec.suggestedDifficulty,
                      })
                    }
                    className="shrink-0"
                  >
                    <span>Practice Topic</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-lg font-semibold text-slate-900">
                Subject Accuracy &amp; Linked Prep Plans
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                Cross-subject accuracy comparison and saved placement study plans.
              </p>
            </div>
            <BarChart3 className="h-5 w-5 text-indigo-700 shrink-0" aria-hidden="true" />
          </div>

          {stats.subjectPerformance.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-600">
              No subject metrics recorded yet.
            </div>
          ) : (
            <ul className="space-y-3">
              {stats.subjectPerformance.map((subj) => (
                <li key={subj.subject} className="space-y-1">
                  <div className="flex items-center justify-between text-xs sm:text-sm">
                    <span className="font-medium text-slate-800">{subj.subject}</span>
                    <span className="font-mono tabular-nums text-slate-700">
                      {subj.averageAccuracyPct}% accuracy &middot; {subj.attempts} run
                      {subj.attempts === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${
                        subj.averageAccuracyPct >= 75
                          ? 'bg-emerald-600'
                          : subj.averageAccuracyPct >= 50
                            ? 'bg-amber-600'
                            : 'bg-rose-600'
                      }`}
                      style={{ width: `${Math.max(4, subj.averageAccuracyPct)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}

          {studyPlans.length > 0 && (
            <div className="border-t border-slate-200 pt-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide">
                  Active Assessment Study Plans ({studyPlans.length})
                </p>
                <Link
                  to={ROUTES.STUDENT_LEARNING_ROADMAP}
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:underline"
                >
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open in Learning Roadmap</span>
                </Link>
              </div>
              {studyPlans.slice(0, 3).map((sp) => (
                <div
                  key={sp.planId}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                >
                  <span className="font-medium text-slate-800 truncate">
                    {sp.plan.title}
                  </span>
                  <span className="font-mono tabular-nums text-indigo-700 shrink-0 ml-2">
                    {sp.completedDays.length}/{sp.durationDays} days
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Recent Assessment History */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Recent Assessment History
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Inspect full analytics, topic breakdowns, step-by-step solutions, and downloadable PDF score reports.
            </p>
          </div>
          {reports.length > 0 && (
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {reports.length} completed report{reports.length === 1 ? '' : 's'}
            </span>
          )}
        </div>

        {isLoading ? (
          <div className="mt-6 space-y-3">
            {[1, 2].map((i) => (
              <div
                key={i}
                className="h-20 rounded-lg border border-slate-200 bg-slate-50 animate-pulse"
              />
            ))}
          </div>
        ) : reports.length === 0 ? (
          <div className="mt-6 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
            <p className="font-display text-base font-semibold text-slate-900">
              No completed assessments yet
            </p>
            <p className="mt-1.5 mx-auto max-w-md text-sm text-slate-600">
              Configure a Practice or Timed Examination across Quantitative Aptitude, Logical Reasoning, Verbal Ability, Data Interpretation, or Technical MCQs to build your verified score history.
            </p>
            <div className="mt-5">
              <Button type="button" variant="primary" size="sm" onClick={onStartNewClick}>
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>Configure First Assessment</span>
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-5 divide-y divide-slate-200 border-t border-slate-200">
            {reports.map((report) => (
              <article
                key={report.reportId}
                className="flex flex-col gap-4 py-4 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-medium text-indigo-700">
                      {report.config.mode}
                    </span>
                    <span aria-hidden="true">&middot;</span>
                    <span>{report.config.difficulty}</span>
                    <span aria-hidden="true">&middot;</span>
                    <span>{report.config.language}</span>
                    <span aria-hidden="true">&middot;</span>
                    <span className="tabular-nums">
                      {formatDateLabel(report.submittedAtMs)}
                    </span>
                    {report.timedOut && (
                      <>
                        <span aria-hidden="true">&middot;</span>
                        <span className="text-amber-700 font-medium">Auto-submitted</span>
                      </>
                    )}
                  </div>

                  <h4 className="font-display text-base font-semibold text-slate-900">
                    {report.title}
                  </h4>
                  <p className="text-xs text-slate-600 tabular-nums">
                    {report.metrics.correctCount}/{report.metrics.totalQuestions} correct
                    &middot; {report.metrics.accuracyPercentage}% accuracy &middot;{' '}
                    {formatDurationSec(report.metrics.totalTimeSpentSec)} &middot; Role:{' '}
                    {report.config.targetRole}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-4 shrink-0">
                  <div className="text-right">
                    <p className="font-mono text-lg font-bold tabular-nums text-slate-900">
                      {report.metrics.scorePercentage}%
                    </p>
                    <p className="font-mono text-xs tabular-nums text-slate-500">
                      {report.metrics.marksObtained}/{report.metrics.totalMarks} marks
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => onViewReport(report)}
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Results &amp; Solutions</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`Download PDF report for ${report.title}`}
                      onClick={() => onDownloadReportPdf(report)}
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>PDF</span>
                    </Button>
                    <button
                      type="button"
                      aria-label={`Delete assessment report ${report.title}`}
                      disabled={deletingSessionId === report.sessionId}
                      onClick={() => onDeleteSession(report.sessionId)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-rose-300 hover:text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
