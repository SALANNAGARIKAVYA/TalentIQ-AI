import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Briefcase,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  ClipboardList,
  Clock,
  FolderOpen,
  Settings,
  ShieldAlert,
  UserCheck,
  Users,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { JobStatusBadge } from '../../components/recruiter/JobStatusBadge';
import { mapFirebaseError } from '../../firebase';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { applicationService } from '../../services/applicationService';
import {
  computeJobDashboardMetrics,
  jobService,
} from '../../services/jobService';
import { recruiterService } from '../../services/recruiterService';
import {
  JobApplicationRecord,
  JobPostingRecord,
  RecruiterActivityItem,
  RecruiterCompanyProfileRecord,
} from '../../types';
import { ROUTES } from '../../utils/routes';

const QUICK_ACTION_SHORTCUTS = [
  {
    title: 'Company Profile',
    description: 'Create or update organization overview and private contact details.',
    path: ROUTES.RECRUITER_PROFILE,
    statusLabel: 'Active · Stage 3.1',
    icon: Building2,
  },
  {
    title: 'Jobs',
    description: 'Create and manage structured job requisitions and skill criteria.',
    path: ROUTES.RECRUITER_JOBS,
    statusLabel: 'Active · Stage 3.2',
    icon: Briefcase,
  },
  {
    title: 'Applications',
    description: 'Review candidate submissions and track stage progression.',
    path: ROUTES.RECRUITER_APPLICATIONS,
    statusLabel: 'Active · Stage 3.5',
    icon: ClipboardList,
  },
  {
    title: 'Candidates',
    description: 'Inspect skill alignment summaries scoped to your organization.',
    path: ROUTES.RECRUITER_CANDIDATES,
    statusLabel: 'Active · Skill Alignment',
    icon: Users,
  },
  {
    title: 'Analytics',
    description: 'Track hiring funnel velocity and skill-match metrics.',
    path: ROUTES.RECRUITER_ANALYTICS,
    statusLabel: 'Active · Funnel Metrics',
    icon: BarChart3,
  },
  {
    title: 'Settings',
    description: 'Configure workspace preferences and password controls.',
    path: ROUTES.RECRUITER_SETTINGS,
    statusLabel: 'Active · Preferences & Security',
    icon: Settings,
  },
];

export function RecruiterOverviewPage() {
  useDocumentTitle('Recruiter Dashboard — TalentIQ AI');
  const {
    userProfile,
    firebaseUser,
    isLoading: isAuthLoading,
    isProfileLoading,
  } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';

  const [companyProfile, setCompanyProfile] =
    useState<RecruiterCompanyProfileRecord | null>(null);
  const [jobs, setJobs] = useState<JobPostingRecord[]>([]);
  const [applications, setApplications] = useState<JobApplicationRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadDashboardData = useCallback(async () => {
    if (isAuthLoading || isProfileLoading) {
      return;
    }

    if (!uid) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);
    try {
      const [profile, recruiterJobs, recruiterApps] = await Promise.all([
        recruiterService.getCompanyProfile(uid),
        jobService.getRecruiterJobs(uid),
        applicationService.getRecruiterApplications().catch(() => []),
      ]);
      setCompanyProfile(profile);
      setJobs(recruiterJobs);
      setApplications(recruiterApps);
    } catch (error) {
      setLoadError(mapFirebaseError(error));
    } finally {
      setIsLoading(false);
    }
  }, [uid, isAuthLoading, isProfileLoading]);

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  const baseMetrics = recruiterService.buildDashboardMetrics(
    userProfile,
    companyProfile,
  );
  const jobMetrics = computeJobDashboardMetrics(jobs);
  const shortlistedCandidatesCount = applications.filter(
    (a) => a.status === 'Shortlisted' || a.status === 'Assessment',
  ).length;
  const interviewCount = applications.filter(
    (a) => a.status === 'Interview',
  ).length;
  const selectedCandidatesCount = applications.filter(
    (a) => a.status === 'Offer',
  ).length;
  const metrics = {
    ...baseMetrics,
    activeJobsCount: jobMetrics.publishedJobs,
    openPositionsCount: jobMetrics.totalVacancies,
    totalApplicationsCount: applications.length,
    shortlistedCandidatesCount,
    interviewCount,
    selectedCandidatesCount,
  };

  const baseActivityItems = recruiterService.buildRecentRecruitmentActivity(
    userProfile,
    companyProfile,
  );
  const applicationActivityItems: RecruiterActivityItem[] = applications
    .slice(0, 3)
    .map((app) => ({
      id: `app-${app.applicationId}`,
      title: `Application (${app.status}): ${app.applicantDetails.fullName}`,
      detail: `${app.jobTitle} · ${app.applicantDetails.degreeSpecialization}`,
      timestampLabel: app.submittedAtMs
        ? new Date(app.submittedAtMs).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
          })
        : 'Saved in Firestore',
      category: 'job_posting',
    }));
  const jobActivityItems: RecruiterActivityItem[] = jobs.slice(0, 3).map((job) => ({
    id: `job-${job.jobId}`,
    title: `${job.effectiveStatus === 'draft' ? 'Draft saved' : `Job ${job.effectiveStatus}`}: ${job.title}`,
    detail: `${job.employmentType} · ${job.workplaceType} · ${job.vacancies} ${job.vacancies === 1 ? 'vacancy' : 'vacancies'}`,
    timestampLabel:
      (job.updatedAt ?? job.createdAt)?.toDate().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }) ?? 'Saved in Firestore',
    category: 'job_posting',
  }));
  const activityItems = [
    ...applicationActivityItems,
    ...jobActivityItems,
    ...baseActivityItems,
  ].slice(0, 5);

  const createdDate = userProfile?.createdAt
    ? userProfile.createdAt.toDate().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : 'Saved';

  const kpiCards = [
    {
      label: 'Active Jobs',
      value: metrics.activeJobsCount,
      hint: 'Published requisitions',
      icon: Briefcase,
    },
    {
      label: 'Open Positions',
      value: metrics.openPositionsCount,
      hint: 'Available headcount',
      icon: FolderOpen,
    },
    {
      label: 'Total Applications',
      value: metrics.totalApplicationsCount,
      hint: 'Inbound candidate files',
      icon: ClipboardList,
    },
    {
      label: 'Shortlisted Candidates',
      value: metrics.shortlistedCandidatesCount,
      hint: 'Qualified shortlist stage',
      icon: Users,
    },
    {
      label: 'Interviews',
      value: metrics.interviewCount,
      hint: 'Scheduled interview loops',
      icon: CalendarCheck2,
    },
    {
      label: 'Selected Candidates',
      value: metrics.selectedCandidatesCount,
      hint: 'Final offer stage',
      icon: UserCheck,
    },
  ];

  const pipelineStages = [
    { label: 'Open Positions', count: metrics.openPositionsCount },
    { label: 'Applications', count: metrics.totalApplicationsCount },
    { label: 'Shortlisted', count: metrics.shortlistedCandidatesCount },
    { label: 'Interviews', count: metrics.interviewCount },
    { label: 'Selected', count: metrics.selectedCandidatesCount },
  ];
  const maxPipelineCount = Math.max(...pipelineStages.map((s) => s.count), 1);
  const hasPipelineActivity = pipelineStages.some((s) => s.count > 0);

  return (
    <DashboardLayout
      pageTitle="Recruiter Dashboard"
      breadcrumb="Recruiter Workspace / Overview"
    >
      <div className="space-y-8">
        {loadError && (
          <div
            role="alert"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="h-4 w-4 text-red-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <p className="leading-relaxed">{loadError}</p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void loadDashboardData()}
            >
              Retry
            </Button>
          </div>
        )}

        {/* Welcome Section & Account Summary */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6">
            <div className="min-w-0 space-y-2">
              <p className="text-xs font-medium text-indigo-700">
                Module 03 · Recruiter Workspace (Jobs &amp; Applications Live)
              </p>
              <h2 className="font-display text-2xl font-bold text-slate-900">
                Welcome, {userProfile?.fullName || 'Recruiter'}
              </h2>
              <p className="text-sm leading-relaxed text-slate-600 max-w-2xl">
                Manage your organization profile, author structured job postings with private compensation isolation, evaluate inbound candidate applications, and review live Firestore hiring metrics.
              </p>
            </div>

            {/* Company Profile Completion Summary Widget */}
            <div className="w-full lg:w-80 shrink-0 rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
              {isLoading ? (
                <div className="space-y-2.5" aria-label="Loading profile completion">
                  <div className="h-4 w-40 rounded bg-slate-200 animate-pulse" />
                  <div className="h-2.5 w-full rounded bg-slate-200 animate-pulse" />
                  <div className="h-9 w-full rounded bg-slate-200 animate-pulse" />
                </div>
              ) : (
                <>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700">
                      Company Profile Completion
                    </span>
                    <span className="font-mono tabular-nums text-sm font-bold text-indigo-700">
                      {metrics.companyProfileCompletion.percentage}%
                    </span>
                  </div>
                  <div
                    className="h-2 w-full rounded-full bg-slate-200 overflow-hidden"
                    role="progressbar"
                    aria-label="Company profile completion percentage"
                    aria-valuenow={metrics.companyProfileCompletion.percentage}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className="h-full rounded-full bg-indigo-700 transition-all duration-300"
                      style={{
                        width: `${metrics.companyProfileCompletion.percentage}%`,
                      }}
                    />
                  </div>
                  <p className="text-xs text-slate-600">
                    <span className="tabular-nums font-medium">
                      {metrics.companyProfileCompletion.completedCount}/
                      {metrics.companyProfileCompletion.totalCount}
                    </span>{' '}
                    profile fields completed
                  </p>
                  <Button
                    to={ROUTES.RECRUITER_PROFILE}
                    variant={
                      metrics.companyProfileCompletion.hasSavedCompanyProfile
                        ? 'secondary'
                        : 'primary'
                    }
                    size="sm"
                    className="w-full"
                  >
                    <span>
                      {metrics.companyProfileCompletion.hasSavedCompanyProfile
                        ? 'Manage Company Profile'
                        : 'Complete Company Profile'}
                    </span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </>
              )}
            </div>
          </div>

          <dl className="pt-6 border-t border-slate-200 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="min-w-0">
              <dt className="text-xs text-slate-500">Registered Account Email</dt>
              <dd className="mt-1 text-sm font-medium text-slate-900 break-all">
                {userProfile?.email}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-slate-500">Organization &amp; Role</dt>
              <dd className="mt-1 text-sm font-medium text-slate-900 truncate">
                {companyProfile?.companyName ||
                  userProfile?.companyName ||
                  'Company profile pending'}
              </dd>
              {companyProfile?.designation && (
                <dd className="mt-0.5 text-xs text-slate-600 truncate">
                  {companyProfile.designation} · {companyProfile.department}
                </dd>
              )}
            </div>
            <div>
              <dt className="text-xs text-slate-500">Account Access Role</dt>
              <dd className="mt-1 text-sm font-medium text-slate-900 capitalize">
                {userProfile?.role} ·{' '}
                <span className="font-normal text-slate-600">Immutable</span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Inbox Verification &amp; Joined</dt>
              <dd className="mt-1 flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {firebaseUser?.emailVerified ? 'Email Verified' : 'Pending'} ·{' '}
                  <span className="text-slate-600 font-normal tabular-nums">
                    {createdDate}
                  </span>
                </span>
              </dd>
            </div>
          </dl>

          <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
            <ShieldAlert
              className="h-4 w-4 text-slate-500 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <p>
              Email verification confirms ownership of your sign-in address only and does not represent employer or company verification. Private student resume analyses, skill gaps, and learning roadmaps remain strictly inaccessible from recruiter accounts.
            </p>
          </div>
        </section>

        {/* Core Recruitment Metrics Grid (6 KPI Cards + Real Zero Counts) */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Hiring &amp; Pipeline Overview
            </h3>
            <p className="text-xs text-slate-500">
              Live Cloud Firestore counts (no simulated applicants or jobs)
            </p>
          </div>

          {isLoading ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((item) => (
                <div
                  key={item}
                  className="h-28 rounded-xl border border-slate-200 bg-white animate-pulse"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {kpiCards.map((card) => {
                const IconComponent = card.icon;
                return (
                  <div
                    key={card.label}
                    className="rounded-xl border border-slate-200 bg-white p-5 flex items-start justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-600">
                        {card.label}
                      </p>
                      <p className="mt-2 font-display text-3xl font-bold tabular-nums text-slate-900">
                        {card.value}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">{card.hint}</p>
                    </div>
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-indigo-700">
                      <IconComponent className="h-5 w-5" aria-hidden="true" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Recruitment Pipeline Visualization + Quick Action Shortcuts */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-5">
            <div className="border-b border-slate-100 pb-4">
              <h3 className="font-display text-lg font-semibold text-slate-900">
                Recruitment Pipeline Visualization
              </h3>
              <p className="mt-1 text-xs sm:text-sm text-slate-600">
                Candidate progression from open job requisitions through final selection.
              </p>
            </div>

            <div className="space-y-4">
              {pipelineStages.map((stage, index) => {
                const widthPercent =
                  stage.count > 0
                    ? Math.max(8, Math.round((stage.count / maxPipelineCount) * 100))
                    : 0;
                return (
                  <div key={stage.label} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="font-medium text-slate-800">
                        0{index + 1}. {stage.label}
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {stage.count}
                      </span>
                    </div>
                    <div
                      className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden"
                      role="progressbar"
                      aria-label={`${stage.label} stage count`}
                      aria-valuenow={stage.count}
                      aria-valuemin={0}
                      aria-valuemax={maxPipelineCount}
                    >
                      <div
                        className="h-full rounded-full bg-indigo-700 transition-all duration-300"
                        style={{ width: `${widthPercent}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {!hasPipelineActivity && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
                Your recruitment funnel is currently empty (0 published openings or applications). Publish a job requisition in Jobs to start receiving candidate applications in Applications.
              </div>
            )}
          </section>

          <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-4">
            <div className="border-b border-slate-100 pb-4">
              <h3 className="font-display text-lg font-semibold text-slate-900">
                Quick Action Shortcuts
              </h3>
              <p className="mt-1 text-xs sm:text-sm text-slate-600">
                Navigate directly across your recruiter workspace tools.
              </p>
            </div>

            <div className="divide-y divide-slate-100">
              {QUICK_ACTION_SHORTCUTS.map((action) => {
                const IconComponent = action.icon;
                return (
                  <Link
                    key={action.path}
                    to={action.path}
                    className="group flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1 hover:bg-slate-50 -mx-2 px-2 rounded-lg transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-indigo-700">
                        <IconComponent className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-display text-sm font-semibold text-slate-900 group-hover:text-indigo-700 transition-colors">
                          {action.title}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {action.statusLabel}
                        </p>
                      </div>
                    </div>
                    <ArrowRight
                      className="h-4 w-4 text-slate-400 group-hover:text-indigo-700 shrink-0 transition-colors"
                      aria-hidden="true"
                    />
                  </Link>
                );
              })}
            </div>
          </section>
        </div>

        {/* Recent Job Postings & Recent Recruitment Activity */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-4">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  Recent Job Postings
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  Your organization&apos;s published and draft requisitions
                </p>
              </div>
              <span className="font-mono tabular-nums text-xs text-slate-500">
                {jobs.length} {jobs.length === 1 ? 'posting' : 'postings'}
              </span>
            </div>

            {isLoading ? (
              <div className="space-y-3" aria-label="Loading recent job postings">
                <div className="h-14 rounded-lg bg-slate-100 animate-pulse" />
                <div className="h-14 rounded-lg bg-slate-100 animate-pulse" />
              </div>
            ) : jobs.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center space-y-2.5">
                <Briefcase className="h-5 w-5 text-slate-400 mx-auto" aria-hidden="true" />
                <p className="font-display text-sm font-semibold text-slate-900">
                  No job postings created yet
                </p>
                <p className="text-xs leading-relaxed text-slate-600 max-w-sm mx-auto">
                  Create a draft or publish your first structured job requisition with normalized technical and soft skills.
                </p>
                <div className="pt-1 flex flex-wrap items-center justify-center gap-3">
                  <Link
                    to={ROUTES.RECRUITER_JOBS_CREATE}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 hover:text-indigo-900 underline underline-offset-4"
                  >
                    <span>Create Job Posting</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                  <Link
                    to={ROUTES.RECRUITER_JOBS}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 underline underline-offset-4"
                  >
                    <span>Open Job Management</span>
                  </Link>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <ul className="divide-y divide-slate-100">
                  {jobs.slice(0, 4).map((job) => (
                    <li key={job.jobId} className="py-3 first:pt-1 last:pb-1">
                      <Link
                        to={ROUTES.recruiterJobDetailPath(job.jobId)}
                        className="group flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 group-hover:text-indigo-700 transition-colors truncate">
                            {job.title}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 truncate">
                            {job.employmentType} · {job.workplaceType} ·{' '}
                            <span className="tabular-nums">
                              {job.vacancies}{' '}
                              {job.vacancies === 1 ? 'vacancy' : 'vacancies'}
                            </span>
                          </p>
                        </div>
                        <JobStatusBadge status={job.effectiveStatus} />
                      </Link>
                    </li>
                  ))}
                </ul>
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                  <Link
                    to={ROUTES.RECRUITER_JOBS}
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-900 underline underline-offset-4"
                  >
                    <span>Manage All Jobs</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                  <Link
                    to={ROUTES.RECRUITER_JOBS_CREATE}
                    className="text-xs font-medium text-slate-700 hover:text-slate-900 underline underline-offset-4"
                  >
                    + New Posting
                  </Link>
                </div>
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-4">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  Recent Recruitment Activity
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  Auditable workspace and company profile updates
                </p>
              </div>
              <span className="font-mono tabular-nums text-xs text-slate-500">
                {activityItems.length}{' '}
                {activityItems.length === 1 ? 'event' : 'events'}
              </span>
            </div>

            {isLoading ? (
              <div
                className="space-y-3"
                aria-label="Loading recent recruitment activity"
              >
                <div className="h-14 rounded-lg bg-slate-100 animate-pulse" />
                <div className="h-14 rounded-lg bg-slate-100 animate-pulse" />
              </div>
            ) : activityItems.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center space-y-2">
                <Clock className="h-5 w-5 text-slate-400 mx-auto" aria-hidden="true" />
                <p className="font-display text-sm font-semibold text-slate-900">
                  No recruitment activity recorded yet
                </p>
                <p className="text-xs text-slate-600">
                  Activity from company profile updates and upcoming hiring stages will appear here.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {activityItems.map((item) => (
                  <li key={item.id} className="py-3.5 first:pt-1 last:pb-1 space-y-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="text-sm font-medium text-slate-900">
                        {item.title}
                      </p>
                      <span className="font-mono tabular-nums text-xs text-slate-500 shrink-0">
                        {item.timestampLabel}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {item.detail}
                    </p>
                  </li>
                ))}
              </ul>
            )}

            {!isLoading && !companyProfile && (
              <div className="rounded-lg border border-indigo-200 bg-indigo-50/60 p-3.5 text-xs text-indigo-950 flex flex-wrap items-center justify-between gap-2">
                <span>Save your company profile to initialize organization details.</span>
                <Link
                  to={ROUTES.RECRUITER_PROFILE}
                  className="font-medium text-indigo-800 hover:text-indigo-950 underline underline-offset-4"
                >
                  Open Company Profile
                </Link>
              </div>
            )}
          </section>
        </div>
      </div>
    </DashboardLayout>
  );
}
