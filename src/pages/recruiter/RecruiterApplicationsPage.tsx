import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FileText,
  GraduationCap,
  Lock,
  Mail,
  Phone,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { ApplicationStatusBadge } from '../../components/applications/ApplicationStatusBadge';
import { PrivateResumeModal } from '../../components/applications/PrivateResumeModal';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import {
  APPLICATION_STATUSES,
  RECRUITER_STATUS_TRANSITIONS,
} from '../../schemas/applicationSchema';
import { applicationService } from '../../services/applicationService';
import { jobService } from '../../services/jobService';
import type {
  ApplicationStatus,
  JobApplicationRecord,
  JobPostingRecord,
} from '../../types';
import { ROUTES } from '../../utils/routes';

function formatTimestampMs(ms: number | null | undefined): string {
  if (!ms || !Number.isFinite(ms)) return 'Not recorded';
  return new Date(ms).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function RecruiterApplicationsPage() {
  useDocumentTitle('Applications — TalentIQ AI');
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
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [jobFilter, setJobFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<ApplicationStatus | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [recruiterNotesDraft, setRecruiterNotesDraft] = useState('');
  const [transitionNoteDraft, setTransitionNoteDraft] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);
  const [resumeModalApp, setResumeModalApp] = useState<JobApplicationRecord | null>(
    null,
  );

  const loadPipelineData = useCallback(async () => {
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
        const list = appsResult.value;
        setApplications(list);
        setSelectedAppId((prev) =>
          prev && list.some((a) => a.applicationId === prev)
            ? prev
            : list[0]?.applicationId ?? null,
        );
      } else {
        setApplications([]);
        setLoadError(
          appsResult.reason instanceof Error
            ? appsResult.reason.message
            : 'Unable to load candidate applications.',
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
    void loadPipelineData();
  }, [loadPipelineData]);

  const kpis = useMemo(() => {
    const newAndReview = applications.filter(
      (a) => a.status === 'Submitted' || a.status === 'Under Review',
    ).length;
    const shortlisted = applications.filter(
      (a) => a.status === 'Shortlisted' || a.status === 'Assessment',
    ).length;
    const interviews = applications.filter((a) => a.status === 'Interview').length;
    const offers = applications.filter((a) => a.status === 'Offer').length;

    return {
      total: applications.length,
      newAndReview,
      shortlisted,
      interviews,
      offers,
    };
  }, [applications]);

  const filteredApplications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return applications.filter((app) => {
      if (jobFilter !== 'all' && app.jobId !== jobFilter) return false;
      if (statusFilter !== 'all' && app.status !== statusFilter) return false;
      if (!q) return true;
      return (
        app.applicantDetails.fullName.toLowerCase().includes(q) ||
        app.applicantDetails.email.toLowerCase().includes(q) ||
        app.applicantDetails.university.toLowerCase().includes(q) ||
        app.jobTitle.toLowerCase().includes(q) ||
        app.applicantDetails.relevantSkills.some((s) =>
          s.toLowerCase().includes(q),
        )
      );
    });
  }, [applications, jobFilter, statusFilter, searchQuery]);

  const selectedApplication = useMemo(
    () =>
      filteredApplications.find((a) => a.applicationId === selectedAppId) ??
      filteredApplications[0] ??
      null,
    [filteredApplications, selectedAppId],
  );

  useEffect(() => {
    if (selectedApplication) {
      setRecruiterNotesDraft(selectedApplication.recruiterNotes ?? '');
      setTransitionNoteDraft('');
    }
  }, [selectedApplication?.applicationId, selectedApplication?.recruiterNotes]);

  const availableTransitions = useMemo(() => {
    if (!selectedApplication) return [] as readonly ApplicationStatus[];
    return RECRUITER_STATUS_TRANSITIONS[selectedApplication.status] ?? [];
  }, [selectedApplication]);

  const handleUpdateApplication = async (nextStatus: ApplicationStatus) => {
    if (!selectedApplication || isUpdating) return;
    setIsUpdating(true);
    setActionError(null);
    setActionNotice(null);

    try {
      const updated = await applicationService.updateApplicationStatus(
        selectedApplication.applicationId,
        {
          nextStatus,
          note: transitionNoteDraft.trim(),
          recruiterNotes: recruiterNotesDraft.trim(),
        },
      );
      setApplications((prev) =>
        prev.map((item) =>
          item.applicationId === updated.applicationId ? updated : item,
        ),
      );
      setTransitionNoteDraft('');
      setActionNotice(
        nextStatus === selectedApplication.status
          ? `Saved recruiter evaluation notes for ${updated.applicantDetails.fullName}.`
          : `Moved ${updated.applicantDetails.fullName} to "${updated.status}".`,
      );
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Unable to update application status.',
      );
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <DashboardLayout
      pageTitle="Applications"
      breadcrumb="Recruiter Workspace / Hiring Pipeline"
    >
      <div className="space-y-6">
        {/* Header + Pipeline KPIs */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-indigo-700">
                Module 03 &middot; Stage 3.5 Recruiter Candidate Review Pipeline
              </p>
              <h2 className="font-display text-2xl font-bold text-slate-900">
                Inbound Job Applications
              </h2>
              <p className="text-sm text-slate-600 max-w-2xl">
                Review candidates scoped strictly to your published job requisitions, inspect consent-shared credentials and private PDF resumes, and advance candidates across hiring stages.
              </p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void loadPipelineData()}
                disabled={isLoading}
              >
                <RefreshCw
                  className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Refresh Pipeline</span>
              </Button>
              <Button to={ROUTES.RECRUITER_JOBS} variant="secondary" size="sm">
                Manage Jobs
              </Button>
            </div>
          </div>

          <dl className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-4 border-t border-slate-200">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
              <dt className="text-xs font-medium text-slate-500">Total Submissions</dt>
              <dd className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
                {kpis.total}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
              <dt className="text-xs font-medium text-slate-500">
                Submitted / Review
              </dt>
              <dd className="mt-1 font-display text-2xl font-bold text-sky-800 tabular-nums">
                {kpis.newAndReview}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
              <dt className="text-xs font-medium text-slate-500">
                Shortlisted / Test
              </dt>
              <dd className="mt-1 font-display text-2xl font-bold text-indigo-700 tabular-nums">
                {kpis.shortlisted}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
              <dt className="text-xs font-medium text-slate-500">Interview Stage</dt>
              <dd className="mt-1 font-display text-2xl font-bold text-amber-800 tabular-nums">
                {kpis.interviews}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
              <dt className="text-xs font-medium text-slate-500">Offers Extended</dt>
              <dd className="mt-1 font-display text-2xl font-bold text-emerald-700 tabular-nums">
                {kpis.offers}
              </dd>
            </div>
          </dl>
        </section>

        {/* Alerts */}
        {actionNotice && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center justify-between gap-3"
          >
            <span>{actionNotice}</span>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              className="text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {(loadError || actionError) && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 flex items-start gap-2.5"
          >
            <AlertCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{loadError || actionError}</span>
          </div>
        )}

        {/* Filter Bar */}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label htmlFor="recruiter-apps-search" className="block text-xs font-medium text-slate-700 mb-1">
                Search Candidate, University, or Skill
              </label>
              <div className="relative">
                <Search
                  className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="recruiter-apps-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Candidate name, university, TypeScript..."
                  className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                />
              </div>
            </div>

            <div>
              <label htmlFor="recruiter-apps-job" className="block text-xs font-medium text-slate-700 mb-1">
                Filter by Job Requisition
              </label>
              <select
                id="recruiter-apps-job"
                value={jobFilter}
                onChange={(e) => setJobFilter(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              >
                <option value="all">All Job Postings ({applications.length})</option>
                {jobs.map((job) => (
                  <option key={job.jobId} value={job.jobId}>
                    {job.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="recruiter-apps-status" className="block text-xs font-medium text-slate-700 mb-1">
                Pipeline Stage
              </label>
              <select
                id="recruiter-apps-status"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as ApplicationStatus | 'all')
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              >
                <option value="all">All Pipeline Stages</option>
                {APPLICATION_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* Queue + Detail Pane */}
        {isLoading ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5" aria-label="Loading candidate applications">
            <div className="lg:col-span-5 h-64 rounded-xl border border-slate-200 bg-white animate-pulse" />
            <div className="lg:col-span-7 h-64 rounded-xl border border-slate-200 bg-white animate-pulse" />
          </div>
        ) : applications.length === 0 ? (
          <section className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-indigo-700">
              <ClipboardList className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              No candidate applications received yet
            </h3>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Once students submit direct applications to your published openings, candidate packages and private resumes will appear here for evaluation.
            </p>
            <div className="pt-2">
              <Button to={ROUTES.RECRUITER_JOBS_CREATE} variant="primary" size="sm">
                Create Job Posting
              </Button>
            </div>
          </section>
        ) : filteredApplications.length === 0 ? (
          <section className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-2">
            <p className="font-display text-base font-semibold text-slate-900">
              No applications match the active filters
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setJobFilter('all');
                setStatusFilter('all');
                setSearchQuery('');
              }}
            >
              Reset Pipeline Filters
            </Button>
          </section>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Candidate Review Queue */}
            <div className="lg:col-span-5 space-y-3">
              {filteredApplications.map((app) => {
                const isSelected =
                  selectedApplication?.applicationId === app.applicationId;
                return (
                  <button
                    key={app.applicationId}
                    type="button"
                    onClick={() => setSelectedAppId(app.applicationId)}
                    className={`w-full text-left rounded-xl border p-4 transition-colors cursor-pointer space-y-2 ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50/40 ring-1 ring-indigo-600/20'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-display text-sm font-bold text-slate-900 truncate">
                          {app.applicantDetails.fullName}
                        </p>
                        <p className="text-xs font-medium text-indigo-700 truncate">
                          {app.jobTitle}
                        </p>
                      </div>
                      <ApplicationStatusBadge status={app.status} />
                    </div>

                    <p className="text-xs text-slate-600 truncate">
                      {app.applicantDetails.degreeSpecialization} &middot;{' '}
                      {app.applicantDetails.university}
                    </p>

                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 pt-1">
                      <span className="tabular-nums">
                        {app.compatibilityScore !== null
                          ? `Advisory Fit: ${app.compatibilityScore}%`
                          : 'Manual Review'}
                      </span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{formatTimestampMs(app.submittedAtMs)}</span>
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Candidate Evaluation Pane */}
            {selectedApplication && (
              <article className="lg:col-span-7 rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="border-b border-slate-200 bg-slate-50/70 p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-medium text-indigo-700">
                        Applying for {selectedApplication.jobTitle}
                      </p>
                      <h3 className="font-display text-xl font-bold text-slate-900">
                        {selectedApplication.applicantDetails.fullName}
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1">
                          <Mail className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                          <span>{selectedApplication.applicantDetails.email}</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                          <span>{selectedApplication.applicantDetails.contactNumber}</span>
                        </span>
                      </div>
                    </div>

                    <ApplicationStatusBadge status={selectedApplication.status} />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-900">
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Candidate Consent Verified</span>
                    </span>
                    {selectedApplication.compatibilityScore !== null && (
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 tabular-nums">
                        <UserCheck className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                        <span>
                          Advisory Fit Score: {selectedApplication.compatibilityScore}%
                        </span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-5 space-y-5 text-xs">
                  {/* Academic & Links */}
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
                    <div>
                      <dt className="text-slate-500 flex items-center gap-1">
                        <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Education</span>
                      </dt>
                      <dd className="mt-0.5 font-medium text-slate-900">
                        {selectedApplication.applicantDetails.degreeSpecialization} &middot;{' '}
                        {selectedApplication.applicantDetails.university} (Class of{' '}
                        {selectedApplication.applicantDetails.graduationYear})
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Availability &amp; Submitted</dt>
                      <dd className="mt-0.5 font-medium text-slate-900 tabular-nums">
                        {selectedApplication.applicantDetails.availability} &middot;{' '}
                        {formatTimestampMs(selectedApplication.submittedAtMs)}
                      </dd>
                    </div>

                    {(selectedApplication.applicantDetails.portfolioUrl ||
                      selectedApplication.applicantDetails.githubUrl ||
                      selectedApplication.applicantDetails.linkedInUrl) && (
                      <div className="sm:col-span-2 flex flex-wrap gap-3 pt-1">
                        {selectedApplication.applicantDetails.portfolioUrl && (
                          <a
                            href={selectedApplication.applicantDetails.portfolioUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:underline"
                          >
                            <span>Portfolio</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                        {selectedApplication.applicantDetails.githubUrl && (
                          <a
                            href={selectedApplication.applicantDetails.githubUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:underline"
                          >
                            <span>GitHub</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                        {selectedApplication.applicantDetails.linkedInUrl && (
                          <a
                            href={selectedApplication.applicantDetails.linkedInUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:underline"
                          >
                            <span>LinkedIn</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    )}
                  </dl>

                  {/* Resume Access */}
                  <div className="rounded-lg border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <Lock className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                        <span>
                          Resume: {selectedApplication.resumeReference.fileName}
                        </span>
                      </p>
                      <p className="text-slate-600">
                        {selectedApplication.resumeReference.hasPrivateFile
                          ? `Access-controlled private PDF (${Math.round(selectedApplication.resumeReference.sizeBytes / 1024)} KB) — scoped strictly to applicant & recruiter.`
                          : `Linked verified resume profile (${selectedApplication.resumeReference.targetRole || 'Saved analysis'}).`}
                      </p>
                    </div>
                    {selectedApplication.resumeReference.hasPrivateFile && (
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => setResumeModalApp(selectedApplication)}
                      >
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>View Private PDF</span>
                      </Button>
                    )}
                  </div>

                  {/* Relevant Skills */}
                  <div className="space-y-1.5">
                    <p className="font-semibold text-slate-900">
                      Candidate Submitted Skills
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedApplication.applicantDetails.relevantSkills.map(
                        (skill) => (
                          <span
                            key={skill}
                            className="rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-medium text-indigo-900"
                          >
                            {skill}
                          </span>
                        ),
                      )}
                    </div>
                  </div>

                  {/* Cover Letter */}
                  <div className="space-y-1.5">
                    <p className="font-semibold text-slate-900">Cover Letter</p>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-slate-700 whitespace-pre-line leading-relaxed">
                      {selectedApplication.coverLetter}
                    </div>
                  </div>

                  {/* Hiring Stage Progression & Recruiter Notes */}
                  <section className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                    <p className="font-semibold text-slate-900">
                      Stage Progression &amp; Internal Evaluation Notes
                    </p>

                    <div>
                      <label
                        htmlFor="recruiter-eval-notes"
                        className="block font-medium text-slate-700 mb-1"
                      >
                        Recruiter Internal Notes (Private to Hiring Recruiter)
                      </label>
                      <textarea
                        id="recruiter-eval-notes"
                        rows={3}
                        maxLength={1000}
                        disabled={selectedApplication.status === 'Withdrawn' || isUpdating}
                        value={recruiterNotesDraft}
                        onChange={(e) => setRecruiterNotesDraft(e.target.value)}
                        placeholder="Record screening observations, interview panel feedback, or next-round rationale..."
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 disabled:opacity-60"
                      />
                    </div>

                    {selectedApplication.status !== 'Withdrawn' && (
                      <div className="flex justify-end">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={isUpdating}
                          onClick={() =>
                            void handleUpdateApplication(selectedApplication.status)
                          }
                        >
                          <Save className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Save Evaluation Notes</span>
                        </Button>
                      </div>
                    )}

                    {availableTransitions.length > 0 ? (
                      <div className="space-y-2 border-t border-slate-200 pt-3">
                        <div>
                          <label
                            htmlFor="recruiter-transition-note"
                            className="block font-medium text-slate-700 mb-1"
                          >
                            Optional Status Transition Note (Visible in Timeline)
                          </label>
                          <input
                            id="recruiter-transition-note"
                            type="text"
                            maxLength={400}
                            value={transitionNoteDraft}
                            onChange={(e) => setTransitionNoteDraft(e.target.value)}
                            placeholder="e.g. Shortlisted for technical screening round"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                          />
                        </div>

                        <p className="font-medium text-slate-700">
                          Advance Candidate Stage:
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {availableTransitions.map((nextStage) => (
                            <Button
                              key={nextStage}
                              type="button"
                              variant={
                                nextStage === 'Rejected' ? 'secondary' : 'primary'
                              }
                              size="sm"
                              disabled={isUpdating}
                              onClick={() => void handleUpdateApplication(nextStage)}
                            >
                              {nextStage === 'Rejected'
                                ? 'Mark Rejected'
                                : `Move to ${nextStage}`}
                            </Button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="text-slate-600 border-t border-slate-200 pt-3">
                        This application is in terminal status (
                        <strong>{selectedApplication.status}</strong>) and cannot transition further.
                      </p>
                    )}
                  </section>

                  {/* Audit Trail */}
                  <div className="space-y-2 border-t border-slate-200 pt-4">
                    <p className="font-semibold text-slate-900">
                      Status Audit History
                    </p>
                    <ol className="space-y-2">
                      {[...selectedApplication.statusHistory]
                        .reverse()
                        .map((entry, idx) => (
                          <li
                            key={`${entry.status}-${entry.changedAtMs}-${idx}`}
                            className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3"
                          >
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-2">
                                <CheckCircle2
                                  className="h-3.5 w-3.5 text-indigo-700 shrink-0"
                                  aria-hidden="true"
                                />
                                <span className="font-semibold text-slate-900">
                                  {entry.status}
                                </span>
                                <span className="text-slate-500 capitalize">
                                  ({entry.changedByRole})
                                </span>
                              </div>
                              {entry.note && (
                                <p className="text-slate-600 pl-5">{entry.note}</p>
                              )}
                            </div>
                            <span className="font-mono text-slate-500 tabular-nums shrink-0">
                              {formatTimestampMs(entry.changedAtMs)}
                            </span>
                          </li>
                        ))}
                    </ol>
                  </div>
                </div>
              </article>
            )}
          </div>
        )}
      </div>

      {resumeModalApp && (
        <PrivateResumeModal
          applicationId={resumeModalApp.applicationId}
          fileName={resumeModalApp.resumeReference.fileName}
          onClose={() => setResumeModalApp(null)}
        />
      )}
    </DashboardLayout>
  );
}
