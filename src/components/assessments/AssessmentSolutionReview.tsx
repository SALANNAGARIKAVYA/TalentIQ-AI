import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  CheckCircle2,
  MinusCircle,
  RotateCcw,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Button } from '../Button';
import { DataInterpretationVisual } from './DataInterpretationVisual';
import {
  AssessmentReportRecord,
  AssessmentQuestionReviewItem,
  BookmarkedQuestionRecord,
} from '../../types';

interface AssessmentSolutionReviewProps {
  report: AssessmentReportRecord;
  bookmarkedIds: Set<string>;
  togglingBookmarkId: string | null;
  initialFilter?: 'all' | 'incorrect' | 'marked' | 'bookmarked';
  onToggleBookmark: (item: AssessmentQuestionReviewItem) => void;
  onPracticeTopics: (topics: string[]) => void;
  onBackToResults: () => void;
}

type ReviewFilter = 'all' | 'incorrect' | 'marked' | 'bookmarked';

export function AssessmentSolutionReview({
  report,
  bookmarkedIds,
  togglingBookmarkId,
  initialFilter = 'all',
  onToggleBookmark,
  onPracticeTopics,
  onBackToResults,
}: AssessmentSolutionReviewProps) {
  const [filter, setFilter] = useState<ReviewFilter>(initialFilter);

  const incorrectItems = useMemo(
    () => report.questionReviews.filter((q) => q.isAttempted && !q.isCorrect),
    [report.questionReviews],
  );
  const markedItems = useMemo(
    () => report.questionReviews.filter((q) => q.markedForReview),
    [report.questionReviews],
  );
  const bookmarkedInReport = useMemo(
    () =>
      report.questionReviews.filter((q) =>
        bookmarkedIds.has(`${report.reportId}__${q.questionId}`),
      ),
    [report.questionReviews, report.reportId, bookmarkedIds],
  );

  const visibleQuestions = useMemo(() => {
    if (filter === 'incorrect') return incorrectItems;
    if (filter === 'marked') return markedItems;
    if (filter === 'bookmarked') return bookmarkedInReport;
    return report.questionReviews;
  }, [filter, incorrectItems, markedItems, bookmarkedInReport, report.questionReviews]);

  const incorrectTopics = useMemo(
    () => Array.from(new Set(incorrectItems.map((q) => q.topic))).slice(0, 10),
    [incorrectItems],
  );

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-indigo-700">
              Detailed Solution Review &middot; {report.title}
            </p>
            <h2 className="mt-1 font-display text-xl font-bold text-slate-900">
              Step-by-Step Explanations &amp; Formula Breakdown
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {incorrectTopics.length > 0 && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => onPracticeTopics(incorrectTopics)}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Practice Missed Topics</span>
              </Button>
            )}
            <Button type="button" variant="primary" size="sm" onClick={onBackToResults}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back to Results</span>
            </Button>
          </div>
        </div>

        {/* Filter Controls */}
        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1"
          role="group"
          aria-label="Filter solution review questions"
        >
          {(
            [
              { id: 'all', label: `All (${report.questionReviews.length})` },
              { id: 'incorrect', label: `Incorrect (${incorrectItems.length})` },
              { id: 'marked', label: `Marked (${markedItems.length})` },
              { id: 'bookmarked', label: `Bookmarked (${bookmarkedInReport.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                filter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      {visibleQuestions.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          No questions match this filter.
        </div>
      ) : (
        <div className="space-y-5">
          {visibleQuestions.map((item) => {
            const bookmarkKey = `${report.reportId}__${item.questionId}`;
            const isBookmarked = bookmarkedIds.has(bookmarkKey);

            return (
              <article
                key={item.questionId}
                className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-slate-900">
                      Q{item.order}
                    </span>
                    <span aria-hidden="true">&middot;</span>
                    <span className="font-medium text-indigo-700">{item.topic}</span>
                    <span aria-hidden="true">&middot;</span>
                    <span className="text-slate-500">{item.difficulty}</span>
                    <span aria-hidden="true">&middot;</span>
                    <span className="inline-flex items-center gap-1 font-medium">
                      {item.isCorrect ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                          <span className="text-emerald-700">Correct (+{item.marksAwarded})</span>
                        </>
                      ) : item.isAttempted ? (
                        <>
                          <XCircle className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
                          <span className="text-rose-700">
                            Incorrect ({item.marksAwarded})
                          </span>
                        </>
                      ) : (
                        <>
                          <MinusCircle className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                          <span className="text-slate-600">Unanswered (0)</span>
                        </>
                      )}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-xs tabular-nums text-slate-500">
                      {item.timeSpentSec}s spent (est. {item.estimatedTimeSec}s)
                    </span>
                    <Button
                      type="button"
                      variant={isBookmarked ? 'primary' : 'secondary'}
                      size="sm"
                      disabled={togglingBookmarkId === bookmarkKey}
                      onClick={() => onToggleBookmark(item)}
                    >
                      <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isBookmarked ? 'Bookmarked' : 'Bookmark'}</span>
                    </Button>
                  </div>
                </div>

                {item.passageText && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs sm:text-sm text-slate-800 whitespace-pre-line">
                    {item.passageText}
                  </div>
                )}

                {item.visualData && <DataInterpretationVisual visual={item.visualData} />}

                {item.codeSnippet && (
                  <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-900 p-3.5 font-mono text-xs text-slate-100">
                    <code>{item.codeSnippet}</code>
                  </pre>
                )}

                <p className="text-sm sm:text-base font-medium text-slate-900 whitespace-pre-line">
                  {item.questionText}
                </p>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {item.options.map((opt) => {
                    const isCorrectOpt = opt.id === item.correctOptionId;
                    const isStudentChoice = opt.id === item.selectedOptionId;
                    return (
                      <div
                        key={opt.id}
                        className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs sm:text-sm ${
                          isCorrectOpt
                            ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                            : isStudentChoice
                              ? 'border-rose-400 bg-rose-50 text-rose-950'
                              : 'border-slate-200 bg-slate-50/50 text-slate-700'
                        }`}
                      >
                        <span className="font-mono font-bold shrink-0">{opt.id}.</span>
                        <span className="flex-1">{opt.text}</span>
                        {isCorrectOpt && (
                          <span className="text-[11px] font-semibold text-emerald-700 shrink-0">
                            Correct
                          </span>
                        )}
                        {!isCorrectOpt && isStudentChoice && (
                          <span className="text-[11px] font-semibold text-rose-700 shrink-0">
                            Your Answer
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Solution Breakdown */}
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3 text-xs sm:text-sm">
                  {item.formula && (
                    <div className="rounded border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800">
                      <strong>Formula / Rule:</strong> {item.formula}
                    </div>
                  )}

                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Step-by-Step Solution
                    </p>
                    <p className="mt-1 text-slate-800 whitespace-pre-line leading-relaxed">
                      {item.detailedSolution}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Concept &amp; Mistake Analysis
                    </p>
                    <p className="mt-1 text-slate-700 leading-relaxed">{item.explanation}</p>
                  </div>

                  {item.localizedExplanation && (
                    <div className="rounded border border-indigo-100 bg-white p-3 text-slate-800 leading-relaxed">
                      <span className="font-semibold text-indigo-800">
                        {report.config.language} Explanation:{' '}
                      </span>
                      {item.localizedExplanation}
                    </div>
                  )}

                  {item.alternativeMethod && (
                    <div className="text-slate-700 leading-relaxed">
                      <span className="font-semibold text-slate-900">
                        Shortcut / Alternative Method:{' '}
                      </span>
                      {item.alternativeMethod}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface BookmarkedQuestionsPanelProps {
  bookmarks: BookmarkedQuestionRecord[];
  onRemoveBookmark: (bookmarkId: string) => void;
  onPracticeTopics: (topics: string[]) => void;
  onBackToDashboard: () => void;
}

export function BookmarkedQuestionsPanel({
  bookmarks,
  onRemoveBookmark,
  onPracticeTopics,
  onBackToDashboard,
}: BookmarkedQuestionsPanelProps) {
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-indigo-700">
            Module 04 &middot; Personal Revision Vault
          </p>
          <h2 className="mt-1 font-display text-xl font-bold text-slate-900">
            Bookmarked Questions ({bookmarks.length})
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Revisit challenging questions saved across assessments along with formulas and step-by-step solutions.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {bookmarks.length > 0 && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                onPracticeTopics(
                  Array.from(new Set(bookmarks.map((b) => b.topic))).slice(0, 8),
                )
              }
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Practice Bookmarked Topics</span>
            </Button>
          )}
          <Button type="button" variant="primary" size="sm" onClick={onBackToDashboard}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Dashboard</span>
          </Button>
        </div>
      </section>

      {bookmarks.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-2">
          <Bookmark className="mx-auto h-7 w-7 text-slate-400" aria-hidden="true" />
          <p className="font-display text-base font-semibold text-slate-900">
            No bookmarked questions yet
          </p>
          <p className="text-sm text-slate-600">
            Open Detailed Solution Review after any assessment and click Bookmark on tough questions to save them here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {bookmarks.map((b) => (
            <article
              key={b.bookmarkId}
              className="rounded-xl border border-slate-200 bg-white p-6 space-y-3"
            >
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <div>
                  <span className="font-semibold text-indigo-700">{b.topic}</span>{' '}
                  &middot; {b.category} &middot; {b.difficulty} &middot;{' '}
                  <span>{b.assessmentTitle}</span>
                </div>
                <button
                  type="button"
                  aria-label="Remove bookmarked question"
                  onClick={() => onRemoveBookmark(b.bookmarkId)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-rose-300 hover:text-rose-700 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              {b.codeSnippet && (
                <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-900 p-3 font-mono text-xs text-slate-100">
                  <code>{b.codeSnippet}</code>
                </pre>
              )}

              <p className="text-sm font-medium text-slate-900 whitespace-pre-line">
                {b.questionText}
              </p>

              <p className="text-xs text-emerald-800 font-semibold">
                Correct Answer: {b.correctOptionId}.{' '}
                {b.options.find((o) => o.id === b.correctOptionId)?.text ?? ''}
              </p>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs text-slate-700">
                {b.formula && (
                  <p className="font-mono text-slate-900">
                    <strong>Formula:</strong> {b.formula}
                  </p>
                )}
                <p className="whitespace-pre-line">{b.detailedSolution}</p>
                <p>{b.explanation}</p>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
