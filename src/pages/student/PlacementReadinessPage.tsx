import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Code2,
  Compass,
  Download,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { CareerIntelligenceBriefPanel } from '../../components/readiness/CareerIntelligenceBriefPanel';
import { CareerPerformanceAnalyticsCharts } from '../../components/readiness/CareerPerformanceAnalyticsCharts';
import { ReadinessDimensionGrid } from '../../components/readiness/ReadinessDimensionGrid';
import { ReadinessVisualCharts } from '../../components/readiness/ReadinessVisualCharts';
import { mapFirebaseError } from '../../firebase';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import type { CareerStudyPlanRecord } from '../../types';
import {
  PLACEMENT_READINESS_ADVISORY_NOTICE,
  PlacementReadinessAiInsights,
  ReadinessTier,
} from '../../schemas/placementReadinessSchema';
import { careerAssistantService } from '../../services/careerAssistantService';
import { downloadPlacementReadinessPdf } from '../../services/pdfReportService';
import { placementReadinessService } from '../../services/placementReadinessService';
import {
  CareerReadinessReport,
  PlacementReadinessInputBundle,
  PlacementReadinessSnapshotRecord,
  computeCareerReadinessReport,
} from '../../utils/placementReadinessAnalytics';
import { computeCareerPerformanceChartsData } from '../../utils/studentDashboardAnalytics';
import { ROUTES } from '../../utils/routes';

const EMPTY_BUNDLE: PlacementReadinessInputBundle = {
  resumes: [],
  skillGaps: [],
  roadmaps: [],
  roadmapProgressMap: {},
  assessmentSessions: [],
  assessmentReports: [],
  assessmentStudyPlans: [],
  mockInterviews: [],
  jobMatches: [],
  savedInternalJobs: [],
  savedExternalJobs: [],
  internalApplications: [],
  externalApplications: [],
  universalProfile: null,
  openCampusDrives: [],
};

function getTierColorClass(tier: ReadinessTier): string {
  switch (tier) {
    case 'Placement Ready':
      return 'text-emerald-700';
    case 'Nearly Ready':
      return 'text-indigo-700';
    case 'Developing':
      return 'text-amber-700';
    case 'Foundational':
      return 'text-rose-700';
    case 'Insufficient Data':
      return 'text-slate-600';
  }
}

function getBottleneckBorderClass(severity: 'critical' | 'moderate' | 'info'): string {
  if (severity === 'critical') return 'border-rose-200 bg-rose-50/70';
  if (severity === 'moderate') return 'border-amber-200 bg-amber-50/70';
  return 'border-slate-200 bg-slate-50';
}

export function PlacementReadinessPage() {
  useDocumentTitle('Placement Readiness & Career Intelligence — TalentIQ AI');
  const { userProfile, firebaseUser } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';
  const studentName =
    userProfile?.fullName || firebaseUser?.displayName || 'Authenticated Student';

  const [bundle, setBundle] = useState<PlacementReadinessInputBundle>(EMPTY_BUNDLE);
  const [snapshots, setSnapshots] = useState<PlacementReadinessSnapshotRecord[]>([]);
  const [careerStudyPlans, setCareerStudyPlans] = useState<CareerStudyPlanRecord[]>([]);
  const [partialWarnings, setPartialWarnings] = useState<string[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [aiInsights, setAiInsights] = useState<PlacementReadinessAiInsights | null>(null);
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const [isSavingSnapshot, setIsSavingSnapshot] = useState(false);
  const [deletingSnapshotId, setDeletingSnapshotId] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!uid) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);
    setPartialWarnings([]);

    try {
      const [res, studyPlanList] = await Promise.all([
        placementReadinessService.loadAllCareerReadinessData(uid),
        careerAssistantService
          .listCareerStudyPlans(uid)
          .catch(() => [] as CareerStudyPlanRecord[]),
      ]);
      setBundle(res.bundle);
      setSnapshots(res.snapshots);
      setCareerStudyPlans(studyPlanList);
      setPartialWarnings(res.partialWarnings);

      if (res.snapshots[0]?.aiInsights) {
        setAiInsights((prev) => prev ?? res.snapshots[0].aiInsights);
      }
    } catch (err) {
      setLoadError(mapFirebaseError(err));
    } finally {
      setIsLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const report: CareerReadinessReport = useMemo(
    () => computeCareerReadinessReport(bundle),
    [bundle],
  );

  const chartsData = useMemo(
    () => computeCareerPerformanceChartsData(bundle, snapshots, careerStudyPlans),
    [bundle, snapshots, careerStudyPlans],
  );

  const isProvisionalScore =
    report.signalCoveragePct < 100 || report.startedDimensionsCount < 2;

  const latestSnapshotDelta = useMemo(() => {
    const prev = snapshots[0];
    if (
      !prev ||
      prev.overallReadinessScore === null ||
      report.overallReadinessScore === null
    ) {
      return null;
    }
    return report.overallReadinessScore - prev.overallReadinessScore;
  }, [snapshots, report.overallReadinessScore]);

  const handleGenerateAiInsights = useCallback(async () => {
    setIsGeneratingAi(true);
    setAiError(null);
    setStatusNotice(null);

    try {
      const insights = await placementReadinessService.generateAiInsights(
        report.aiRequestPayload,
      );
      setAiInsights(insights);
      setStatusNotice('Generated fresh Gemini AI Career Intelligence briefing.');
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Unable to synthesize Career Intelligence briefing right now.',
      );
    } finally {
      setIsGeneratingAi(false);
    }
  }, [report.aiRequestPayload]);

  const handleSaveSnapshot = useCallback(async () => {
    if (!uid) return;
    setIsSavingSnapshot(true);
    setStatusNotice(null);
    try {
      const saved = await placementReadinessService.saveReadinessSnapshot(
        uid,
        report,
        aiInsights,
      );
      setSnapshots((prev) => [saved, ...prev]);
      setStatusNotice('Saved immutable Readiness Snapshot to your Career History.');
    } catch (err) {
      setAiError(mapFirebaseError(err));
    } finally {
      setIsSavingSnapshot(false);
    }
  }, [uid, report, aiInsights]);

  const handleDeleteSnapshot = useCallback(
    async (snapshotId: string) => {
      if (!uid) return;
      setDeletingSnapshotId(snapshotId);
      setStatusNotice(null);
      try {
        await placementReadinessService.deleteReadinessSnapshot(uid, snapshotId);
        setSnapshots((prev) => prev.filter((s) => s.snapshotId !== snapshotId));
        setStatusNotice('Deleted saved readiness snapshot.');
      } catch (err) {
        setAiError(mapFirebaseError(err));
      } finally {
        setDeletingSnapshotId(null);
      }
    },
    [uid],
  );

  const handleExportPdf = useCallback(() => {
    const fileName = downloadPlacementReadinessPdf({
      studentName,
      studentEmail: userProfile?.email || firebaseUser?.email || undefined,
      institution: userProfile?.institution || undefined,
      report,
      aiInsights,
    });
    setStatusNotice(`Downloaded ${fileName}`);
  }, [studentName, userProfile, firebaseUser, report, aiInsights]);

  return (
    <DashboardLayout
      pageTitle="Placement Readiness"
      breadcrumb="Student Workspace / Placement Readiness"
    >
      <div className="space-y-8">
        {/* Executive Hero Card */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-medium text-indigo-700">
                Module 04 &middot; Stage 4.5 &middot; Career Readiness &amp; Intelligence
              </p>
              <h2 className="font-display text-2xl font-bold text-slate-900">
                Placement Readiness Command Center
              </h2>
              <p className="text-sm leading-relaxed text-slate-600">
                Real-time synthesis of your Resume Quality, Skill Coverage, Learning Roadmap, Technical &amp; Aptitude Assessments, Mock Interviews, and Active Job Pipeline targeting{' '}
                <span className="font-semibold text-slate-900">
                  {report.primaryTargetRole}
                </span>
                . Unstarted modules remain unverified until real records exist.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                to={ROUTES.STUDENT_CAREER_ASSISTANT}
                className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-sm font-medium text-indigo-800 hover:bg-indigo-100 transition-colors whitespace-nowrap shrink-0"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>AI Career Assistant</span>
              </Link>
              <Button
                type="button"
                variant="secondary"
                size="md"
                disabled={isLoading}
                onClick={() => void loadDashboard()}
                className="whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Refresh Signals</span>
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                disabled={isLoading}
                onClick={handleExportPdf}
                className="whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Export Readiness PDF</span>
              </Button>
            </div>
          </div>

          {/* 4 Headline KPIs */}
          <dl className="mt-8 grid grid-cols-1 gap-4 border-t border-slate-200 pt-6 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <dt className="text-xs font-medium text-slate-500">
                Composite Readiness Score
              </dt>
              <dd className="mt-2 flex items-baseline gap-2 font-mono text-3xl font-bold tabular-nums text-indigo-700">
                <span>
                  {isLoading
                    ? '—'
                    : report.overallReadinessScore !== null
                      ? `${report.overallReadinessScore}/100`
                      : '—'}
                </span>
                {latestSnapshotDelta !== null && latestSnapshotDelta !== 0 && !isLoading && (
                  <span
                    className={`text-xs font-semibold ${
                      latestSnapshotDelta > 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {latestSnapshotDelta > 0
                      ? `+${latestSnapshotDelta}`
                      : String(latestSnapshotDelta)}{' '}
                    vs snapshot
                  </span>
                )}
              </dd>
              <p className={`mt-1 text-xs font-semibold ${getTierColorClass(report.readinessTier)}`}>
                {isLoading ? 'Aggregating modules...' : report.readinessTier}
              </p>
              {!isLoading && isProvisionalScore && (
                <p className="mt-1 text-[11px] font-medium text-amber-800">
                  Provisional Readiness Score &mdash; Partial Signal Coverage
                </p>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <dt className="text-xs font-medium text-slate-500">
                Verified Signal Coverage
              </dt>
              <dd className="mt-2 font-mono text-3xl font-bold tabular-nums text-slate-900">
                {isLoading ? '—' : `${report.signalCoveragePct}%`}
              </dd>
              <p className="mt-1 text-xs text-slate-600 tabular-nums">
                {report.startedDimensionsCount} of {report.totalDimensionsCount} modules with live data
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <dt className="text-xs font-medium text-slate-500">
                Role Focus Alignment
              </dt>
              <dd className="mt-2 flex items-center gap-2 text-base font-semibold text-slate-900">
                <Compass className="h-4 w-4 text-indigo-700 shrink-0" aria-hidden="true" />
                <span className="truncate">{report.primaryTargetRole}</span>
              </dd>
              <p className="mt-1.5 text-xs text-slate-600">
                {report.roleAlignment.isAlignedAcrossModules
                  ? 'Consistent target role across saved scans'
                  : `${report.roleAlignment.observedRoles.length} target roles detected`}
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <dt className="text-xs font-medium text-slate-500">
                Active Pipeline &amp; Drives
              </dt>
              <dd className="mt-2 flex items-center gap-2 font-mono text-3xl font-bold tabular-nums text-slate-900">
                <span>
                  {isLoading ? '—' : report.statsHighlights.totalSubmittedApplications}
                </span>
                <span className="text-sm font-sans font-normal text-slate-500">
                  applied
                </span>
              </dd>
              <p className="mt-1 text-xs text-slate-600 tabular-nums">
                {report.statsHighlights.totalSavedOpportunities} saved &middot;{' '}
                {report.statsHighlights.eligibleCampusDrivesCount} campus drives &middot;{' '}
                {report.statsHighlights.pendingAssessmentsCount} unfinished tests
              </p>
            </div>
          </dl>

          <p className="mt-5 text-sm leading-relaxed text-slate-700">
            {report.readinessSummary}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Diagnostic preparation index grounded in verified workspace activity &mdash; not a probability of employment or campus selection.
          </p>
        </section>

        {/* Feedback Banners */}
        {statusNotice && (
          <div
            role="status"
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center gap-2.5"
          >
            <TrendingUp className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <span>{statusNotice}</span>
          </div>
        )}

        {loadError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 p-5 flex items-start gap-3 text-sm text-rose-900"
          >
            <AlertCircle className="h-5 w-5 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold">Unable to load Career Readiness signals</p>
              <p className="mt-1">{loadError}</p>
            </div>
          </div>
        )}

        {partialWarnings.length > 0 && (
          <div
            role="status"
            className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex items-start gap-2.5"
          >
            <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold">Partial workspace signals unavailable</p>
              <p className="mt-1">{partialWarnings.join(' | ')}</p>
            </div>
          </div>
        )}

        {/* First-run Guidance when 0 modules exist */}
        {!isLoading && report.startedDimensionsCount === 0 && (
          <section className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-6 space-y-4">
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Establish Your Placement Baseline
            </h3>
            <p className="text-sm text-slate-700 max-w-2xl">
              Your workspace currently has no completed resume scans, skill gap evaluations, assessments, or mock interviews. Start with Resume Analyzer and an Aptitude/Technical test to unlock verified composite scoring.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link
                to={ROUTES.STUDENT_RESUME_ANALYZER}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800 transition-colors whitespace-nowrap shrink-0"
              >
                <span>Analyze Your Resume</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to={ROUTES.STUDENT_ASSESSMENTS}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <span>Take Placement Assessment</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </section>
        )}

        {/* Visual Charts (7-Axis Radar + Weighted Score Bars) */}
        <ReadinessVisualCharts dimensions={report.dimensions} />

        {/* Interactive 8-Chart Career Performance Analytics */}
        <CareerPerformanceAnalyticsCharts data={chartsData} />

        {/* Cross-Module Bottlenecks & Prioritized Next Actions */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Cross-Module Bottlenecks &amp; Role Alignment
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                {report.roleAlignment.alignmentNote}
              </p>
            </div>

            {report.bottlenecks.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                No critical cross-module discrepancies detected across your current activity.
              </div>
            ) : (
              <div className="space-y-3">
                {report.bottlenecks.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-lg border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${getBottleneckBorderClass(item.severity)}`}
                  >
                    <div className="space-y-1 min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                        {item.severity} finding
                      </p>
                      <p className="font-display text-sm font-semibold text-slate-900">
                        {item.title}
                      </p>
                      <p className="text-xs leading-relaxed text-slate-700">
                        {item.detail}
                      </p>
                    </div>
                    <Link
                      to={item.actionPath}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>{item.actionLabel}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Priority Improvement Queue
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                Ordered by module weight and verified score gap so each hour delivers maximum composite readiness gain.
              </p>
            </div>

            {report.priorityActions.length === 0 ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                All seven dimensions currently meet or exceed the 80/100 excellence threshold.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 overflow-hidden">
                {report.priorityActions.map((act) => (
                  <div
                    key={act.id}
                    className="bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-mono font-semibold text-indigo-700">
                        Priority #{act.priorityRank}
                      </p>
                      <p className="font-display text-sm font-semibold text-slate-900">
                        {act.title}
                      </p>
                      <p className="text-xs text-slate-600 line-clamp-2">
                        {act.rationale}
                      </p>
                    </div>
                    <Link
                      to={act.actionPath}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 hover:border-indigo-300 hover:text-indigo-700 transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>{act.actionLabel}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* 7-Dimension Evidence Matrix */}
        <ReadinessDimensionGrid dimensions={report.dimensions} />

        {/* Server-Side AI Career Intelligence Brief & Snapshot History */}
        <CareerIntelligenceBriefPanel
          primaryTargetRole={report.primaryTargetRole}
          startedDimensionsCount={report.startedDimensionsCount}
          aiInsights={aiInsights}
          isGeneratingAi={isGeneratingAi}
          aiError={aiError}
          onGenerateAiInsights={() => void handleGenerateAiInsights()}
          snapshots={snapshots}
          isSavingSnapshot={isSavingSnapshot}
          deletingSnapshotId={deletingSnapshotId}
          onSaveSnapshot={() => void handleSaveSnapshot()}
          onDeleteSnapshot={(id) => void handleDeleteSnapshot(id)}
          onApplySnapshotInsights={(snap) => {
            if (snap.aiInsights) {
              setAiInsights(snap.aiInsights);
              setStatusNotice('Loaded saved AI Career Intelligence brief from snapshot.');
            }
          }}
        />

        {/* Coding Practice Companion Link */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Code2 className="h-5 w-5 text-indigo-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Coding Practice &amp; SQL Interview Sandbox
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Sharpen algorithmic, debugging, and SQL query speed with isolated deterministic execution and timed coding rounds.
              </p>
            </div>
          </div>
          <Link
            to={ROUTES.STUDENT_CODING_PRACTICE}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-medium text-indigo-800 hover:bg-indigo-100 transition-colors whitespace-nowrap shrink-0"
          >
            <span>Open Coding Practice</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>

        {/* Advisory Notice */}
        <footer className="rounded-xl border border-slate-200 bg-slate-50 px-5 py-4 flex items-start gap-3 text-xs text-slate-600">
          <ShieldCheck className="h-4 w-4 text-slate-500 mt-0.5 shrink-0" aria-hidden="true" />
          <p>{PLACEMENT_READINESS_ADVISORY_NOTICE}</p>
        </footer>
      </div>
    </DashboardLayout>
  );
}
