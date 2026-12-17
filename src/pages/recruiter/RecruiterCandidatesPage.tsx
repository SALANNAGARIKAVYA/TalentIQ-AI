import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  GraduationCap,
  Lock,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { ApplicationStatusBadge } from '../../components/applications/ApplicationStatusBadge';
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

export interface CandidateSkillAlignment {
  application: JobApplicationRecord;
  job: JobPostingRecord | null;
  matchedRequiredSkills: string[];
  missingRequiredSkills: string[];
  matchedPreferredSkills: string[];
  requiredMatchPercent: number;
}

export function computeCandidateAlignments(
  applications: JobApplicationRecord[],
  jobs: JobPostingRecord[],
): CandidateSkillAlignment[] {
  const jobMap = new Map(jobs.map((j) => [j.jobId, j]));

  return applications.map((application) => {
    const job = jobMap.get(application.jobId) ?? null;
    const candidateSkillsLower = new Set(
      application.applicantDetails.relevantSkills.map((s) => s.trim().toLowerCase()),
    );

    const requiredSkills = job?.requiredSkills ?? [];
    const preferredSkills = job?.preferredSkills ?? [];

    const matchedRequiredSkills = requiredSkills.filter((skill) =>
      candidateSkillsLower.has(skill.trim().toLowerCase()),
    );
    const missingRequiredSkills = requiredSkills.filter(
      (skill) => !candidateSkillsLower.has(skill.trim().toLowerCase()),
    );
    const matchedPreferredSkills = preferredSkills.filter((skill) =>
      candidateSkillsLower.has(skill.trim().toLowerCase()),
    );

    const requiredMatchPercent =
      requiredSkills.length > 0
        ? Math.round((matchedRequiredSkills.length / requiredSkills.length) * 100)
        : application.applicantDetails.relevantSkills.length > 0
          ? 100
          : 0;

    return {
      application,
      job,
      matchedRequiredSkills,
      missingRequiredSkills,
      matchedPreferredSkills,
      requiredMatchPercent,
    };
  });
}

export function RecruiterCandidatesPage() {
  useDocumentTitle('Candidates — TalentIQ AI');
  const {
    userProfile,
    firebaseUser,
    isLoading: isAuthLoading,
    isProfileLoading,
  } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';

  const [applications, setApplications] = useState<JobApplicationRecord[]>([]);
  const [jobs, setJobs] = useState<JobPostingRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [jobFilter, setJobFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<ApplicationStatus | 'all'>('all');
  const [minMatchFilter, setMinMatchFilter] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState('');

  const loadCandidates = useCallback(async () => {
    if (isAuthLoading || isProfileLoading) return;
    if (!uid) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);
    try {
      const [appsResult, jobsResult] = await Promise.allSettled([
        applicationService.getRecruiterApplications(),
        jobService.getRecruiterJobs(uid),
      ]);

      if (appsResult.status === 'fulfilled') {
        setApplications(appsResult.value);
      } else {
        setApplications([]);
        setLoadError(
          appsResult.reason instanceof Error
            ? appsResult.reason.message
            : 'Unable to load candidate records.',
        );
      }

      if (jobsResult.status === 'fulfilled') {
        setJobs(jobsResult.value);
      }
    } finally {
      setIsLoading(false);
    }
  }, [uid, isAuthLoading, isProfileLoading]);

  useEffect(() => {
    void loadCandidates();
  }, [loadCandidates]);

  const alignments = useMemo(
    () => computeCandidateAlignments(applications, jobs),
    [applications, jobs],
  );

  const filteredCandidates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return alignments
      .filter((item) => {
        if (jobFilter !== 'all' && item.application.jobId !== jobFilter) {
          return false;
        }
        if (statusFilter !== 'all' && item.application.status !== statusFilter) {
          return false;
        }
        if (item.requiredMatchPercent < minMatchFilter) {
          return false;
        }
        if (!q) return true;
        const d = item.application.applicantDetails;
        return (
          d.fullName.toLowerCase().includes(q) ||
          d.university.toLowerCase().includes(q) ||
          d.degreeSpecialization.toLowerCase().includes(q) ||
          item.application.jobTitle.toLowerCase().includes(q) ||
          d.relevantSkills.some((s) => s.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => b.requiredMatchPercent - a.requiredMatchPercent);
  }, [alignments, jobFilter, statusFilter, minMatchFilter, searchQuery]);

  const avgOverlap = useMemo(() => {
    if (alignments.length === 0) return 0;
    const sum = alignments.reduce((acc, a) => acc + a.requiredMatchPercent, 0);
    return Math.round(sum / alignments.length);
  }, [alignments]);

  const strongMatchesCount = useMemo(
    () => alignments.filter((a) => a.requiredMatchPercent >= 70).length,
    [alignments],
  );

  return (
    <DashboardLayout
      pageTitle="Candidates"
      breadcrumb="Recruiter Workspace / Candidates"
    >
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Candidate Skill Alignment Directory
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              Compare applicant skills, degree profiles, and readiness directly against your organization&apos;s posted job requirements.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void loadCandidates()}
              disabled={isLoading}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </Button>
            <Button to={ROUTES.RECRUITER_APPLICATIONS} variant="primary" size="sm">
              <span>Manage Applications</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-4 text-xs text-slate-600 dark:text-slate-400">
          <Lock className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            Privacy isolation enforced: alignments are computed solely from candidate-submitted applications and your published/closed job requisitions. Private student resume analyses, AI roadmaps, and practice histories remain inaccessible.
          </p>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Total Applicants</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {alignments.length}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Average Required Skill Overlap</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums text-indigo-700 dark:text-indigo-400">
              {avgOverlap}%
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Strong Matches (&ge; 70% Overlap)</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {strongMatchesCount}
            </p>
          </div>
        </div>

        {/* Filters */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search
              className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, university, skill..."
              aria-label="Search candidates"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-indigo-600 focus:outline-none"
            />
          </div>

          <select
            value={jobFilter}
            onChange={(e) => setJobFilter(e.target.value)}
            aria-label="Filter by job posting"
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          >
            <option value="all">All Job Requisitions ({jobs.length})</option>
            {jobs.map((job) => (
              <option key={job.jobId} value={job.jobId}>
                {job.title}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as ApplicationStatus | 'all')
            }
            aria-label="Filter by application stage"
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          >
            <option value="all">All Pipeline Stages</option>
            {APPLICATION_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            value={minMatchFilter}
            onChange={(e) => setMinMatchFilter(Number(e.target.value))}
            aria-label="Filter by minimum skill overlap"
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          >
            <option value={0}>Any Skill Overlap (0%+)</option>
            <option value={50}>50%+ Skill Overlap</option>
            <option value={70}>70%+ Strong Fit</option>
            <option value={90}>90%+ Top Alignment</option>
          </select>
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

        {isLoading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-36 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
              />
            ))}
          </div>
        ) : filteredCandidates.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
            <Users className="h-7 w-7 text-slate-400 mx-auto" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {alignments.length === 0
                ? 'No candidate applications received yet'
                : 'No candidates match your current filters'}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
              {alignments.length === 0
                ? 'Candidate skill alignments automatically populate here once students apply to your published job requisitions.'
                : 'Reset search or threshold filters to review all inbound applicants.'}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredCandidates.map((item) => {
              const { application, matchedRequiredSkills, missingRequiredSkills, requiredMatchPercent } = item;
              const d = application.applicantDetails;
              return (
                <article
                  key={application.applicationId}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                          {d.fullName}
                        </h3>
                        <ApplicationStatusBadge status={application.status} />
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="inline-flex items-center gap-1">
                          <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {d.degreeSpecialization} · {d.university}
                          </span>
                        </span>
                        {d.graduationYear ? (
                          <span>· Class of {d.graduationYear}</span>
                        ) : null}
                      </p>
                      <p className="text-xs text-indigo-700 dark:text-indigo-400 font-medium">
                        Applied for: {application.jobTitle} · Availability: {d.availability}
                      </p>
                    </div>

                    <div className="sm:text-right shrink-0 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-4 py-2.5">
                      <p className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Required Skill Overlap
                      </p>
                      <p className="font-display text-xl font-bold tabular-nums text-indigo-700 dark:text-indigo-400">
                        {requiredMatchPercent}%
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <div>
                      <p className="font-medium text-emerald-800 dark:text-emerald-300 mb-1.5 flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Matched Required Skills ({matchedRequiredSkills.length})</span>
                      </p>
                      <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                        {matchedRequiredSkills.length > 0
                          ? matchedRequiredSkills.join(', ')
                          : d.relevantSkills.length > 0
                            ? `Applicant listed: ${d.relevantSkills.slice(0, 6).join(', ')}`
                            : 'No matched skills listed'}
                      </p>
                    </div>
                    <div>
                      <p className="font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Missing Required Skills ({missingRequiredSkills.length})
                      </p>
                      <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                        {missingRequiredSkills.length > 0
                          ? missingRequiredSkills.join(', ')
                          : 'Meets all listed required skills'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">
                      {d.email}
                      {d.contactNumber ? ` · ${d.contactNumber}` : ''}
                    </span>
                    <Link
                      to={ROUTES.RECRUITER_APPLICATIONS}
                      className="inline-flex items-center gap-1 font-medium text-indigo-700 dark:text-indigo-400 hover:underline underline-offset-4"
                    >
                      <span>Open in Applications Pipeline</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
