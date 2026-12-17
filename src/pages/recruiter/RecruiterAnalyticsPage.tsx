import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Briefcase,
  CheckCircle2,
  ClipboardList,
  RefreshCw,
  Users,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { JobStatusBadge } from '../../components/recruiter/JobStatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { APPLICATION_STATUSES } from '../../schemas/applicationSchema';
import { applicationService } from '../../services/applicationService';
import { jobService } from '../../services/jobService';
import type {
  ApplicationStatus,
  JobApplicationRecord,
  JobPostingRecord,
} from '../../types';
import { ROUTES } from '../../utils/routes';

export interface RecruiterFunnelStageMetric {
  status: ApplicationStatus;
  count: number;
  sharePercent: number;
}

export interface RecruiterJobFunnelRow {
  jobId: string;
  title: string;
  status: JobPostingRecord['effectiveStatus'];
  vacancies: number;
  applicants: number;
  shortlistedOrInterview: number;
  offers: number;
  conversionPercent: number;
}

export interface RecruiterSkillDemandMetric {
  skill: string;
  jobCount: number;
  applicantMatches: number;
  coveragePercent: number;
}

export interface RecruiterAnalyticsSummary {
  totalJobs: number;
  publishedJobs: number;
  draftJobs: number;
  closedOrExpiredJobs: number;
  totalVacancies: number;
  totalApplications: number;
  activePipelineCount: number;
  shortlistRatePercent: number;
  offerRatePercent: number;
  funnelStages: RecruiterFunnelStageMetric[];
  jobRows: RecruiterJobFunnelRow[];
  skillDemand: RecruiterSkillDemandMetric[];
}

export function computeRecruiterAnalytics(
  jobs: JobPostingRecord[],
  applications: JobApplicationRecord[],
): RecruiterAnalyticsSummary {
  const totalJobs = jobs.length;
  const publishedJobs = jobs.filter((j) => j.effectiveStatus === 'published').length;
  const draftJobs = jobs.filter((j) => j.effectiveStatus === 'draft').length;
  const closedOrExpiredJobs = jobs.filter(
    (j) => j.effectiveStatus === 'closed' || j.effectiveStatus === 'expired',
  ).length;
  const totalVacancies = jobs
    .filter((j) => j.effectiveStatus === 'published')
    .reduce((sum, j) => sum + (j.vacancies || 0), 0);

  const totalApplications = applications.length;
  const activePipelineCount = applications.filter(
    (a) => a.status !== 'Rejected' && a.status !== 'Withdrawn',
  ).length;

  const shortlistedPlus = applications.filter((a) =>
    ['Shortlisted', 'Assessment', 'Interview', 'Offer'].includes(a.status),
  ).length;
  const offersTotal = applications.filter((a) => a.status === 'Offer').length;

  const shortlistRatePercent =
    totalApplications > 0 ? Math.round((shortlistedPlus / totalApplications) * 100) : 0;
  const offerRatePercent =
    totalApplications > 0 ? Math.round((offersTotal / totalApplications) * 100) : 0;

  const funnelStages: RecruiterFunnelStageMetric[] = APPLICATION_STATUSES.map(
    (status) => {
      const count = applications.filter((a) => a.status === status).length;
      return {
        status,
        count,
        sharePercent:
          totalApplications > 0 ? Math.round((count / totalApplications) * 100) : 0,
      };
    },
  );

  const jobRows: RecruiterJobFunnelRow[] = jobs.map((job) => {
    const jobApps = applications.filter((a) => a.jobId === job.jobId);
    const progCount = jobApps.filter((a) =>
      ['Shortlisted', 'Assessment', 'Interview', 'Offer'].includes(a.status),
    ).length;
    const offerCount = jobApps.filter((a) => a.status === 'Offer').length;
    return {
      jobId: job.jobId,
      title: job.title,
      status: job.effectiveStatus,
      vacancies: job.vacancies,
      applicants: jobApps.length,
      shortlistedOrInterview: progCount,
      offers: offerCount,
      conversionPercent:
        jobApps.length > 0 ? Math.round((progCount / jobApps.length) * 100) : 0,
    };
  });

  const skillJobCounts = new Map<string, { label: string; count: number }>();
  for (const job of jobs) {
    for (const rawSkill of job.requiredSkills) {
      const clean = rawSkill.trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      const existing = skillJobCounts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        skillJobCounts.set(key, { label: clean, count: 1 });
      }
    }
  }

  const skillDemand: RecruiterSkillDemandMetric[] = Array.from(
    skillJobCounts.entries(),
  )
    .map(([key, info]) => {
      const applicantMatches = applications.filter((app) =>
        app.applicantDetails.relevantSkills.some(
          (s) => s.trim().toLowerCase() === key,
        ),
      ).length;
      return {
        skill: info.label,
        jobCount: info.count,
        applicantMatches,
        coveragePercent:
          totalApplications > 0
            ? Math.round((applicantMatches / totalApplications) * 100)
            : 0,
      };
    })
    .sort((a, b) => b.jobCount - a.jobCount || b.applicantMatches - a.applicantMatches)
    .slice(0, 8);

  return {
    totalJobs,
    publishedJobs,
    draftJobs,
    closedOrExpiredJobs,
    totalVacancies,
    totalApplications,
    activePipelineCount,
    shortlistRatePercent,
    offerRatePercent,
    funnelStages,
    jobRows,
    skillDemand,
  };
}

export function RecruiterAnalyticsPage() {
  useDocumentTitle('Hiring Analytics — TalentIQ AI');
  const {
    userProfile,
    firebaseUser,
    isLoading: isAuthLoading,
    isProfileLoading,
  } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';

  const [jobs, setJobs] = useState<JobPostingRecord[]>([]);
  const [applications, setApplications] = useState<JobApplicationRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    if (isAuthLoading || isProfileLoading) return;
    if (!uid) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);
    try {
      const [jobsResult, appsResult] = await Promise.allSettled([
        jobService.getRecruiterJobs(uid),
        applicationService.getRecruiterApplications(),
      ]);

      if (jobsResult.status === 'fulfilled') {
        setJobs(jobsResult.value);
      } else {
        setLoadError(
          jobsResult.reason instanceof Error
            ? jobsResult.reason.message
            : 'Unable to load recruiter jobs.',
        );
      }

      if (appsResult.status === 'fulfilled') {
        setApplications(appsResult.value);
      } else if (jobsResult.status === 'fulfilled') {
        setLoadError(
          appsResult.reason instanceof Error
            ? appsResult.reason.message
            : 'Unable to load application analytics.',
        );
      }
    } finally {
      setIsLoading(false);
    }
  }, [uid, isAuthLoading, isProfileLoading]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const analytics = useMemo(
    () => computeRecruiterAnalytics(jobs, applications),
    [jobs, applications],
  );

  return (
    <DashboardLayout
      pageTitle="Hiring Analytics"
      breadcrumb="Recruiter Workspace / Analytics"
    >
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Live Recruitment Funnel &amp; Skill Demand Analytics
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              Computed directly from your Firestore job postings and inbound candidate applications. Zero synthetic metrics.
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void loadAnalytics()}
            disabled={isLoading}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh Data</span>
          </Button>
        </div>

        {loadError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 p-4 text-sm text-red-900 dark:text-red-200"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <p>{loadError}</p>
          </div>
        )}

        {/* Top KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Published Requisitions</span>
              <Briefcase className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            </div>
            <p className="mt-2 font-display text-3xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {analytics.publishedJobs}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {analytics.totalVacancies} open vacancies · {analytics.draftJobs} drafts
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Total Applications</span>
              <ClipboardList className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            </div>
            <p className="mt-2 font-display text-3xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {analytics.totalApplications}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {analytics.activePipelineCount} currently active in pipeline
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Shortlist Progression Rate</span>
              <Users className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            </div>
            <p className="mt-2 font-display text-3xl font-bold tabular-nums text-indigo-700 dark:text-indigo-400">
              {analytics.shortlistRatePercent}%
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Reached Shortlisted, Assessment, Interview, or Offer
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Offer Conversion Rate</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            </div>
            <p className="mt-2 font-display text-3xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {analytics.offerRatePercent}%
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Share of total applicants extended an offer
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Funnel Breakdown */}
          <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Pipeline Stage Distribution
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Current candidate count across each recruitment stage
              </p>
            </div>

            {analytics.totalApplications === 0 ? (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-6 text-center space-y-2">
                <BarChart3 className="h-6 w-6 text-slate-400 mx-auto" aria-hidden="true" />
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  No pipeline data yet
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Stage conversion bars populate once candidates apply to your job postings.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {analytics.funnelStages.map((stage) => (
                  <div key={stage.status} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {stage.status}
                      </span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {stage.count} ({stage.sharePercent}%)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                        style={{
                          width: `${stage.count > 0 ? Math.max(4, stage.sharePercent) : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Top Required Skills Demand */}
          <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Required Skill Coverage
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                How well current applicants cover skills required in your jobs
              </p>
            </div>

            {analytics.skillDemand.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                Add required skills to your job postings to track candidate coverage here.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {analytics.skillDemand.map((item) => (
                  <li
                    key={item.skill}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {item.skill}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400">
                        Requested in {item.jobCount}{' '}
                        {item.jobCount === 1 ? 'job' : 'jobs'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono font-semibold text-indigo-700 dark:text-indigo-400 tabular-nums">
                        {item.coveragePercent}%
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.applicantMatches}/{analytics.totalApplications} applicants
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Per-Requisition Performance Table */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Requisition Performance Breakdown
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Application volume and shortlist progression by job posting
              </p>
            </div>
            <Link
              to={ROUTES.RECRUITER_JOBS}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 dark:text-indigo-400 hover:underline underline-offset-4"
            >
              <span>Manage Jobs</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {analytics.jobRows.length === 0 ? (
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 py-4">
              No job requisitions found yet. Create a posting in Jobs to see per-role analytics.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-4 font-medium">Job Posting</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                    <th className="py-2.5 px-3 font-medium text-right">Vacancies</th>
                    <th className="py-2.5 px-3 font-medium text-right">Applicants</th>
                    <th className="py-2.5 px-3 font-medium text-right">Progressed</th>
                    <th className="py-2.5 pl-3 font-medium text-right">Offers</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {analytics.jobRows.map((row) => (
                    <tr key={row.jobId}>
                      <td className="py-3 pr-4 font-medium text-slate-900 dark:text-slate-100">
                        <Link
                          to={ROUTES.recruiterJobDetailPath(row.jobId)}
                          className="hover:text-indigo-700 dark:hover:text-indigo-400 hover:underline"
                        >
                          {row.title}
                        </Link>
                      </td>
                      <td className="py-3 px-3">
                        <JobStatusBadge status={row.status} />
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-slate-700 dark:text-slate-300">
                        {row.vacancies}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-slate-700 dark:text-slate-300">
                        {row.applicants}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-indigo-700 dark:text-indigo-400">
                        {row.shortlistedOrInterview} ({row.conversionPercent}%)
                      </td>
                      <td className="py-3 pl-3 text-right tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
                        {row.offers}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
}
