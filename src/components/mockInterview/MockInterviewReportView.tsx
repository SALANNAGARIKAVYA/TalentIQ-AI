import {
  AlertTriangle,
  ArrowLeft,
  Award,
  CheckCircle2,
  Compass,
  Play,
  RefreshCw,
} from 'lucide-react';
import { Button } from '../Button';
import { MockInterviewSessionRecord } from '../../types';

interface MockInterviewReportViewProps {
  session: MockInterviewSessionRecord;
  isUnsavedDraft: boolean;
  saveErrorMessage: string | null;
  isRetryingSave: boolean;
  onRetrySave?: () => void;
  onBackToDashboard: () => void;
  onPracticeAgain: (session: MockInterviewSessionRecord) => void;
}

function formatElapsed(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

function getScoreTone(score: number): string {
  if (score >= 75) return 'text-emerald-700';
  if (score >= 50) return 'text-amber-700';
  return 'text-rose-700';
}

function getBarTone(score: number): string {
  if (score >= 75) return 'bg-emerald-600';
  if (score >= 50) return 'bg-amber-600';
  return 'bg-rose-600';
}

export function MockInterviewReportView({
  session,
  isUnsavedDraft,
  saveErrorMessage,
  isRetryingSave,
  onRetrySave,
  onBackToDashboard,
  onPracticeAgain,
}: MockInterviewReportViewProps) {
  return (
    <div className="space-y-6">
      {isUnsavedDraft && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5 text-sm text-amber-900">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              <p className="font-semibold">Session evaluated, awaiting Cloud Firestore save</p>
              <p className="mt-0.5 text-xs">
                {saveErrorMessage ||
                  'Could not persist this session to Cloud Firestore automatically.'}
              </p>
            </div>
          </div>
          {onRetrySave && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isRetryingSave}
              onClick={onRetrySave}
              className="shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isRetryingSave ? 'Saving...' : 'Retry Save'}</span>
            </Button>
          )}
        </div>
      )}

      {/* Overall Score & Summary */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <button
              type="button"
              onClick={onBackToDashboard}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-indigo-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Interview Dashboard</span>
            </button>
            <p className="mt-3 text-xs font-medium text-indigo-700">
              {session.category} &middot; {session.experienceLevel} &middot;{' '}
              {session.difficulty} &middot; {session.language}
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-slate-900">
              {session.effectiveRole}
              {session.companyName ? ` · ${session.companyName}` : ''}
            </h2>
          </div>

          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => onPracticeAgain(session)}
            className="shrink-0"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            <span>Practice Similar Round</span>
          </Button>
        </div>

        <dl className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-200 pt-6 sm:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <dt className="text-xs font-medium text-slate-500">Overall Score</dt>
            <dd
              className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${getScoreTone(
                session.overallScore,
              )}`}
            >
              {session.overallScore}/100
            </dd>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <dt className="text-xs font-medium text-slate-500">
              Readiness Assessment
            </dt>
            <dd
              className={`mt-1.5 flex items-center gap-1.5 font-display text-xl font-bold ${getScoreTone(
                session.overallScore,
              )}`}
            >
              <Award className="h-5 w-5" aria-hidden="true" />
              <span>{session.readinessAssessment}</span>
            </dd>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <dt className="text-xs font-medium text-slate-500">Completion</dt>
            <dd className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-900">
              {session.answeredCount}/{session.questionCount}
            </dd>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <dt className="text-xs font-medium text-slate-500">Time Spent</dt>
            <dd className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-900">
              {formatElapsed(session.elapsedSeconds)}
            </dd>
          </div>
        </dl>

        <p dir="auto" className="mt-6 text-sm leading-relaxed text-slate-700">
          {session.overallSummary}
        </p>
        <p className="mt-3 text-xs text-slate-500">{session.advisoryNotice}</p>
      </section>

      {/* Competencies & Next Steps */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h3 className="font-display text-lg font-semibold text-slate-900">
            Competency Breakdown
          </h3>
          <ul className="space-y-3">
            {session.competencyScores.map((comp) => (
              <li key={comp.competency} className="space-y-1">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-800">{comp.competency}</span>
                  <span
                    className={`font-mono text-xs font-semibold tabular-nums ${getScoreTone(
                      comp.score,
                    )}`}
                  >
                    {comp.score}/100 ({comp.questionCount} Q)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${getBarTone(comp.score)}`}
                    style={{ width: `${Math.max(4, comp.score)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Strengths &amp; Next Steps
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Strongest Areas</span>
                </p>
                {session.strongestCompetencies.length === 0 ? (
                  <p className="mt-1.5 text-xs text-slate-500">
                    No competencies &ge; 65/100 in this round.
                  </p>
                ) : (
                  <ul className="mt-1.5 list-disc pl-4 space-y-1 text-xs text-slate-700">
                    {session.strongestCompetencies.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                  <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Needs Improvement</span>
                </p>
                {session.areasForImprovement.length === 0 ? (
                  <p className="mt-1.5 text-xs text-slate-500">
                    All topics scored &ge; 70/100.
                  </p>
                ) : (
                  <ul className="mt-1.5 list-disc pl-4 space-y-1 text-xs text-slate-700">
                    {session.areasForImprovement.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">
              Recommended Next Steps
            </p>
            <ul className="mt-2 list-disc pl-4 space-y-1.5 text-sm text-slate-700">
              {session.recommendedNextSteps.map((step) => (
                <li key={step} dir="auto">
                  {step}
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>

      {/* Question-by-Question Review */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <h3 className="font-display text-lg font-semibold text-slate-900">
          Question-by-Question Evaluation
        </h3>

        <div className="divide-y divide-slate-200 border-t border-slate-200">
          {session.questionFeedback.map((qf) => (
            <article key={qf.questionId} className="py-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500">
                  <span className="font-mono font-semibold text-indigo-700">
                    Q{qf.order}
                  </span>{' '}
                  &middot; {qf.competency} &middot; {qf.verdict}
                </p>
                <span
                  className={`font-mono text-sm font-bold tabular-nums ${getScoreTone(
                    qf.score,
                  )}`}
                >
                  {qf.score}/100
                </span>
              </div>

              <h4 dir="auto" className="font-display text-base font-semibold text-slate-900">
                {qf.prompt}
              </h4>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-800">
                <p className="text-xs font-semibold text-slate-500">Your Answer</p>
                <p dir="auto" className="mt-1 whitespace-pre-wrap leading-relaxed">
                  {qf.skipped || !qf.userAnswer
                    ? 'Question skipped by candidate.'
                    : qf.userAnswer}
                </p>
              </div>

              <p dir="auto" className="text-sm leading-relaxed text-slate-700">
                <strong className="font-semibold text-slate-900">Evaluation:</strong>{' '}
                {qf.feedback}
              </p>

              {(qf.strengths.length > 0 || qf.improvements.length > 0) && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
                  {qf.strengths.length > 0 && (
                    <div>
                      <p className="font-semibold text-emerald-700">What Worked Well</p>
                      <ul className="mt-1 list-disc pl-4 space-y-1 text-slate-700">
                        {qf.strengths.map((s) => (
                          <li key={s} dir="auto">
                            {s}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {qf.improvements.length > 0 && (
                    <div>
                      <p className="font-semibold text-amber-700">How to Strengthen</p>
                      <ul className="mt-1 list-disc pl-4 space-y-1 text-slate-700">
                        {qf.improvements.map((imp) => (
                          <li key={imp} dir="auto">
                            {imp}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-3.5 text-xs text-slate-800">
                <p className="font-semibold text-indigo-900">
                  Suggested Model Answer Outline
                </p>
                <p dir="auto" className="mt-1 leading-relaxed">
                  {qf.suggestedAnswer}
                </p>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
