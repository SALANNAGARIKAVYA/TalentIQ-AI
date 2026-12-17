import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { MockInterviewConfigForm } from '../../components/mockInterview/MockInterviewConfigForm';
import { MockInterviewDashboardPanel } from '../../components/mockInterview/MockInterviewDashboardPanel';
import { MockInterviewReportView } from '../../components/mockInterview/MockInterviewReportView';
import { MockInterviewSessionRunner } from '../../components/mockInterview/MockInterviewSessionRunner';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import {
  MockInterviewConfigSchema,
  MockInterviewContextSummary,
  MockInterviewEvaluation,
  resolveEffectiveInterviewRole,
} from '../../schemas/mockInterviewSchema';
import { boundTextAtNaturalBoundary } from '../../schemas/resumeAnalysisSchema';
import { mockInterviewService } from '../../services/mockInterviewService';
import { resumeService } from '../../services/resumeService';
import { savedJobService } from '../../services/savedJobService';
import { skillGapService } from '../../services/skillGapService';
import {
  MOCK_INTERVIEW_ADVISORY_NOTICE,
  MockInterviewConfig,
  MockInterviewQuestion,
  MockInterviewSessionRecord,
  MockInterviewSubmittedAnswer,
  ResumeAnalysisRecord,
  SavedExternalJobRecord,
  SavedJobRecord,
  SkillGapAnalysisRecord,
} from '../../types';
import {
  PracticeRecommendation,
  buildResumeBasedInterviewRecommendations,
  computeMockInterviewDashboardMetrics,
  mapTargetRoleToMockInterviewRole,
} from '../../utils/mockInterviewAnalytics';

type WorkspaceMode = 'dashboard' | 'configure' | 'session' | 'report';

const DEFAULT_CONFIG: MockInterviewConfig = {
  category: 'Technical Interview',
  targetRole: 'Full Stack Developer',
  customRoleTitle: '',
  experienceLevel: 'Fresher',
  difficulty: 'Intermediate',
  questionCount: 5,
  durationMinutes: 15,
  language: 'English',
  companyName: '',
  jobDescription: '',
  sourceResumeAnalysisId: null,
  sourceSkillGapAnalysisId: null,
  sourceSavedJobId: null,
  sourceSavedJobTitle: '',
};

export function MockInterviewPage() {
  useDocumentTitle('AI Mock Interview — TalentIQ AI');
  const { userProfile, firebaseUser } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';

  const [mode, setMode] = useState<WorkspaceMode>('dashboard');
  const [isLoadingWorkspace, setIsLoadingWorkspace] = useState(true);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  const [sessions, setSessions] = useState<MockInterviewSessionRecord[]>([]);
  const [resumes, setResumes] = useState<ResumeAnalysisRecord[]>([]);
  const [skillGaps, setSkillGaps] = useState<SkillGapAnalysisRecord[]>([]);
  const [savedInternalJobs, setSavedInternalJobs] = useState<SavedJobRecord[]>([]);
  const [savedExternalJobs, setSavedExternalJobs] = useState<SavedExternalJobRecord[]>([]);

  const [config, setConfig] = useState<MockInterviewConfig>(DEFAULT_CONFIG);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);

  const [activeEffectiveRole, setActiveEffectiveRole] = useState('');
  const [activeQuestions, setActiveQuestions] = useState<MockInterviewQuestion[]>([]);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [evaluationError, setEvaluationError] = useState<string | null>(null);

  const [activeReport, setActiveReport] = useState<MockInterviewSessionRecord | null>(null);
  const [unsavedDraftState, setUnsavedDraftState] = useState<{
    config: MockInterviewConfig;
    effectiveRole: string;
    answeredCount: number;
    elapsedSeconds: number;
    evaluation: MockInterviewEvaluation;
    errorMessage: string;
  } | null>(null);
  const [isRetryingSave, setIsRetryingSave] = useState(false);
  const [deletingSessionId, setDeletingSessionId] = useState<string | null>(null);

  const loadWorkspaceData = useCallback(async () => {
    if (!uid) {
      setIsLoadingWorkspace(false);
      return;
    }

    setIsLoadingWorkspace(true);
    setWorkspaceError(null);

    const [
      sessionsRes,
      resumesRes,
      skillGapsRes,
      internalJobsRes,
      externalJobsRes,
    ] = await Promise.allSettled([
      mockInterviewService.getInterviewHistory(uid),
      resumeService.getResumeAnalysisHistory(uid),
      skillGapService.getSkillGapHistory(uid),
      savedJobService.getSavedJobs(uid),
      savedJobService.getSavedExternalJobs(uid),
    ]);

    if (sessionsRes.status === 'fulfilled') {
      setSessions(sessionsRes.value);
    } else {
      setWorkspaceError(
        sessionsRes.reason instanceof Error
          ? sessionsRes.reason.message
          : 'Unable to load saved mock interview history.',
      );
    }

    const loadedResumes = resumesRes.status === 'fulfilled' ? resumesRes.value : [];
    const loadedGaps = skillGapsRes.status === 'fulfilled' ? skillGapsRes.value : [];
    setResumes(loadedResumes);
    setSkillGaps(loadedGaps);
    setSavedInternalJobs(
      internalJobsRes.status === 'fulfilled' ? internalJobsRes.value : [],
    );
    setSavedExternalJobs(
      externalJobsRes.status === 'fulfilled' ? externalJobsRes.value : [],
    );

    if (loadedResumes.length > 0) {
      const latestResume = loadedResumes[0];
      const mappedRole = mapTargetRoleToMockInterviewRole(latestResume.targetRole);
      const matchingGap =
        loadedGaps.find(
          (g) => g.sourceResumeAnalysisId === latestResume.analysisId,
        ) ?? loadedGaps[0];

      setConfig((prev) => ({
        ...prev,
        targetRole: mappedRole.targetRole,
        customRoleTitle: mappedRole.customRoleTitle,
        sourceResumeAnalysisId: latestResume.analysisId,
        sourceSkillGapAnalysisId: matchingGap?.analysisId ?? null,
      }));
    }

    setIsLoadingWorkspace(false);
  }, [uid]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  const metrics = useMemo(
    () => computeMockInterviewDashboardMetrics(sessions),
    [sessions],
  );

  const resumeRecommendations = useMemo(
    () => buildResumeBasedInterviewRecommendations(resumes, skillGaps, sessions),
    [resumes, skillGaps, sessions],
  );

  const buildContextSummary = useCallback((): MockInterviewContextSummary => {
    const selectedResume = resumes.find(
      (r) => r.analysisId === config.sourceResumeAnalysisId,
    );
    const selectedGap = skillGaps.find(
      (g) => g.analysisId === config.sourceSkillGapAnalysisId,
    );

    const recentPrompts: string[] = [];
    for (const session of sessions.slice(0, 6)) {
      for (const qf of session.questionFeedback) {
        if (recentPrompts.length < 25) {
          recentPrompts.push(qf.prompt.slice(0, 240));
        }
      }
    }

    return {
      resumeTargetRole: selectedResume?.targetRole ?? '',
      evidencedTechnicalSkills:
        selectedResume?.results.technicalSkills.slice(0, 30) ?? [],
      evidencedSoftSkills:
        selectedResume?.results.softSkills.slice(0, 20) ?? [],
      projectHighlights:
        selectedResume?.results.projectExperience
          .slice(0, 8)
          .map((p) => boundTextAtNaturalBoundary(p, 250)) ?? [],
      workHighlights:
        selectedResume?.results.workExperience
          .slice(0, 8)
          .map((w) => boundTextAtNaturalBoundary(w, 250)) ?? [],
      missingGapSkills:
        selectedGap?.evaluation.skillEvaluations
          .slice(0, 15)
          .map((s) => s.skillName) ?? [],
      recentAskedPrompts: recentPrompts,
    };
  }, [config.sourceResumeAnalysisId, config.sourceSkillGapAnalysisId, resumes, skillGaps, sessions]);

  const handleStartGeneration = async () => {
    setGenerationError(null);
    const validated = MockInterviewConfigSchema.safeParse(config);
    if (!validated.success) {
      setGenerationError(
        validated.error.issues[0]?.message ??
          'Review your interview configuration fields.',
      );
      return;
    }

    setIsGenerating(true);
    try {
      const result = await mockInterviewService.generateInterviewQuestions({
        config: validated.data,
        context: buildContextSummary(),
      });
      setActiveEffectiveRole(result.effectiveRole);
      setActiveQuestions(result.questions);
      setEvaluationError(null);
      setMode('session');
    } catch (error) {
      setGenerationError(
        error instanceof Error
          ? error.message
          : 'Unable to generate interview questions right now.',
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSubmitForEvaluation = async (
    answers: MockInterviewSubmittedAnswer[],
    elapsedSeconds: number,
  ) => {
    setEvaluationError(null);
    setIsEvaluating(true);
    try {
      const result = await mockInterviewService.evaluateInterviewSession({
        config,
        questions: activeQuestions,
        answers,
        elapsedSeconds,
      });

      try {
        const saved = await mockInterviewService.saveInterviewSession(uid, {
          config,
          effectiveRole: result.effectiveRole,
          answeredCount: result.answeredCount,
          elapsedSeconds,
          evaluation: result.evaluation,
        });
        setSessions((prev) => [saved, ...prev]);
        setUnsavedDraftState(null);
        setActiveReport(saved);
        setMode('report');
      } catch (saveErr) {
        const saveMessage =
          saveErr instanceof Error
            ? saveErr.message
            : 'Unable to save session to Cloud Firestore.';
        const draftRecord: MockInterviewSessionRecord = {
          sessionId: 'unsaved-draft',
          uid,
          category: config.category,
          targetRole: config.targetRole,
          customRoleTitle: config.customRoleTitle ?? '',
          effectiveRole: result.effectiveRole,
          experienceLevel: config.experienceLevel,
          difficulty: config.difficulty,
          questionCount: config.questionCount,
          answeredCount: result.answeredCount,
          durationMinutes: config.durationMinutes,
          elapsedSeconds,
          language: config.language,
          companyName: config.companyName ?? '',
          sourceResumeAnalysisId: config.sourceResumeAnalysisId ?? null,
          sourceSkillGapAnalysisId: config.sourceSkillGapAnalysisId ?? null,
          sourceSavedJobId: config.sourceSavedJobId ?? null,
          sourceSavedJobTitle: config.sourceSavedJobTitle ?? '',
          overallScore: result.evaluation.overallScore,
          readinessAssessment: result.evaluation.readinessAssessment,
          overallSummary: result.evaluation.overallSummary,
          strongestCompetencies: result.evaluation.strongestCompetencies,
          areasForImprovement: result.evaluation.areasForImprovement,
          recommendedNextSteps: result.evaluation.recommendedNextSteps,
          competencyScores: result.evaluation.competencyScores,
          questionFeedback: result.evaluation.questionFeedback,
          advisoryNotice: MOCK_INTERVIEW_ADVISORY_NOTICE,
          createdAtMs: Date.now(),
          createdAt: null,
        };
        setUnsavedDraftState({
          config,
          effectiveRole: result.effectiveRole,
          answeredCount: result.answeredCount,
          elapsedSeconds,
          evaluation: result.evaluation,
          errorMessage: saveMessage,
        });
        setActiveReport(draftRecord);
        setMode('report');
      }
    } catch (error) {
      setEvaluationError(
        error instanceof Error
          ? error.message
          : 'Unable to evaluate interview responses right now.',
      );
    } finally {
      setIsEvaluating(false);
    }
  };

  const handleRetrySave = async () => {
    if (!unsavedDraftState || !uid) return;
    setIsRetryingSave(true);
    try {
      const saved = await mockInterviewService.saveInterviewSession(uid, {
        config: unsavedDraftState.config,
        effectiveRole: unsavedDraftState.effectiveRole,
        answeredCount: unsavedDraftState.answeredCount,
        elapsedSeconds: unsavedDraftState.elapsedSeconds,
        evaluation: unsavedDraftState.evaluation,
      });
      setSessions((prev) => [saved, ...prev]);
      setUnsavedDraftState(null);
      setActiveReport(saved);
    } catch (err) {
      setUnsavedDraftState((prev) =>
        prev
          ? {
              ...prev,
              errorMessage:
                err instanceof Error
                  ? err.message
                  : 'Retry save to Cloud Firestore failed.',
            }
          : null,
      );
    } finally {
      setIsRetryingSave(false);
    }
  };

  const handleLaunchRecommendation = (rec: PracticeRecommendation) => {
    setGenerationError(null);
    setConfig((prev) => ({
      ...prev,
      category: rec.suggestedCategory,
      targetRole: rec.suggestedRole,
      customRoleTitle: rec.customRoleTitle,
      difficulty: rec.suggestedDifficulty,
      sourceResumeAnalysisId:
        rec.sourceResumeAnalysisId !== undefined
          ? rec.sourceResumeAnalysisId
          : prev.sourceResumeAnalysisId,
      sourceSkillGapAnalysisId:
        rec.sourceSkillGapAnalysisId !== undefined
          ? rec.sourceSkillGapAnalysisId
          : prev.sourceSkillGapAnalysisId,
    }));
    setMode('configure');
  };

  const handlePracticeAgain = (session: MockInterviewSessionRecord) => {
    setGenerationError(null);
    setConfig((prev) => ({
      ...prev,
      category: session.category,
      targetRole: session.targetRole,
      customRoleTitle: session.customRoleTitle,
      experienceLevel: session.experienceLevel,
      difficulty: session.difficulty,
      questionCount: session.questionCount,
      durationMinutes: session.durationMinutes,
      language: session.language,
      companyName: session.companyName,
      sourceResumeAnalysisId: session.sourceResumeAnalysisId,
      sourceSkillGapAnalysisId: session.sourceSkillGapAnalysisId,
      sourceSavedJobId: session.sourceSavedJobId,
      sourceSavedJobTitle: session.sourceSavedJobTitle,
    }));
    setMode('configure');
  };

  const handleDeleteSession = async (sessionId: string) => {
    if (!uid) return;
    setDeletingSessionId(sessionId);
    try {
      await mockInterviewService.deleteInterviewSession(uid, sessionId);
      setSessions((prev) => prev.filter((s) => s.sessionId !== sessionId));
      if (activeReport?.sessionId === sessionId) {
        setActiveReport(null);
        setMode('dashboard');
      }
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : 'Unable to delete interview session.',
      );
    } finally {
      setDeletingSessionId(null);
    }
  };

  return (
    <DashboardLayout
      pageTitle="AI Mock Interview"
      breadcrumb="Student Workspace / Mock Interview"
    >
      <div className="space-y-6">
        {workspaceError && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
          >
            <AlertCircle className="h-5 w-5 shrink-0 text-rose-700" aria-hidden="true" />
            <p>{workspaceError}</p>
          </div>
        )}

        {mode === 'dashboard' && (
          <MockInterviewDashboardPanel
            metrics={metrics}
            resumeRecommendations={resumeRecommendations}
            sessions={sessions}
            isLoading={isLoadingWorkspace}
            hasResumeAnalysis={resumes.length > 0}
            deletingSessionId={deletingSessionId}
            onStartNewClick={() => {
              setGenerationError(null);
              setMode('configure');
            }}
            onLaunchRecommendation={handleLaunchRecommendation}
            onViewSession={(session) => {
              setUnsavedDraftState(null);
              setActiveReport(session);
              setMode('report');
            }}
            onDeleteSession={handleDeleteSession}
          />
        )}

        {mode === 'configure' && (
          <MockInterviewConfigForm
            config={config}
            resumes={resumes}
            skillGaps={skillGaps}
            savedInternalJobs={savedInternalJobs}
            savedExternalJobs={savedExternalJobs}
            isGenerating={isGenerating}
            generationError={generationError}
            onChange={setConfig}
            onSubmit={handleStartGeneration}
            onCancel={() => setMode('dashboard')}
          />
        )}

        {mode === 'session' && activeQuestions.length > 0 && (
          <MockInterviewSessionRunner
            config={config}
            effectiveRole={
              activeEffectiveRole || resolveEffectiveInterviewRole(config)
            }
            questions={activeQuestions}
            isEvaluating={isEvaluating}
            evaluationError={evaluationError}
            onSubmitForEvaluation={handleSubmitForEvaluation}
            onExitSession={() => {
              setActiveQuestions([]);
              setEvaluationError(null);
              setMode('dashboard');
            }}
          />
        )}

        {mode === 'report' && activeReport && (
          <MockInterviewReportView
            session={activeReport}
            isUnsavedDraft={Boolean(unsavedDraftState)}
            saveErrorMessage={unsavedDraftState?.errorMessage ?? null}
            isRetryingSave={isRetryingSave}
            onRetrySave={handleRetrySave}
            onBackToDashboard={() => {
              setUnsavedDraftState(null);
              setActiveReport(null);
              setMode('dashboard');
            }}
            onPracticeAgain={handlePracticeAgain}
          />
        )}
      </div>
    </DashboardLayout>
  );
}
