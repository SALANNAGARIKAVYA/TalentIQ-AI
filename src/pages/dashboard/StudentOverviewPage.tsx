import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Code2,
  Compass,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { mapFirebaseError } from '../../firebase';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import type { CareerStudyPlanRecord } from '../../types';
import { careerAssistantService } from '../../services/careerAssistantService';
import { placementReadinessService } from '../../services/placementReadinessService';
import type {
  PlacementReadinessInputBundle,
  PlacementReadinessSnapshotRecord,
} from '../../utils/placementReadinessAnalytics';
import { ROUTES } from '../../utils/routes';
import { computeStudentOverviewSummary } from '../../utils/studentDashboardAnalytics';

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

const ACTIVE_STUDENT_MODULES = [
  {
    title: 'AI Career Assistant',
    description:
      'Context-aware career guidance in English, Telugu, and Hindi plus Daily/7/15/30/60/90-day study plans.',
    path: ROUTES.STUDENT_CAREER_ASSISTANT,
  },
  {
    title: 'Placement Readiness',
    description:
      'Unified 7-dimension readiness index, 8 interactive analytics charts, snapshots, and executive PDF exports.',
    path: ROUTES.STUDENT_PLACEMENT_READINESS,
  },
  {
    title: 'Resume Analyzer',
    description:
      'Upload PDF resumes for structured scoring, skill extraction, section feedback, and downloadable PDFs.',
    path: ROUTES.STUDENT_RESUME_ANALYZER,
  },
  {
    title: 'Skill Gap Analysis',
    description:
      'Benchmark evidenced resume skills against target roles with prioritized practical assignments.',
    path: ROUTES.STUDENT_SKILL_GAP,
  },
  {
    title: 'Learning Roadmap',
    description:
      'Track day-by-day skill roadmaps, weekly milestones, and capstone deliverables synced to Firestore.',
    path: ROUTES.STUDENT_LEARNING_ROADMAP,
  },
  {
    title: 'Placement Assessments',
    description:
      'Timed Quantitative, Logical Reasoning, Verbal, Data Interpretation, and Technical MCQ benchmarks.',
    path: ROUTES.STUDENT_ASSESSMENTS,
  },
  {
    title: 'Coding Practice',
    description:
      'Browse topic-wise coding challenges across Fundamentals, DSA, Algorithms, OOP, Debugging, and SQL.',
    path: ROUTES.STUDENT_CODING_PRACTICE,
  },
  {
    title: 'Mock Interview',
    description:
      'AI mock interviews across technical, behavioral, HR, and role tracks with competency rubrics.',
    path: ROUTES.STUDENT_MOCK_INTERVIEW,
  },
  {
    title: 'Job Matching',
    description:
      'Explore live internal recruiter opportunities and external aggregated listings with bookmarking.',
    path: ROUTES.STUDENT_JOB_MATCHING,
  },
  {
    title: 'AI Match Engine',
    description:
      'Compute weighted job compatibility scores against your latest verified resume evaluation.',
    path: ROUTES.STUDENT_AI_JOB_MATCHING,
  },
  {
    title: 'Campus Placements',
    description:
      'Track institutional campus drives, eligibility criteria, and upcoming registration deadlines.',
    path: ROUTES.CAMPUS_PLACEMENTS,
  },
  {
    title: 'My Applications',
    description:
      'Monitor application stages across submitted internal roles and tracked external opportunities.',
    path: ROUTES.STUDENT_MY_APPLICATIONS,
  },
  {
    title: 'Career Reports',
    description:
      'Export Resume, Skill Gap, Roadmap, Interview Readiness, Study Plan, and Combined Student Performance PDFs.',
    path: ROUTES.STUDENT_REPORTS,
  },
];

function formatActivityDate(timestampMs: number): string {
  if (!timestampMs || !Number.isFinite(timestampMs)) return 'Saved';
  return new Date(timestampMs).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function getPriorityTextClass(priority: 'High' | 'Medium' | 'Normal'): string {
  if (priority === 'High') return 'text-rose-700';
  if (priority === 'Medium') return 'text-amber-700';
  return 'text-indigo-700';
}

export function StudentOverviewPage() {
  useDocumentTitle('Student Career Intelligence Overview — TalentIQ AI');
  const { userProfile, firebaseUser } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';

  const [bundle, setBundle] = useState<PlacementReadinessInputBundle>(EMPTY_BUNDLE);
  const [snapshots, setSnapshots] = useState<PlacementReadinessSnapshotRecord[]>([]);
  const [careerStudyPlans, setCareerStudyPlans] = useState<CareerStudyPlanRecord[]>([]);
  const [partialWarnings, setPartialWarnings] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadWorkspaceData = useCallback(async () => {
    if (!uid) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);
    setPartialWarnings([]);

    try {
      const [readinessRes, studyPlanList] = await Promise.all([
        placementReadinessService.loadAllCareerReadinessData(uid),
        careerAssistantService
          .listCareerStudyPlans(uid)
          .catch(() => [] as CareerStudyPlanRecord[]),
      ]);
      setBundle(readinessRes.bundle);
      setSnapshots(readinessRes.snapshots);
      setCareerStudyPlans(studyPlanList);
      setPartialWarnings(readinessRes.partialWarnings);
    } catch (err) {
      setLoadError(mapFirebaseError(err));
    } finally {
      setIsLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  const summary = useMemo(
    () =>
      computeStudentOverviewSummary({
        userProfile,
        bundle,
        snapshots,
        careerStudyPlans,
      }),
    [userProfile, bundle, snapshots, careerStudyPlans],
  );

  return (
    <DashboardLayout
      pageTitle="Overview"
      breadcrumb="Student Workspace / Career Intelligence"
    >
      <div className="space-y-8">
        {/* Personalized Welcome & Readiness Command Header */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-medium text-indigo-700">
                TalentIQ AI &middot; Unified Student Career Intelligence
              </p>
              <h2 className="font-display text-2xl font-bold text-slate-900">
                Welcome back, {summary.firstName}
              </h2>
              <p className="text-sm leading-relaxed text-slate-600">
                Live synthesis across your profile, resumes, assessments, mock interviews, study plans, and job pipeline targeting{' '}
                <span className="font-semibold text-slate-900">
                  {summary.targetCareerRole}
                </span>
                .
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-slate-500">
                <span>
                  Institution:{' '}
                  <strong className="font-medium text-slate-800">
                    {bundle.universalProfile?.university ||
                      userProfile?.institution ||
                      'Not specified'}
                  </strong>
                </span>
                <span>
                  Account:{' '}
                  <strong className="font-medium text-slate-800">
                    {firebaseUser?.emailVerified ? 'Verified Student' : 'Pending Verification'}
                  </strong>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Button
                type="button"
                variant="secondary"
                size="md"
                disabled={isLoading}
                onClick={() => void loadWorkspaceData()}
                className="whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Refresh Data</span>
              </Button>
              <Link
                to={ROUTES.STUDENT_CAREER_ASSISTANT}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>AI Career Assistant</span>
              </Link>
              <Link
                to={ROUTES.STUDENT_PLACEMENT_READINESS}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <span>Placement Readiness</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to={ROUTES.STUDENT_CODING_PRACTICE}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Code2 className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                <span>Coding Practice</span>
              </Link>
              <Link
                to={ROUTES.STUDENT_PROFILE}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <span>Manage Profile</span>
              </Link>
            </div>
          </div>

          {/* Real Telemetry Metric Grid */}
          <dl className="mt-8 grid grid-cols-1 gap-4 border-t border-slate-200 pt-6 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <dt className="text-xs font-medium text-slate-500">
                {summary.placementReadiness.isProvisional
                  ? 'Provisional Readiness Index'
                  : 'Placement Readiness Index'}
              </dt>
              <dd className="mt-2 font-mono text-3xl font-bold tabular-nums text-indigo-700">
                {isLoading
                  ? '—'
                  : summary.placementReadiness.score !== null
                    ? `${summary.placementReadiness.score}/100`
                    : '—'}
              </dd>
              <p className="mt-1 text-xs text-slate-600 tabular-nums">
                {summary.placementReadiness.tier} &middot;{' '}
                {summary.placementReadiness.signalCoveragePct}% evidence coverage (
                {summary.placementReadiness.startedDimensionsCount}/
                {summary.placementReadiness.totalDimensionsCount})
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <dt className="text-xs font-medium text-slate-500">
                Profile &amp; Role Alignment
              </dt>
              <dd className="mt-2 font-mono text-3xl font-bold tabular-nums text-slate-900">
                {isLoading ? '—' : `${summary.profileCompletionPct}%`}
              </dd>
              <p className="mt-1 flex items-center gap-1 text-xs text-slate-600 truncate">
                <Compass className="h-3.5 w-3.5 text-indigo-700 shrink-0" aria-hidden="true" />
                <span className="truncate">{summary.targetCareerRole}</span>
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <dt className="text-xs font-medium text-slate-500">
                Latest Resume Score
              </dt>
              <dd className="mt-2 font-mono text-3xl font-bold tabular-nums text-slate-900">
                {isLoading
                  ? '—'
                  : summary.latestResumeScore !== null
                    ? `${summary.latestResumeScore}/100`
                    : '—'}
              </dd>
              <p className="mt-1 text-xs text-slate-600 truncate">
                {summary.latestResumeFileName || 'No resume analyzed yet'}
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <dt className="text-xs font-medium text-slate-500">
                Role Skill Coverage
              </dt>
              <dd className="mt-2 font-mono text-3xl font-bold tabular-nums text-emerald-700">
                {isLoading
                  ? '—'
                  : summary.skillCoveragePct !== null
                    ? `${summary.skillCoveragePct}%`
                    : '—'}
              </dd>
              <p className="mt-1 text-xs text-slate-600">
                {summary.skillCoveragePct !== null
                  ? 'From latest Skill Gap scan'
                  : 'Run Skill Gap Analysis'}
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <dt className="text-xs font-medium text-slate-500">
                Roadmap &amp; Study Completion
              </dt>
              <dd className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
                {isLoading
                  ? '—'
                  : summary.roadmapCompletionPct !== null
                    ? `${summary.roadmapCompletionPct}%`
                    : summary.studyPlanCompletionPct !== null
                      ? `${summary.studyPlanCompletionPct}%`
                      : '—'}
              </dd>
              <p className="mt-1 text-xs text-slate-600 tabular-nums">
                Roadmap:{' '}
                {summary.roadmapCompletionPct !== null
                  ? `${summary.roadmapCompletionPct}%`
                  : 'None'}{' '}
                &middot; AI Plan:{' '}
                {summary.studyPlanCompletionPct !== null
                  ? `${summary.studyPlanCompletionPct}%`
                  : 'None'}
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <dt className="text-xs font-medium text-slate-500">
                Interview Readiness
              </dt>
              <dd className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
                {isLoading
                  ? '—'
                  : summary.interviewReadiness.score !== null
                    ? `${summary.interviewReadiness.score}/100`
                    : '—'}
              </dd>
              <p className="mt-1 text-xs text-slate-600 tabular-nums">
                {summary.interviewReadiness.level} &middot;{' '}
                {summary.interviewReadiness.completedCount} session(s)
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <dt className="text-xs font-medium text-slate-500">
                Assessment Performance
              </dt>
              <dd className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
                {isLoading
                  ? '—'
                  : summary.assessmentPerformance.averageScorePct !== null
                    ? `${summary.assessmentPerformance.averageScorePct}%`
                    : '—'}
              </dd>
              <p className="mt-1 text-xs text-slate-600 tabular-nums">
                {summary.assessmentPerformance.overallAccuracyPct !== null
                  ? `${summary.assessmentPerformance.overallAccuracyPct}% accuracy · `
                  : ''}
                {summary.assessmentPerformance.completedCount} done &middot;{' '}
                {summary.assessmentPerformance.pendingCount} unfinished
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <dt className="text-xs font-medium text-slate-500">
                Saved Jobs &amp; Applications
              </dt>
              <dd className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
                {isLoading
                  ? '—'
                  : `${summary.savedJobsCount} / ${summary.activeApplicationsCount}`}
              </dd>
              <p className="mt-1 text-xs text-slate-600 tabular-nums">
                {summary.savedJobsCount} saved &middot; {summary.activeApplicationsCount} active (
                {summary.totalApplicationsCount} total)
              </p>
            </div>
          </dl>

          <p className="mt-4 text-xs text-slate-500">
            Readiness and interview metrics evaluate preparation inside TalentIQ AI only and do not indicate placement or hiring probability.
          </p>
        </section>

        {loadError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 p-5 flex items-start gap-3 text-sm text-rose-900"
          >
            <AlertCircle className="h-5 w-5 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold">Unable to load Career Intelligence metrics</p>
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

        {/* Recommended Next Actions + Activity & Deadlines */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Recommended Next Actions */}
          <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Recommended Next Actions
                </h3>
                <p className="mt-1 text-xs text-slate-600">
                  Prioritized directly from your incomplete steps and weakest scores.
                </p>
              </div>
              <Link
                to={ROUTES.STUDENT_CAREER_ASSISTANT}
                className="text-xs font-semibold text-indigo-700 hover:underline shrink-0"
              >
                Ask Assistant
              </Link>
            </div>

            <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 overflow-hidden">
              {summary.recommendedNextActions.map((act) => (
                <div
                  key={act.id}
                  className="bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <p className={`text-[11px] font-semibold uppercase tracking-wide ${getPriorityTextClass(act.priority)}`}>
                      {act.priority} Priority
                    </p>
                    <p className="font-display text-sm font-semibold text-slate-900">
                      {act.title}
                    </p>
                    <p className="text-xs text-slate-600">{act.reason}</p>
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
          </div>

          {/* Recent Activities & Upcoming Deadlines */}
          <div className="lg:col-span-6 space-y-6">
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Recent Workspace Activity
                  </h3>
                  <p className="mt-1 text-xs text-slate-600">
                    Chronological log from saved evaluations, tests, and applications.
                  </p>
                </div>
              </div>

              {summary.recentActivities.length === 0 ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                  No recorded activity yet. Analyze a resume, run a skill gap check, or start a placement assessment to see your timeline here.
                </div>
              ) : (
                <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                  {summary.recentActivities.map((item) => (
                    <li
                      key={item.id}
                      className="p-3.5 flex items-center justify-between gap-3 bg-white"
                    >
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-indigo-700">
                          {item.module}
                        </p>
                        <Link
                          to={item.actionPath}
                          className="font-display text-sm font-semibold text-slate-900 hover:text-indigo-700 truncate block"
                        >
                          {item.title}
                        </Link>
                        <p className="text-xs text-slate-600 truncate">{item.detail}</p>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500 shrink-0 tabular-nums">
                        {formatActivityDate(item.timestampMs)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-indigo-700 shrink-0" aria-hidden="true" />
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Upcoming Deadlines
                  </h3>
                  <p className="text-xs text-slate-600">
                    Live dates from open campus drives, unfinished tests, and saved jobs.
                  </p>
                </div>
              </div>

              {summary.upcomingDeadlines.length === 0 ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                  No upcoming campus drive, saved job, or assessment deadlines right now.
                </div>
              ) : (
                <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                  {summary.upcomingDeadlines.map((dl) => (
                    <li
                      key={dl.id}
                      className="p-3.5 flex items-center justify-between gap-3 bg-white"
                    >
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-slate-500">
                          {dl.sourceLabel} &middot; {dl.organization}
                        </p>
                        <Link
                          to={dl.actionPath}
                          className="font-display text-sm font-semibold text-slate-900 hover:text-indigo-700 truncate block"
                        >
                          {dl.title}
                        </Link>
                      </div>
                      <span className="font-mono text-xs font-semibold text-amber-800 shrink-0 tabular-nums">
                        {formatActivityDate(dl.deadlineMs)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>

        {/* Active Student Modules Directory (Zero Coming Soon / Placeholder Entries) */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-lg font-semibold text-slate-900">
                Active Career Intelligence Modules
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                All student preparation, intelligence, assessment, and recruitment workspaces are active and connected.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 shrink-0">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>{ACTIVE_STUDENT_MODULES.length} Modules Ready</span>
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {ACTIVE_STUDENT_MODULES.map((mod) => (
              <Link
                key={mod.path}
                to={mod.path}
                className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 hover:border-indigo-300 transition-colors duration-150"
              >
                <div>
                  <h4 className="font-display text-base font-semibold text-slate-900 group-hover:text-indigo-700 transition-colors">
                    {mod.title}
                  </h4>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {mod.description}
                  </p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-indigo-700">
                  <span>Open Workspace</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        </section>

        <footer className="rounded-xl border border-slate-200 bg-slate-50 px-5 py-4 flex items-start gap-3 text-xs text-slate-600">
          <ShieldCheck className="h-4 w-4 text-slate-500 mt-0.5 shrink-0" aria-hidden="true" />
          <p>{summary.placementReadiness.advisoryNotice}</p>
        </footer>
      </div>
    </DashboardLayout>
  );
}
