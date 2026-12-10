import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  HelpCircle,
  Info,
  Send,
  SkipForward,
  XCircle,
} from 'lucide-react';
import { Button } from '../Button';
import {
  MOCK_INTERVIEW_CATEGORY_METADATA,
  MockInterviewConfig,
  MockInterviewQuestion,
  MockInterviewSubmittedAnswer,
} from '../../types';

interface MockInterviewSessionRunnerProps {
  config: MockInterviewConfig;
  effectiveRole: string;
  questions: MockInterviewQuestion[];
  isEvaluating: boolean;
  evaluationError: string | null;
  onSubmitForEvaluation: (
    answers: MockInterviewSubmittedAnswer[],
    elapsedSeconds: number,
  ) => void;
  onExitSession: () => void;
}

function formatTimer(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function MockInterviewSessionRunner({
  config,
  effectiveRole,
  questions,
  isEvaluating,
  evaluationError,
  onSubmitForEvaluation,
  onExitSession,
}: MockInterviewSessionRunnerProps) {
  const totalSeconds = config.durationMinutes * 60;
  const [currentIndex, setCurrentIndex] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(totalSeconds);
  const [showTip, setShowTip] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [answersById, setAnswersById] = useState<
    Record<string, { answerText: string; skipped: boolean }>
  >(() => {
    const initial: Record<string, { answerText: string; skipped: boolean }> = {};
    for (const q of questions) {
      initial[q.questionId] = { answerText: '', skipped: false };
    }
    return initial;
  });

  useEffect(() => {
    if (isEvaluating) return;
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isEvaluating]);

  const currentQuestion = questions[currentIndex];
  const currentState = answersById[currentQuestion.questionId] ?? {
    answerText: '',
    skipped: false,
  };
  const categoryMeta = MOCK_INTERVIEW_CATEGORY_METADATA[config.category];

  const answeredCount = questions.filter((q) => {
    const item = answersById[q.questionId];
    return item && !item.skipped && item.answerText.trim().length >= 2;
  }).length;

  const updateCurrentAnswer = (text: string) => {
    setAnswersById((prev) => ({
      ...prev,
      [currentQuestion.questionId]: {
        answerText: text,
        skipped: false,
      },
    }));
  };

  const handleSkipCurrent = () => {
    setAnswersById((prev) => ({
      ...prev,
      [currentQuestion.questionId]: {
        answerText: '',
        skipped: true,
      },
    }));
    if (currentIndex < questions.length - 1) {
      setCurrentIndex((prev) => prev + 1);
      setShowTip(false);
    }
  };

  const handleFinish = () => {
    const elapsedSeconds = Math.max(0, totalSeconds - remainingSeconds);
    const payload: MockInterviewSubmittedAnswer[] = questions.map((q) => {
      const entry = answersById[q.questionId] ?? {
        answerText: '',
        skipped: true,
      };
      const clean = entry.answerText.trim();
      return {
        questionId: q.questionId,
        answerText: clean,
        skipped: entry.skipped || clean.length < 2,
        timeSpentSeconds: 0,
      };
    });
    onSubmitForEvaluation(payload, elapsedSeconds);
  };

  return (
    <div className="space-y-6">
      {/* Top Session Bar */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-medium text-indigo-700">
              {config.category} &middot; {config.difficulty} &middot; {config.language}
            </p>
            <h2 className="mt-1 font-display text-xl font-bold text-slate-900">
              {effectiveRole}
              {config.companyName ? ` · ${config.companyName}` : ''}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              aria-label="Remaining session time"
              className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 font-mono text-sm font-semibold tabular-nums ${
                remainingSeconds <= 120
                  ? 'border-amber-300 bg-amber-50 text-amber-800'
                  : 'border-slate-200 bg-slate-50 text-slate-800'
              }`}
            >
              <Clock className="h-4 w-4" aria-hidden="true" />
              <span>{formatTimer(remainingSeconds)}</span>
            </div>

            {!confirmExit ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isEvaluating}
                onClick={() => setConfirmExit(true)}
              >
                <XCircle className="h-4 w-4" aria-hidden="true" />
                <span>Exit Session</span>
              </Button>
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs">
                <span className="font-medium text-rose-900">Discard session?</span>
                <button
                  type="button"
                  onClick={onExitSession}
                  className="font-semibold text-rose-700 hover:underline"
                >
                  Confirm Exit
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmExit(false)}
                  className="font-medium text-slate-600 hover:underline"
                >
                  Keep Practicing
                </button>
              </div>
            )}

            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={isEvaluating}
              onClick={handleFinish}
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>
                {isEvaluating ? 'Evaluating Answers...' : 'Finish & Evaluate'}
              </span>
            </Button>
          </div>
        </div>

        {/* Question Progress Strip */}
        <div className="mt-5 border-t border-slate-200 pt-4">
          <div className="flex items-center justify-between text-xs text-slate-600 mb-2.5">
            <span className="font-medium tabular-nums">
              Question {currentIndex + 1} of {questions.length}
            </span>
            <span className="tabular-nums">
              {answeredCount} of {questions.length} answered
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {questions.map((q, idx) => {
              const entry = answersById[q.questionId];
              const isCurrent = idx === currentIndex;
              const isAnswered =
                entry && !entry.skipped && entry.answerText.trim().length >= 2;
              const isSkipped = entry?.skipped;

              return (
                <button
                  key={q.questionId}
                  type="button"
                  disabled={isEvaluating}
                  onClick={() => {
                    setCurrentIndex(idx);
                    setShowTip(false);
                  }}
                  aria-label={`Go to question ${idx + 1}`}
                  className={`h-8 min-w-8 rounded-lg border px-2 font-mono text-xs font-semibold tabular-nums transition-colors ${
                    isCurrent
                      ? 'border-indigo-700 bg-indigo-700 text-white'
                      : isAnswered
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        : isSkipped
                          ? 'border-amber-300 bg-amber-50 text-amber-800'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300'
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {remainingSeconds === 0 && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        >
          <div className="flex items-start gap-2.5">
            <Clock className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
            <p>
              Configured timer elapsed. You can wrap up your current note and click <strong>Finish &amp; Evaluate</strong> whenever ready.
            </p>
          </div>
        </div>
      )}

      {categoryMeta.previewNote && (
        <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-white p-4 text-xs text-slate-700">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-indigo-700" aria-hidden="true" />
          <p>{categoryMeta.previewNote}</p>
        </div>
      )}

      {/* Active Question & Answer Workspace */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-mono font-semibold text-indigo-700 tabular-nums">
              Q{currentQuestion.order}
            </span>
            <span aria-hidden="true">&middot;</span>
            <span className="font-medium text-slate-700">
              {currentQuestion.competency}
            </span>
          </div>

          {currentQuestion.answerGuidance && (
            <button
              type="button"
              onClick={() => setShowTip((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 hover:text-indigo-900"
            >
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{showTip ? 'Hide Structure Tip' : 'Show Structure Tip'}</span>
            </button>
          )}
        </div>

        <h3
          dir="auto"
          className="font-display text-lg sm:text-xl font-semibold leading-relaxed text-slate-900"
        >
          {currentQuestion.prompt}
        </h3>

        {showTip && currentQuestion.answerGuidance && (
          <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs text-indigo-950">
            <strong className="font-semibold">Answer Structure Tip:</strong>{' '}
            {currentQuestion.answerGuidance}
          </div>
        )}

        <div>
          <label
            htmlFor="interview-answer-input"
            className="block text-sm font-medium text-slate-800"
          >
            Your Written Response ({config.language})
          </label>
          <textarea
            id="interview-answer-input"
            dir="auto"
            rows={8}
            maxLength={5000}
            disabled={isEvaluating}
            value={currentState.answerText}
            onChange={(e) => updateCurrentAnswer(e.target.value)}
            placeholder={
              config.category === 'Coding Interview'
                ? 'Explain your approach, write clean code or pseudocode, walk through edge cases, and state time/space complexity...'
                : 'Type your structured interview response here...'
            }
            className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-4 text-sm leading-relaxed text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
          <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
            <span>
              {currentState.skipped
                ? 'Marked as skipped (awards 0/100 unless you type a response).'
                : currentState.answerText.trim().length >= 2
                  ? 'Response saved for evaluation.'
                  : 'Enter your answer or skip to move forward.'}
            </span>
            <span className="font-mono tabular-nums">
              {currentState.answerText.length}/5000
            </span>
          </div>
        </div>

        {evaluationError && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
          >
            <AlertCircle className="h-5 w-5 shrink-0 text-rose-700" aria-hidden="true" />
            <p>{evaluationError}</p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={currentIndex === 0 || isEvaluating}
              onClick={() => {
                setCurrentIndex((prev) => Math.max(0, prev - 1));
                setShowTip(false);
              }}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Previous</span>
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isEvaluating}
              onClick={handleSkipCurrent}
            >
              <SkipForward className="h-4 w-4" aria-hidden="true" />
              <span>Skip Question</span>
            </Button>
          </div>

          {currentIndex < questions.length - 1 ? (
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={isEvaluating}
              onClick={() => {
                setCurrentIndex((prev) => Math.min(questions.length - 1, prev + 1));
                setShowTip(false);
              }}
            >
              <span>Next Question</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          ) : (
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={isEvaluating}
              onClick={handleFinish}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>
                {isEvaluating
                  ? 'Evaluating Session...'
                  : 'Submit & View AI Feedback'}
              </span>
            </Button>
          )}
        </div>
      </section>
    </div>
  );
}
