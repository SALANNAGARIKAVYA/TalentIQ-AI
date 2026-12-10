import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Download,
  FileText,
  RefreshCw,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { mapFirebaseError } from '../../firebase';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { assessmentService } from '../../services/assessmentService';
import { careerAssistantService } from '../../services/careerAssistantService';
import { codingService } from '../../services/codingService';
import { learningRoadmapService } from '../../services/learningRoadmapService';
import { mockInterviewService } from '../../services/mockInterviewService';
import {
  downloadAssessmentReportPdf,
  downloadCareerStudyPlanPdf,
  downloadCodingPerformancePdf,
  downloadCombinedCareerReportPdf,
  downloadCombinedStudentPerformancePdf,
  downloadInterviewReadinessPdf,
  downloadLearningProgressPdf,
  downloadLearningRoadmapPdf,
  downloadPlacementReadinessPdf,
  downloadResumeAnalysisPdf,
  downloadSkillGapPdf,
} from '../../services/pdfReportService';
import { placementReadinessService } from '../../services/placementReadinessService';
import { resumeService } from '../../services/resumeService';
import { skillGapService } from '../../services/skillGapService';
import { CURATED_CODING_PROBLEMS_PUBLIC } from '../../data/codingProblemsPublic';
import type {
  AssessmentReportRecord,
  AssessmentStudyPlanRecord,
  CareerStudyPlanRecord,
  CodingAssessmentSessionRecord,
  CodingDraftRecord,
  CodingProgressRecord,
  CodingSubmissionRecord,
  LearningRoadmapProgressRecord,
  LearningRoadmapRecord,
  MockInterviewSessionRecord,
  ResumeAnalysisRecord,
  SkillGapAnalysisRecord,
} from '../../types';
import { computeCodingDashboardMetrics } from '../../utils/codingAnalytics';
import { computeCareerReadinessReport } from '../../utils/placementReadinessAnalytics';
import { computeStudentOverviewSummary } from '../../utils/studentDashboardAnalytics';
import {
  findLatestValidCareerChain,
  validateCareerReportChain,
  validateProgressRecordLinkage,
} from '../../utils/careerReportChain';
import { computeRoadmapProgress } from '../../utils/roadmapProgress';
import { ROUTES } from '../../utils/routes';
import {
  reconcileSkillGapDataset,
  reconcileSkillGapForReport,
} from '../../utils/skillCoverage';

function formatRecordDate(record: {
  createdAt?: { toDate: () => Date } | null;
}): string {
  if (!record.createdAt) return 'Saved';
  return record.createdAt.toDate().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function ReportsPage() {
  useDocumentTitle('Career Reports — TalentIQ AI');
  const { userProfile, firebaseUser } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';
  const studentName =
    userProfile?.fullName || firebaseUser?.displayName || 'Authenticated Student';

  const [resumes, setResumes] = useState<ResumeAnalysisRecord[]>([]);
  const [skillGaps, setSkillGaps] = useState<SkillGapAnalysisRecord[]>([]);
  const [roadmaps, setRoadmaps] = useState<LearningRoadmapRecord[]>([]);
  const [progressMap, setProgressMap] = useState<
    Record<string, LearningRoadmapProgressRecord>
  >({});
  const [assessmentReports, setAssessmentReports] = useState<AssessmentReportRecord[]>([]);
  const [assessmentStudyPlans, setAssessmentStudyPlans] = useState<
    AssessmentStudyPlanRecord[]
  >([]);
  const [mockInterviews, setMockInterviews] = useState<MockInterviewSessionRecord[]>([]);
  const [careerStudyPlans, setCareerStudyPlans] = useState<CareerStudyPlanRecord[]>([]);
  const [codingSubmissions, setCodingSubmissions] = useState<CodingSubmissionRecord[]>([]);
  const [codingProgress, setCodingProgress] = useState<CodingProgressRecord[]>([]);
  const [codingDrafts, setCodingDrafts] = useState<CodingDraftRecord[]>([]);
  const [codingAssessments, setCodingAssessments] = useState<CodingAssessmentSessionRecord[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [partialWarnings, setPartialWarnings] = useState<string[]>([]);

  const [selectedResumeId, setSelectedResumeId] = useState('');
  const [selectedGapId, setSelectedGapId] = useState('');
  const [selectedRoadmapId, setSelectedRoadmapId] = useState('');
  const [filterByCompatibleChain, setFilterByCompatibleChain] = useState(true);

  const [isSyncingProgress, setIsSyncingProgress] = useState(false);
  const [isExportingReadiness, setIsExportingReadiness] = useState(false);
  const [isExportingCombinedPerformance, setIsExportingCombinedPerformance] =
    useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const loadSavedStudentData = useCallback(async () => {
    if (!uid) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);
    setPartialWarnings([]);
    setExportError(null);

    const warnings: string[] = [];

    try {
      const [
        resumeList,
        gapList,
        roadmapList,
        progressById,
        assessmentReportList,
        studyPlanList,
        mockInterviewList,
        aiStudyPlans,
        codingSubList,
        codingProgList,
        codingDraftList,
        codingExamList,
      ] = await Promise.all([
        resumeService.getResumeAnalysisHistory(uid),
        skillGapService.getSkillGapHistory(uid).catch((err) => {
          warnings.push(`Skill Gap reports: ${mapFirebaseError(err)}`);
          return [] as SkillGapAnalysisRecord[];
        }),
        learningRoadmapService.getSavedRoadmaps(uid).catch((err) => {
          warnings.push(`Learning Roadmaps: ${mapFirebaseError(err)}`);
          return [] as LearningRoadmapRecord[];
        }),
        learningRoadmapService.getAllRoadmapProgress(uid).catch((err) => {
          warnings.push(`Learning Progress: ${mapFirebaseError(err)}`);
          return {} as Record<string, LearningRoadmapProgressRecord>;
        }),
        assessmentService.getAssessmentReports(uid).catch((err) => {
          warnings.push(`Placement Assessments: ${mapFirebaseError(err)}`);
          return [] as AssessmentReportRecord[];
        }),
        assessmentService.getAssessmentStudyPlans(uid).catch(() => {
          return [] as AssessmentStudyPlanRecord[];
        }),
        mockInterviewService.getInterviewHistory(uid).catch(() => {
          return [] as MockInterviewSessionRecord[];
        }),
        careerAssistantService.listCareerStudyPlans(uid).catch(() => {
          return [] as CareerStudyPlanRecord[];
        }),
        codingService.listSubmissions(uid).catch(() => {
          return [] as CodingSubmissionRecord[];
        }),
        codingService.listProgress(uid).catch(() => {
          return [] as CodingProgressRecord[];
        }),
        codingService.listDrafts(uid).catch(() => {
          return [] as CodingDraftRecord[];
        }),
        codingService.listTimedAssessments(uid).catch(() => {
          return [] as CodingAssessmentSessionRecord[];
        }),
      ]);

      setResumes(resumeList);
      setSkillGaps(gapList);
      setRoadmaps(roadmapList);
      setProgressMap(progressById);
      setAssessmentReports(assessmentReportList);
      setAssessmentStudyPlans(studyPlanList);
      setMockInterviews(mockInterviewList);
      setCareerStudyPlans(aiStudyPlans);
      setCodingSubmissions(codingSubList);
      setCodingProgress(codingProgList);
      setCodingDrafts(codingDraftList);
      setCodingAssessments(codingExamList);
      setPartialWarnings(warnings);

      const initialChain = findLatestValidCareerChain({
        uid,
        resumes: resumeList,
        skillGaps: gapList,
        roadmaps: roadmapList,
      });

      setSelectedResumeId(initialChain.resume?.analysisId ?? '');
      setSelectedGapId(initialChain.skillGap?.analysisId ?? '');
      setSelectedRoadmapId(initialChain.roadmap?.roadmapId ?? '');
    } catch (error) {
      setLoadError(mapFirebaseError(error));
    } finally {
      setIsLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    void loadSavedStudentData();
  }, [loadSavedStudentData]);

  const availableGaps = useMemo(() => {
    if (!filterByCompatibleChain || !selectedResumeId) return skillGaps;
    return skillGaps.filter(
      (item) => item.sourceResumeAnalysisId === selectedResumeId,
    );
  }, [filterByCompatibleChain, selectedResumeId, skillGaps]);

  const availableRoadmaps = useMemo(() => {
    if (!filterByCompatibleChain || !selectedGapId) return roadmaps;
    return roadmaps.filter(
      (item) => item.sourceSkillGapAnalysisId === selectedGapId,
    );
  }, [filterByCompatibleChain, selectedGapId, roadmaps]);

  const selectedResume = useMemo(
    () => resumes.find((item) => item.analysisId === selectedResumeId) ?? null,
    [resumes, selectedResumeId],
  );

  const selectedGap = useMemo(
    () => skillGaps.find((item) => item.analysisId === selectedGapId) ?? null,
    [skillGaps, selectedGapId],
  );

  const selectedRoadmap = useMemo(
    () => roadmaps.find((item) => item.roadmapId === selectedRoadmapId) ?? null,
    [roadmaps, selectedRoadmapId],
  );

  const selectedProgress = useMemo(() => {
    if (!selectedRoadmap) return null;
    return progressMap[selectedRoadmap.roadmapId] ?? null;
  }, [selectedRoadmap, progressMap]);

  const chainValidation = useMemo(
    () =>
      validateCareerReportChain({
        uid,
        resume: selectedResume,
        skillGap: selectedGap,
        roadmap: selectedRoadmap,
        progress: selectedProgress,
      }),
    [uid, selectedResume, selectedGap, selectedRoadmap, selectedProgress],
  );

  const reconciledSelectedGap = useMemo(() => {
    if (!selectedGap) return null;
    const matchedResume =
      resumes.find((r) => r.analysisId === selectedGap.sourceResumeAnalysisId) ??
      selectedResume;
    if (matchedResume) {
      const reconciled = reconcileSkillGapDataset({
        analysis: matchedResume.results,
        evaluation: selectedGap.evaluation,
      });
      return {
        metrics: reconciled.inventory.metrics,
        matchingSkills: reconciled.inventory.matchingSkills,
        missingSkills: reconciled.inventory.missingSkills,
        evaluation: reconciled.evaluation ?? selectedGap.evaluation,
      };
    }
    return reconcileSkillGapForReport({
      metrics: selectedGap.coverageMetrics,
      matchingSkills: [],
      missingSkills: [],
      evaluation: selectedGap.evaluation,
    });
  }, [selectedGap, resumes, selectedResume]);

  const selectedProgressSummary = useMemo(
    () =>
      selectedRoadmap
        ? computeRoadmapProgress(selectedRoadmap.roadmap, selectedProgress)
        : null,
    [selectedRoadmap, selectedProgress],
  );

  const handleResumeChange = (nextResumeId: string) => {
    setSelectedResumeId(nextResumeId);
    setExportError(null);

    if (filterByCompatibleChain) {
      const matchedGap =
        skillGaps.find((g) => g.sourceResumeAnalysisId === nextResumeId) ?? null;
      setSelectedGapId(matchedGap?.analysisId ?? '');
      const matchedRoadmap = matchedGap
        ? roadmaps.find(
            (r) => r.sourceSkillGapAnalysisId === matchedGap.analysisId,
          ) ?? null
        : null;
      setSelectedRoadmapId(matchedRoadmap?.roadmapId ?? '');
    }
  };

  const handleGapChange = (nextGapId: string) => {
    setSelectedGapId(nextGapId);
    setExportError(null);

    if (filterByCompatibleChain) {
      const matchedRoadmap =
        roadmaps.find((r) => r.sourceSkillGapAnalysisId === nextGapId) ?? null;
      setSelectedRoadmapId(matchedRoadmap?.roadmapId ?? '');
    }
  };

  const fetchLatestProgressForRoadmap = useCallback(
    async (roadmapId: string): Promise<LearningRoadmapProgressRecord | null> => {
      if (!uid || !roadmapId) return null;
      const latest = await learningRoadmapService.getRoadmapProgress(uid, roadmapId);
      if (latest) {
        const check = validateProgressRecordLinkage({
          uid,
          roadmapId,
          progress: latest,
        });
        if (!check.valid) {
          throw new Error(check.errors.join(' '));
        }
        setProgressMap((prev) => ({
          ...prev,
          [roadmapId]: latest,
        }));
      } else {
        setProgressMap((prev) => {
          if (!(roadmapId in prev)) return prev;
          const next = { ...prev };
          delete next[roadmapId];
          return next;
        });
      }
      return latest;
    },
    [uid],
  );

  // Refresh the latest saved progress document whenever the selected roadmap changes
  // so UI summary metrics and PDF exports reflect the exact current Firestore state.
  useEffect(() => {
    if (!uid || !selectedRoadmapId) return;
    let cancelled = false;
    void fetchLatestProgressForRoadmap(selectedRoadmapId).catch(() => {
      if (!cancelled) {
        // Keep cached progress if background refresh fails transiently; explicit download
        // handlers surface errors clearly if live verification fails.
      }
    });
    return () => {
      cancelled = true;
    };
  }, [uid, selectedRoadmapId, fetchLatestProgressForRoadmap]);

  const handleToggleFilterMode = (onlyCompatible: boolean) => {
    setFilterByCompatibleChain(onlyCompatible);
    setExportError(null);

    if (onlyCompatible) {
      const chain = findLatestValidCareerChain({
        uid,
        resumes,
        skillGaps,
        roadmaps,
      });
      if (chain.resume) {
        setSelectedResumeId(chain.resume.analysisId);
        setSelectedGapId(chain.skillGap?.analysisId ?? '');
        setSelectedRoadmapId(chain.roadmap?.roadmapId ?? '');
      }
    }
  };

  const handleDownloadProgress = async () => {
    setExportError(null);
    if (!selectedRoadmap) return;

    setIsSyncingProgress(true);
    try {
      const latestProgress = await fetchLatestProgressForRoadmap(
        selectedRoadmap.roadmapId,
      );
      const fileName = downloadLearningProgressPdf({
        uid,
        roadmapId: selectedRoadmap.roadmapId,
        studentName,
        targetRole: selectedRoadmap.targetRole,
        sourceFileName: selectedRoadmap.sourceFileName,
        preferences: selectedRoadmap.preferences,
        roadmap: selectedRoadmap.roadmap,
        progressRecord: latestProgress,
        lastUpdatedLabel: latestProgress?.updatedAt
          ? latestProgress.updatedAt.toDate().toLocaleDateString('en-US', {
              year: 'numeric',
              month: 'short',
              day: 'numeric',
            })
          : 'Saved Progress',
      });
      setExportStatus(`Downloaded ${fileName}`);
    } catch (error) {
      setExportError(
        error instanceof Error
          ? error.message
          : mapFirebaseError(error),
      );
    } finally {
      setIsSyncingProgress(false);
    }
  };

  const handleDownloadCombined = async () => {
    setExportError(null);
    if (!selectedResume || !selectedGap || !selectedRoadmap) {
      setExportError(
        'Select a compatible Resume Analysis, Skill Gap Analysis, and Learning Roadmap first.',
      );
      return;
    }

    setIsSyncingProgress(true);
    try {
      const latestProgress = await fetchLatestProgressForRoadmap(
        selectedRoadmap.roadmapId,
      );
      const fileName = downloadCombinedCareerReportPdf({
        uid,
        studentName,
        resumeRecord: selectedResume,
        skillGapRecord: selectedGap,
        roadmapRecord: selectedRoadmap,
        progressRecord: latestProgress,
      });
      setExportStatus(`Downloaded ${fileName}`);
    } catch (error) {
      setExportError(
        error instanceof Error
          ? error.message
          : 'Unable to generate Combined Career Development Report.',
      );
    } finally {
      setIsSyncingProgress(false);
    }
  };

  return (
    <DashboardLayout
      pageTitle="Reports"
      breadcrumb="Student Workspace / Reports"
    >
      <div className="space-y-6">
        {/* Header Card */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-medium text-indigo-700">
                Module 02 &middot; Client-Side PDF Export Center
              </p>
              <h2 className="font-display text-xl font-bold text-slate-900">
                Career Development PDF Reports
              </h2>
              <p className="text-sm text-slate-600 max-w-2xl">
                Generate downloadable PDF documents strictly from your saved Cloud Firestore records without making additional AI requests.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isLoading}
                onClick={() => void loadSavedStudentData()}
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Refresh Saved Data</span>
              </Button>

              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={isLoading || isSyncingProgress || !chainValidation.valid}
                onClick={() => void handleDownloadCombined()}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isSyncingProgress
                    ? 'Preparing Combined Report...'
                    : 'Download Combined Career Development Report'}
                </span>
              </Button>
            </div>
          </div>

          {exportStatus && (
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <span className="truncate">{exportStatus}</span>
            </div>
          )}

          {exportError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900"
            >
              <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{exportError}</span>
            </div>
          )}
        </section>

        {/* Loading State */}
        {isLoading && (
          <div className="space-y-4" aria-label="Loading saved career records">
            <div className="h-48 rounded-xl border border-slate-200 bg-white animate-pulse" />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className="h-24 rounded-xl border border-slate-200 bg-white animate-pulse"
                />
              ))}
            </div>
          </div>
        )}

        {/* Load Error */}
        {!isLoading && loadError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3 text-sm text-red-900">
              <AlertCircle className="h-5 w-5 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold">Unable to Load Saved Reports</p>
                <p className="mt-1 text-xs leading-relaxed text-red-800">{loadError}</p>
              </div>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void loadSavedStudentData()}
            >
              Retry
            </Button>
          </div>
        )}

        {!isLoading && !loadError && partialWarnings.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 space-y-1">
            <p className="font-semibold flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
              <span>Some saved collections could not be loaded</span>
            </p>
            <ul className="list-disc pl-5 space-y-0.5">
              {partialWarnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Empty State */}
        {!isLoading &&
          !loadError &&
          resumes.length === 0 &&
          assessmentReports.length === 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-8 sm:p-10 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-100">
              <FileText className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h3 className="font-display text-lg font-semibold text-slate-900">
                No Saved Evaluations Available Yet
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Start in the AI Resume Analyzer to evaluate a PDF resume. Once your Resume, Skill Gap, and Learning Roadmap records are saved, you can export individual or combined career reports here.
              </p>
            </div>
            <div className="pt-2">
              <Link
                to={ROUTES.STUDENT_RESUME_ANALYZER}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-800 transition-colors"
              >
                <span>Open AI Resume Analyzer</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </section>
          )}

        {/* Active Report Builder */}
        {!isLoading && !loadError && resumes.length > 0 && (
          <>
            {/* Source Chain Selection */}
            <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-900">
                    Evaluation Chain Selection
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    Select a matching Resume Analysis, Skill Gap Evaluation, and Learning Roadmap to bundle into a Combined Career Development Report.
                  </p>
                </div>

                <div
                  className="inline-flex flex-wrap sm:flex-nowrap items-center gap-1 rounded-lg bg-slate-100 p-1 max-w-full"
                  role="group"
                  aria-label="Chain compatibility filter"
                >
                  <button
                    type="button"
                    onClick={() => handleToggleFilterMode(true)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors sm:whitespace-nowrap cursor-pointer ${
                      filterByCompatibleChain
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Compatible Chain Only
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleFilterMode(false)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors sm:whitespace-nowrap cursor-pointer ${
                      !filterByCompatibleChain
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Show All Records
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                {/* Resume Select */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="report-resume-select"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    1. AI Resume Analysis
                  </label>
                  <select
                    id="report-resume-select"
                    value={selectedResumeId}
                    onChange={(e) => handleResumeChange(e.target.value)}
                    className="w-full min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  >
                    <option value="">Select resume analysis...</option>
                    {resumes.map((r) => (
                      <option key={r.analysisId} value={r.analysisId}>
                        {r.targetRole} — {r.fileName} ({r.results.overallScore}/100,{' '}
                        {formatRecordDate(r)})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Skill Gap Select */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="report-gap-select"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    2. Skill Gap Analysis
                  </label>
                  <select
                    id="report-gap-select"
                    value={selectedGapId}
                    onChange={(e) => handleGapChange(e.target.value)}
                    className="w-full min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  >
                    <option value="">
                      {availableGaps.length === 0
                        ? 'No matching skill gap report'
                        : 'Select skill gap evaluation...'}
                    </option>
                    {availableGaps.map((g) => {
                      const matched = resumes.find(
                        (r) => r.analysisId === g.sourceResumeAnalysisId,
                      );
                      const reconciledOpt = matched
                        ? reconcileSkillGapDataset({
                            analysis: matched.results,
                            evaluation: g.evaluation,
                          }).inventory.metrics
                        : reconcileSkillGapForReport({
                            metrics: g.coverageMetrics,
                            matchingSkills: [],
                            missingSkills: [],
                            evaluation: g.evaluation,
                          }).metrics;
                      return (
                        <option key={g.analysisId} value={g.analysisId}>
                          {g.targetRole} — {reconciledOpt.coveragePercentage}% coverage (
                          {formatRecordDate(g)})
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* Roadmap Select */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="report-roadmap-select"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    3. Personalized Learning Roadmap
                  </label>
                  <select
                    id="report-roadmap-select"
                    value={selectedRoadmapId}
                    onChange={(e) => {
                      setSelectedRoadmapId(e.target.value);
                      setExportError(null);
                    }}
                    className="w-full min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  >
                    <option value="">
                      {availableRoadmaps.length === 0
                        ? 'No matching learning roadmap'
                        : 'Select learning roadmap...'}
                    </option>
                    {availableRoadmaps.map((rm) => {
                      const prog = computeRoadmapProgress(
                        rm.roadmap,
                        progressMap[rm.roadmapId] ?? null,
                      );
                      return (
                        <option key={rm.roadmapId} value={rm.roadmapId}>
                          {rm.targetRole} — {rm.preferences.durationDays} Days (
                          {prog.overallProgressPercentage}% complete)
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              {/* Validation Feedback */}
              {chainValidation.valid ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 text-xs sm:text-sm text-emerald-950">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <p>
                      Verified source chain for{' '}
                      <strong className="font-semibold">
                        {selectedRoadmap?.targetRole}
                      </strong>
                      : ownership and document linkage match across Resume Analysis, Skill Gap Evaluation, Learning Roadmap, and Progress.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs sm:text-sm text-amber-950 space-y-2">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      className="h-4 w-4 text-amber-700 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="space-y-1">
                      <p className="font-semibold">
                        Combined Career Development Report requires a complete, compatible evaluation chain
                      </p>
                      <ul className="list-disc pl-4 space-y-0.5 text-xs">
                        {chainValidation.errors.map((err) => (
                          <li key={err}>{err}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 pt-1 pl-6 text-xs font-medium text-indigo-700">
                    {!selectedGap && (
                      <Link
                        to={ROUTES.STUDENT_SKILL_GAP}
                        className="inline-flex items-center gap-1 hover:underline"
                      >
                        <span>Run Skill Gap Analysis</span>
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    )}
                    {!selectedRoadmap && (
                      <Link
                        to={ROUTES.STUDENT_LEARNING_ROADMAP}
                        className="inline-flex items-center gap-1 hover:underline"
                      >
                        <span>Generate Learning Roadmap</span>
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* Chain Summary Metrics */}
            <section
              className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
              aria-label="Selected report metrics"
            >
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-medium text-slate-500">Resume Score</p>
                <p className="mt-2 font-display text-3xl font-bold tabular-nums text-indigo-700">
                  {selectedResume ? `${selectedResume.results.overallScore}/100` : '--'}
                </p>
                <p className="mt-1.5 text-xs text-slate-600 truncate">
                  {selectedResume ? selectedResume.fileName : 'No resume selected'}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-medium text-slate-500">Skill Coverage</p>
                <p className="mt-2 font-display text-3xl font-bold tabular-nums text-emerald-700">
                  {reconciledSelectedGap
                    ? `${reconciledSelectedGap.metrics.coveragePercentage}%`
                    : '--'}
                </p>
                <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
                  {reconciledSelectedGap
                    ? `${reconciledSelectedGap.metrics.matchingCount} matched · ${reconciledSelectedGap.metrics.missingCount} gaps`
                    : 'No skill gap report selected'}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-medium text-slate-500">Learning Roadmap</p>
                <p className="mt-2 font-display text-3xl font-bold tabular-nums text-slate-900">
                  {selectedRoadmap
                    ? `${selectedRoadmap.preferences.durationDays} Days`
                    : '--'}
                </p>
                <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
                  {selectedRoadmap
                    ? `${selectedRoadmap.preferences.dailyHours} hr/day · ${selectedRoadmap.roadmap.totalEstimatedHours}h total`
                    : 'No roadmap selected'}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-medium text-slate-500">Study Progress</p>
                <p className="mt-2 font-display text-3xl font-bold tabular-nums text-indigo-700">
                  {selectedProgressSummary
                    ? `${selectedProgressSummary.overallProgressPercentage}%`
                    : '--'}
                </p>
                <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
                  {selectedProgressSummary
                    ? `${selectedProgressSummary.completedTasksCount}/${selectedProgressSummary.totalTasksCount} days · Day ${selectedProgressSummary.currentLearningDay}`
                    : 'Progress available once roadmap exists'}
                </p>
              </div>
            </section>

            {/* Individual & Combined Export Catalog */}
            <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  Available PDF Exports
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Download any individual module report for the selected records or compile the full portfolio packet.
                </p>
              </div>

              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                {/* 1. Resume Analysis Report */}
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white">
                  <div className="min-w-0">
                    <p className="font-display text-sm font-semibold text-slate-900">
                      01. Resume Analysis PDF Report
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Rubric scores, technical and soft skills, matching vs. missing gaps, strengths, weaknesses, and prioritized recommendations.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={!selectedResume}
                    onClick={() => {
                      if (!selectedResume) return;
                      const fileName = downloadResumeAnalysisPdf({
                        studentName,
                        fileName: selectedResume.fileName,
                        targetRole: selectedResume.targetRole,
                        analysisDateLabel: formatRecordDate(selectedResume),
                        analysis: selectedResume.results,
                      });
                      setExportStatus(`Downloaded ${fileName}`);
                    }}
                    className="shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download Resume PDF</span>
                  </Button>
                </div>

                {/* 2. Skill Gap Report */}
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white">
                  <div className="min-w-0">
                    <p className="font-display text-sm font-semibold text-slate-900">
                      02. Skill Gap Analysis PDF Report
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Skill coverage chart, priority matrix, learning topics, practical assignments, duration estimates, and readiness recommendations.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={!selectedGap || !reconciledSelectedGap}
                    onClick={() => {
                      if (!selectedGap || !reconciledSelectedGap) return;
                      const fileName = downloadSkillGapPdf({
                        studentName,
                        targetRole: selectedGap.targetRole,
                        sourceFileName: selectedGap.sourceFileName,
                        analysisDateLabel: formatRecordDate(selectedGap),
                        metrics: reconciledSelectedGap.metrics,
                        matchingSkills: reconciledSelectedGap.matchingSkills,
                        missingSkills: reconciledSelectedGap.missingSkills,
                        evaluation: reconciledSelectedGap.evaluation,
                      });
                      setExportStatus(`Downloaded ${fileName}`);
                    }}
                    className="shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download Skill Gap PDF</span>
                  </Button>
                </div>

                {/* 3. Learning Roadmap PDF */}
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white">
                  <div className="min-w-0">
                    <p className="font-display text-sm font-semibold text-slate-900">
                      03. Personalized Learning Roadmap PDF
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Complete {selectedRoadmap?.preferences.durationDays ?? '15/30/60/90'}-day daily learning schedule, weekly milestones, verified resources, and final capstone project.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={!selectedRoadmap}
                    onClick={() => {
                      if (!selectedRoadmap) return;
                      const fileName = downloadLearningRoadmapPdf({
                        studentName,
                        targetRole: selectedRoadmap.targetRole,
                        sourceFileName: selectedRoadmap.sourceFileName,
                        createdAtLabel: formatRecordDate(selectedRoadmap),
                        preferences: selectedRoadmap.preferences,
                        roadmap: selectedRoadmap.roadmap,
                      });
                      setExportStatus(`Downloaded ${fileName}`);
                    }}
                    className="shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download Roadmap PDF</span>
                  </Button>
                </div>

                {/* 4. Learning Progress Report */}
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white">
                  <div className="min-w-0">
                    <p className="font-display text-sm font-semibold text-slate-900">
                      04. Learning Progress PDF Report
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Self-reported completion percentage, milestone &amp; capstone status, completed vs. pending tasks, and next recommended activity.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={!selectedRoadmap || isSyncingProgress}
                    onClick={() => void handleDownloadProgress()}
                    className="shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {isSyncingProgress ? 'Syncing Progress...' : 'Download Progress PDF'}
                    </span>
                  </Button>
                </div>

                {/* 5. Combined Career Development Report */}
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-indigo-50/40">
                  <div className="min-w-0">
                    <p className="font-display text-sm font-semibold text-indigo-950">
                      05. Combined Career Development Report
                    </p>
                    <p className="mt-0.5 text-xs text-slate-700">
                      Executive portfolio PDF with cover page, executive summary, resume assessment, skill gap evaluation, full roadmap, and current learning progress.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={!chainValidation.valid || isSyncingProgress}
                    onClick={() => void handleDownloadCombined()}
                    className="shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {isSyncingProgress ? 'Preparing Report...' : 'Download Combined Report'}
                    </span>
                  </Button>
                </div>
              </div>
            </section>
          </>
        )}

        {/* 06. Placement Assessment PDF Reports */}
        {!isLoading && !loadError && (
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-indigo-700">
                  Module 04 &middot; Placement Readiness Evidence
                </p>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  06. Placement Assessment PDF Reports
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Export deterministic test scorecards, topic accuracy breakdowns, pacing insights, and linked improvement plans directly from saved assessments.
                </p>
              </div>
              <Link
                to={ROUTES.STUDENT_ASSESSMENTS}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-medium text-indigo-800 hover:bg-indigo-100 transition-colors shrink-0"
              >
                <span>Open Placement Assessments</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            {assessmentReports.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs sm:text-sm text-slate-600">
                  No completed placement assessments yet. Complete a practice or examination session in the Placement Assessment workspace to export detailed PDF scorecards here.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                {assessmentReports.map((report) => {
                  const linkedPlan =
                    assessmentStudyPlans.find(
                      (p) => p.sourceReportId === report.reportId,
                    ) ?? null;

                  return (
                    <div
                      key={report.reportId}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-display text-sm font-semibold text-slate-900 truncate">
                            {report.title}
                          </p>
                          <span className="inline-flex items-center rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                            {report.config.mode}
                          </span>
                          {report.timedOut && (
                            <span className="inline-flex items-center rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                              Auto-submitted on timer
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-slate-600">
                          Role: {report.config.targetRole} &middot; Score:{' '}
                          <span className="font-mono font-semibold text-indigo-700">
                            {report.metrics.scorePercentage}%
                          </span>{' '}
                          &middot; Accuracy:{' '}
                          <span className="font-mono font-semibold text-slate-900">
                            {report.metrics.accuracyPercentage}%
                          </span>{' '}
                          ({report.metrics.correctCount}/{report.metrics.attemptedCount}) &middot;{' '}
                          {formatRecordDate(report)}
                          {linkedPlan ? ` · Includes ${linkedPlan.durationDays}-Day Prep Plan` : ''}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          const fileName = downloadAssessmentReportPdf({
                            studentName,
                            report,
                            studyPlan: linkedPlan,
                          });
                          setExportStatus(`Downloaded ${fileName}`);
                        }}
                        className="shrink-0"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Download Assessment PDF</span>
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* 07. Placement Readiness & Career Intelligence PDF */}
        {!isLoading && !loadError && (
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-indigo-700">
                  Module 04 &middot; Stage 4.5 &middot; Unified Readiness Executive Summary
                </p>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  07. Placement Readiness &amp; Career Intelligence PDF
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Compile all seven career signals—Resume, Skill Coverage, Roadmap Progress, Technical Tests, Aptitude Tests, Mock Interviews, and Job Pipeline—plus your latest saved AI Career Brief into a unified executive PDF.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <Link
                  to={ROUTES.STUDENT_PLACEMENT_READINESS}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-medium text-indigo-800 hover:bg-indigo-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Open Placement Readiness</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={!uid || isExportingReadiness}
                  onClick={async () => {
                    if (!uid) return;
                    setIsExportingReadiness(true);
                    setExportError(null);
                    try {
                      const res = await placementReadinessService.loadAllCareerReadinessData(uid);
                      const readinessReport = computeCareerReadinessReport(res.bundle);
                      const fileName = downloadPlacementReadinessPdf({
                        studentName,
                        studentEmail: userProfile?.email || firebaseUser?.email || undefined,
                        institution: userProfile?.institution || undefined,
                        report: readinessReport,
                        aiInsights: res.snapshots[0]?.aiInsights ?? null,
                      });
                      setExportStatus(`Downloaded ${fileName}`);
                    } catch (err) {
                      setExportError(mapFirebaseError(err));
                    } finally {
                      setIsExportingReadiness(false);
                    }
                  }}
                  className="whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {isExportingReadiness ? 'Compiling Readiness...' : 'Download Readiness PDF'}
                  </span>
                </Button>
              </div>
            </div>
          </section>
        )}

        {/* 08. Interview Readiness Report PDF */}
        {!isLoading && !loadError && (
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-indigo-700">
                  Module 04 &middot; Mock Interview Competency Diagnostic
                </p>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  08. Interview Readiness Report PDF
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Export your verified AI Mock Interview averages, competency strengths, areas needing practice, and recent session feedback ({mockInterviews.length} completed session(s)).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <Link
                  to={ROUTES.STUDENT_MOCK_INTERVIEW}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-medium text-indigo-800 hover:bg-indigo-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Open Mock Interviews</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={mockInterviews.length === 0}
                  onClick={() => {
                    const targetRole =
                      selectedResume?.targetRole ||
                      mockInterviews[0]?.effectiveRole ||
                      'Target Career Role';
                    const fileName = downloadInterviewReadinessPdf({
                      studentName,
                      studentEmail: userProfile?.email || firebaseUser?.email || undefined,
                      institution: userProfile?.institution || undefined,
                      targetRole,
                      sessions: mockInterviews,
                    });
                    setExportStatus(`Downloaded ${fileName}`);
                  }}
                  className="whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Download Interview Readiness PDF</span>
                </Button>
              </div>
            </div>
          </section>
        )}

        {/* 09. Personalized Preparation Study Plan PDFs */}
        {!isLoading && !loadError && (
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-indigo-700">
                  Module 04 &middot; AI Career Study Planner
                </p>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  09. Personalized Preparation Study Plan PDFs
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Download any saved Daily, 7-day, 15-day, 30-day, 60-day, 90-day, or custom AI Career Study Plan with weekly milestones and completion status.
                </p>
              </div>
              <Link
                to={ROUTES.STUDENT_CAREER_ASSISTANT}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-medium text-indigo-800 hover:bg-indigo-100 transition-colors shrink-0"
              >
                <span>Open AI Career Assistant</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            {careerStudyPlans.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs sm:text-sm text-slate-600">
                No AI Career Study Plans saved yet. Open the Study Planner tab inside AI Career Assistant to generate and export personalized preparation schedules.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                {careerStudyPlans.map((plan) => (
                  <div
                    key={plan.planId}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white"
                  >
                    <div className="min-w-0">
                      <p className="font-display text-sm font-semibold text-slate-900 truncate">
                        {plan.title}
                      </p>
                      <p className="mt-1 text-xs text-slate-600 tabular-nums">
                        Role: {plan.targetRole} &middot; {plan.durationDays} Days ({plan.dailyAvailableHours}h/day) &middot; {plan.language} &middot; {plan.completedTaskIds.length} tasks checked
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        const fileName = downloadCareerStudyPlanPdf({
                          studentName,
                          studentEmail: userProfile?.email || firebaseUser?.email || undefined,
                          institution: userProfile?.institution || undefined,
                          studyPlan: plan,
                        });
                        setExportStatus(`Downloaded ${fileName}`);
                      }}
                      className="shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Download Study Plan PDF</span>
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* 10. Combined Student Performance Report PDF */}
        {!isLoading && !loadError && (
          <section className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-indigo-700">
                  Module 04 &middot; Comprehensive Portfolio Packet
                </p>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  10. Combined Student Performance Report PDF
                </h3>
                <p className="mt-1 text-sm text-slate-700">
                  Generate a unified student dossier combining Overview KPIs, Resume Score, Skill Coverage, Roadmap &amp; Study Plan Progress, Assessments, Mock Interviews, Pipeline status, and Advisory Disclosures.
                </p>
              </div>
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={!uid || isExportingCombinedPerformance}
                onClick={async () => {
                  if (!uid) return;
                  setIsExportingCombinedPerformance(true);
                  setExportError(null);
                  try {
                    const res = await placementReadinessService.loadAllCareerReadinessData(uid);
                    const overview = computeStudentOverviewSummary({
                      userProfile,
                      bundle: res.bundle,
                      snapshots: res.snapshots,
                      careerStudyPlans,
                    });
                    const fileName = downloadCombinedStudentPerformancePdf({
                      studentName,
                      studentEmail: userProfile?.email || firebaseUser?.email || undefined,
                      institution: userProfile?.institution || undefined,
                      overview,
                      aiInsights: res.snapshots[0]?.aiInsights ?? null,
                      latestStudyPlan: careerStudyPlans[0] ?? null,
                    });
                    setExportStatus(`Downloaded ${fileName}`);
                  } catch (err) {
                    setExportError(mapFirebaseError(err));
                  } finally {
                    setIsExportingCombinedPerformance(false);
                  }
                }}
                className="whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {isExportingCombinedPerformance
                    ? 'Compiling Dossier...'
                    : 'Download Combined Student Performance PDF'}
                </span>
              </Button>
            </div>
          </section>
        )}

        {/* 11. Coding Interview & Practice Report PDF */}
        {!isLoading && !loadError && (
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-indigo-700">
                  Module 04 &middot; Stage 4.5 Coding Sandbox Telemetry
                </p>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  11. Coding Interview &amp; Practice Report PDF
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Export your verified coding sandbox performance ({codingSubmissions.length} submission(s), {codingProgress.filter((p) => p.status === 'solved').length} solved), topic &amp; difficulty mastery, error patterns, and timed coding exam history.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <Link
                  to={ROUTES.STUDENT_CODING_PRACTICE}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-medium text-indigo-800 hover:bg-indigo-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Open Coding Practice</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const metrics = computeCodingDashboardMetrics({
                      problems: CURATED_CODING_PROBLEMS_PUBLIC,
                      submissions: codingSubmissions,
                      progressRecords: codingProgress,
                      drafts: codingDrafts,
                      assessments: codingAssessments,
                    });
                    const fileName = downloadCodingPerformancePdf({
                      studentName,
                      studentEmail: userProfile?.email || firebaseUser?.email || undefined,
                      institution: userProfile?.institution || undefined,
                      targetRole: selectedResume?.targetRole || 'Software Engineer',
                      metrics,
                      submissions: codingSubmissions,
                    });
                    setExportStatus(`Downloaded ${fileName}`);
                  }}
                  className="whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Download Coding Report PDF</span>
                </Button>
              </div>
            </div>
          </section>
        )}
      </div>
    </DashboardLayout>
  );
}
