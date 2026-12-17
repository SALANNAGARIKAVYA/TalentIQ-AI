import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  ClipboardCheck,
  Clock,
  Download,
  FileText,
  Info,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { SkillComparisonTable } from '../../components/skillGap/SkillComparisonTable';
import { SkillCoverageChart } from '../../components/skillGap/SkillCoverageChart';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { assessmentService } from '../../services/assessmentService';
import { resumeService } from '../../services/resumeService';
import {
  SkillGapServiceError,
  formatFirestoreActionError,
  isFirestorePermissionError,
  skillGapService,
} from '../../services/skillGapService';
import {
  AssessmentReportRecord,
  ResumeAnalysisRecord,
  SkillGapAnalysisRecord,
  SkillGapEvaluationResult,
} from '../../types';
import { computeAssessmentDashboardStats } from '../../utils/assessmentAnalytics';
import { ROUTES } from '../../utils/routes';
import {
  computeSkillInventory,
  reconcileSkillGapDataset,
  reconcileSkillGapForReport,
} from '../../utils/skillCoverage';
import { downloadSkillGapPdf } from '../../services/pdfReportService';

interface CategorizedAlert {
  title: string;
  message: string;
}

function formatRecordDate(record: { createdAt?: { toDate: () => Date } | null }): string {
  if (!record.createdAt) return 'Saved Report';
  return record.createdAt.toDate().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function categorizeAiEvaluationError(error: unknown): CategorizedAlert {
  if (error instanceof SkillGapServiceError) {
    if (error.source === 'firestore' || error.isPermissionDenied) {
      return {
        title: 'Cloud Firestore Permission Error',
        message: error.message,
      };
    }
    if (error.source === 'auth') {
      return {
        title: 'Authentication Verification Required',
        message: error.message,
      };
    }
    if (error.source === 'network') {
      return {
        title: 'Server Connection Error',
        message: error.message,
      };
    }
    return {
      title: 'Gemini AI Evaluation Error',
      message: error.message,
    };
  }

  if (isFirestorePermissionError(error)) {
    const formatted = formatFirestoreActionError(error);
    return {
      title: 'Cloud Firestore Permission Error',
      message: formatted.message,
    };
  }

  return {
    title: 'Gemini AI Evaluation Error',
    message:
      error instanceof Error
        ? error.message
        : 'Unable to evaluate skill gaps right now. Please try again.',
  };
}

export function SkillGapPage() {
  useDocumentTitle('Skill Gap Analysis — TalentIQ AI');
  const location = useLocation();
  const locationState = location.state as {
    preselectedResumeAnalysisId?: string;
    targetJobTitle?: string;
  } | null;
  const preselectedResumeAnalysisId =
    locationState?.preselectedResumeAnalysisId ?? '';
  const { userProfile, firebaseUser } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';
  const studentName =
    userProfile?.fullName || firebaseUser?.displayName || 'Authenticated Student';

  const [resumeReports, setResumeReports] = useState<ResumeAnalysisRecord[]>([]);
  const [selectedReportId, setSelectedReportId] = useState<string>('');
  const [isLoadingReports, setIsLoadingReports] = useState(true);
  const [reportsError, setReportsError] = useState<CategorizedAlert | null>(null);

  const [savedSkillGapHistory, setSavedSkillGapHistory] = useState<SkillGapAnalysisRecord[]>([]);
  const [assessmentReports, setAssessmentReports] = useState<AssessmentReportRecord[]>([]);
  const [activeSavedGapId, setActiveSavedGapId] = useState<string>('');
  const [activeEvaluation, setActiveEvaluation] = useState<SkillGapEvaluationResult | null>(null);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [evaluationError, setEvaluationError] = useState<CategorizedAlert | null>(null);
  const [saveWarning, setSaveWarning] = useState<CategorizedAlert | null>(null);
  const [historyWarning, setHistoryWarning] = useState<CategorizedAlert | null>(null);

  const mountedRef = useRef(true);
  const loadSequenceRef = useRef(0);
  const activeEvalRequestIdRef = useRef(0);
  const selectedReportIdRef = useRef('');
  const savedHistoryRef = useRef<SkillGapAnalysisRecord[]>([]);
  const inFlightEvaluationsRef = useRef<
    Map<string, Promise<{ evaluation: SkillGapEvaluationResult; saved: SkillGapAnalysisRecord | null; saveError?: unknown }>>
  >(new Map());

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    selectedReportIdRef.current = selectedReportId;
  }, [selectedReportId]);

  useEffect(() => {
    savedHistoryRef.current = savedSkillGapHistory;
  }, [savedSkillGapHistory]);

  const selectedReport = useMemo(
    () =>
      resumeReports.find((item) => item.analysisId === selectedReportId) ??
      resumeReports[0] ??
      null,
    [resumeReports, selectedReportId],
  );

  const reconciledDataset = useMemo(
    () =>
      selectedReport
        ? reconcileSkillGapDataset({
            analysis: selectedReport.results,
            evaluation: activeEvaluation,
          })
        : null,
    [selectedReport, activeEvaluation],
  );
  const inventory = reconciledDataset?.inventory ?? null;
  const reconciledEvaluation = reconciledDataset?.evaluation ?? activeEvaluation;
  const assessmentStats = useMemo(
    () => computeAssessmentDashboardStats([], assessmentReports),
    [assessmentReports],
  );

  const runAiEvaluation = useCallback(
    async (
      report: ResumeAnalysisRecord,
      options?: { forceRefresh?: boolean; knownHistory?: SkillGapAnalysisRecord[] },
    ) => {
      if (!uid) {
        if (mountedRef.current) {
          setIsEvaluating(false);
        }
        return;
      }

      const historyPool = options?.knownHistory ?? savedHistoryRef.current;
      if (!options?.forceRefresh) {
        const existingSaved = historyPool.find(
          (entry) => entry.sourceResumeAnalysisId === report.analysisId,
        );
        if (existingSaved) {
          if (mountedRef.current) {
            setEvaluationError(null);
            setSaveWarning(null);
            setActiveSavedGapId(existingSaved.analysisId);
            setActiveEvaluation(existingSaved.evaluation);
            setIsEvaluating(false);
          }
          return;
        }
      }

      const requestId = ++activeEvalRequestIdRef.current;
      const requestKey = `${uid}:${report.analysisId}:${options?.forceRefresh ? 'refresh' : 'init'}`;

      if (mountedRef.current) {
        setIsEvaluating(true);
        setEvaluationError(null);
        setSaveWarning(null);
      }

      let sharedPromise = inFlightEvaluationsRef.current.get(requestKey);
      if (!sharedPromise) {
        sharedPromise = (async () => {
          const evaluation = await skillGapService.evaluateSkillGapsWithAI(report);
          const computed = reconcileSkillGapDataset({
            analysis: report.results,
            evaluation,
          });
          const normalizedEval = computed.evaluation ?? evaluation;
          try {
            const saved = await skillGapService.saveSkillGapAnalysis(uid, {
              sourceResumeAnalysisId: report.analysisId,
              sourceFileName: report.fileName,
              targetRole: report.targetRole,
              coverageMetrics: computed.inventory.metrics,
              evaluation: normalizedEval,
            });
            return { evaluation: normalizedEval, saved };
          } catch (saveError) {
            return { evaluation: normalizedEval, saved: null, saveError };
          }
        })().finally(() => {
          inFlightEvaluationsRef.current.delete(requestKey);
        });

        inFlightEvaluationsRef.current.set(requestKey, sharedPromise);
      }

      try {
        const outcome = await sharedPromise;
        if (!mountedRef.current) return;

        if (outcome.saved) {
          setSavedSkillGapHistory((prev) => {
            const next = [
              outcome.saved!,
              ...prev.filter((item) => item.analysisId !== outcome.saved!.analysisId),
            ];
            savedHistoryRef.current = next;
            return next;
          });
        } else if (outcome.saveError) {
          const formattedSaveErr = formatFirestoreActionError(outcome.saveError);
          setSaveWarning({
            title: formattedSaveErr.isPermissionDenied
              ? 'Cloud Firestore Save Permission Denied'
              : 'Cloud Firestore Save Warning',
            message: `Gemini skill gap evaluation succeeded, but persisting the report to Cloud Firestore failed: ${formattedSaveErr.message}`,
          });
        }

        const isStillSelected =
          !selectedReportIdRef.current || selectedReportIdRef.current === report.analysisId;
        if (isStillSelected && activeEvalRequestIdRef.current === requestId) {
          if (outcome.saved) {
            setActiveSavedGapId(outcome.saved.analysisId);
          }
          setActiveEvaluation(outcome.evaluation);
        }
      } catch (error) {
        if (!mountedRef.current) return;
        if (activeEvalRequestIdRef.current === requestId) {
          setEvaluationError(categorizeAiEvaluationError(error));
        }
      } finally {
        if (mountedRef.current && activeEvalRequestIdRef.current === requestId) {
          setIsEvaluating(false);
        }
      }
    },
    [uid],
  );

  const loadWorkspaceData = useCallback(async () => {
    const loadSeq = ++loadSequenceRef.current;

    if (!uid) {
      if (mountedRef.current) {
        setIsLoadingReports(false);
        setIsEvaluating(false);
      }
      return;
    }

    if (mountedRef.current) {
      setIsLoadingReports(true);
      setReportsError(null);
      setHistoryWarning(null);
      setEvaluationError(null);
      setSaveWarning(null);
    }

    try {
      const [reports, gapHistory, assessmentList] = await Promise.all([
        resumeService.getResumeAnalysisHistory(uid),
        skillGapService.getSkillGapHistory(uid).catch((err) => {
          if (mountedRef.current && loadSequenceRef.current === loadSeq) {
            const formatted = formatFirestoreActionError(err);
            setHistoryWarning({
              title: formatted.isPermissionDenied
                ? 'Cloud Firestore Permission Error (Skill Gap History)'
                : 'Unable to Load Saved Skill Gap History',
              message: formatted.message,
            });
          }
          return [] as SkillGapAnalysisRecord[];
        }),
        assessmentService
          .getAssessmentReports(uid)
          .catch(() => [] as AssessmentReportRecord[]),
      ]);

      if (!mountedRef.current || loadSequenceRef.current !== loadSeq) {
        return;
      }

      setResumeReports(reports);
      setSavedSkillGapHistory(gapHistory);
      savedHistoryRef.current = gapHistory;
      setAssessmentReports(assessmentList);

      if (reports.length > 0) {
        const preferredReport =
          (preselectedResumeAnalysisId
            ? reports.find((item) => item.analysisId === preselectedResumeAnalysisId)
            : undefined) ??
          (selectedReportIdRef.current
            ? reports.find((item) => item.analysisId === selectedReportIdRef.current)
            : undefined);
        const initialReport = preferredReport ?? reports[0];
        selectedReportIdRef.current = initialReport.analysisId;
        setSelectedReportId(initialReport.analysisId);

        const existingEval = gapHistory.find(
          (entry) => entry.sourceResumeAnalysisId === initialReport.analysisId,
        );
        if (existingEval) {
          setActiveSavedGapId(existingEval.analysisId);
          setActiveEvaluation(existingEval.evaluation);
          setIsEvaluating(false);
        } else {
          setActiveSavedGapId('');
          setActiveEvaluation(null);
          void runAiEvaluation(initialReport, { knownHistory: gapHistory });
        }
      } else {
        setActiveSavedGapId('');
        setActiveEvaluation(null);
        setIsEvaluating(false);
      }
    } catch (error) {
      if (!mountedRef.current || loadSequenceRef.current !== loadSeq) {
        return;
      }
      const formatted = formatFirestoreActionError(error);
      setReportsError({
        title: formatted.isPermissionDenied
          ? 'Cloud Firestore Permission Error'
          : 'Unable to Load Saved Resume Reports',
        message: formatted.message,
      });
      setIsEvaluating(false);
    } finally {
      if (mountedRef.current && loadSequenceRef.current === loadSeq) {
        setIsLoadingReports(false);
      }
    }
  }, [uid, runAiEvaluation, preselectedResumeAnalysisId]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  const handleSelectReport = (reportId: string) => {
    selectedReportIdRef.current = reportId;
    setSelectedReportId(reportId);
    setEvaluationError(null);
    setSaveWarning(null);

    const report = resumeReports.find((item) => item.analysisId === reportId);
    if (!report) return;

    const existingEval = savedHistoryRef.current.find(
      (entry) => entry.sourceResumeAnalysisId === report.analysisId,
    );
    if (existingEval) {
      activeEvalRequestIdRef.current += 1;
      setIsEvaluating(false);
      setActiveSavedGapId(existingEval.analysisId);
      setActiveEvaluation(existingEval.evaluation);
    } else {
      setActiveSavedGapId('');
      setActiveEvaluation(null);
      void runAiEvaluation(report, { knownHistory: savedHistoryRef.current });
    }
  };

  const handleSelectSavedGapRecord = (record: SkillGapAnalysisRecord) => {
    setEvaluationError(null);
    setSaveWarning(null);
    activeEvalRequestIdRef.current += 1;
    setIsEvaluating(false);
    setActiveSavedGapId(record.analysisId);
    if (
      record.sourceResumeAnalysisId &&
      resumeReports.some((r) => r.analysisId === record.sourceResumeAnalysisId)
    ) {
      selectedReportIdRef.current = record.sourceResumeAnalysisId;
      setSelectedReportId(record.sourceResumeAnalysisId);
    }
    setActiveEvaluation(record.evaluation);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteSavedGapRecord = async (analysisId: string) => {
    if (!uid) return;
    try {
      await skillGapService.deleteSkillGapAnalysis(uid, analysisId);
      setSavedSkillGapHistory((prev) => {
        const next = prev.filter((item) => item.analysisId !== analysisId);
        savedHistoryRef.current = next;
        return next;
      });
    } catch (error) {
      const formatted = formatFirestoreActionError(error);
      setHistoryWarning({
        title: formatted.isPermissionDenied
          ? 'Cloud Firestore Delete Permission Error'
          : 'Unable to Delete Saved Evaluation',
        message: formatted.message,
      });
    }
  };

  return (
    <DashboardLayout
      pageTitle="Skill Gap Analysis"
      breadcrumb="Student Workspace / Skill Gap Analysis"
    >
      <div className="space-y-6">
        {/* Top Navigation & Report Selector Toolbar */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-medium text-indigo-700">
                Module 02 &middot; Role Competency &amp; Upskilling Roadmap
              </p>
              <h2 className="font-display text-xl font-bold text-slate-900">
                Advanced Skill Gap Analysis
              </h2>
              <p className="text-sm text-slate-600">
                Evaluates your saved AI Resume Analyzer report directly without re-uploading a PDF.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <Link
                to={ROUTES.STUDENT_RESUME_ANALYZER}
                className="inline-flex items-center gap-2 max-w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors sm:whitespace-nowrap"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Back to Resume Analyzer</span>
              </Link>

              <Link
                to={ROUTES.STUDENT_LEARNING_ROADMAP}
                state={
                  activeSavedGapId
                    ? { preselectedGapAnalysisId: activeSavedGapId }
                    : undefined
                }
                className="inline-flex items-center gap-2 max-w-full rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs sm:text-sm font-medium text-indigo-800 hover:bg-indigo-100 transition-colors sm:whitespace-nowrap"
              >
                <span>Learning Roadmap</span>
                <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>

              {selectedReport && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={isEvaluating}
                  onClick={() => void runAiEvaluation(selectedReport, { forceRefresh: true })}
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isEvaluating ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{isEvaluating ? 'Evaluating...' : 'Refresh Analysis'}</span>
                </Button>
              )}

              {selectedReport && inventory && reconciledEvaluation && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={isEvaluating}
                  onClick={() => {
                    downloadSkillGapPdf({
                      studentName,
                      targetRole: selectedReport.targetRole,
                      sourceFileName: selectedReport.fileName,
                      analysisDateLabel: formatRecordDate(selectedReport),
                      metrics: inventory.metrics,
                      matchingSkills: inventory.matchingSkills,
                      missingSkills: inventory.missingSkills,
                      evaluation: reconciledEvaluation,
                    });
                  }}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Download Skill Gap Report</span>
                </Button>
              )}
            </div>
          </div>

          {resumeReports.length > 0 && selectedReport && (
            <div className="mt-5 pt-5 border-t border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-slate-600 min-w-0">
                <span>
                  Target Role:{' '}
                  <strong className="font-semibold text-slate-900">
                    {selectedReport.targetRole}
                  </strong>
                </span>
                <span aria-hidden="true">&middot;</span>
                <span className="font-mono text-slate-700 break-all">{selectedReport.fileName}</span>
                <span aria-hidden="true">&middot;</span>
                <span>Analyzed {formatRecordDate(selectedReport)}</span>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 min-w-0 w-full md:w-auto">
                <label
                  htmlFor="resume-report-selector"
                  className="text-xs font-medium text-slate-600 sm:whitespace-nowrap"
                >
                  Resume Report:
                </label>
                <select
                  id="resume-report-selector"
                  value={selectedReport.analysisId}
                  disabled={isEvaluating}
                  onChange={(e) => handleSelectReport(e.target.value)}
                  className="w-full md:w-[260px] max-w-full min-w-0 min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                >
                  {resumeReports.map((report) => (
                    <option key={report.analysisId} value={report.analysisId}>
                      {report.targetRole} — {report.fileName} (Score {report.results.overallScore}/100 &middot; {formatRecordDate(report)})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </section>

        {/* Loading State */}
        {isLoadingReports && (
          <div className="space-y-4" aria-label="Loading saved resume reports">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className="h-28 rounded-xl border border-slate-200 bg-white animate-pulse"
                />
              ))}
            </div>
            <div className="h-56 rounded-xl border border-slate-200 bg-white animate-pulse" />
          </div>
        )}

        {/* Reports Fetch Error */}
        {!isLoadingReports && reportsError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3 text-sm text-red-900">
              <AlertCircle className="h-5 w-5 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold">{reportsError.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-red-800">{reportsError.message}</p>
              </div>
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

        {/* Empty State (No Resume Analyses Yet) */}
        {!isLoadingReports && !reportsError && resumeReports.length === 0 && (
          <section className="rounded-xl border border-slate-200 bg-white p-8 sm:p-10 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-100">
              <FileText className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h3 className="font-display text-lg font-semibold text-slate-900">
                No Resume Analysis Reports Found
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Analyze a PDF resume in the AI Resume Analyzer first. Your saved report will automatically load here for deep skill gap mapping and learning roadmaps.
              </p>
            </div>
            <div className="pt-2">
              <Link
                to={ROUTES.STUDENT_RESUME_ANALYZER}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-800 transition-colors"
              >
                <span>Go to AI Resume Analyzer</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </section>
        )}

        {/* Active Dashboard */}
        {!isLoadingReports && !reportsError && selectedReport && inventory && (
          <>
            {/* Summary KPI Cards */}
            <section
              className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
              aria-label="Skill gap summary metrics"
            >
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-medium text-slate-500">Skill Coverage</p>
                <p className="mt-2 font-display text-3xl font-bold tabular-nums text-indigo-700">
                  {inventory.metrics.coveragePercentage}%
                </p>
                <p className="mt-1.5 text-xs text-slate-600">
                  Distinct from Resume Quality ({inventory.metrics.overallResumeScore}/100)
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-medium text-slate-500">Role Relevance Score</p>
                <p className="mt-2 font-display text-3xl font-bold tabular-nums text-slate-900">
                  {inventory.metrics.roleRelevanceScore}
                  <span className="text-sm font-normal text-slate-500">/100</span>
                </p>
                <p className="mt-1.5 text-xs text-slate-600">
                  Advisory fit for {selectedReport.targetRole}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-medium text-slate-500">Matching vs. Missing</p>
                <div className="mt-2 flex items-baseline gap-2 font-display text-3xl font-bold tabular-nums">
                  <span className="text-emerald-700">{inventory.metrics.matchingCount}</span>
                  <span className="text-base font-normal text-slate-400">/</span>
                  <span className="text-amber-700">{inventory.metrics.missingCount}</span>
                </div>
                <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
                  {inventory.metrics.matchingCount + inventory.metrics.missingCount} total unique role skills
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-medium text-slate-500">Evidenced Skill Inventory</p>
                <p className="mt-2 font-display text-3xl font-bold tabular-nums text-slate-900">
                  {inventory.metrics.technicalCount + inventory.metrics.softCount}
                </p>
                <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
                  {inventory.metrics.technicalCount} Technical &middot; {inventory.metrics.softCount} Soft
                </p>
              </div>
            </section>

            {/* Skill Coverage Chart & Extracted Skill Breakdown */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 sm:p-7">
                <SkillCoverageChart
                  metrics={inventory.metrics}
                  targetRole={selectedReport.targetRole}
                />
              </section>

              <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-5">
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-900">
                    Evidenced Technical &amp; Soft Skills
                  </h3>
                  <p className="mt-1 text-xs text-slate-600">
                    Deduplicated competencies detected in {selectedReport.fileName}.
                  </p>
                </div>

                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-2">
                      <span>Technical Skills</span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {inventory.technicalSkills.length}
                      </span>
                    </div>
                    {inventory.technicalSkills.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {inventory.technicalSkills.map((skill) => (
                          <span
                            key={skill}
                            className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800"
                          >
                            {skill}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">
                        No explicit technical skills listed in this report.
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100">
                    <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-2">
                      <span>Soft Skills</span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {inventory.softSkills.length}
                      </span>
                    </div>
                    {inventory.softSkills.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {inventory.softSkills.map((skill) => (
                          <span
                            key={skill}
                            className="inline-flex items-center rounded-md border border-violet-200 bg-violet-50/60 px-2.5 py-1 text-xs font-medium text-violet-950"
                          >
                            {skill}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">
                        No explicit soft skills listed in this report.
                      </p>
                    )}
                  </div>
                </div>
              </section>
            </div>

            {/* AI Evaluation Status, Summary & Warnings */}
            {isEvaluating && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-5 flex items-center gap-4">
                <div className="h-5 w-5 rounded-full border-2 border-indigo-700 border-t-transparent animate-spin shrink-0" />
                <div>
                  <p className="font-display text-sm font-semibold text-indigo-950">
                    Generating AI Skill Gap Roadmap for {selectedReport.targetRole}
                  </p>
                  <p className="text-xs text-slate-700 mt-0.5">
                    Evaluating missing or unverified skills, study topics, and practical exercises...
                  </p>
                </div>
              </div>
            )}

            {evaluationError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-red-900"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">{evaluationError.title}</p>
                    <p className="mt-0.5 text-xs sm:text-sm leading-relaxed text-red-800">
                      {evaluationError.message}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={isEvaluating}
                  onClick={() => void runAiEvaluation(selectedReport, { forceRefresh: true })}
                >
                  Retry Evaluation
                </Button>
              </div>
            )}

            {saveWarning && (
              <div
                role="status"
                className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs sm:text-sm text-amber-950 leading-relaxed"
              >
                <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold">{saveWarning.title}</p>
                  <p className="mt-0.5">{saveWarning.message}</p>
                </div>
              </div>
            )}

            {!isEvaluating &&
              reconciledDataset &&
              reconciledEvaluation &&
              !reconciledDataset.isEvaluationComplete && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-amber-950"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <p className="font-semibold">
                        Incomplete AI Evaluation for Missing Competencies
                      </p>
                      <p className="mt-0.5 text-xs sm:text-sm leading-relaxed text-amber-900">
                        {reconciledDataset.unresolvedMissingSkills.length}{' '}
                        missing skill
                        {reconciledDataset.unresolvedMissingSkills.length === 1 ? ' is' : 's are'}{' '}
                        missing a structured learning plan (
                        {reconciledDataset.unresolvedMissingSkills
                          .map((s) => s.displayName)
                          .join(', ')}
                        ). Refresh the evaluation to generate complete recommendations.
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={isEvaluating}
                    onClick={() => void runAiEvaluation(selectedReport, { forceRefresh: true })}
                  >
                    Retry Evaluation
                  </Button>
                </div>
              )}

            {reconciledEvaluation && (
              <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  AI Skill Gap Assessment Summary
                </h3>
                <p className="text-sm leading-relaxed text-slate-700">
                  {reconciledEvaluation.summary}
                </p>
                <div className="flex items-start gap-2.5 rounded-lg border border-indigo-200 bg-indigo-50/50 p-3.5 text-xs text-indigo-950 leading-relaxed">
                  <Info className="h-4 w-4 text-indigo-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <p>{reconciledEvaluation.verificationDisclaimer}</p>
                </div>
              </section>
            )}

            {/* Skill Comparison Table & Expandable Learning Plans */}
            <SkillComparisonTable
              rows={inventory.comparisonRows}
              evaluation={reconciledEvaluation}
              isEvaluating={isEvaluating}
              onRetryEvaluation={() =>
                void runAiEvaluation(selectedReport, { forceRefresh: true })
              }
            />

            {/* Saved Skill Gap Evaluations History */}
            <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-900">
                    Saved Skill Gap Evaluations
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    Stored privately in Cloud Firestore under `users/&#123;uid&#125;/skillGapAnalyses`.
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {savedSkillGapHistory.length}{' '}
                  {savedSkillGapHistory.length === 1 ? 'evaluation' : 'evaluations'}
                </span>
              </div>

              {historyWarning && (
                <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
                  <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">{historyWarning.title}</p>
                    <p className="mt-0.5">{historyWarning.message}</p>
                  </div>
                </div>
              )}

              {savedSkillGapHistory.length === 0 ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center space-y-1.5">
                  <Clock className="h-5 w-5 text-slate-400 mx-auto" aria-hidden="true" />
                  <p className="font-display text-sm font-semibold text-slate-800">
                    No saved skill gap evaluations yet
                  </p>
                  <p className="text-xs text-slate-600">
                    Completed evaluations for your resume reports appear here automatically.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                  {savedSkillGapHistory.map((item) => {
                    const linkedResume = resumeReports.find(
                      (r) => r.analysisId === item.sourceResumeAnalysisId,
                    );
                    const linkedInv = linkedResume
                      ? computeSkillInventory(linkedResume.results)
                      : null;
                    const reconciledItem = reconcileSkillGapForReport({
                      metrics: linkedInv ? linkedInv.metrics : item.coverageMetrics,
                      matchingSkills: linkedInv ? linkedInv.matchingSkills : [],
                      missingSkills: linkedInv ? linkedInv.missingSkills : [],
                      evaluation: item.evaluation,
                    });

                    return (
                    <div
                      key={item.analysisId}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-white hover:bg-slate-50 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="font-display text-sm font-semibold text-slate-900 truncate">
                          {item.targetRole}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600 truncate">
                          {item.sourceFileName} &middot; {formatRecordDate(item)}
                        </p>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                        <div className="text-left sm:text-right">
                          <span className="font-mono tabular-nums text-sm font-semibold text-indigo-700">
                            {reconciledItem.metrics.coveragePercentage}% coverage
                          </span>
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            {reconciledItem.metrics.missingCount} gaps evaluated
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleSelectSavedGapRecord(item)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 hover:border-indigo-300 cursor-pointer"
                          >
                            <span>Load</span>
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              downloadSkillGapPdf({
                                studentName,
                                targetRole: item.targetRole,
                                sourceFileName: item.sourceFileName,
                                analysisDateLabel: formatRecordDate(item),
                                metrics: reconciledItem.metrics,
                                matchingSkills: reconciledItem.matchingSkills,
                                missingSkills: reconciledItem.missingSkills,
                                evaluation: reconciledItem.evaluation,
                              });
                            }}
                            aria-label={`Download PDF report for ${item.targetRole}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 hover:border-indigo-300 cursor-pointer whitespace-nowrap"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>PDF</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSavedGapRecord(item.analysisId)}
                            aria-label={`Delete skill gap evaluation for ${item.targetRole}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}

        {/* Companion Module 04: Demonstrated Assessment Performance vs. Resume Skills */}
        {!isLoadingReports && !reportsError && (
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-indigo-700">
                  Module 04 &middot; Verified Test Performance Comparison
                </p>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Demonstrated Assessment Performance vs. Resume-Evidenced Skills
                </h3>
                <p className="mt-1 text-xs sm:text-sm text-slate-600">
                  Skills listed on your resume are tracked separately from timed aptitude and technical MCQ test accuracy.
                </p>
              </div>
              <Link
                to={ROUTES.STUDENT_ASSESSMENTS}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-medium text-indigo-800 hover:bg-indigo-100 transition-colors shrink-0"
              >
                <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Open Placement Assessments</span>
              </Link>
            </div>

            {assessmentReports.length === 0 ? (
              <p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs sm:text-sm text-slate-600">
                No timed assessment attempts saved yet. Take an Aptitude, Logical Reasoning, Verbal, Data Interpretation, or Technical MCQ assessment to compare live test accuracy alongside your resume skill inventory.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs sm:text-sm">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-medium text-slate-500">
                    Completed Assessments
                  </p>
                  <p className="mt-1 font-display text-2xl font-bold text-indigo-700 tabular-nums">
                    {assessmentStats.completedAssessmentsCount}
                  </p>
                  <p className="mt-1 text-xs text-slate-600 tabular-nums">
                    Avg Score {assessmentStats.averageScorePercentage ?? 0}% &middot; Accuracy{' '}
                    {assessmentStats.overallAccuracyPercentage ?? 0}%
                  </p>
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-4">
                  <p className="text-xs font-medium text-emerald-800">
                    Best Tested Subject
                  </p>
                  <p className="mt-1 font-semibold text-slate-900">
                    {assessmentStats.bestPerformingSubject
                      ? (() => {
                          const perf = assessmentStats.subjectPerformance.find(
                            (s) => s.subject === assessmentStats.bestPerformingSubject,
                          );
                          return perf
                            ? `${perf.subject} (${perf.averageAccuracyPct}%)`
                            : assessmentStats.bestPerformingSubject;
                        })()
                      : 'N/A'}
                  </p>
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-4">
                  <p className="text-xs font-medium text-amber-900">
                    Weakest Tested Topics
                  </p>
                  <p className="mt-1 text-slate-800">
                    {assessmentStats.recommendedPracticeTopics.length > 0
                      ? assessmentStats.recommendedPracticeTopics
                          .slice(0, 3)
                          .map((t) =>
                            t.accuracyPct !== null
                              ? `${t.topic} (${t.accuracyPct}%)`
                              : t.topic,
                          )
                          .join(', ')
                      : assessmentStats.weakestSubject
                        ? assessmentStats.weakestSubject
                        : 'No weak tested topics flagged'}
                  </p>
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </DashboardLayout>
  );
}
