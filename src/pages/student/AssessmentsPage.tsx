import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { AssessmentConfigForm } from '../../components/assessments/AssessmentConfigForm';
import { AssessmentDashboardPanel } from '../../components/assessments/AssessmentDashboardPanel';
import { AssessmentResultsView } from '../../components/assessments/AssessmentResultsView';
import { AssessmentRunner } from '../../components/assessments/AssessmentRunner';
import {
  AssessmentSolutionReview,
  BookmarkedQuestionsPanel,
} from '../../components/assessments/AssessmentSolutionReview';
import { Button } from '../../components/Button';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { assessmentService } from '../../services/assessmentService';
import { downloadAssessmentReportPdf } from '../../services/pdfReportService';
import { resumeService } from '../../services/resumeService';
import { skillGapService } from '../../services/skillGapService';
import {
  AssessmentCategory,
  AssessmentConfig,
  AssessmentDifficulty,
  AssessmentQuestionReviewItem,
  AssessmentReportRecord,
  AssessmentResponseInput,
  AssessmentResponseRecord,
  AssessmentSessionRecord,
  AssessmentStudyPlanRecord,
  BookmarkedQuestionRecord,
  QUANTITATIVE_APTITUDE_TOPICS,
  ResumeAnalysisRecord,
  SkillGapAnalysisRecord,
  StudyPlanPreset,
  TOPICS_BY_ASSESSMENT_CATEGORY,
} from '../../types';
import { computeAssessmentDashboardStats } from '../../utils/assessmentAnalytics';

type AssessmentWorkspaceView =
  | 'dashboard'
  | 'configure'
  | 'session'
  | 'results'
  | 'review'
  | 'bookmarks';

const DEFAULT_ASSESSMENT_CONFIG: AssessmentConfig = {
  category: 'Quantitative Aptitude',
  selectedTopics: QUANTITATIVE_APTITUDE_TOPICS.slice(0, 4),
  targetRole: 'Software Engineer / Developer',
  difficulty: 'Intermediate',
  language: 'English',
  questionCount: 10,
  durationMinutes: 15,
  negativeMarkingEnabled: false,
  negativeMarkRatio: 0.25,
  mode: 'Practice',
  companyPreset: 'None',
  customCompanyName: '',
  employerPatternOrJd: '',
};

export function AssessmentsPage() {
  useDocumentTitle('Placement Assessments — TalentIQ AI');
  const { userProfile, firebaseUser } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';
  const studentName =
    userProfile?.fullName || firebaseUser?.displayName || 'Authenticated Student';

  const [view, setView] = useState<AssessmentWorkspaceView>('dashboard');
  const [isLoading, setIsLoading] = useState(true);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [sessions, setSessions] = useState<AssessmentSessionRecord[]>([]);
  const [reports, setReports] = useState<AssessmentReportRecord[]>([]);
  const [bookmarks, setBookmarks] = useState<BookmarkedQuestionRecord[]>([]);
  const [studyPlans, setStudyPlans] = useState<AssessmentStudyPlanRecord[]>([]);
  const [resumes, setResumes] = useState<ResumeAnalysisRecord[]>([]);
  const [skillGaps, setSkillGaps] = useState<SkillGapAnalysisRecord[]>([]);

  const [config, setConfig] = useState<AssessmentConfig>(DEFAULT_ASSESSMENT_CONFIG);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);

  const [activeSession, setActiveSession] = useState<AssessmentSessionRecord | null>(
    null,
  );
  const [activeResponses, setActiveResponses] = useState<
    Record<string, AssessmentResponseRecord>
  >({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionError, setSubmissionError] = useState<string | null>(null);

  const [activeReport, setActiveReport] = useState<AssessmentReportRecord | null>(
    null,
  );
  const [reviewInitialFilter, setReviewInitialFilter] = useState<
    'all' | 'incorrect' | 'marked' | 'bookmarked'
  >('all');
  const [togglingBookmarkId, setTogglingBookmarkId] = useState<string | null>(null);
  const [deletingSessionId, setDeletingSessionId] = useState<string | null>(null);

  const [isGeneratingStudyPlan, setIsGeneratingStudyPlan] = useState(false);
  const [studyPlanError, setStudyPlanError] = useState<string | null>(null);

  const loadWorkspaceData = useCallback(async () => {
    if (!uid) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setWorkspaceError(null);

    const [
      sessionsRes,
      reportsRes,
      bookmarksRes,
      plansRes,
      resumesRes,
      gapsRes,
    ] = await Promise.allSettled([
      assessmentService.getAssessmentSessions(uid),
      assessmentService.getAssessmentReports(uid),
      assessmentService.getBookmarkedQuestions(uid),
      assessmentService.getAssessmentStudyPlans(uid),
      resumeService.getResumeAnalysisHistory(uid),
      skillGapService.getSkillGapHistory(uid),
    ]);

    if (sessionsRes.status === 'fulfilled') {
      setSessions(sessionsRes.value);
    } else {
      setWorkspaceError(
        sessionsRes.reason instanceof Error
          ? sessionsRes.reason.message
          : 'Unable to load assessment sessions.',
      );
    }

    if (reportsRes.status === 'fulfilled') {
      setReports(reportsRes.value);
    } else if (sessionsRes.status === 'fulfilled') {
      setWorkspaceError(
        reportsRes.reason instanceof Error
          ? reportsRes.reason.message
          : 'Unable to load assessment reports.',
      );
    }

    setBookmarks(bookmarksRes.status === 'fulfilled' ? bookmarksRes.value : []);
    setStudyPlans(plansRes.status === 'fulfilled' ? plansRes.value : []);
    const loadedResumes = resumesRes.status === 'fulfilled' ? resumesRes.value : [];
    setResumes(loadedResumes);
    setSkillGaps(gapsRes.status === 'fulfilled' ? gapsRes.value : []);

    if (loadedResumes.length > 0 && loadedResumes[0].targetRole) {
      setConfig((prev) => ({
        ...prev,
        targetRole: loadedResumes[0].targetRole,
      }));
    }

    setIsLoading(false);
  }, [uid]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  const stats = useMemo(
    () => computeAssessmentDashboardStats(sessions, reports),
    [sessions, reports],
  );

  const bookmarkedIdSet = useMemo(
    () => new Set(bookmarks.map((b) => b.bookmarkId)),
    [bookmarks],
  );

  const recentFingerprints = useMemo(() => {
    const fps: string[] = [];
    for (const s of sessions.slice(0, 6)) {
      for (const q of s.questions) {
        if (fps.length < 60) {
          fps.push(q.questionText.slice(0, 200));
        }
      }
    }
    return fps;
  }, [sessions]);

  const handleStartAssessment = async () => {
    if (!uid) return;
    setGenerationError(null);
    setStatusNotice(null);
    setIsGenerating(true);

    try {
      const generated = await assessmentService.generateAssessment({
        config,
        recentFingerprints,
      });
      const createdSession = await assessmentService.createAssessmentSession(
        uid,
        config,
        generated,
      );
      setSessions((prev) => [createdSession, ...prev]);
      setActiveSession(createdSession);
      setActiveResponses({});
      setSubmissionError(null);
      setView('session');
    } catch (error) {
      setGenerationError(
        error instanceof Error
          ? error.message
          : 'Unable to generate and initialize assessment session.',
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleResumeSession = async (session: AssessmentSessionRecord) => {
    if (!uid) return;
    setWorkspaceError(null);
    try {
      const savedResponses = await assessmentService.getSessionResponses(
        uid,
        session.sessionId,
      );
      setActiveSession(session);
      setActiveResponses(savedResponses);
      setSubmissionError(null);
      setView('session');
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : 'Unable to load saved responses for this session.',
      );
    }
  };

  const handleSaveResponse = useCallback(
    async (resp: AssessmentResponseInput) => {
      if (!uid || !activeSession) return;
      await assessmentService.saveQuestionResponse(uid, activeSession.sessionId, resp);
    },
    [uid, activeSession],
  );

  const handleSyncCursor = useCallback(
    (questionIndex: number, elapsedSeconds: number) => {
      if (!uid || !activeSession) return;
      assessmentService
        .syncSessionCursor(uid, activeSession.sessionId, questionIndex, elapsedSeconds)
        .catch(() => {});
    },
    [uid, activeSession],
  );

  const handleSubmitAssessment = useCallback(
    async (
      responses: AssessmentResponseInput[],
      elapsedSeconds: number,
      timedOut: boolean,
    ) => {
      if (!uid || !activeSession) return;
      setSubmissionError(null);
      setIsSubmitting(true);

      try {
        const { report } = await assessmentService.submitAndFinalizeAssessment(
          uid,
          activeSession,
          responses,
          elapsedSeconds,
          timedOut,
        );

        setReports((prev) => [report, ...prev.filter((r) => r.reportId !== report.reportId)]);
        setSessions((prev) =>
          prev.map((s) =>
            s.sessionId === activeSession.sessionId
              ? {
                  ...s,
                  status: report.status,
                  submittedAtMs: report.submittedAtMs,
                  timedOut: report.timedOut,
                  reportId: report.reportId,
                }
              : s,
          ),
        );
        setActiveSession(null);
        setActiveReport(report);
        setStatusNotice(
          timedOut
            ? 'Timer reached 00:00 — assessment auto-submitted and graded.'
            : 'Assessment submitted and scored deterministically.',
        );
        setView('results');
      } catch (error) {
        setSubmissionError(
          error instanceof Error
            ? error.message
            : 'Unable to finalize assessment submission.',
        );
      } finally {
        setIsSubmitting(false);
      }
    },
    [uid, activeSession],
  );

  const handlePracticeTopics = (params: {
    topic?: string;
    topics?: string[];
    category?: AssessmentCategory;
    difficulty?: AssessmentDifficulty;
  }) => {
    const nextCategory = params.category ?? activeReport?.config.category ?? config.category;
    const allowed = TOPICS_BY_ASSESSMENT_CATEGORY[nextCategory];
    const requestedTopics = params.topics ?? (params.topic ? [params.topic] : []);
    const validTopics = requestedTopics.filter((t) => allowed.includes(t));
    const effectiveCategory =
      validTopics.length > 0 ? nextCategory : 'Mixed Placement Test';
    const effectiveTopics =
      validTopics.length > 0
        ? validTopics
        : requestedTopics.length > 0
          ? requestedTopics
          : [...TOPICS_BY_ASSESSMENT_CATEGORY[effectiveCategory].slice(0, 3)];

    setGenerationError(null);
    setConfig((prev) => ({
      ...prev,
      category: effectiveCategory,
      selectedTopics: effectiveTopics,
      difficulty: params.difficulty ?? prev.difficulty,
      mode: 'Practice',
      questionCount: 10,
      durationMinutes: 15,
      negativeMarkingEnabled: false,
    }));
    setView('configure');
  };

  const handleToggleBookmark = async (item: AssessmentQuestionReviewItem) => {
    if (!uid || !activeReport) return;
    const bookmarkKey = `${activeReport.reportId}__${item.questionId}`;
    setTogglingBookmarkId(bookmarkKey);

    try {
      if (bookmarkedIdSet.has(bookmarkKey)) {
        await assessmentService.removeBookmark(uid, bookmarkKey);
        setBookmarks((prev) => prev.filter((b) => b.bookmarkId !== bookmarkKey));
      } else {
        const created = await assessmentService.bookmarkQuestion(
          uid,
          activeReport.reportId,
          activeReport.title,
          item,
        );
        setBookmarks((prev) => [created, ...prev]);
      }
    } catch (error) {
      setWorkspaceError(
        error instanceof Error ? error.message : 'Unable to update question bookmark.',
      );
    } finally {
      setTogglingBookmarkId(null);
    }
  };

  const handleRemoveBookmark = async (bookmarkId: string) => {
    if (!uid) return;
    try {
      await assessmentService.removeBookmark(uid, bookmarkId);
      setBookmarks((prev) => prev.filter((b) => b.bookmarkId !== bookmarkId));
    } catch (error) {
      setWorkspaceError(
        error instanceof Error ? error.message : 'Unable to delete bookmark.',
      );
    }
  };

  const handleGenerateStudyPlan = async (
    preset: StudyPlanPreset,
    durationDays: number,
  ) => {
    if (!uid || !activeReport) return;
    setStudyPlanError(null);
    setIsGeneratingStudyPlan(true);

    try {
      const latestResume = resumes[0] ?? null;
      const latestGap = skillGaps[0] ?? null;
      const weakTopics =
        activeReport.metrics.weakestTopics.length > 0
          ? activeReport.metrics.weakestTopics
          : activeReport.config.selectedTopics.slice(0, 3);

      const req = {
        sourceReportId: activeReport.reportId,
        targetRole: activeReport.config.targetRole,
        category: activeReport.config.category,
        preset,
        durationDays,
        weakTopics,
        strongTopics: activeReport.metrics.strongestTopics,
        overallAccuracyPct: activeReport.metrics.accuracyPercentage,
        averageResponseTimeSec: activeReport.metrics.averageResponseTimeSec,
        resumeEvidencedSkills: latestResume?.results.technicalSkills.slice(0, 20) ?? [],
        skillGapMissingSkills:
          latestGap?.evaluation.skillEvaluations
            .slice(0, 15)
            .map((s) => s.skillName) ?? [],
      };

      const generatedPlan = await assessmentService.generateStudyPlan(req);
      const savedPlan = await assessmentService.saveAssessmentStudyPlan(
        uid,
        req,
        generatedPlan,
      );
      setStudyPlans((prev) => [savedPlan, ...prev]);
      setStatusNotice(`Saved ${durationDays}-day assessment study plan to Firestore.`);
    } catch (error) {
      setStudyPlanError(
        error instanceof Error
          ? error.message
          : 'Unable to generate improvement study plan.',
      );
    } finally {
      setIsGeneratingStudyPlan(false);
    }
  };

  const handleToggleStudyPlanDay = async (
    plan: AssessmentStudyPlanRecord,
    dayNumber: number,
  ) => {
    if (!uid) return;
    const exists = plan.completedDays.includes(dayNumber);
    const nextDays = exists
      ? plan.completedDays.filter((d) => d !== dayNumber)
      : [...plan.completedDays, dayNumber].sort((a, b) => a - b);

    setStudyPlans((prev) =>
      prev.map((p) => (p.planId === plan.planId ? { ...p, completedDays: nextDays } : p)),
    );

    try {
      await assessmentService.updateStudyPlanCompletedDays(uid, plan.planId, nextDays);
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : 'Unable to save study plan task progress.',
      );
    }
  };

  const handleDownloadPdf = (report: AssessmentReportRecord) => {
    const linkedPlan =
      studyPlans.find((sp) => sp.sourceReportId === report.reportId) ?? null;
    const fileName = downloadAssessmentReportPdf({
      studentName,
      studentEmail: userProfile?.email || firebaseUser?.email || undefined,
      institution: userProfile?.institution || undefined,
      report,
      studyPlan: linkedPlan,
    });
    setStatusNotice(`Downloaded ${fileName}`);
  };

  const handleDeleteSession = async (sessionId: string) => {
    if (!uid) return;
    setDeletingSessionId(sessionId);
    try {
      await assessmentService.deleteAssessmentSessionAndReport(uid, sessionId);
      setSessions((prev) => prev.filter((s) => s.sessionId !== sessionId));
      setReports((prev) => prev.filter((r) => r.sessionId !== sessionId));
      if (activeReport?.sessionId === sessionId) {
        setActiveReport(null);
        setView('dashboard');
      }
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : 'Unable to delete assessment record.',
      );
    } finally {
      setDeletingSessionId(null);
    }
  };

  const activeLinkedStudyPlans = useMemo(() => {
    if (!activeReport) return [];
    return studyPlans.filter((sp) => sp.sourceReportId === activeReport.reportId);
  }, [activeReport, studyPlans]);

  return (
    <DashboardLayout
      pageTitle="Placement Assessments"
      breadcrumb="Student Workspace / Placement Assessments"
    >
      <div className="space-y-6">
        {workspaceError && (
          <div
            role="alert"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="h-5 w-5 shrink-0 text-rose-700 mt-0.5" aria-hidden="true" />
              <p>{workspaceError}</p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void loadWorkspaceData()}
            >
              Retry
            </Button>
          </div>
        )}

        {statusNotice && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs sm:text-sm text-emerald-950">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>{statusNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {view === 'dashboard' && (
          <AssessmentDashboardPanel
            stats={stats}
            reports={reports}
            bookmarksCount={bookmarks.length}
            studyPlans={studyPlans}
            isLoading={isLoading}
            deletingSessionId={deletingSessionId}
            onStartNewClick={() => {
              setGenerationError(null);
              setView('configure');
            }}
            onResumeSession={(session) => void handleResumeSession(session)}
            onPracticeTopic={({ topic, category, difficulty }) =>
              handlePracticeTopics({ topic, category, difficulty })
            }
            onViewReport={(report) => {
              setActiveReport(report);
              setReviewInitialFilter('all');
              setView('results');
            }}
            onDownloadReportPdf={handleDownloadPdf}
            onDeleteSession={(id) => void handleDeleteSession(id)}
            onOpenBookmarks={() => setView('bookmarks')}
            bookmarkedPreview={bookmarks}
          />
        )}

        {view === 'configure' && (
          <AssessmentConfigForm
            config={config}
            isGenerating={isGenerating}
            generationError={generationError}
            onChange={setConfig}
            onSubmit={() => void handleStartAssessment()}
            onCancel={() => setView('dashboard')}
          />
        )}

        {view === 'session' && activeSession && (
          <AssessmentRunner
            session={activeSession}
            initialResponses={activeResponses}
            isSubmitting={isSubmitting}
            submissionError={submissionError}
            onSaveResponse={handleSaveResponse}
            onSyncCursor={handleSyncCursor}
            onSubmitAssessment={(responses, elapsedSeconds, timedOut) =>
              void handleSubmitAssessment(responses, elapsedSeconds, timedOut)
            }
            onExitSession={() => {
              setActiveSession(null);
              setView('dashboard');
              void loadWorkspaceData();
            }}
          />
        )}

        {view === 'results' && activeReport && (
          <AssessmentResultsView
            report={activeReport}
            latestResume={resumes[0] ?? null}
            latestSkillGap={skillGaps[0] ?? null}
            linkedStudyPlans={activeLinkedStudyPlans}
            isGeneratingStudyPlan={isGeneratingStudyPlan}
            studyPlanError={studyPlanError}
            onGenerateStudyPlan={handleGenerateStudyPlan}
            onToggleStudyPlanDay={(plan, day) =>
              void handleToggleStudyPlanDay(plan, day)
            }
            onOpenSolutionReview={() => {
              setReviewInitialFilter('all');
              setView('review');
            }}
            onRetryIncorrect={() => {
              setReviewInitialFilter('incorrect');
              setView('review');
            }}
            onDownloadPdf={() => handleDownloadPdf(activeReport)}
            onBackToDashboard={() => {
              setActiveReport(null);
              setView('dashboard');
            }}
          />
        )}

        {view === 'review' && activeReport && (
          <AssessmentSolutionReview
            report={activeReport}
            bookmarkedIds={bookmarkedIdSet}
            togglingBookmarkId={togglingBookmarkId}
            initialFilter={reviewInitialFilter}
            onToggleBookmark={(item) => void handleToggleBookmark(item)}
            onPracticeTopics={(topics) =>
              handlePracticeTopics({
                topics,
                category: activeReport.config.category,
                difficulty: activeReport.config.difficulty,
              })
            }
            onBackToResults={() => setView('results')}
          />
        )}

        {view === 'bookmarks' && (
          <BookmarkedQuestionsPanel
            bookmarks={bookmarks}
            onRemoveBookmark={(id) => void handleRemoveBookmark(id)}
            onPracticeTopics={(topics) => handlePracticeTopics({ topics })}
            onBackToDashboard={() => setView('dashboard')}
          />
        )}
      </div>
    </DashboardLayout>
  );
}
