import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Code2,
  Compass,
  Eye,
  FileSearch,
  Play,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { Button } from '../Button';
import {
  MockInterviewDashboardMetrics,
  PracticeRecommendation,
} from '../../utils/mockInterviewAnalytics';
import { MockInterviewSessionRecord } from '../../types';
import { ROUTES } from '../../utils/routes';

interface MockInterviewDashboardPanelProps {
  metrics: MockInterviewDashboardMetrics;
  resumeRecommendations: PracticeRecommendation[];
  sessions: MockInterviewSessionRecord[];
  isLoading: boolean;
  hasResumeAnalysis: boolean;
  deletingSessionId: string | null;
  onStartNewClick: () => void;
  onLaunchRecommendation: (rec: PracticeRecommendation) => void;
  onViewSession: (session: MockInterviewSessionRecord) => void;
  onDeleteSession: (sessionId: string) => void;
}

function formatSessionDate(session: MockInterviewSessionRecord): string {
  const ms = session.createdAt
    ? session.createdAt.toMillis()
    : session.createdAtMs;
  if (!ms) return 'Saved';
  return new Date(ms).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatElapsed(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

function getReadinessColorClass(level: string): string {
  if (level === 'Ready') return 'text-emerald-700';
  if (level === 'Developing') return 'text-amber-700';
  if (level === 'Foundational') return 'text-rose-700';
  return 'text-slate-600';
}

function getScoreBarClass(score: number): string {
  if (score >= 75) return 'bg-emerald-600';
  if (score >= 50) return 'bg-amber-600';
  return 'bg-rose-600';
}

export function MockInterviewDashboardPanel({
  metrics,
  resumeRecommendations,
  sessions,
  isLoading,
  hasResumeAnalysis,
  deletingSessionId,
  onStartNewClick,
  onLaunchRecommendation,
  onViewSession,
  onDeleteSession,
}: MockInterviewDashboardPanelProps) {
  const latest = metrics.latestSession;

  return (
    <div className="space-y-8">
      {/* Header Banner */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-medium text-indigo-700">
              Module 04 &middot; Stage 4.1 &middot; AI Mock Interview Studio
            </p>
            <h2 className="mt-1.5 font-display text-2xl font-bold text-slate-900">
              Interview Readiness Dashboard
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
              Practice role-specific, technical, behavioral, aptitude, and resume-grounded interviews powered by Gemini AI. All scores and competency insights are calculated strictly from your saved interview sessions.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              to={ROUTES.STUDENT_PLACEMENT_READINESS}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <BarChart3 className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <span>Readiness Index</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to={ROUTES.STUDENT_ASSESSMENTS}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <ClipboardCheck className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <span>Placement Assessments</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to={ROUTES.STUDENT_CODING_PRACTICE}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Code2 className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <span>Coding Practice</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={onStartNewClick}
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              <span>Start New Mock Interview</span>
            </Button>
          </div>
        </div>

        {/* 4 Real KPI Summary Cards */}
        <dl className="mt-8 grid grid-cols-1 gap-4 border-t border-slate-200 pt-6 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <dt className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <ClipboardCheck className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <span>Total Interviews Completed</span>
            </dt>
            <dd className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {isLoading ? '—' : metrics.totalInterviewsCompleted}
            </dd>
            <p className="mt-1 text-xs text-slate-500">
              {metrics.totalInterviewsCompleted === 0
                ? 'No saved sessions yet'
                : 'Evaluated & saved in Firestore'}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <dt className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <BarChart3 className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <span>Average Interview Score</span>
            </dt>
            <dd className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {metrics.averageScore !== null ? `${metrics.averageScore}/100` : '—'}
            </dd>
            <p className="mt-1 text-xs text-slate-500">
              {metrics.averageScore !== null
                ? 'Mean across all completed rounds'
                : 'Awaiting first evaluated session'}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <dt className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <TrendingUp className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <span>Latest Performance</span>
            </dt>
            <dd className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {latest ? `${latest.overallScore}/100` : '—'}
            </dd>
            <p className="mt-1 text-xs text-slate-500 truncate">
              {latest
                ? `${latest.effectiveRole}${
                    metrics.latestScoreDelta !== null
                      ? ` · ${metrics.latestScoreDelta >= 0 ? '+' : ''}${metrics.latestScoreDelta} vs prior`
                      : ''
                  }`
                : 'No recent session recorded'}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <dt className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <Award className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <span>Interview Readiness</span>
            </dt>
            <dd
              className={`mt-2 font-display text-xl font-bold ${getReadinessColorClass(
                metrics.readinessAssessment.level,
              )}`}
            >
              {metrics.readinessAssessment.level}
            </dd>
            <p className="mt-1 text-xs text-slate-600 line-clamp-2">
              {metrics.readinessAssessment.summary}
            </p>
          </div>
        </dl>
      </section>

      {/* Competency Analytics + Recommendations */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Competency Breakdown */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <h3 className="font-display text-lg font-semibold text-slate-900">
            Competency Signals
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Aggregated topic performance across your saved mock interview evaluations.
          </p>

          {sessions.length === 0 ? (
            <div className="mt-6 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
              <Target className="mx-auto h-7 w-7 text-slate-400" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-slate-800">
                No competency data recorded yet
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Complete one mock interview session to surface your strongest competencies and priority focus areas.
              </p>
            </div>
          ) : (
            <div className="mt-6 space-y-6">
              <div>
                <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>Strongest Competencies</span>
                </h4>
                {metrics.strongestCompetencies.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    No competencies at or above 65/100 yet. Focus on the improvement topics below.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-3">
                    {metrics.strongestCompetencies.map((comp) => (
                      <li key={comp.competency} className="space-y-1">
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-medium text-slate-800">
                            {comp.competency}
                          </span>
                          <span className="font-mono text-xs tabular-nums text-emerald-700">
                            {comp.averageScore}/100 &middot; {comp.attempts}x
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${getScoreBarClass(comp.averageScore)}`}
                            style={{ width: `${comp.averageScore}%` }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="border-t border-slate-100 pt-5">
                <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-amber-700">
                  <Compass className="h-4 w-4" aria-hidden="true" />
                  <span>Areas Requiring Improvement</span>
                </h4>
                {metrics.areasRequiringImprovement.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    All evaluated competencies are currently scoring 70/100 or higher. Try Advanced difficulty next.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-3">
                    {metrics.areasRequiringImprovement.map((comp) => (
                      <li key={comp.competency} className="space-y-1">
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-medium text-slate-800">
                            {comp.competency}
                          </span>
                          <span className="font-mono text-xs tabular-nums text-amber-700">
                            {comp.averageScore}/100 &middot; {comp.attempts}x
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${getScoreBarClass(comp.averageScore)}`}
                            style={{ width: `${Math.max(6, comp.averageScore)}%` }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Recommended Practice & Resume-Based Recommendations */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Recommended Practice Tracks
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Tailored sessions based on your interview history, saved resume analysis, and skill gaps.
            </p>
          </div>

          {/* Resume-Based Recommendations */}
          <div className="space-y-3">
            <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-indigo-700">
              <FileSearch className="h-4 w-4" aria-hidden="true" />
              <span>Resume-Based Interview Recommendations</span>
            </h4>
            {!hasResumeAnalysis ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <p className="text-sm font-medium text-slate-800">
                  No saved resume analysis linked yet
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Analyze your resume once to unlock personalized project-defense and skill-gap interview tracks—or configure any role interview manually.
                </p>
                <Link
                  to={ROUTES.STUDENT_RESUME_ANALYZER}
                  className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 hover:text-indigo-900"
                >
                  <span>Open Resume Analyzer</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            ) : (
              <div className="space-y-3">
                {resumeRecommendations.map((rec) => (
                  <div
                    key={rec.id}
                    className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-4 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">
                        {rec.title}
                      </p>
                      <p className="mt-1 text-xs text-slate-600">{rec.reason}</p>
                      <p className="mt-1.5 text-xs text-slate-500">
                        {rec.suggestedCategory} &middot; {rec.suggestedDifficulty}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => onLaunchRecommendation(rec)}
                      className="shrink-0"
                    >
                      <span>Configure</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Performance-Based Practice Recommendations */}
          <div className="border-t border-slate-100 pt-5 space-y-3">
            <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-700">
              <Sparkles className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <span>Recommended Interview Practice</span>
            </h4>
            {metrics.recommendedPractice.length === 0 ? (
              <p className="text-xs text-slate-500">
                Complete your first interview to receive adaptive practice recommendations grounded in your performance scores.
              </p>
            ) : (
              <div className="space-y-3">
                {metrics.recommendedPractice.map((rec) => (
                  <div
                    key={rec.id}
                    className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-4 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">
                        {rec.title}
                      </p>
                      <p className="mt-1 text-xs text-slate-600">{rec.reason}</p>
                      <p className="mt-1.5 text-xs text-slate-500">
                        {rec.suggestedCategory} &middot; {rec.suggestedDifficulty}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => onLaunchRecommendation(rec)}
                      className="shrink-0"
                    >
                      <span>Practice</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Recent Interview History */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Recent Interview History
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Review detailed question-by-question AI feedback and model answer frameworks from previous sessions.
            </p>
          </div>
          {sessions.length > 0 && (
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {sessions.length} saved session{sessions.length === 1 ? '' : 's'}
            </span>
          )}
        </div>

        {isLoading ? (
          <div className="mt-6 space-y-3">
            {[1, 2].map((idx) => (
              <div
                key={idx}
                className="h-20 rounded-lg border border-slate-200 bg-slate-50 animate-pulse"
              />
            ))}
          </div>
        ) : sessions.length === 0 ? (
          <div className="mt-6 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
            <p className="font-display text-base font-semibold text-slate-900">
              No saved mock interviews yet
            </p>
            <p className="mt-1.5 mx-auto max-w-md text-sm text-slate-600">
              Configure a Technical, HR/Behavioral, Coding, Aptitude, or Resume-Based interview to begin building your readiness record.
            </p>
            <div className="mt-5">
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={onStartNewClick}
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>Configure First Interview</span>
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-5 divide-y divide-slate-200 border-t border-slate-200">
            {sessions.map((session) => (
              <article
                key={session.sessionId}
                className="flex flex-col gap-4 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-medium text-indigo-700">
                      {session.category}
                    </span>
                    <span aria-hidden="true">&middot;</span>
                    <span>{session.difficulty}</span>
                    <span aria-hidden="true">&middot;</span>
                    <span>{session.language}</span>
                    <span aria-hidden="true">&middot;</span>
                    <span className="tabular-nums">{formatSessionDate(session)}</span>
                  </div>
                  <h4 className="font-display text-base font-semibold text-slate-900">
                    {session.effectiveRole}
                    {session.companyName ? ` · ${session.companyName}` : ''}
                  </h4>
                  <p className="text-xs text-slate-600">
                    {session.answeredCount}/{session.questionCount} answered &middot;{' '}
                    {formatElapsed(session.elapsedSeconds)} &middot; Readiness:{' '}
                    <span className={getReadinessColorClass(session.readinessAssessment)}>
                      {session.readinessAssessment}
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right">
                    <p className="font-mono text-lg font-bold tabular-nums text-slate-900">
                      {session.overallScore}/100
                    </p>
                    <p className="text-xs text-slate-500">Overall Score</p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => onViewSession(session)}
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Review</span>
                    </Button>
                    <button
                      type="button"
                      aria-label={`Delete interview session for ${session.effectiveRole}`}
                      disabled={deletingSessionId === session.sessionId}
                      onClick={() => onDeleteSession(session.sessionId)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-rose-300 hover:text-rose-700 disabled:opacity-50 transition-colors"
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
