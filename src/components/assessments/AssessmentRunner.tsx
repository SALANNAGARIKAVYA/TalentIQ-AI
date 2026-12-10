import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eraser,
  HelpCircle,
  Loader2,
  RotateCcw,
  Send,
  XCircle,
} from 'lucide-react';
import { Button } from '../Button';
import { DataInterpretationVisual } from './DataInterpretationVisual';
import { assessmentService } from '../../services/assessmentService';
import {
  AssessmentResponseInput,
  AssessmentResponseRecord,
  AssessmentSessionRecord,
  AssessmentVerifyPracticeApiResponse,
  QuestionOptionId,
} from '../../types';

interface AssessmentRunnerProps {
  session: AssessmentSessionRecord;
  initialResponses: Record<string, AssessmentResponseRecord>;
  isSubmitting: boolean;
  submissionError: string | null;
  onSaveResponse: (resp: AssessmentResponseInput) => Promise<void>;
  onSyncCursor: (questionIndex: number, elapsedSeconds: number) => void;
  onSubmitAssessment: (
    responses: AssessmentResponseInput[],
    elapsedSeconds: number,
    timedOut: boolean,
  ) => void;
  onExitSession: () => void;
}

interface LocalResponseState {
  selectedOptionId: QuestionOptionId | null;
  markedForReview: boolean;
  timeSpentSec: number;
  answeredAtMs: number | null;
}

function formatCountdown(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function AssessmentRunner({
  session,
  initialResponses,
  isSubmitting,
  submissionError,
  onSaveResponse,
  onSyncCursor,
  onSubmitAssessment,
  onExitSession,
}: AssessmentRunnerProps) {
  const questions = session.questions;
  const isPracticeMode = session.config.mode === 'Practice';

  const [currentIndex, setCurrentIndex] = useState<number>(() =>
    Math.min(
      Math.max(0, session.currentQuestionIndex || 0),
      Math.max(0, questions.length - 1),
    ),
  );

  const [responseMap, setResponseMap] = useState<Record<string, LocalResponseState>>(() => {
    const map: Record<string, LocalResponseState> = {};
    for (const q of questions) {
      const saved = initialResponses[q.questionId];
      map[q.questionId] = {
        selectedOptionId: saved?.selectedOptionId ?? null,
        markedForReview: saved?.markedForReview ?? false,
        timeSpentSec: saved?.timeSpentSec ?? 0,
        answeredAtMs: saved?.answeredAtMs ?? null,
      };
    }
    return map;
  });

  const [remainingSeconds, setRemainingSeconds] = useState<number>(() =>
    Math.max(0, Math.ceil((session.deadlineAtMs - Date.now()) / 1000)),
  );
  const [isExpiredLocked, setIsExpiredLocked] = useState<boolean>(
    () => Date.now() >= session.deadlineAtMs,
  );
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);

  // Practice mode per-question reveal state
  const [practiceResults, setPracticeResults] = useState<
    Record<string, AssessmentVerifyPracticeApiResponse>
  >({});
  const [practiceLoadingId, setPracticeLoadingId] = useState<string | null>(null);
  const [practiceError, setPracticeError] = useState<string | null>(null);
  const [autosaveStatus, setAutosaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  const responseMapRef = useRef(responseMap);
  responseMapRef.current = responseMap;
  const currentIndexRef = useRef(currentIndex);
  currentIndexRef.current = currentIndex;
  const autoSubmittedRef = useRef(false);

  const currentQuestion = questions[currentIndex] ?? questions[0];
  const currentResp = responseMap[currentQuestion.questionId] ?? {
    selectedOptionId: null,
    markedForReview: false,
    timeSpentSec: 0,
    answeredAtMs: null,
  };

  const buildPayloadArray = useCallback((): AssessmentResponseInput[] => {
    return questions.map((q) => {
      const r = responseMapRef.current[q.questionId] ?? {
        selectedOptionId: null,
        markedForReview: false,
        timeSpentSec: 0,
        answeredAtMs: null,
      };
      return {
        questionId: q.questionId,
        selectedOptionId: r.selectedOptionId,
        markedForReview: r.markedForReview,
        timeSpentSec: Math.round(r.timeSpentSec),
        answeredAtMs: r.answeredAtMs,
      };
    });
  }, [questions]);

  const computeElapsedSeconds = useCallback(() => {
    const totalWindowSec = session.config.durationMinutes * 60;
    const elapsedByClock = Math.round((Date.now() - session.startedAtMs) / 1000);
    return Math.max(0, Math.min(totalWindowSec, elapsedByClock));
  }, [session.config.durationMinutes, session.startedAtMs]);

  // Countdown timer & per-second active-question time tracking
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      const rem = Math.max(0, Math.ceil((session.deadlineAtMs - now) / 1000));
      setRemainingSeconds(rem);

      if (rem <= 0) {
        setIsExpiredLocked(true);
        if (!autoSubmittedRef.current) {
          autoSubmittedRef.current = true;
          onSubmitAssessment(
            buildPayloadArray(),
            session.config.durationMinutes * 60,
            true,
          );
        }
        return;
      }

      const activeQ = questions[currentIndexRef.current];
      if (activeQ) {
        setResponseMap((prev) => {
          const prevEntry = prev[activeQ.questionId];
          if (!prevEntry) return prev;
          return {
            ...prev,
            [activeQ.questionId]: {
              ...prevEntry,
              timeSpentSec: prevEntry.timeSpentSec + 1,
            },
          };
        });
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [
    buildPayloadArray,
    onSubmitAssessment,
    questions,
    session.config.durationMinutes,
    session.deadlineAtMs,
  ]);

  const persistSingleResponse = useCallback(
    async (questionId: string, state: LocalResponseState) => {
      setAutosaveStatus('saving');
      try {
        await onSaveResponse({
          questionId,
          selectedOptionId: state.selectedOptionId,
          markedForReview: state.markedForReview,
          timeSpentSec: Math.round(state.timeSpentSec),
          answeredAtMs: state.answeredAtMs,
        });
        setAutosaveStatus('saved');
      } catch {
        setAutosaveStatus('error');
      }
    },
    [onSaveResponse],
  );

  const handleSelectOption = (optionId: QuestionOptionId) => {
    if (isExpiredLocked || isSubmitting) return;
    const qId = currentQuestion.questionId;
    const nextState: LocalResponseState = {
      ...currentResp,
      selectedOptionId: optionId,
      answeredAtMs: Date.now(),
    };
    setResponseMap((prev) => ({
      ...prev,
      [qId]: nextState,
    }));
    void persistSingleResponse(qId, nextState);
  };

  const handleClearResponse = () => {
    if (isExpiredLocked || isSubmitting) return;
    const qId = currentQuestion.questionId;
    const nextState: LocalResponseState = {
      ...currentResp,
      selectedOptionId: null,
      answeredAtMs: null,
    };
    setResponseMap((prev) => ({
      ...prev,
      [qId]: nextState,
    }));
    void persistSingleResponse(qId, nextState);
  };

  const handleToggleMarkForReview = () => {
    if (isExpiredLocked || isSubmitting) return;
    const qId = currentQuestion.questionId;
    const nextState: LocalResponseState = {
      ...currentResp,
      markedForReview: !currentResp.markedForReview,
    };
    setResponseMap((prev) => ({
      ...prev,
      [qId]: nextState,
    }));
    void persistSingleResponse(qId, nextState);
  };

  const navigateToQuestion = useCallback(
    (nextIdx: number) => {
      const bounded = Math.max(0, Math.min(questions.length - 1, nextIdx));
      if (bounded === currentIndexRef.current) return;
      const leavingQ = questions[currentIndexRef.current];
      if (leavingQ && !isExpiredLocked) {
        const leavingState = responseMapRef.current[leavingQ.questionId];
        if (leavingState) {
          void persistSingleResponse(leavingQ.questionId, leavingState);
        }
      }
      setPracticeError(null);
      setCurrentIndex(bounded);
      onSyncCursor(bounded, computeElapsedSeconds());
    },
    [
      computeElapsedSeconds,
      isExpiredLocked,
      onSyncCursor,
      persistSingleResponse,
      questions,
    ],
  );

  const handleSaveAndNext = () => {
    if (!isExpiredLocked) {
      void persistSingleResponse(currentQuestion.questionId, currentResp);
    }
    if (currentIndex < questions.length - 1) {
      navigateToQuestion(currentIndex + 1);
    } else {
      setConfirmSubmitOpen(true);
    }
  };

  // Keyboard accessibility (1-4 select A-D, Alt+P / Alt+N navigate)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (confirmSubmitOpen || isExpiredLocked || isSubmitting) return;
      const tag = (e.target as HTMLElement | null)?.tagName ?? '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === '1') handleSelectOption('A');
      else if (e.key === '2') handleSelectOption('B');
      else if (e.key === '3') handleSelectOption('C');
      else if (e.key === '4') handleSelectOption('D');
      else if (e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        navigateToQuestion(currentIndexRef.current + 1);
      } else if (e.altKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        navigateToQuestion(currentIndexRef.current - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmSubmitOpen, isExpiredLocked, isSubmitting, currentQuestion.questionId]);

  const handlePracticeAction = async (action: 'hint' | 'check') => {
    if (!isPracticeMode || isExpiredLocked) return;
    setPracticeError(null);
    setPracticeLoadingId(currentQuestion.questionId);
    try {
      const res = await assessmentService.verifyPracticeAnswer({
        sessionId: session.sessionId,
        questionId: currentQuestion.questionId,
        selectedOptionId: currentResp.selectedOptionId,
        action,
        startedAtMs: session.startedAtMs,
        deadlineAtMs: session.deadlineAtMs,
        config: session.config,
        sealedAnswerKey: session.sealedAnswerKey,
      });
      setPracticeResults((prev) => ({
        ...prev,
        [currentQuestion.questionId]: res,
      }));
    } catch (err) {
      setPracticeError(
        err instanceof Error ? err.message : 'Unable to check answer right now.',
      );
    } finally {
      setPracticeLoadingId(null);
    }
  };

  const handleRetryCurrentPractice = () => {
    const qId = currentQuestion.questionId;
    setPracticeResults((prev) => {
      const next = { ...prev };
      delete next[qId];
      return next;
    });
    handleClearResponse();
  };

  const counts = useMemo(() => {
    let answered = 0;
    let marked = 0;
    for (const q of questions) {
      const r = responseMap[q.questionId];
      if (r?.selectedOptionId) answered += 1;
      if (r?.markedForReview) marked += 1;
    }
    return {
      total: questions.length,
      answered,
      marked,
      unanswered: questions.length - answered,
    };
  }, [questions, responseMap]);

  const activePracticeResult = practiceResults[currentQuestion.questionId] ?? null;
  const isTimerLow = remainingSeconds > 0 && remainingSeconds <= 120;

  return (
    <div className="space-y-6">
      {/* Sticky Exam Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-semibold text-indigo-700">
                {session.config.mode} Mode
              </span>
              <span aria-hidden="true">&middot;</span>
              <span>{session.config.difficulty}</span>
              <span aria-hidden="true">&middot;</span>
              <span>
                {session.config.negativeMarkingEnabled
                  ? `Negative marking: -${session.config.negativeMarkRatio}x`
                  : 'No negative marking'}
              </span>
              <span aria-hidden="true">&middot;</span>
              <span className="text-slate-600">
                {autosaveStatus === 'saving'
                  ? 'Saving response...'
                  : autosaveStatus === 'saved'
                    ? 'Progress auto-saved'
                    : autosaveStatus === 'error'
                      ? 'Auto-save retrying...'
                      : 'Ready'}
              </span>
            </div>
            <h2 className="mt-1 font-display text-lg font-bold text-slate-900 truncate">
              {session.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div
              role="timer"
              aria-live="off"
              className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 font-mono text-sm font-bold tabular-nums ${
                isExpiredLocked
                  ? 'border-rose-300 bg-rose-50 text-rose-800'
                  : isTimerLow
                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : 'border-slate-200 bg-slate-50 text-slate-900'
              }`}
            >
              <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{isExpiredLocked ? '00:00 (Expired)' : formatCountdown(remainingSeconds)}</span>
            </div>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isSubmitting}
              onClick={onExitSession}
            >
              Save &amp; Exit
            </Button>

            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={isSubmitting}
              onClick={() => setConfirmSubmitOpen(true)}
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isSubmitting ? 'Submitting...' : 'Submit Assessment'}</span>
            </Button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
            <span>
              Question {currentIndex + 1} of {questions.length}
            </span>
            <span>
              {counts.answered}/{counts.total} Answered &middot; {counts.marked} Marked for Review
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-indigo-700 transition-all duration-200"
              style={{
                width: `${Math.max(2, Math.round((counts.answered / counts.total) * 100))}%`,
              }}
            />
          </div>
        </div>
      </section>

      {isExpiredLocked && (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 p-4 text-xs sm:text-sm text-rose-950"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-5 w-5 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold">Time Limit Reached — Answers Locked</p>
              <p className="text-xs text-rose-900">
                Your saved responses up to the deadline have been preserved. Finalize submission now to compute and view your score report.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={isSubmitting}
            onClick={() =>
              onSubmitAssessment(
                buildPayloadArray(),
                session.config.durationMinutes * 60,
                true,
              )
            }
            className="shrink-0"
          >
            {isSubmitting ? 'Finalizing...' : 'Finalize Expired Assessment'}
          </Button>
        </div>
      )}

      {submissionError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs sm:text-sm text-rose-900"
        >
          <AlertCircle className="h-5 w-5 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold">Submission Error</p>
            <p>{submissionError}</p>
          </div>
        </div>
      )}

      {/* Main Workspace Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Active Question Card */}
        <section className="lg:col-span-8 rounded-xl border border-slate-200 bg-white p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-900">
                Question #{currentQuestion.order}
              </span>
              <span aria-hidden="true">&middot;</span>
              <span className="font-medium text-indigo-700">{currentQuestion.topic}</span>
              <span aria-hidden="true">&middot;</span>
              <span>{currentQuestion.category}</span>
            </div>
            <div className="font-mono tabular-nums text-slate-500">
              {currentQuestion.marks} mark{currentQuestion.marks === 1 ? '' : 's'} &middot; Est.{' '}
              {currentQuestion.estimatedTimeSec}s
            </div>
          </div>

          {currentQuestion.passageText && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed text-slate-800 whitespace-pre-line">
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Passage / Case Context
              </p>
              {currentQuestion.passageText}
            </div>
          )}

          {currentQuestion.visualData && (
            <DataInterpretationVisual visual={currentQuestion.visualData} />
          )}

          {currentQuestion.codeSnippet && (
            <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-900 p-4 font-mono text-xs leading-relaxed text-slate-100">
              <code>{currentQuestion.codeSnippet}</code>
            </pre>
          )}

          <div className="text-base font-medium leading-relaxed text-slate-900 whitespace-pre-line">
            {currentQuestion.questionText}
          </div>

          {/* 4 Options */}
          <fieldset className="space-y-2.5" disabled={isExpiredLocked || isSubmitting}>
            <legend className="sr-only">
              Select one option for question {currentQuestion.order}
            </legend>
            {currentQuestion.options.map((opt) => {
              const isSelected = currentResp.selectedOptionId === opt.id;
              const isCheckedCorrect =
                activePracticeResult?.action === 'check' &&
                activePracticeResult.correctOptionId === opt.id;
              const isCheckedWrong =
                activePracticeResult?.action === 'check' &&
                isSelected &&
                activePracticeResult.correctOptionId !== opt.id;

              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={isSelected}
                  disabled={isExpiredLocked || isSubmitting}
                  onClick={() => handleSelectOption(opt.id)}
                  className={`flex w-full items-start gap-3.5 rounded-lg border p-4 text-left transition-colors cursor-pointer disabled:cursor-not-allowed ${
                    isCheckedCorrect
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                      : isCheckedWrong
                        ? 'border-rose-500 bg-rose-50 text-rose-950'
                        : isSelected
                          ? 'border-indigo-700 bg-indigo-50 text-indigo-950'
                          : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-bold ${
                      isCheckedCorrect
                        ? 'border-emerald-700 bg-emerald-700 text-white'
                        : isCheckedWrong
                          ? 'border-rose-600 bg-rose-600 text-white'
                          : isSelected
                            ? 'border-indigo-700 bg-indigo-700 text-white'
                            : 'border-slate-300 bg-slate-50 text-slate-700'
                    }`}
                  >
                    {opt.id}
                  </span>
                  <span className="text-sm leading-relaxed">{opt.text}</span>
                </button>
              );
            })}
          </fieldset>

          {/* Practice Mode Tools */}
          {isPracticeMode && (
            <div className="border-t border-slate-200 pt-4 space-y-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={
                    isExpiredLocked || practiceLoadingId === currentQuestion.questionId
                  }
                  onClick={() => void handlePracticeAction('hint')}
                >
                  <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Show Hint</span>
                </Button>

                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={
                    isExpiredLocked ||
                    !currentResp.selectedOptionId ||
                    practiceLoadingId === currentQuestion.questionId
                  }
                  onClick={() => void handlePracticeAction('check')}
                >
                  {practiceLoadingId === currentQuestion.questionId ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span>Checking...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Check Answer &amp; Solution</span>
                    </>
                  )}
                </Button>

                {activePracticeResult?.action === 'check' &&
                  !activePracticeResult.isCorrect && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleRetryCurrentPractice}
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Retry Question</span>
                    </Button>
                  )}
              </div>

              {practiceError && (
                <p role="alert" className="text-xs text-rose-700">
                  {practiceError}
                </p>
              )}

              {activePracticeResult?.action === 'hint' && activePracticeResult.hint && (
                <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs text-indigo-950">
                  <span className="font-semibold">Hint: </span>
                  {activePracticeResult.hint}
                </div>
              )}

              {activePracticeResult?.action === 'check' && (
                <div
                  className={`rounded-lg border p-4 space-y-3 text-xs sm:text-sm ${
                    activePracticeResult.isCorrect
                      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                      : 'border-amber-200 bg-amber-50/70 text-amber-950'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    {activePracticeResult.isCorrect ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                    ) : (
                      <XCircle className="h-4 w-4 text-rose-700 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {activePracticeResult.isCorrect
                        ? `Correct! Option ${activePracticeResult.correctOptionId} is right.`
                        : `Incorrect. Correct answer is Option ${activePracticeResult.correctOptionId}.`}
                    </span>
                  </div>

                  {activePracticeResult.formula && (
                    <div className="rounded border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800">
                      <strong>Formula / Rule:</strong> {activePracticeResult.formula}
                    </div>
                  )}

                  <div className="space-y-1 text-slate-800">
                    <p className="font-semibold text-xs uppercase tracking-wide text-slate-600">
                      Step-by-Step Solution
                    </p>
                    <p className="whitespace-pre-line leading-relaxed">
                      {activePracticeResult.detailedSolution}
                    </p>
                  </div>

                  {activePracticeResult.explanation && (
                    <p className="text-slate-700 leading-relaxed">
                      <strong>Explanation:</strong> {activePracticeResult.explanation}
                    </p>
                  )}

                  {activePracticeResult.localizedExplanation && (
                    <p className="rounded border border-slate-200 bg-white p-2.5 text-slate-800 leading-relaxed">
                      <strong>{session.config.language} Explanation:</strong>{' '}
                      {activePracticeResult.localizedExplanation}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Bottom Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={currentIndex === 0}
                onClick={() => navigateToQuestion(currentIndex - 1)}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                <span>Previous</span>
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isExpiredLocked || currentResp.selectedOptionId === null}
                onClick={handleClearResponse}
              >
                <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear Response</span>
              </Button>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                aria-pressed={currentResp.markedForReview}
                disabled={isExpiredLocked}
                onClick={handleToggleMarkForReview}
                className={
                  currentResp.markedForReview
                    ? 'border-amber-400 bg-amber-50 text-amber-900'
                    : ''
                }
              >
                <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {currentResp.markedForReview ? 'Marked for Review' : 'Mark for Review'}
                </span>
              </Button>
            </div>

            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={isSubmitting}
              onClick={handleSaveAndNext}
            >
              <span>
                {currentIndex < questions.length - 1 ? 'Save and Next' : 'Review & Submit'}
              </span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </section>

        {/* Right: Accessible Question Palette */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Question Palette
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Keyboard: press 1–4 for options, Alt+P / Alt+N to move.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="h-3.5 w-3.5 rounded border border-emerald-700 bg-emerald-600 shrink-0" />
                <span>Answered ({counts.answered})</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3.5 w-3.5 rounded border border-slate-300 bg-white shrink-0" />
                <span>Unanswered ({counts.unanswered})</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3.5 w-3.5 rounded border border-amber-600 bg-amber-400 shrink-0" />
                <span>Review ({counts.marked})</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3.5 w-3.5 rounded border-2 border-indigo-700 bg-indigo-50 shrink-0" />
                <span>Current (#{currentIndex + 1})</span>
              </div>
            </div>

            <nav
              aria-label="Question Palette"
              className="grid grid-cols-5 gap-2 max-h-80 overflow-y-auto pr-1"
            >
              {questions.map((q, idx) => {
                const r = responseMap[q.questionId];
                const isCurrent = idx === currentIndex;
                const isAnswered = Boolean(r?.selectedOptionId);
                const isMarked = Boolean(r?.markedForReview);
                const statusText = isMarked
                  ? 'marked for review'
                  : isAnswered
                    ? 'answered'
                    : 'unanswered';

                return (
                  <button
                    key={q.questionId}
                    type="button"
                    aria-label={`Question ${idx + 1}, ${statusText}${isCurrent ? ', current' : ''}`}
                    aria-current={isCurrent ? 'step' : undefined}
                    onClick={() => navigateToQuestion(idx)}
                    className={`relative flex h-9 items-center justify-center rounded-lg border font-mono text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                      isCurrent
                        ? 'border-2 border-indigo-700 bg-indigo-50 text-indigo-900'
                        : isMarked
                          ? 'border-amber-500 bg-amber-100 text-amber-950'
                          : isAnswered
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span>{idx + 1}</span>
                    {isMarked && isAnswered && (
                      <span
                        className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-emerald-700"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        </aside>
      </div>

      {/* Submission Confirmation Modal */}
      {confirmSubmitOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-assessment-modal-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <h3
              id="submit-assessment-modal-title"
              className="font-display text-lg font-bold text-slate-900"
            >
              Confirm Assessment Submission
            </h3>
            <p className="text-sm text-slate-600">
              Once submitted, responses are locked and your score is calculated deterministically.
            </p>

            <dl className="grid grid-cols-3 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-center">
              <div>
                <dt className="text-xs text-slate-500">Answered</dt>
                <dd className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-700">
                  {counts.answered}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Marked</dt>
                <dd className="mt-1 font-mono text-lg font-bold tabular-nums text-amber-700">
                  {counts.marked}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Unanswered</dt>
                <dd className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900">
                  {counts.unanswered}
                </dd>
              </div>
            </dl>

            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isSubmitting}
                onClick={() => setConfirmSubmitOpen(false)}
              >
                Continue Test
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={isSubmitting}
                onClick={() => {
                  setConfirmSubmitOpen(false);
                  onSubmitAssessment(
                    buildPayloadArray(),
                    computeElapsedSeconds(),
                    false,
                  );
                }}
              >
                {isSubmitting ? 'Submitting...' : 'Confirm & Submit'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
