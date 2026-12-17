import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Code2,
  Cpu,
  Flame,
  TrendingUp,
} from 'lucide-react';
import { Button } from '../Button';
import {
  CODING_LANGUAGE_LABELS,
  COMPLEXITY_REFERENCE_CATALOG,
  type CodingLanguage,
  type CodingProblemPublic,
} from '../../schemas/codingSchema';
import type { CodingSubmissionRecord } from '../../types';
import type { CodingDashboardMetrics } from '../../utils/codingAnalytics';

interface CodingDashboardPanelProps {
  metrics: CodingDashboardMetrics;
  isLoading: boolean;
  onOpenProblem: (problem: CodingProblemPublic, lang?: CodingLanguage) => void;
  onOpenLibrary: (topicGroup?: string) => void;
  onInspectSubmission: (submission: CodingSubmissionRecord) => void;
}

export function CodingDashboardPanel({
  metrics,
  isLoading,
  onOpenProblem,
  onOpenLibrary,
  onInspectSubmission,
}: CodingDashboardPanelProps) {
  const [showComplexityModal, setShowComplexityModal] = useState(false);

  return (
    <div className="space-y-8">
      {/* Header Banner */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-medium text-indigo-700 dark:text-indigo-400">
              Module 04 &middot; Stage 4.5 &middot; Interactive Coding &amp; SQL Workspace
            </p>
            <h2 className="mt-1.5 font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
              Coding Practice Dashboard
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Solve, run, and submit coding &amp; SQL challenges across Programming Fundamentals, Data Structures, Algorithms, OOP, and Debugging with timed assessments, AI hints, and code reviews. All solved counts, acceptance rates, and streaks are calculated strictly from your Cloud Firestore records.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setShowComplexityModal((prev) => !prev)}
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              <span>Complexity Guide</span>
            </Button>
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={() => onOpenLibrary()}
            >
              <Code2 className="h-4 w-4" aria-hidden="true" />
              <span>Browse Problem Library</span>
            </Button>
          </div>
        </div>

        {/* 4 Real Telemetry KPI Cards */}
        <dl className="mt-8 grid grid-cols-1 gap-4 border-t border-slate-200 pt-6 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <dt className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <span>Problems Solved / Attempted</span>
            </dt>
            <dd className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {isLoading
                ? '—'
                : `${metrics.problemsSolved} / ${metrics.totalAttempted}`}
            </dd>
            <p className="mt-1 text-xs text-slate-600 tabular-nums">
              {metrics.problemsSolved} of {metrics.totalProblemsAvailable} published problems solved
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <dt className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <TrendingUp className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <span>Acceptance Rate</span>
            </dt>
            <dd className="mt-2 font-mono text-2xl font-bold tabular-nums text-indigo-700">
              {isLoading
                ? '—'
                : metrics.totalSubmissions > 0
                  ? `${metrics.acceptanceRate}%`
                  : '—'}
            </dd>
            <p className="mt-1 text-xs text-slate-600 tabular-nums">
              {metrics.successfulSubmissions} accepted / {metrics.totalSubmissions} total submissions
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <dt className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <Flame className="h-4 w-4 text-amber-700" aria-hidden="true" />
              <span>Current Practice Streak</span>
            </dt>
            <dd className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {isLoading ? '—' : `${metrics.currentStreakDays} day(s)`}
            </dd>
            <p className="mt-1 text-xs text-slate-600 tabular-nums">
              Longest streak: {metrics.longestStreakDays} day(s) &middot; 30d activity:{' '}
              {metrics.monthlySubmissionsCount}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <dt className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <Cpu className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <span>Preferred Language</span>
            </dt>
            <dd className="mt-2 font-display text-lg font-bold text-slate-900 truncate">
              {isLoading
                ? '—'
                : metrics.preferredLanguage
                  ? CODING_LANGUAGE_LABELS[metrics.preferredLanguage]
                  : 'Not set yet'}
            </dd>
            <p className="mt-1 text-xs text-slate-600 tabular-nums">
              {metrics.avgAttemptsPerSolved !== null
                ? `Avg ${metrics.avgAttemptsPerSolved} attempt(s) per solved`
                : 'No submissions recorded yet'}
            </p>
          </div>
        </dl>
      </section>

      {/* Optional Complexity Cheat Sheet Drawer */}
      {showComplexityModal && (
        <section className="rounded-xl border border-indigo-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Algorithmic Time &amp; Space Complexity Reference
              </h3>
              <p className="text-xs text-slate-600">
                Benchmark growth orders from O(1) to O(n!) against typical technical interview constraints.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowComplexityModal(false)}
              className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
            >
              Hide Guide
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
            {COMPLEXITY_REFERENCE_CATALOG.map((item) => (
              <div
                key={item.notation}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-1 text-xs"
              >
                <p className="font-mono font-bold text-indigo-700">
                  {item.notation} &middot; {item.label}
                </p>
                <p className="text-slate-700">{item.description}</p>
                <p className="font-mono text-[11px] text-slate-500">
                  Safe n: {item.typicalSafeInputSize}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Continue Previous Coding Session (when draft or prior attempt exists in Firestore) */}
      {metrics.continueSession && (
        <section className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-indigo-800">
              Continue Previous Coding Session
            </p>
            <h3 className="font-display text-base font-bold text-slate-900">
              {metrics.continueSession.problem.title}
            </h3>
            <p className="text-xs text-slate-600">
              {metrics.continueSession.problem.difficulty} &middot;{' '}
              {CODING_LANGUAGE_LABELS[metrics.continueSession.language]} &middot;{' '}
              {metrics.continueSession.source === 'draft'
                ? 'Saved code draft'
                : 'Recent attempt'}
            </p>
          </div>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() =>
              onOpenProblem(
                metrics.continueSession!.problem,
                metrics.continueSession!.language,
              )
            }
          >
            <span>View Problem</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </section>
      )}

      {/* Progress Breakdown: Difficulty & Topic Tracks + Weekly Cadence & Language Stats */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Difficulty &amp; Topic-Wise Progress
            </h3>
            <p className="mt-1 text-xs sm:text-sm text-slate-600">
              Problem coverage computed strictly from your Cloud Firestore progress across difficulty tiers and curriculum tracks.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {metrics.difficultyProgress.map((d) => (
              <div
                key={d.difficulty}
                className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900">{d.difficulty}</span>
                  <span className="font-mono tabular-nums text-slate-600">
                    {d.solvedCount}/{d.availableCount}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full ${
                      d.difficulty === 'Easy'
                        ? 'bg-emerald-600'
                        : d.difficulty === 'Medium'
                          ? 'bg-amber-600'
                          : 'bg-rose-600'
                    }`}
                    style={{ width: `${d.completionPct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-3 border-t border-slate-100 pt-4">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
              Topic-Wise Problem Categories
            </h4>
            {metrics.topicGroupProgress.map((tg) => (
              <div key={tg.topicGroup} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => onOpenLibrary(tg.topicGroup)}
                    className="font-medium text-indigo-700 hover:underline text-left cursor-pointer"
                  >
                    {tg.topicGroup}
                  </button>
                  <span className="font-mono tabular-nums text-slate-600">
                    {tg.solvedCount}/{tg.availableCount} solved ({tg.completionPct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-indigo-600"
                    style={{ width: `${tg.completionPct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {metrics.topicProgress.some((t) => t.attemptedCount > 0) && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-slate-100 pt-4 text-xs">
              <div>
                <p className="font-semibold text-emerald-700">Strongest Topics</p>
                {metrics.strongestTopics.length === 0 ? (
                  <p className="mt-1 text-slate-500">Solve problems to identify strengths.</p>
                ) : (
                  <ul className="mt-1.5 space-y-1 text-slate-700">
                    {metrics.strongestTopics.map((t) => (
                      <li key={t.topic} className="flex justify-between">
                        <span>{t.topic}</span>
                        <span className="font-mono tabular-nums">{t.masteryPct}%</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <p className="font-semibold text-amber-700">Topics Needing Practice</p>
                {metrics.weakestTopics.length === 0 ? (
                  <p className="mt-1 text-slate-500">No weak attempted topics recorded.</p>
                ) : (
                  <ul className="mt-1.5 space-y-1 text-slate-700">
                    {metrics.weakestTopics.map((t) => (
                      <li key={t.topic} className="flex justify-between">
                        <span>{t.topic}</span>
                        <span className="font-mono tabular-nums">{t.masteryPct}%</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Weekly Cadence, Language Breakdown & Frequent Errors */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Activity &amp; Submission Breakdown
            </h3>
            <p className="mt-1 text-xs sm:text-sm text-slate-600">
              7-day coding cadence, language distribution, and recorded submission outcomes.
            </p>
          </div>

          <div className="grid grid-cols-7 gap-2 items-end rounded-lg border border-slate-200 bg-slate-50 p-3 h-32">
            {metrics.weeklyActivity.map((day) => {
              const maxSubs = Math.max(
                1,
                ...metrics.weeklyActivity.map((w) => w.submissions),
              );
              const heightPct =
                day.submissions > 0
                  ? Math.max(16, Math.round((day.submissions / maxSubs) * 100))
                  : 4;
              return (
                <div
                  key={day.dateKey}
                  className="flex flex-col items-center justify-end h-full gap-1"
                >
                  <span className="font-mono text-[10px] text-slate-600 tabular-nums">
                    {day.submissions > 0 ? day.submissions : ''}
                  </span>
                  <div
                    className={`w-full max-w-[24px] rounded-t ${
                      day.accepted > 0
                        ? 'bg-emerald-600'
                        : day.submissions > 0
                          ? 'bg-indigo-500'
                          : 'bg-slate-200'
                    }`}
                    style={{ height: `${heightPct}%` }}
                    title={`${day.label}: ${day.submissions} submission(s), ${day.accepted} accepted`}
                  />
                  <span className="text-[10px] text-slate-500 truncate">
                    {day.label}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 border-t border-slate-100 pt-4 text-xs">
            <div>
              <p className="font-semibold text-slate-800">Language Distribution</p>
              {metrics.languageDistribution.length === 0 ? (
                <p className="mt-1.5 text-slate-500">
                  No code submissions recorded yet.
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {metrics.languageDistribution.map((l) => (
                    <li key={l.language} className="flex justify-between text-slate-700">
                      <span>{CODING_LANGUAGE_LABELS[l.language].split(' ')[0]}</span>
                      <span className="font-mono tabular-nums">
                        {l.accepted}/{l.submissions} ({l.acceptanceRate}%)
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <p className="font-semibold text-slate-800">Recorded Failure Breakdown</p>
              {metrics.frequentErrorTypes.length === 0 ? (
                <p className="mt-1.5 text-slate-500">
                  No failed submission records found.
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {metrics.frequentErrorTypes.map((e) => (
                    <li key={e.status} className="flex justify-between text-rose-800">
                      <span>{e.status}</span>
                      <span className="font-mono tabular-nums">
                        {e.count} ({e.percentage}%)
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Recommended Coding Problems + Recent Submissions History */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-lg font-semibold text-slate-900">
                Recommended Coding Problems
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Prioritized from your unsolved curriculum tracks and topic gaps.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenLibrary()}
              className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
            >
              View All
            </button>
          </div>

          {metrics.recommendedProblems.length === 0 ? (
            <p className="text-xs text-slate-600">
              All currently published coding challenges in the library are marked solved.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
              {metrics.recommendedProblems.map((prob) => (
                <div
                  key={prob.problemId}
                  className="p-3.5 flex items-center justify-between gap-3 bg-white"
                >
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">
                      <span
                        className={`font-semibold ${
                          prob.difficulty === 'Easy'
                            ? 'text-emerald-700'
                            : prob.difficulty === 'Medium'
                              ? 'text-amber-700'
                              : 'text-rose-700'
                        }`}
                      >
                        {prob.difficulty}
                      </span>{' '}
                      &middot; {prob.topicTags.slice(0, 2).join(', ')}
                    </p>
                    <p className="font-display text-sm font-semibold text-slate-900 truncate">
                      {prob.title}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => onOpenProblem(prob)}
                  >
                    <span>View Problem</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-lg font-semibold text-slate-900">
                Recent Submissions
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Recorded student coding submissions persisted in Cloud Firestore.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {metrics.totalSubmissions} total
            </span>
          </div>

          {metrics.recentSubmissions.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-600">
              No coding submissions recorded yet. Browse the Problem Library to explore challenges by topic and difficulty.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
              {metrics.recentSubmissions.map((sub) => (
                <div
                  key={sub.submissionId}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`font-semibold ${
                          sub.status === 'Accepted'
                            ? 'text-emerald-700'
                            : 'text-rose-700'
                        }`}
                      >
                        {sub.status}
                      </span>
                      <span className="text-slate-400">&middot;</span>
                      <span className="font-mono text-slate-700">
                        {sub.language.toUpperCase()}
                      </span>
                      <span className="text-slate-400">&middot;</span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {sub.passedTests}/{sub.totalTests} tests &middot;{' '}
                        {sub.executionTimeMs}ms
                      </span>
                    </div>
                    <p className="font-display text-sm font-semibold text-slate-900 truncate">
                      {sub.problemTitle}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onInspectSubmission(sub)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
                  >
                    <span>Inspect Code</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
