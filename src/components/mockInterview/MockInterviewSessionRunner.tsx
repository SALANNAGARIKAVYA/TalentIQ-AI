import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  HelpCircle,
  Info,
  Mic,
  MicOff,
  Send,
  SkipForward,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { Button } from '../Button';
import {
  MOCK_INTERVIEW_CATEGORY_METADATA,
  MockInterviewConfig,
  MockInterviewLanguage,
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

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function getSpeechLangCode(language: MockInterviewLanguage): string {
  switch (language) {
    case 'Telugu':
      return 'te-IN';
    case 'Hindi':
      return 'hi-IN';
    case 'English':
    default:
      return 'en-IN';
  }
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

  // Web Speech API voice dictation & readout state
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [isSpeakingQuestion, setIsSpeakingQuestion] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);

  const speechRecognitionSupported = Boolean(getSpeechRecognitionCtor());
  const speechSynthesisSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance === 'function';

  useEffect(() => {
    if (isEvaluating) return;
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isEvaluating]);

  const stopVoiceCapture = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors if recognition already ended.
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
    setInterimTranscript('');
  };

  const stopQuestionReadout = () => {
    if (speechSynthesisSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore synthesis cancel errors.
      }
    }
    setIsSpeakingQuestion(false);
  };

  useEffect(() => {
    return () => {
      stopVoiceCapture();
      stopQuestionReadout();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    stopVoiceCapture();
    stopQuestionReadout();
    setVoiceNotice(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIndex]);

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

  const appendRecognizedTranscript = (spokenChunk: string) => {
    const cleanChunk = spokenChunk.trim();
    if (!cleanChunk) return;
    const qId = currentQuestion.questionId;
    setAnswersById((prev) => {
      const existing = prev[qId]?.answerText ?? '';
      const separator = existing && !existing.endsWith(' ') ? ' ' : '';
      const combined = `${existing}${separator}${cleanChunk}`.slice(0, 5000);
      return {
        ...prev,
        [qId]: {
          answerText: combined,
          skipped: false,
        },
      };
    });
  };

  const handleToggleVoiceInput = () => {
    if (isListening) {
      stopVoiceCapture();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceNotice(
        'Browser speech recognition is unavailable in this browser. Type or paste your spoken transcript in the response box below.',
      );
      return;
    }

    setVoiceNotice(null);
    try {
      const recognition = new Ctor();
      recognition.lang = getSpeechLangCode(config.language);
      recognition.continuous = true;
      recognition.interimResults = true;

      recognition.onresult = (event) => {
        let finalText = '';
        let interimText = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const res = event.results[i];
          const transcript = res[0]?.transcript ?? '';
          if (res.isFinal) {
            finalText += `${transcript} `;
          } else {
            interimText += transcript;
          }
        }
        if (finalText.trim()) {
          appendRecognizedTranscript(finalText);
        }
        setInterimTranscript(interimText.trim());
      };

      recognition.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setVoiceNotice(
            'Microphone access was denied. Enable browser microphone permission or type your answer manually below.',
          );
        } else if (event.error === 'no-speech') {
          setVoiceNotice('No speech detected. Speak clearly or edit your answer manually.');
        } else {
          setVoiceNotice(
            `Voice dictation paused (${event.error}). You can resume recording or edit your response below.`,
          );
        }
        setIsListening(false);
        setInterimTranscript('');
      };

      recognition.onend = () => {
        setIsListening(false);
        setInterimTranscript('');
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(true);
    } catch {
      setVoiceNotice(
        'Unable to start microphone recognition. You can continue typing your response below.',
      );
      setIsListening(false);
    }
  };

  const handleToggleQuestionReadout = () => {
    if (isSpeakingQuestion) {
      stopQuestionReadout();
      return;
    }
    if (!speechSynthesisSupported) {
      setVoiceNotice('Browser text-to-speech readout is not supported in this browser.');
      return;
    }

    try {
      window.speechSynthesis.cancel();
      const utterance = new window.SpeechSynthesisUtterance(currentQuestion.prompt);
      utterance.lang = getSpeechLangCode(config.language);
      utterance.rate = 1;
      utterance.onend = () => setIsSpeakingQuestion(false);
      utterance.onerror = () => setIsSpeakingQuestion(false);
      setIsSpeakingQuestion(true);
      window.speechSynthesis.speak(utterance);
    } catch {
      setIsSpeakingQuestion(false);
      setVoiceNotice('Unable to play spoken audio for this question.');
    }
  };

  const handleSkipCurrent = () => {
    stopVoiceCapture();
    stopQuestionReadout();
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
    stopVoiceCapture();
    stopQuestionReadout();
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
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-medium text-indigo-700 dark:text-indigo-400">
              {config.category} &middot; {config.difficulty} &middot; {config.language}
            </p>
            <h2 className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-slate-100">
              {effectiveRole}
              {config.companyName ? ` · ${config.companyName}` : ''}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              aria-label="Remaining session time"
              className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 font-mono text-sm font-semibold tabular-nums ${
                remainingSeconds <= 120
                  ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
                  : 'border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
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
                  onClick={() => {
                    stopVoiceCapture();
                    stopQuestionReadout();
                    onExitSession();
                  }}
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
        <div className="mt-5 border-t border-slate-200 dark:border-slate-800 pt-4">
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 mb-2.5">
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
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:border-indigo-300'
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
        <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-xs text-slate-700 dark:text-slate-300">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-indigo-700 dark:text-indigo-400" aria-hidden="true" />
          <p>{categoryMeta.previewNote}</p>
        </div>
      )}

      {/* Active Question & Answer Workspace */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-400 tabular-nums">
              Q{currentQuestion.order}
            </span>
            <span aria-hidden="true">&middot;</span>
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {currentQuestion.competency}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleToggleQuestionReadout}
              disabled={isEvaluating}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-indigo-400 cursor-pointer"
            >
              {isSpeakingQuestion ? (
                <>
                  <VolumeX className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                  <span>Stop Readout</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Read Question Aloud</span>
                </>
              )}
            </button>

            {currentQuestion.answerGuidance && (
              <button
                type="button"
                onClick={() => setShowTip((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-400 hover:text-indigo-900 cursor-pointer"
              >
                <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{showTip ? 'Hide Structure Tip' : 'Show Structure Tip'}</span>
              </button>
            )}
          </div>
        </div>

        <h3
          dir="auto"
          className="font-display text-lg sm:text-xl font-semibold leading-relaxed text-slate-900 dark:text-slate-100"
        >
          {currentQuestion.prompt}
        </h3>

        {showTip && currentQuestion.answerGuidance && (
          <div className="rounded-lg border border-indigo-200 dark:border-indigo-900 bg-indigo-50/70 dark:bg-indigo-950/40 p-3.5 text-xs text-indigo-950 dark:text-indigo-200">
            <strong className="font-semibold">Answer Structure Tip:</strong>{' '}
            {currentQuestion.answerGuidance}
          </div>
        )}

        {/* Voice Dictation Toolbar */}
        <div
          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border p-3.5 ${
            config.category === 'Voice-Based Interview'
              ? 'border-indigo-200 dark:border-indigo-900 bg-indigo-50/60 dark:bg-indigo-950/30'
              : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950'
          }`}
        >
          <div className="space-y-0.5 text-xs">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              {isListening
                ? `Listening in ${config.language}... speak naturally to transcribe`
                : 'Optional Voice Dictation'}
            </p>
            <p className="text-slate-600 dark:text-slate-400">
              {speechRecognitionSupported
                ? 'Dictate via microphone or edit your written transcript below before submitting.'
                : 'Web Speech microphone dictation is unavailable in this browser; type your response below.'}
            </p>
            {interimTranscript && (
              <p className="text-indigo-700 dark:text-indigo-300 italic pt-1">
                Heard: &ldquo;{interimTranscript}&rdquo;
              </p>
            )}
          </div>

          <Button
            type="button"
            variant={isListening ? 'primary' : 'secondary'}
            size="sm"
            disabled={isEvaluating}
            onClick={handleToggleVoiceInput}
            className="shrink-0"
          >
            {isListening ? (
              <>
                <MicOff className="h-4 w-4" aria-hidden="true" />
                <span>Stop Recording</span>
              </>
            ) : (
              <>
                <Mic className="h-4 w-4" aria-hidden="true" />
                <span>Start Voice Answer</span>
              </>
            )}
          </Button>
        </div>

        {voiceNotice && (
          <div
            role="status"
            className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/50 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200"
          >
            {voiceNotice}
          </div>
        )}

        <div>
          <label
            htmlFor="interview-answer-input"
            className="block text-sm font-medium text-slate-800 dark:text-slate-200"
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
                : 'Type or dictate your structured interview response here...'
            }
            className="mt-2 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-4 text-sm leading-relaxed text-slate-900 dark:text-slate-100 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
          <div className="mt-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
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

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 pt-5">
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
