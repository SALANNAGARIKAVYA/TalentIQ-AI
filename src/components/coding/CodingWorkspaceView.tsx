import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Flag,
  HelpCircle,
  Lock,
  Play,
  Send,
  ShieldAlert,
  Sparkles,
  Terminal,
  XCircle,
} from 'lucide-react';
import { Button } from '../Button';
import {
  CODING_AI_ADVISORY_NOTICE,
  CODING_COMPANY_PRACTICE_DISCLAIMER,
  CODING_LANGUAGE_LABELS,
  CODING_MODE_LABELS,
  CODING_PRACTICE_MODES,
  COMPLEXITY_REFERENCE_CATALOG,
  type CodingAiReview,
  type CodingHintResponse,
  type CodingLanguage,
  type CodingPracticeMode,
  type CodingProblemPublic,
  type CodingRunResponse,
  type CodingSubmitResponse,
  type ExecutionProviderStatus,
} from '../../schemas/codingSchema';
import { CodingApiError, codingService } from '../../services/codingService';
import type { CodingAssessmentSessionRecord, CodingDraftRecord } from '../../types';
import { MonacoCodeEditorPanel } from './MonacoCodeEditorPanel';

interface CodingWorkspaceViewProps {
  uid: string;
  problem: CodingProblemPublic;
  initialLanguage?: CodingLanguage;
  mode: CodingPracticeMode;
  onChangeMode: (nextMode: CodingPracticeMode) => void;
  activeExamSession: CodingAssessmentSessionRecord | null;
  examRemainingSeconds: number | null;
  onSwitchExamProblem?: (nextProblem: CodingProblemPublic) => void;
  onFinishExam?: () => void;
  drafts: CodingDraftRecord[];
  executionStatus: ExecutionProviderStatus | null;
  onBackToDashboard: () => void;
  onDraftSaved: (draft: CodingDraftRecord) => void;
  onSubmissionPersisted: (params: {
    problem: CodingProblemPublic;
    language: CodingLanguage;
    mode: CodingPracticeMode;
    code: string;
    submitResponse: CodingSubmitResponse;
    aiReview: CodingAiReview | null;
  }) => Promise<string | null>;
  onReportIssueClick: (problem: CodingProblemPublic) => void;
}

type LeftTab = 'statement' | 'solution' | 'complexity';
type BottomTab = 'samples' | 'custom' | 'verdict' | 'sql_table' | 'ai_guidance';

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function CodingWorkspaceView({
  uid,
  problem,
  initialLanguage,
  mode,
  onChangeMode,
  activeExamSession,
  examRemainingSeconds,
  onSwitchExamProblem,
  onFinishExam,
  drafts,
  executionStatus,
  onBackToDashboard,
  onDraftSaved,
  onSubmissionPersisted,
  onReportIssueClick,
}: CodingWorkspaceViewProps) {
  const resolveDefaultLanguage = (): CodingLanguage => {
    if (initialLanguage && problem.supportedLanguages.includes(initialLanguage)) {
      return initialLanguage;
    }
    if (problem.problemType === 'sql' && problem.supportedLanguages.includes('sql')) {
      return 'sql';
    }
    if (problem.supportedLanguages.includes('python')) return 'python';
    return problem.supportedLanguages[0] ?? 'python';
  };

  const [language, setLanguage] = useState<CodingLanguage>(resolveDefaultLanguage);

  const loadCodeForProblemLanguage = (lang: CodingLanguage): string => {
    const draft = drafts.find(
      (d) => d.problemId === problem.problemId && d.language === lang,
    );
    if (draft && draft.code.trim()) return draft.code;
    return problem.starterCode[lang] ?? '';
  };

  const [code, setCode] = useState<string>(() =>
    loadCodeForProblemLanguage(resolveDefaultLanguage()),
  );
  const [customInput, setCustomInput] = useState<string>(
    problem.publicTestCases[0]?.input ?? '',
  );
  const [leftTab, setLeftTab] = useState<LeftTab>('statement');
  const [bottomTab, setBottomTab] = useState<BottomTab>(
    problem.problemType === 'sql' ? 'sql_table' : 'samples',
  );
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [isRunning, setIsRunning] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoadingHint, setIsLoadingHint] = useState(false);
  const [isLoadingReview, setIsLoadingReview] = useState(false);
  const [isLoadingSolution, setIsLoadingSolution] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [draftSavedAtMs, setDraftSavedAtMs] = useState<number | null>(null);

  const [runResult, setRunResult] = useState<CodingRunResponse | null>(null);
  const [submitResult, setSubmitResult] = useState<CodingSubmitResponse | null>(null);
  const [hintResult, setHintResult] = useState<CodingHintResponse | null>(null);
  const [hintLevel, setHintLevel] = useState<1 | 2 | 3>(1);
  const [aiReview, setAiReview] = useState<CodingAiReview | null>(null);
  const [solutionData, setSolutionData] = useState<{
    referenceSolution: Record<string, string>;
    solutionExplanation: string;
    referenceTimeComplexity: string;
    referenceSpaceComplexity: string;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const submitLockRef = useRef(false);
  const draftTimerRef = useRef<number | null>(null);
  const lastSubmissionIdRef = useRef<string | null>(null);

  const isExamMode = mode === 'examination' || Boolean(activeExamSession);

  // Sync state when switching problems inside the workspace
  useEffect(() => {
    const nextLang = resolveDefaultLanguage();
    setLanguage(nextLang);
    setCode(loadCodeForProblemLanguage(nextLang));
    setCustomInput(problem.publicTestCases[0]?.input ?? '');
    setRunResult(null);
    setSubmitResult(null);
    setHintResult(null);
    setAiReview(null);
    setSolutionData(null);
    setActionError(null);
    setLeftTab('statement');
    setBottomTab(problem.problemType === 'sql' ? 'sql_table' : 'samples');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [problem.problemId]);

  useEffect(() => {
    if (isExamMode && leftTab === 'solution') {
      setLeftTab('statement');
    }
  }, [isExamMode, leftTab]);

  // Debounced Firestore auto-draft save
  useEffect(() => {
    if (!uid) return;
    if (draftTimerRef.current) {
      window.clearTimeout(draftTimerRef.current);
    }
    draftTimerRef.current = window.setTimeout(() => {
      setIsSavingDraft(true);
      codingService
        .saveDraft(uid, problem.problemId, language, code, customInput)
        .then((saved) => {
          setDraftSavedAtMs(saved.updatedAtMs);
          onDraftSaved(saved);
        })
        .catch(() => {
          // Non-blocking background draft save
        })
        .finally(() => {
          setIsSavingDraft(false);
        });
    }, 900);

    return () => {
      if (draftTimerRef.current) {
        window.clearTimeout(draftTimerRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, problem.problemId, language, code]);

  const handleLanguageChange = (nextLang: CodingLanguage) => {
    setLanguage(nextLang);
    setCode(loadCodeForProblemLanguage(nextLang));
    setActionError(null);
  };

  const handleResetStarterCode = () => {
    setCode(problem.starterCode[language] ?? '');
  };

  const handleOpenSolutionTab = async () => {
    if (isExamMode) return;
    setLeftTab('solution');
    if (solutionData) return;

    setIsLoadingSolution(true);
    setActionError(null);
    try {
      const data = await codingService.getReferenceSolution({
        problemId: problem.problemId,
        mode,
        assessmentId: activeExamSession?.assessmentId ?? null,
      });
      setSolutionData(data);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to load reference solution.',
      );
    } finally {
      setIsLoadingSolution(false);
    }
  };

  const handleRunCode = async (useCustomInput = false) => {
    if (isRunning || isSubmitting) return;
    if (!code.trim()) {
      setActionError('Write code or SQL query before running.');
      return;
    }

    setIsRunning(true);
    setActionError(null);

    try {
      const resp = await codingService.runCode({
        problemId: problem.problemId,
        language,
        code,
        customInput:
          useCustomInput && language !== 'sql' ? customInput : undefined,
        mode,
      });
      setRunResult(resp);
      setBottomTab(
        language === 'sql'
          ? 'sql_table'
          : useCustomInput
            ? 'custom'
            : 'samples',
      );
    } catch (err) {
      if (err instanceof CodingApiError && err.status === 503) {
        setActionError(
          err.unavailableReason || err.message,
        );
      } else {
        setActionError(
          err instanceof Error ? err.message : 'Code execution failed.',
        );
      }
    } finally {
      setIsRunning(false);
    }
  };

  const handleSubmitSolution = async () => {
    if (submitLockRef.current || isSubmitting) return;
    if (!code.trim()) {
      setActionError('Write a complete solution before submitting.');
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);
    setActionError(null);

    try {
      const resp = await codingService.submitSolution({
        problemId: problem.problemId,
        language,
        code,
        mode: isExamMode ? 'examination' : mode,
        assessmentId: activeExamSession?.assessmentId ?? null,
      });
      setSubmitResult(resp);
      setBottomTab('verdict');

      const savedSubId = await onSubmissionPersisted({
        problem,
        language,
        mode: isExamMode ? 'examination' : mode,
        code,
        submitResponse: resp,
        aiReview: null,
      });
      lastSubmissionIdRef.current = savedSubId;
    } catch (err) {
      if (err instanceof CodingApiError && err.status === 503) {
        setActionError(err.unavailableReason || err.message);
      } else {
        setActionError(
          err instanceof Error ? err.message : 'Solution submission failed.',
        );
      }
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleRequestHint = async (level: 1 | 2 | 3) => {
    if (isExamMode || isLoadingHint) return;
    setHintLevel(level);
    setIsLoadingHint(true);
    setActionError(null);
    try {
      const errText =
        submitResult?.compileError ||
        submitResult?.runtimeError ||
        runResult?.compileOutput ||
        '';
      const resp = await codingService.requestHint({
        problemId: problem.problemId,
        language,
        code,
        hintLevel: level,
        errorMessage: errText.slice(0, 1200),
        mode,
        assessmentId: activeExamSession?.assessmentId ?? null,
      });
      setHintResult(resp);
      setBottomTab('ai_guidance');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to generate AI hint right now.',
      );
    } finally {
      setIsLoadingHint(false);
    }
  };

  const handleRequestAiReview = async () => {
    if (isExamMode || isLoadingReview) return;
    if (!code.trim()) {
      setActionError('Write your solution first to run an AI code quality review.');
      return;
    }

    setIsLoadingReview(true);
    setActionError(null);
    try {
      const review = await codingService.requestAiReview({
        problemId: problem.problemId,
        language,
        code,
        submissionStatus: submitResult?.status ?? runResult?.overallStatus,
        mode,
        assessmentId: activeExamSession?.assessmentId ?? null,
      });
      setAiReview(review);
      setBottomTab('ai_guidance');

      if (uid && lastSubmissionIdRef.current) {
        await codingService
          .attachAiReviewToSubmission(uid, lastSubmissionIdRef.current, review)
          .catch(() => {});
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to generate AI code review.',
      );
    } finally {
      setIsLoadingReview(false);
    }
  };

  const isCompanySimulated =
    problem.problemId.startsWith('cmp_') || problem.companyTags.length > 0;

  return (
    <div
      className={`space-y-4 ${
        isFullscreen
          ? 'fixed inset-0 z-50 overflow-y-auto bg-slate-50 p-4 sm:p-6'
          : ''
      }`}
    >
      {/* Top Workspace Control Bar */}
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToDashboard}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{activeExamSession ? 'Exit Exam View' : 'Back to Dashboard'}</span>
          </button>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span
                className={`font-semibold ${
                  problem.difficulty === 'Easy'
                    ? 'text-emerald-700'
                    : problem.difficulty === 'Medium'
                      ? 'text-amber-700'
                      : 'text-rose-700'
                }`}
              >
                {problem.difficulty}
              </span>
              <span aria-hidden="true">&middot;</span>
              <span>{problem.topicGroup}</span>
              <span aria-hidden="true">&middot;</span>
              <span className="font-mono">{problem.expectedComplexityHint}</span>
            </div>
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
              {problem.title}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Active Exam Timer + Problem Switcher */}
          {activeExamSession && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-900">
              <Lock className="h-3.5 w-3.5 text-rose-700 shrink-0" aria-hidden="true" />
              <span className="font-semibold">Examination Locked</span>
              {examRemainingSeconds !== null && (
                <span className="font-mono font-bold tabular-nums">
                  {formatCountdown(examRemainingSeconds)}
                </span>
              )}
              {onFinishExam && (
                <button
                  type="button"
                  onClick={onFinishExam}
                  className="ml-1 rounded bg-rose-700 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-rose-800 cursor-pointer"
                >
                  Finish Exam
                </button>
              )}
            </div>
          )}

          {/* Mode Selector (disabled when locked inside an active timed exam) */}
          {!activeExamSession && (
            <div
              role="group"
              aria-label="Practice mode selector"
              className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5"
            >
              {CODING_PRACTICE_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChangeMode(m)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    mode === m
                      ? 'bg-white text-indigo-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {CODING_MODE_LABELS[m]}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => onReportIssueClick(problem)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            <Flag className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Report Issue</span>
          </button>
        </div>
      </div>

      {/* Exam Problem Strip if inside timed exam */}
      {activeExamSession && onSwitchExamProblem && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-indigo-900">
              {activeExamSession.title}:
            </span>
            {activeExamSession.problems.map((ep, idx) => {
              const solved = activeExamSession.solvedProblemIds.includes(ep.problemId);
              const active = ep.problemId === problem.problemId;
              return (
                <button
                  key={ep.problemId}
                  type="button"
                  onClick={() => onSwitchExamProblem(ep)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                    active
                      ? 'border-indigo-700 bg-indigo-700 text-white'
                      : solved
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <span>Q{idx + 1}: {ep.title}</span>
                  {solved && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
          <span className="text-xs text-slate-600 tabular-nums">
            Solved {activeExamSession.solvedProblemIds.length}/{activeExamSession.problems.length}
          </span>
        </div>
      )}

      {/* Action / Error Alert */}
      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-rose-900"
        >
          <AlertCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
          <p>{actionError}</p>
        </div>
      )}

      {/* Split-Screen Coding Workspace */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-start">
        {/* LEFT PANE: Problem Statement / Reference Solution / Complexity Guide */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex border-b border-slate-200 bg-slate-50">
            <button
              type="button"
              onClick={() => setLeftTab('statement')}
              className={`flex-1 px-3 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                leftTab === 'statement'
                  ? 'border-indigo-700 text-indigo-800 bg-white'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Problem
            </button>
            <button
              type="button"
              disabled={isExamMode}
              onClick={() => void handleOpenSolutionTab()}
              className={`flex-1 px-3 py-2.5 text-xs font-semibold border-b-2 transition-colors inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                leftTab === 'solution'
                  ? 'border-indigo-700 text-indigo-800 bg-white'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {isExamMode && <Lock className="h-3 w-3" aria-hidden="true" />}
              <span>Solution</span>
            </button>
            <button
              type="button"
              onClick={() => setLeftTab('complexity')}
              className={`flex-1 px-3 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                leftTab === 'complexity'
                  ? 'border-indigo-700 text-indigo-800 bg-white'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Complexity Guide
            </button>
          </div>

          <div className="p-5 max-h-[680px] overflow-y-auto space-y-5 text-sm text-slate-700">
            {leftTab === 'statement' && (
              <>
                {isCompanySimulated && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    {CODING_COMPANY_PRACTICE_DISCLAIMER}
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5 text-xs text-slate-500">
                    <span>Topics:</span>
                    <span className="font-medium text-slate-800">
                      {problem.topicTags.join(' · ')}
                    </span>
                  </div>
                  <p className="leading-relaxed whitespace-pre-line text-slate-800">
                    {problem.statement}
                  </p>
                </div>

                {/* SQL Schema Tables if SQL challenge */}
                {problem.sqlTables && problem.sqlTables.length > 0 && (
                  <div className="space-y-3">
                    <h4 className="flex items-center gap-1.5 font-display text-xs font-semibold uppercase tracking-wide text-indigo-700">
                      <Database className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Database Schema &amp; Sample Rows</span>
                    </h4>
                    {problem.sqlTables.map((tbl) => (
                      <div
                        key={tbl.tableName}
                        className="rounded-lg border border-slate-200 overflow-hidden"
                      >
                        <div className="bg-slate-50 px-3 py-1.5 text-xs font-mono font-semibold text-slate-900 border-b border-slate-200">
                          Table: {tbl.tableName}
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs font-mono">
                            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                              <tr>
                                {tbl.columns.map((col) => (
                                  <th key={col} className="px-2.5 py-1.5 font-semibold">
                                    {col}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {tbl.sampleRows.map((row, rIdx) => (
                                <tr key={rIdx}>
                                  {row.map((cell, cIdx) => (
                                    <td key={cIdx} className="px-2.5 py-1.5 text-slate-800">
                                      {cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                    <p className="font-semibold text-slate-900">Input Format</p>
                    <p className="mt-1 leading-relaxed text-slate-700">
                      {problem.inputFormat}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                    <p className="font-semibold text-slate-900">Output Format</p>
                    <p className="mt-1 leading-relaxed text-slate-700">
                      {problem.outputFormat}
                    </p>
                  </div>
                </div>

                <div>
                  <h4 className="font-display text-xs font-semibold uppercase tracking-wide text-slate-700">
                    Constraints &amp; Execution Limits
                  </h4>
                  <ul className="mt-2 list-disc pl-5 space-y-1 text-xs font-mono text-slate-700">
                    {problem.constraints.map((c, idx) => (
                      <li key={idx}>{c}</li>
                    ))}
                    <li>
                      Time Limit: {problem.timeLimitMs} ms &middot; Memory Limit:{' '}
                      {problem.memoryLimitMb} MB
                    </li>
                  </ul>
                </div>

                <div className="space-y-3">
                  <h4 className="font-display text-xs font-semibold uppercase tracking-wide text-slate-700">
                    Examples
                  </h4>
                  {problem.examples.map((ex, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5 text-xs"
                    >
                      <p className="font-semibold text-slate-900">Example {idx + 1}</p>
                      <p className="font-mono text-slate-800 whitespace-pre-wrap">
                        <span className="font-semibold">Input:</span>{' '}
                        {ex.input || '(none)'}
                      </p>
                      <p className="font-mono text-slate-800 whitespace-pre-wrap">
                        <span className="font-semibold">Output:</span> {ex.output}
                      </p>
                      <p className="text-slate-600">{ex.explanation}</p>
                    </div>
                  ))}
                </div>
              </>
            )}

            {leftTab === 'solution' && (
              <div className="space-y-4">
                {isExamMode ? (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900">
                    Reference solutions are locked while Examination Mode is active.
                  </div>
                ) : isLoadingSolution ? (
                  <p className="text-xs text-slate-500">Loading reference solution...</p>
                ) : solutionData ? (
                  <>
                    <div className="rounded-lg border border-indigo-200 bg-indigo-50/60 p-3.5 text-xs space-y-1">
                      <p className="font-semibold text-indigo-950">
                        Optimal Complexity: {solutionData.referenceTimeComplexity} time &middot;{' '}
                        {solutionData.referenceSpaceComplexity} space
                      </p>
                      <p className="leading-relaxed text-slate-700">
                        {solutionData.solutionExplanation}
                      </p>
                    </div>
                    {Object.entries(solutionData.referenceSolution).map(([langKey, solCode]) =>
                      solCode ? (
                        <div key={langKey} className="space-y-1.5">
                          <p className="text-xs font-semibold text-slate-900">
                            {CODING_LANGUAGE_LABELS[langKey as CodingLanguage] ?? langKey}
                          </p>
                          <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-950 p-3 text-xs font-mono text-slate-100">
                            {solCode}
                          </pre>
                        </div>
                      ) : null,
                    )}
                  </>
                ) : (
                  <p className="text-xs text-slate-500">
                    Click to inspect the reference walkthrough for Learning Mode.
                  </p>
                )}
              </div>
            )}

            {leftTab === 'complexity' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-600">
                  Reference guide for Time &amp; Space growth benchmarks across coding interview constraints.
                </p>
                <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 overflow-hidden">
                  {COMPLEXITY_REFERENCE_CATALOG.map((item) => (
                    <div key={item.notation} className="p-3 space-y-1 bg-white">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-indigo-700">
                          {item.notation} &mdash; {item.label}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">
                          {item.typicalSafeInputSize}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700">{item.description}</p>
                      <p className="text-[11px] text-slate-500">
                        Examples: {item.commonExamples}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* RIGHT PANE: Editor + Execution Controls + Output/AI Results */}
        <section className="lg:col-span-7 space-y-4">
          <MonacoCodeEditorPanel
            language={language}
            supportedLanguages={problem.supportedLanguages}
            code={code}
            onChangeCode={setCode}
            onChangeLanguage={handleLanguageChange}
            onResetStarterCode={handleResetStarterCode}
            onRunShortcut={() => void handleRunCode(false)}
            onSubmitShortcut={() => void handleSubmitSolution()}
            executionStatus={executionStatus}
            draftSavedAtMs={draftSavedAtMs}
            isSavingDraft={isSavingDraft}
            isFullscreen={isFullscreen}
            onToggleFullscreen={() => setIsFullscreen((prev) => !prev)}
          />

          {/* Primary Action Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isRunning || isSubmitting}
                onClick={() => void handleRunCode(false)}
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isRunning ? 'Running...' : 'Run Code'}</span>
              </Button>

              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={isSubmitting || isRunning}
                onClick={() => void handleSubmitSolution()}
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isSubmitting ? 'Evaluating...' : 'Submit Solution'}</span>
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isExamMode ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700">
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>AI Hints &amp; Code Review Disabled in Exam Mode</span>
                </span>
              ) : (
                <>
                  <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white overflow-hidden">
                    {([1, 2, 3] as const).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        disabled={isLoadingHint}
                        onClick={() => void handleRequestHint(lvl)}
                        className={`px-2.5 py-1.5 text-xs font-medium border-r last:border-r-0 border-slate-200 hover:bg-indigo-50 hover:text-indigo-800 cursor-pointer disabled:opacity-50 ${
                          hintResult?.hintLevel === lvl && hintLevel === lvl
                            ? 'bg-indigo-50 text-indigo-800'
                            : 'text-slate-700'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1">
                          <HelpCircle className="h-3 w-3" aria-hidden="true" />
                          <span>Hint L{lvl}</span>
                        </span>
                      </button>
                    ))}
                  </div>

                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={isLoadingReview}
                    onClick={() => void handleRequestAiReview()}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                    <span>{isLoadingReview ? 'Reviewing...' : 'AI Code Review'}</span>
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* Bottom Execution Results & AI Guidance Console */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex flex-wrap border-b border-slate-200 bg-slate-50">
              {(
                [
                  ['samples', 'Sample Cases'],
                  ...(language !== 'sql' ? [['custom', 'Custom Input']] : []),
                  ['verdict', 'Submission Verdict'],
                  ...(language === 'sql' ? [['sql_table', 'SQL Result Table']] : []),
                  ['ai_guidance', 'AI Guidance & Review'],
                ] as Array<[BottomTab, string]>
              ).map(([tabId, tabLabel]) => (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setBottomTab(tabId)}
                  className={`px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    bottomTab === tabId
                      ? 'border-indigo-700 text-indigo-800 bg-white'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tabLabel}
                </button>
              ))}
            </div>

            <div className="p-4 space-y-4">
              {bottomTab === 'samples' && (
                <>
                  {!runResult ? (
                    <div className="text-xs text-slate-600 space-y-2">
                      <p>
                        Click <strong>Run Code</strong> to execute your code against the{' '}
                        {problem.publicTestCases.length} public sample test case(s) inside the isolated sandbox.
                      </p>
                      <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                        {problem.publicTestCases.map((tc) => (
                          <div key={tc.testCaseId} className="p-2.5 font-mono text-[11px]">
                            <span className="font-semibold text-slate-900">{tc.label}:</span>{' '}
                            Input={tc.input || '(none)'} &rarr; Expected={tc.expectedOutput}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span
                          className={`inline-flex items-center gap-1.5 font-semibold ${
                            runResult.overallStatus === 'Accepted'
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                          }`}
                        >
                          {runResult.overallStatus === 'Accepted' ? (
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <XCircle className="h-4 w-4" aria-hidden="true" />
                          )}
                          <span>{runResult.overallStatus}</span>
                        </span>
                        <span className="font-mono text-slate-600 tabular-nums">
                          Passed {runResult.passedCount}/{runResult.totalCount} &middot;{' '}
                          {runResult.executionTimeMs} ms &middot; {runResult.provider}
                        </span>
                      </div>

                      {runResult.compileOutput && (
                        <pre className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-mono text-rose-900 whitespace-pre-wrap overflow-x-auto">
                          {runResult.compileOutput}
                        </pre>
                      )}

                      <div className="space-y-2">
                        {runResult.results.map((r) => (
                          <div
                            key={r.testCaseId}
                            className={`rounded-lg border p-3 text-xs space-y-1 ${
                              r.passed
                                ? 'border-emerald-200 bg-emerald-50/50'
                                : 'border-rose-200 bg-rose-50/50'
                            }`}
                          >
                            <div className="flex items-center justify-between font-semibold">
                              <span>
                                {r.label} &mdash; {r.status}
                              </span>
                              <span className="font-mono tabular-nums">
                                {r.executionTimeMs} ms
                              </span>
                            </div>
                            <p className="font-mono text-[11px] text-slate-700">
                              Input: {r.inputPreview || '(none)'}
                            </p>
                            <p className="font-mono text-[11px] text-slate-700">
                              Expected: {r.expectedOutputPreview}
                            </p>
                            <p className="font-mono text-[11px] text-slate-900">
                              Actual: {r.actualOutputPreview || '(empty)'}
                            </p>
                            {r.errorOutput && (
                              <pre className="text-[11px] font-mono text-rose-800 whitespace-pre-wrap">
                                {r.errorOutput}
                              </pre>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {bottomTab === 'custom' && language !== 'sql' && (
                <div className="space-y-3">
                  <label
                    htmlFor="custom-stdin-input"
                    className="block text-xs font-semibold text-slate-800"
                  >
                    Custom Stdin Input
                  </label>
                  <textarea
                    id="custom-stdin-input"
                    rows={4}
                    value={customInput}
                    onChange={(e) => setCustomInput(e.target.value)}
                    placeholder="Enter custom test input passed via stdin..."
                    className="w-full rounded-lg border border-slate-300 bg-white p-2.5 font-mono text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={isRunning || isSubmitting}
                      onClick={() => void handleRunCode(true)}
                    >
                      <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Run With Custom Input</span>
                    </Button>
                  </div>
                  {runResult && runResult.results[0]?.testCaseId === 'custom' && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5 text-xs">
                      <p className="font-semibold text-slate-900">
                        Stdout ({runResult.results[0].executionTimeMs} ms):
                      </p>
                      <pre className="font-mono whitespace-pre-wrap text-slate-800">
                        {runResult.results[0].actualOutputPreview || '(empty)'}
                      </pre>
                      {(runResult.compileOutput || runResult.results[0].errorOutput) && (
                        <pre className="font-mono whitespace-pre-wrap text-rose-800">
                          {runResult.compileOutput || runResult.results[0].errorOutput}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              )}

              {bottomTab === 'verdict' && (
                <>
                  {!submitResult ? (
                    <p className="text-xs text-slate-600">
                      Click <strong>Submit Solution</strong> to evaluate your code against all public and hidden boundary test cases and persist your submission record.
                    </p>
                  ) : (
                    <div className="space-y-4">
                      <div
                        className={`rounded-lg border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          submitResult.status === 'Accepted'
                            ? 'border-emerald-200 bg-emerald-50'
                            : 'border-rose-200 bg-rose-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          {submitResult.status === 'Accepted' ? (
                            <CheckCircle2
                              className="h-5 w-5 text-emerald-700 shrink-0"
                              aria-hidden="true"
                            />
                          ) : (
                            <XCircle
                              className="h-5 w-5 text-rose-700 shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <div>
                            <p className="font-display text-sm font-bold text-slate-900">
                              Verdict: {submitResult.status}
                            </p>
                            <p className="text-xs text-slate-700 tabular-nums">
                              Total Passed: {submitResult.passedTests}/{submitResult.totalTests} &middot; Public:{' '}
                              {submitResult.publicPassedTests}/{submitResult.publicTotalTests} &middot; Hidden:{' '}
                              {submitResult.hiddenPassedTests}/{submitResult.hiddenTotalTests}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 text-xs font-mono text-slate-700 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{submitResult.executionTimeMs} ms</span>
                          </span>
                          {submitResult.memoryKb !== null && (
                            <span className="inline-flex items-center gap-1">
                              <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{submitResult.memoryKb} KB</span>
                            </span>
                          )}
                        </div>
                      </div>

                      {(submitResult.compileError || submitResult.runtimeError) && (
                        <pre className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-mono text-rose-900 whitespace-pre-wrap overflow-x-auto">
                          {submitResult.compileError || submitResult.runtimeError}
                        </pre>
                      )}

                      {submitResult.hiddenSummary.firstFailureStatus && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
                          <AlertTriangle
                            className="h-4 w-4 text-amber-700 shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <span>
                            Hidden boundary suite reported{' '}
                            <strong>{submitResult.hiddenSummary.firstFailureStatus}</strong> (
                            {submitResult.hiddenSummary.passed}/{submitResult.hiddenSummary.total}{' '}
                            hidden cases passed).
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {bottomTab === 'sql_table' && language === 'sql' && (
                <>
                  {!runResult?.sqlResultColumns ? (
                    <p className="text-xs text-slate-600">
                      Click <strong>Run Code</strong> to execute your read-only SELECT/WITH query inside an isolated in-memory SQLite WASM sandbox and inspect the resulting rows here.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-slate-900">
                        Query Output ({runResult.sqlResultRows?.length ?? 0} row(s)) &mdash;{' '}
                        <span
                          className={
                            runResult.overallStatus === 'Accepted'
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          }
                        >
                          {runResult.overallStatus}
                        </span>
                      </p>
                      <div className="overflow-x-auto rounded-lg border border-slate-200">
                        <table className="w-full text-left text-xs font-mono">
                          <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                            <tr>
                              {runResult.sqlResultColumns.map((col, idx) => (
                                <th key={idx} className="px-3 py-2 font-semibold">
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {(runResult.sqlResultRows ?? []).length === 0 ? (
                              <tr>
                                <td
                                  colSpan={Math.max(1, runResult.sqlResultColumns.length)}
                                  className="px-3 py-3 text-slate-500"
                                >
                                  0 rows returned.
                                </td>
                              </tr>
                            ) : (
                              (runResult.sqlResultRows ?? []).map((row, rIdx) => (
                                <tr key={rIdx}>
                                  {row.map((val, cIdx) => (
                                    <td key={cIdx} className="px-3 py-1.5 text-slate-900">
                                      {val}
                                    </td>
                                  ))}
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </>
              )}

              {bottomTab === 'ai_guidance' && (
                <div className="space-y-4">
                  <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 p-3 flex items-start gap-2 text-xs text-indigo-950">
                    <ShieldAlert
                      className="h-4 w-4 text-indigo-700 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <p>{CODING_AI_ADVISORY_NOTICE}</p>
                  </div>

                  {!hintResult && !aiReview ? (
                    <p className="text-xs text-slate-600">
                      Use <strong>Hint L1/L2/L3</strong> for progressive guidance or{' '}
                      <strong>AI Code Review</strong> for advisory readability, quality, optimization, and Time/Space complexity feedback.
                    </p>
                  ) : null}

                  {hintResult && (
                    <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2 text-xs">
                      <p className="font-semibold text-indigo-800">
                        Level {hintResult.hintLevel} Hint &middot; {hintResult.hintTitle}
                      </p>
                      <p className="text-slate-800 leading-relaxed">{hintResult.hintBody}</p>
                      <p className="text-slate-700">
                        <strong>Concept:</strong> {hintResult.conceptExplanation}
                      </p>
                      <p className="text-slate-700">
                        <strong>Recommended Approach:</strong>{' '}
                        {hintResult.recommendedApproach}
                      </p>
                      {hintResult.debuggingExplanation && (
                        <p className="text-amber-900">
                          <strong>Debugging Insight:</strong>{' '}
                          {hintResult.debuggingExplanation}
                        </p>
                      )}
                    </div>
                  )}

                  {aiReview && (
                    <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                        <div className="flex items-center gap-2">
                          <BookOpen className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                          <span className="font-display text-sm font-bold text-slate-900">
                            Advisory AI Code Quality Review
                          </span>
                        </div>
                        <div className="flex items-center gap-4 font-mono tabular-nums">
                          <span>
                            Readability:{' '}
                            <strong className="text-indigo-700">
                              {aiReview.readabilityScore}/100
                            </strong>
                          </span>
                          <span>
                            Code Quality:{' '}
                            <strong className="text-emerald-700">
                              {aiReview.codeQualityScore}/100
                            </strong>
                          </span>
                        </div>
                      </div>

                      <p className="text-slate-800 leading-relaxed">{aiReview.summary}</p>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
                          <p className="font-semibold text-slate-900">
                            Estimated Time Complexity
                          </p>
                          <p className="font-mono font-bold text-indigo-700">
                            {aiReview.estimatedTimeComplexity}
                          </p>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
                          <p className="font-semibold text-slate-900">
                            Estimated Space Complexity
                          </p>
                          <p className="font-mono font-bold text-indigo-700">
                            {aiReview.estimatedSpaceComplexity}
                          </p>
                        </div>
                      </div>

                      <p className="text-slate-700">
                        <strong>Complexity Reasoning:</strong> {aiReview.complexityReasoning}{' '}
                        <span className="text-slate-500">
                          (Assumptions: {aiReview.complexityAssumptions})
                        </span>
                      </p>

                      {aiReview.optimizationSuggestions.length > 0 && (
                        <div>
                          <p className="font-semibold text-slate-900">
                            Optimization &amp; Edge Cases
                          </p>
                          <ul className="mt-1 list-disc pl-5 space-y-1 text-slate-700">
                            {aiReview.optimizationSuggestions.map((s, i) => (
                              <li key={i}>{s}</li>
                            ))}
                            {aiReview.errorHandlingAndEdgeCases.map((e, i) => (
                              <li key={`edge-${i}`}>{e}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {aiReview.securityAndSafetyRisks.length > 0 && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                          <p className="font-semibold text-amber-900">
                            Safety &amp; Security Observations
                          </p>
                          <ul className="mt-1 list-disc pl-5 space-y-0.5 text-amber-900">
                            {aiReview.securityAndSafetyRisks.map((r, i) => (
                              <li key={i}>{r}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
