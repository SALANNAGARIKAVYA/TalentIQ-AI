import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Code2,
  LayoutDashboard,
  RefreshCw,
  Timer,
  X,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { CodingDashboardPanel } from '../../components/coding/CodingDashboardPanel';
import { CodingProblemLibraryPanel } from '../../components/coding/CodingProblemLibraryPanel';
import { CodingWorkspaceView } from '../../components/coding/CodingWorkspaceView';
import { CURATED_CODING_PROBLEMS_PUBLIC } from '../../data/codingProblemsPublic';
import { mapFirebaseError } from '../../firebase';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import {
  CODING_COMPANY_PRESETS,
  CODING_DIFFICULTIES,
  CODING_LANGUAGES,
  CODING_LANGUAGE_LABELS,
  CODING_STUDY_PLAN_PRESETS,
  type CodingAiReview,
  type CodingCompanyPreset,
  type CodingDifficulty,
  type CodingLanguage,
  type CodingPracticeMode,
  type CodingProblemIssueInput,
  type CodingProblemPublic,
  type CodingStudyPlanPreset,
  type CodingSubmitResponse,
  type ExecutionProviderStatus,
} from '../../schemas/codingSchema';
import { codingService } from '../../services/codingService';
import type {
  CodingAssessmentSessionRecord,
  CodingDraftRecord,
  CodingProgressRecord,
  CodingStudyPlanRecord,
  CodingSubmissionRecord,
} from '../../types';
import { computeCodingDashboardMetrics } from '../../utils/codingAnalytics';

type ActiveView = 'dashboard' | 'library' | 'workspace';

function mergePublishedProblems(
  firestoreProblems: CodingProblemPublic[],
  curatedProblems: CodingProblemPublic[],
): CodingProblemPublic[] {
  const byId = new Map<string, CodingProblemPublic>();
  for (const p of curatedProblems) {
    byId.set(p.problemId, p);
  }
  for (const fp of firestoreProblems) {
    if (fp.isPublished) {
      byId.set(fp.problemId, fp);
    }
  }
  return Array.from(byId.values());
}

export function CodingPracticePage() {
  useDocumentTitle('Coding Practice & Interactive Workspace — TalentIQ AI');
  const { userProfile, firebaseUser } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';

  const [activeView, setActiveView] = useState<ActiveView>('dashboard');
  const [libraryTopicGroup, setLibraryTopicGroup] = useState<string>('all');
  const [problems, setProblems] = useState<CodingProblemPublic[]>(
    CURATED_CODING_PROBLEMS_PUBLIC,
  );
  const [submissions, setSubmissions] = useState<CodingSubmissionRecord[]>([]);
  const [progressList, setProgressList] = useState<CodingProgressRecord[]>([]);
  const [drafts, setDrafts] = useState<CodingDraftRecord[]>([]);
  const [studyPlans, setStudyPlans] = useState<CodingStudyPlanRecord[]>([]);
  const [executionStatus, setExecutionStatus] =
    useState<ExecutionProviderStatus | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [workspaceNotice, setWorkspaceNotice] = useState<string | null>(null);

  // Active coding editor workspace state
  const [selectedProblem, setSelectedProblem] =
    useState<CodingProblemPublic | null>(null);
  const [selectedInitialLang, setSelectedInitialLang] = useState<
    CodingLanguage | undefined
  >(undefined);
  const [practiceMode, setPracticeMode] =
    useState<CodingPracticeMode>('practice');

  // Timed assessment state
  const [showExamModal, setShowExamModal] = useState(false);
  const [examTitle, setExamTitle] = useState('Timed Coding Assessment');
  const [examDifficulty, setExamDifficulty] = useState<CodingDifficulty | 'Mixed'>('Mixed');
  const [examProblemCount, setExamProblemCount] = useState(2);
  const [examDurationMinutes, setExamDurationMinutes] = useState(30);
  const [examCompanyPreset, setExamCompanyPreset] =
    useState<CodingCompanyPreset>('None');
  const [isStartingExam, setIsStartingExam] = useState(false);
  const [examError, setExamError] = useState<string | null>(null);
  const [activeExamSession, setActiveExamSession] =
    useState<CodingAssessmentSessionRecord | null>(null);
  const [examRemainingSeconds, setExamRemainingSeconds] = useState<number | null>(
    null,
  );
  const [examSummaryBanner, setExamSummaryBanner] = useState<{
    title: string;
    scorePct: number;
    solved: number;
    total: number;
  } | null>(null);

  // Study plan modal state
  const [showStudyPlanModal, setShowStudyPlanModal] = useState(false);
  const [planTargetRole, setPlanTargetRole] = useState('Software Engineer');
  const [planPreset, setPlanPreset] = useState<CodingStudyPlanPreset>('15d');
  const [planLang, setPlanLang] = useState<CodingLanguage>('python');
  const [isGeneratingPlan, setIsGeneratingPlan] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  // Report issue modal state
  const [issueTargetProblem, setIssueTargetProblem] =
    useState<CodingProblemPublic | null>(null);
  const [issueCategory, setIssueCategory] =
    useState<CodingProblemIssueInput['category']>('Unclear Statement');
  const [issueDescription, setIssueDescription] = useState('');
  const [isSubmittingIssue, setIsSubmittingIssue] = useState(false);
  const [issueFeedback, setIssueFeedback] = useState<string | null>(null);

  const [inspectedSubmission, setInspectedSubmission] =
    useState<CodingSubmissionRecord | null>(null);

  const loadWorkspace = useCallback(async () => {
    if (!uid) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);
    try {
      const [
        firestoreProblems,
        subList,
        progList,
        draftList,
        execStatus,
        planList,
      ] = await Promise.all([
        codingService
          .listPublishedProblemsFromFirestore()
          .catch(() => [] as CodingProblemPublic[]),
        codingService
          .listSubmissions(uid)
          .catch(() => [] as CodingSubmissionRecord[]),
        codingService
          .listProgress(uid)
          .catch(() => [] as CodingProgressRecord[]),
        codingService.listDrafts(uid).catch(() => [] as CodingDraftRecord[]),
        Promise.resolve(codingService.getExecutionStatus?.()).catch(() => null),
        Promise.resolve(codingService.listCodingStudyPlans?.(uid)).catch(
          () => [] as CodingStudyPlanRecord[],
        ),
      ]);

      setProblems(
        mergePublishedProblems(firestoreProblems, CURATED_CODING_PROBLEMS_PUBLIC),
      );
      setSubmissions(subList);
      setProgressList(progList);
      setDrafts(draftList);
      setExecutionStatus(execStatus);
      setStudyPlans(planList);
    } catch (err) {
      setLoadError(mapFirebaseError(err));
    } finally {
      setIsLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  // Live exam countdown
  useEffect(() => {
    if (!activeExamSession) {
      setExamRemainingSeconds(null);
      return;
    }
    const tick = () => {
      const secs = Math.max(
        0,
        Math.floor((activeExamSession.deadlineAtMs - Date.now()) / 1000),
      );
      setExamRemainingSeconds(secs);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [activeExamSession]);

  const metrics = useMemo(
    () =>
      computeCodingDashboardMetrics({
        problems,
        submissions,
        progressRecords: progressList,
        drafts,
      }),
    [problems, submissions, progressList, drafts],
  );

  const handleOpenProblem = (
    problem: CodingProblemPublic,
    initialLang?: CodingLanguage,
  ) => {
    setSelectedProblem(problem);
    setSelectedInitialLang(initialLang);
    setActiveView('workspace');
  };

  const handleOpenLibrary = (topicGroup?: string) => {
    setLibraryTopicGroup(topicGroup ?? 'all');
    setActiveView('library');
  };

  const handleDraftSaved = (savedDraft: CodingDraftRecord) => {
    setDrafts((prev) => {
      const idx = prev.findIndex((d) => d.draftId === savedDraft.draftId);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = savedDraft;
        return next;
      }
      return [savedDraft, ...prev];
    });
  };

  const handleSubmissionPersisted = async (params: {
    problem: CodingProblemPublic;
    language: CodingLanguage;
    mode: CodingPracticeMode;
    code: string;
    submitResponse: CodingSubmitResponse;
    aiReview: CodingAiReview | null;
  }): Promise<string | null> => {
    if (!uid) return null;

    const { submission, progress } =
      await codingService.saveSubmissionAndProgress({
        uid,
        problem: params.problem,
        language: params.language,
        mode: params.mode,
        code: params.code,
        submitResponse: params.submitResponse,
        assessmentId: activeExamSession?.assessmentId ?? null,
        aiReview: params.aiReview,
      });

    setSubmissions((prev) => [submission, ...prev]);
    setProgressList((prev) => {
      const idx = prev.findIndex((p) => p.problemId === progress.problemId);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = progress;
        return next;
      }
      return [progress, ...prev];
    });

    if (
      activeExamSession &&
      params.submitResponse.status === 'Accepted' &&
      !activeExamSession.solvedProblemIds.includes(params.problem.problemId)
    ) {
      const updatedSolved = [
        ...activeExamSession.solvedProblemIds,
        params.problem.problemId,
      ];
      const updatedSession: CodingAssessmentSessionRecord = {
        ...activeExamSession,
        solvedProblemIds: updatedSolved,
        submissionIdsByProblem: {
          ...activeExamSession.submissionIdsByProblem,
          [params.problem.problemId]: submission.submissionId,
        },
        updatedAtMs: Date.now(),
      };
      setActiveExamSession(updatedSession);
      void codingService
        .updateTimedAssessmentSession(uid, activeExamSession.assessmentId, {
          solvedProblemIds: updatedSolved,
          submissionIdsByProblem: updatedSession.submissionIdsByProblem,
        })
        .catch(() => {
          // Non-blocking sync
        });
    }

    return submission.submissionId;
  };

  const handleStartTimedExam = async (e: FormEvent) => {
    e.preventDefault();
    if (!uid) return;
    setIsStartingExam(true);
    setExamError(null);
    try {
      const started = await codingService.startTimedAssessment({
        title: examTitle.trim() || 'Timed Coding Assessment',
        difficulty: examDifficulty === 'Mixed' ? undefined : examDifficulty,
        problemCount: examProblemCount,
        durationMinutes: examDurationMinutes,
        companyPreset: examCompanyPreset,
        customCompanyName: '',
      });

      const session = await codingService.saveTimedAssessmentSession(uid, {
        assessmentId: started.assessmentId,
        uid,
        title: started.title,
        companyPreset: examCompanyPreset,
        customCompanyName: started.customCompanyName ?? '',
        difficultyFilter: started.difficultyFilter,
        problems: started.problems,
        sealedExamKey: started.sealedExamKey,
        durationMinutes: started.durationMinutes,
        startedAtMs: started.startedAtMs,
        deadlineAtMs: started.deadlineAtMs,
        submittedAtMs: null,
        status: 'in_progress',
        timedOut: false,
        submissionIdsByProblem: {},
        solvedProblemIds: [],
        overallScorePct: null,
        updatedAtMs: Date.now(),
      });

      setActiveExamSession(session);
      setPracticeMode('examination');
      setShowExamModal(false);
      setExamSummaryBanner(null);
      if (session.problems[0]) {
        setSelectedProblem(session.problems[0]);
        setSelectedInitialLang(undefined);
        setActiveView('workspace');
      }
    } catch (err) {
      setExamError(
        err instanceof Error
          ? err.message
          : 'Unable to start timed coding assessment.',
      );
    } finally {
      setIsStartingExam(false);
    }
  };

  const handleFinishTimedExam = async () => {
    if (!uid || !activeExamSession) return;
    try {
      const result = await codingService.submitTimedAssessment({
        assessmentId: activeExamSession.assessmentId,
        startedAtMs: activeExamSession.startedAtMs,
        deadlineAtMs: activeExamSession.deadlineAtMs,
        sealedExamKey: activeExamSession.sealedExamKey,
        solvedProblemIds: activeExamSession.solvedProblemIds,
      });

      await codingService.updateTimedAssessmentSession(
        uid,
        activeExamSession.assessmentId,
        {
          status: result.status,
          timedOut: result.timedOut,
          submittedAtMs: result.submittedAtMs,
          solvedProblemIds: result.solvedProblemIds,
          overallScorePct: result.overallScorePct,
        },
      );

      setExamSummaryBanner({
        title: activeExamSession.title,
        scorePct: result.overallScorePct,
        solved: result.solvedProblemIds.length,
        total: result.totalProblems,
      });
      setActiveExamSession(null);
      setPracticeMode('practice');
      setActiveView('dashboard');
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Unable to submit timed coding assessment.',
      );
    }
  };

  const handleGenerateStudyPlan = async (e: FormEvent) => {
    e.preventDefault();
    if (!uid) return;
    setIsGeneratingPlan(true);
    setPlanError(null);
    try {
      const weakTopics = metrics.topicProgress
        .filter((t) => t.solvedCount === 0)
        .slice(0, 4)
        .map((t) => t.topicGroup);
      const strongTopics = metrics.topicProgress
        .filter((t) => t.solvedCount > 0)
        .slice(0, 4)
        .map((t) => t.topicGroup);

      const { plan } = await codingService.generateStudyPlan({
        targetRole: planTargetRole.trim() || 'Software Engineer',
        preset: planPreset,
        weakTopics,
        strongTopics,
        preferredLanguage: planLang,
        solvedCount: metrics.problemsSolved,
        acceptanceRate: metrics.acceptanceRate,
      });

      const saved = await codingService.saveCodingStudyPlan(uid, {
        targetRole: planTargetRole.trim() || 'Software Engineer',
        preset: planPreset,
        preferredLanguage: planLang,
        plan,
      });
      setStudyPlans((prev) => [saved, ...prev]);
      setWorkspaceNotice('Personalized coding study plan generated and saved.');
    } catch (err) {
      setPlanError(
        err instanceof Error ? err.message : 'Unable to generate study plan.',
      );
    } finally {
      setIsGeneratingPlan(false);
    }
  };

  const handleTogglePlanDay = async (
    planRecord: CodingStudyPlanRecord,
    dayNumber: number,
  ) => {
    if (!uid) return;
    const exists = planRecord.completedDays.includes(dayNumber);
    const nextDays = exists
      ? planRecord.completedDays.filter((d) => d !== dayNumber)
      : [...planRecord.completedDays, dayNumber];

    setStudyPlans((prev) =>
      prev.map((p) =>
        p.planId === planRecord.planId ? { ...p, completedDays: nextDays } : p,
      ),
    );

    try {
      await codingService.updateCodingStudyPlanCompletedDays(
        uid,
        planRecord.planId,
        nextDays,
      );
    } catch {
      // Non-blocking UI sync
    }
  };

  const handleSubmitIssue = async (e: FormEvent) => {
    e.preventDefault();
    if (!issueTargetProblem) return;
    setIsSubmittingIssue(true);
    setIssueFeedback(null);
    try {
      await codingService.reportProblemIssue({
        problemId: issueTargetProblem.problemId,
        problemTitle: issueTargetProblem.title,
        category: issueCategory,
        description: issueDescription.trim(),
      });
      setIssueTargetProblem(null);
      setIssueDescription('');
      setWorkspaceNotice(
        'Issue report submitted to TalentIQ AI coding moderation queue.',
      );
    } catch (err) {
      setIssueFeedback(
        err instanceof Error ? err.message : 'Unable to submit issue report.',
      );
    } finally {
      setIsSubmittingIssue(false);
    }
  };

  return (
    <DashboardLayout
      pageTitle="Coding Practice"
      breadcrumb="Student Workspace / Coding Practice"
    >
      <div className="space-y-6">
        {/* Top Navigation Switcher */}
        {activeView !== 'workspace' && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1">
              <button
                type="button"
                onClick={() => setActiveView('dashboard')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  activeView === 'dashboard'
                    ? 'bg-indigo-700 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Dashboard &amp; Analytics</span>
              </button>
              <button
                type="button"
                onClick={() => handleOpenLibrary()}
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  activeView === 'library'
                    ? 'bg-indigo-700 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Problem Library ({problems.length})</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setShowStudyPlanModal(true)}
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                <span>AI Study Plan ({studyPlans.length})</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setExamError(null);
                  setShowExamModal(true);
                }}
              >
                <Timer className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Timed Coding Exam</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isLoading}
                onClick={() => void loadWorkspace()}
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </Button>
            </div>
          </div>
        )}

        {workspaceNotice && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 px-4 py-3 text-xs sm:text-sm text-emerald-900 dark:text-emerald-200"
          >
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{workspaceNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => setWorkspaceNotice(null)}
              className="text-xs font-medium underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {examSummaryBanner && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50 dark:bg-indigo-950/50 px-4 py-3.5 text-xs sm:text-sm text-indigo-950 dark:text-indigo-200"
          >
            <div>
              <strong>{examSummaryBanner.title} Submitted:</strong>{' '}
              {examSummaryBanner.solved}/{examSummaryBanner.total} solved (
              {examSummaryBanner.scorePct}%).
            </div>
            <button
              type="button"
              onClick={() => setExamSummaryBanner(null)}
              className="text-xs font-medium underline cursor-pointer"
            >
              Close
            </button>
          </div>
        )}

        {loadError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-rose-900 dark:text-rose-200"
          >
            <AlertCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{loadError}</span>
          </div>
        )}

        {activeView === 'dashboard' && (
          <CodingDashboardPanel
            metrics={metrics}
            isLoading={isLoading}
            onOpenProblem={(p, l) => handleOpenProblem(p, l)}
            onOpenLibrary={handleOpenLibrary}
            onInspectSubmission={setInspectedSubmission}
          />
        )}

        {activeView === 'library' && (
          <CodingProblemLibraryPanel
            problems={problems}
            progressList={progressList}
            isLoading={isLoading}
            initialTopicGroup={libraryTopicGroup}
            onSelectProblem={(p, l) => handleOpenProblem(p, l)}
          />
        )}

        {activeView === 'workspace' && selectedProblem && (
          <CodingWorkspaceView
            uid={uid}
            problem={selectedProblem}
            initialLanguage={selectedInitialLang}
            mode={activeExamSession ? 'examination' : practiceMode}
            onChangeMode={setPracticeMode}
            activeExamSession={activeExamSession}
            examRemainingSeconds={examRemainingSeconds}
            onSwitchExamProblem={(nextProb) => setSelectedProblem(nextProb)}
            onFinishExam={() => void handleFinishTimedExam()}
            drafts={drafts}
            executionStatus={executionStatus}
            onBackToDashboard={() =>
              setActiveView(activeExamSession ? 'dashboard' : 'library')
            }
            onDraftSaved={handleDraftSaved}
            onSubmissionPersisted={handleSubmissionPersisted}
            onReportIssueClick={(prob) => {
              setIssueTargetProblem(prob);
              setIssueFeedback(null);
            }}
          />
        )}

        {/* Timed Exam Setup Modal */}
        {showExamModal && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Start timed coding exam"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          >
            <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  Start Timed Coding Assessment
                </h3>
                <button
                  type="button"
                  onClick={() => setShowExamModal(false)}
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="Close exam modal"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <form onSubmit={(e) => void handleStartTimedExam(e)} className="p-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Assessment Title
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={140}
                    value={examTitle}
                    onChange={(e) => setExamTitle(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Difficulty
                    </label>
                    <select
                      value={examDifficulty}
                      onChange={(e) =>
                        setExamDifficulty(e.target.value as CodingDifficulty | 'Mixed')
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="Mixed">Mixed</option>
                      {CODING_DIFFICULTIES.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Problems (1–6)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={6}
                      value={examProblemCount}
                      onChange={(e) => setExamProblemCount(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Minutes (10–120)
                    </label>
                    <input
                      type="number"
                      min={10}
                      max={120}
                      value={examDurationMinutes}
                      onChange={(e) => setExamDurationMinutes(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Company Pattern Focus
                  </label>
                  <select
                    value={examCompanyPreset}
                    onChange={(e) =>
                      setExamCompanyPreset(e.target.value as CodingCompanyPreset)
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    {CODING_COMPANY_PRESETS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                {examError && (
                  <p className="text-xs text-rose-700 dark:text-rose-400">{examError}</p>
                )}
                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowExamModal(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    disabled={isStartingExam}
                  >
                    {isStartingExam ? 'Initializing Exam...' : 'Start Examination Mode'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* AI Coding Study Plan Modal */}
        {showStudyPlanModal && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Coding study plans"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          >
            <div className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  AI Coding Preparation Plans
                </h3>
                <button
                  type="button"
                  onClick={() => setShowStudyPlanModal(false)}
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="Close study plan modal"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
                <form
                  onSubmit={(e) => void handleGenerateStudyPlan(e)}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Target Role
                      </label>
                      <input
                        type="text"
                        value={planTargetRole}
                        onChange={(e) => setPlanTargetRole(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Horizon
                      </label>
                      <select
                        value={planPreset}
                        onChange={(e) =>
                          setPlanPreset(e.target.value as CodingStudyPlanPreset)
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                      >
                        {CODING_STUDY_PLAN_PRESETS.filter((p) => p !== 'custom').map(
                          (p) => (
                            <option key={p} value={p}>
                              {p.toUpperCase()} Plan
                            </option>
                          ),
                        )}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Language
                      </label>
                      <select
                        value={planLang}
                        onChange={(e) => setPlanLang(e.target.value as CodingLanguage)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                      >
                        {CODING_LANGUAGES.map((l) => (
                          <option key={l} value={l}>
                            {CODING_LANGUAGE_LABELS[l]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  {planError && (
                    <p className="text-xs text-rose-700 dark:text-rose-400">{planError}</p>
                  )}
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    disabled={isGeneratingPlan}
                  >
                    {isGeneratingPlan
                      ? 'Generating Plan...'
                      : 'Generate & Save Study Plan'}
                  </Button>
                </form>

                {studyPlans.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No saved coding study plans yet. Generate a tailored schedule above from your topic progress.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {studyPlans.map((sp) => (
                      <div
                        key={sp.planId}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {sp.plan.title}
                          </h4>
                          <span className="text-xs font-mono text-indigo-700 dark:text-indigo-400">
                            {sp.completedDays.length}/{sp.plan.days.length} days
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          {sp.plan.summary}
                        </p>
                        <div className="space-y-1.5 max-h-48 overflow-y-auto pt-1">
                          {sp.plan.days.slice(0, 10).map((day) => {
                            const done = sp.completedDays.includes(day.dayNumber);
                            return (
                              <label
                                key={day.dayNumber}
                                className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={done}
                                  onChange={() => void handleTogglePlanDay(sp, day.dayNumber)}
                                  className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                                />
                                <span>
                                  <strong>Day {day.dayNumber}:</strong> {day.focusTopic} —{' '}
                                  {day.objective}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Report Problem Issue Modal */}
        {issueTargetProblem && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Report coding problem issue"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          >
            <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                  Report Issue &middot; {issueTargetProblem.title}
                </h3>
                <button
                  type="button"
                  onClick={() => setIssueTargetProblem(null)}
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="Close issue modal"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <form onSubmit={(e) => void handleSubmitIssue(e)} className="p-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Category
                  </label>
                  <select
                    value={issueCategory}
                    onChange={(e) =>
                      setIssueCategory(
                        e.target.value as CodingProblemIssueInput['category'],
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="Unclear Statement">Unclear Statement</option>
                    <option value="Incorrect Test Case">Incorrect Test Case</option>
                    <option value="Starter Code Issue">Starter Code Issue</option>
                    <option value="Wrong Constraint">Wrong Constraint</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Description (min 10 chars)
                  </label>
                  <textarea
                    rows={4}
                    required
                    minLength={10}
                    maxLength={1200}
                    value={issueDescription}
                    onChange={(e) => setIssueDescription(e.target.value)}
                    placeholder="Describe the test case discrepancy, starter code bug, or statement ambiguity..."
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                {issueFeedback && (
                  <p className="text-xs text-rose-700 dark:text-rose-400">
                    {issueFeedback}
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setIssueTargetProblem(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    disabled={isSubmittingIssue}
                  >
                    {isSubmittingIssue ? 'Submitting...' : 'Submit Report'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Inspect Submission Code Modal */}
        {inspectedSubmission && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Inspect submission code"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          >
            <div className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                    {inspectedSubmission.problemTitle} &middot;{' '}
                    {inspectedSubmission.status}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 font-mono">
                    {inspectedSubmission.language.toUpperCase()} &middot;{' '}
                    {inspectedSubmission.passedTests}/
                    {inspectedSubmission.totalTests} passed &middot;{' '}
                    {inspectedSubmission.executionTimeMs}ms
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedSubmission(null)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="Close submission modal"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
                <pre className="rounded-lg bg-slate-950 p-4 text-xs font-mono text-slate-100 overflow-x-auto">
                  {inspectedSubmission.code}
                </pre>
                {(inspectedSubmission.compileError ||
                  inspectedSubmission.runtimeError) && (
                  <pre className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-mono text-rose-900 whitespace-pre-wrap">
                    {inspectedSubmission.compileError ||
                      inspectedSubmission.runtimeError}
                  </pre>
                )}
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const prob = problems.find(
                        (p) => p.problemId === inspectedSubmission.problemId,
                      );
                      setInspectedSubmission(null);
                      if (prob) {
                        handleOpenProblem(prob, inspectedSubmission.language);
                      }
                    }}
                  >
                    Open in Interactive Editor
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
