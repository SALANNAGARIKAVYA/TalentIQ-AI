import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Briefcase,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Edit3,
  Eye,
  FileEdit,
  FolderOpen,
  PauseCircle,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/recruiter/ConfirmDialog';
import { JobStatusBadge } from '../../components/recruiter/JobStatusBadge';
import { mapFirebaseError } from '../../firebase';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import {
  computeJobDashboardMetrics,
  filterAndSortJobs,
  formatTimestampForDateInput,
  jobService,
} from '../../services/jobService';
import {
  EMPLOYMENT_TYPES,
  EmploymentType,
  JOB_STATUSES,
  JobPostingRecord,
  JobSortOrder,
  JobStatus,
} from '../../types';
import { ROUTES } from '../../utils/routes';

const PAGE_SIZE = 6;

type PendingModalAction =
  | { type: 'publish'; job: JobPostingRecord }
  | { type: 'close'; job: JobPostingRecord }
  | { type: 'reopen'; job: JobPostingRecord }
  | { type: 'delete'; job: JobPostingRecord }
  | null;

export function RecruiterJobsPage() {
  useDocumentTitle('Manage Jobs — TalentIQ AI');
  const navigate = useNavigate();
  const location = useLocation();
  const {
    userProfile,
    firebaseUser,
    isLoading: isAuthLoading,
    isProfileLoading,
  } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';

  const [jobs, setJobs] = useState<JobPostingRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(() => {
    const state = location.state as { notice?: string } | null;
    return state?.notice ?? null;
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<JobStatus | 'all'>('all');
  const [employmentFilter, setEmploymentFilter] = useState<EmploymentType | 'all'>(
    'all',
  );
  const [locationFilter, setLocationFilter] = useState('');
  const [sortOrder, setSortOrder] = useState<JobSortOrder>('newest');
  const [currentPage, setCurrentPage] = useState(1);

  const [pendingAction, setPendingAction] = useState<PendingModalAction>(null);
  const [isProcessingAction, setIsProcessingAction] = useState(false);
  const [duplicatingJobId, setDuplicatingJobId] = useState<string | null>(null);

  const loadJobs = useCallback(async () => {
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
      const records = await jobService.getRecruiterJobs(uid);
      setJobs(records);

      // Sync stored status for any published jobs whose deadline has already passed.
      const toSync = records.filter(
        (j) => j.status === 'published' && j.effectiveStatus === 'expired',
      );
      if (toSync.length > 0) {
        void Promise.allSettled(
          toSync.map((job) => jobService.syncExpiredJobStatus(uid, job)),
        );
      }
    } catch (error) {
      setLoadError(mapFirebaseError(error));
    } finally {
      setIsLoading(false);
    }
  }, [uid, isAuthLoading, isProfileLoading]);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  const metrics = useMemo(() => computeJobDashboardMetrics(jobs), [jobs]);

  const filteredJobs = useMemo(
    () =>
      filterAndSortJobs(jobs, {
        searchQuery,
        status: statusFilter,
        employmentType: employmentFilter,
        location: locationFilter,
        sortOrder,
      }),
    [jobs, searchQuery, statusFilter, employmentFilter, locationFilter, sortOrder],
  );

  const totalPages = Math.max(1, Math.ceil(filteredJobs.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedJobs = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredJobs.slice(start, start + PAGE_SIZE);
  }, [filteredJobs, safePage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, employmentFilter, locationFilter, sortOrder]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    statusFilter !== 'all' ||
    employmentFilter !== 'all' ||
    locationFilter.trim() !== '';

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setEmploymentFilter('all');
    setLocationFilter('');
    setSortOrder('newest');
    setCurrentPage(1);
  };

  const handleDuplicate = async (job: JobPostingRecord) => {
    if (!uid || duplicatingJobId) return;
    setActionError(null);
    setDuplicatingJobId(job.jobId);
    try {
      const duplicated = await jobService.duplicateJobAsDraft(uid, job);
      setJobs((prev) => [duplicated, ...prev]);
      setSuccessNotice(
        `Created draft copy "${duplicated.title}". You can edit or publish it anytime.`,
      );
    } catch (error) {
      setActionError(mapFirebaseError(error));
    } finally {
      setDuplicatingJobId(null);
    }
  };

  const handleConfirmModal = async (deadlineOverride?: string) => {
    if (!uid || !pendingAction) return;
    setIsProcessingAction(true);
    setActionError(null);

    try {
      if (pendingAction.type === 'publish') {
        const values = {
          companyName: pendingAction.job.companyName,
          title: pendingAction.job.title,
          department: pendingAction.job.department,
          category: pendingAction.job.category,
          employmentType: pendingAction.job.employmentType,
          workplaceType: pendingAction.job.workplaceType,
          location: pendingAction.job.location,
          vacancies: pendingAction.job.vacancies,
          education: pendingAction.job.education,
          eligibleDegrees: pendingAction.job.eligibleDegrees,
          graduationYears: pendingAction.job.graduationYears,
          experienceMin: pendingAction.job.experienceMin,
          experienceMax: pendingAction.job.experienceMax,
          requiredSkills: pendingAction.job.requiredSkills,
          preferredSkills: pendingAction.job.preferredSkills,
          softSkills: pendingAction.job.softSkills,
          certifications: pendingAction.job.certifications,
          salaryMin:
            !pendingAction.job.salaryVisible &&
            pendingAction.job.privateCompensation
              ? pendingAction.job.privateCompensation.salaryMin
              : pendingAction.job.salaryMin,
          salaryMax:
            !pendingAction.job.salaryVisible &&
            pendingAction.job.privateCompensation
              ? pendingAction.job.privateCompensation.salaryMax
              : pendingAction.job.salaryMax,
          stipend:
            !pendingAction.job.salaryVisible &&
            pendingAction.job.privateCompensation
              ? pendingAction.job.privateCompensation.stipend
              : pendingAction.job.stipend,
          currency: pendingAction.job.currency,
          salaryFrequency: pendingAction.job.salaryFrequency,
          benefits: pendingAction.job.benefits,
          salaryVisible: pendingAction.job.salaryVisible,
          description: pendingAction.job.description,
          responsibilities: pendingAction.job.responsibilities,
          qualifications: pendingAction.job.qualifications,
          preferredQualifications: pendingAction.job.preferredQualifications,
          selectionProcess: pendingAction.job.selectionProcess,
          applicationDeadline:
            deadlineOverride ??
            formatTimestampForDateInput(pendingAction.job.applicationDeadline),
          additionalInfo: pendingAction.job.additionalInfo,
        };
        const updated = await jobService.publishJob(
          uid,
          values,
          pendingAction.job.jobId,
        );
        setJobs((prev) =>
          prev.map((j) => (j.jobId === updated.jobId ? updated : j)),
        );
        setSuccessNotice(`Published "${updated.title}".`);
      } else if (pendingAction.type === 'close') {
        const updated = await jobService.closeJob(uid, pendingAction.job);
        setJobs((prev) =>
          prev.map((j) => (j.jobId === updated.jobId ? updated : j)),
        );
        setSuccessNotice(
          `Closed "${updated.title}". It is no longer visible to students.`,
        );
      } else if (pendingAction.type === 'reopen') {
        const updated = await jobService.reopenJob(
          uid,
          pendingAction.job,
          deadlineOverride,
        );
        setJobs((prev) =>
          prev.map((j) => (j.jobId === updated.jobId ? updated : j)),
        );
        setSuccessNotice(`Reopened "${updated.title}" for applications.`);
      } else if (pendingAction.type === 'delete') {
        await jobService.deleteDraftJob(uid, pendingAction.job);
        setJobs((prev) =>
          prev.filter((j) => j.jobId !== pendingAction.job.jobId),
        );
        setSuccessNotice(`Deleted draft "${pendingAction.job.title}".`);
      }
      setPendingAction(null);
    } catch (error) {
      setActionError(mapFirebaseError(error));
      setPendingAction(null);
    } finally {
      setIsProcessingAction(false);
    }
  };

  const kpiCards = [
    {
      label: 'Total Jobs',
      value: metrics.totalJobs,
      icon: Briefcase,
    },
    {
      label: 'Published Jobs',
      value: metrics.publishedJobs,
      icon: CheckCircle2,
    },
    {
      label: 'Draft Jobs',
      value: metrics.draftJobs,
      icon: FileEdit,
    },
    {
      label: 'Closed Jobs',
      value: metrics.closedJobs,
      icon: PauseCircle,
    },
    {
      label: 'Expired Jobs',
      value: metrics.expiredJobs,
      icon: Clock,
    },
    {
      label: 'Total Vacancies',
      value: metrics.totalVacancies,
      icon: FolderOpen,
    },
  ];

  const modalConfig = useMemo(() => {
    if (!pendingAction) return null;
    const deadlineStr = formatTimestampForDateInput(
      pendingAction.job.applicationDeadline,
    );
    const hasFutureDeadline =
      Boolean(pendingAction.job.applicationDeadline) &&
      pendingAction.job.applicationDeadline!.toMillis() > Date.now();

    if (pendingAction.type === 'publish') {
      return {
        title: 'Publish Job Posting',
        description: `Publishing "${pendingAction.job.title}" makes non-hidden job details discoverable to verified students until the application deadline.`,
        confirmLabel: 'Publish Job',
        variant: 'primary' as const,
        requireDeadlineInput: !hasFutureDeadline,
        initialDeadlineValue: hasFutureDeadline ? deadlineStr : '',
        deadlineLabel: 'Set Future Application Deadline',
      };
    }

    if (pendingAction.type === 'close') {
      return {
        title: 'Close Job Posting',
        description: `Closing "${pendingAction.job.title}" immediately hides it from student job discovery. You can reopen it later with a valid future deadline.`,
        confirmLabel: 'Close Job',
        variant: 'danger' as const,
        requireDeadlineInput: false,
        initialDeadlineValue: '',
      };
    }

    if (pendingAction.type === 'reopen') {
      return {
        title: 'Reopen Job Posting',
        description: `Reopening "${pendingAction.job.title}" restores it to Published status after validating required fields and a future deadline.`,
        confirmLabel: 'Republish Job',
        variant: 'primary' as const,
        requireDeadlineInput: true,
        initialDeadlineValue: hasFutureDeadline ? deadlineStr : '',
        deadlineLabel: 'Application Deadline (Must be a future date)',
      };
    }

    return {
      title: 'Delete Draft Job',
      description: `Permanently delete unpublished draft "${pendingAction.job.title}"? This action cannot be undone.`,
      confirmLabel: 'Delete Draft',
      variant: 'danger' as const,
      requireDeadlineInput: false,
      initialDeadlineValue: '',
    };
  }, [pendingAction]);

  return (
    <DashboardLayout
      pageTitle="Job Management"
      breadcrumb="Recruiter Workspace / Jobs"
    >
      <div className="space-y-6">
        {/* Top Action Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Job Postings &amp; Requisition Lifecycle
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              Create, preview, publish, close, and manage structured requisitions stored in Cloud Firestore.
            </p>
          </div>
          <Button to={ROUTES.RECRUITER_JOBS_CREATE} variant="primary" size="md">
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Create Job Posting</span>
          </Button>
        </div>

        {/* Notifications */}
        {successNotice && (
          <div
            role="status"
            className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
          >
            <div className="flex items-start gap-2.5">
              <CheckCircle2
                className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{successNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setSuccessNotice(null)}
              aria-label="Dismiss notification"
              className="rounded p-1 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {(loadError || actionError) && (
          <div
            role="alert"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="h-4 w-4 text-red-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{loadError || actionError}</span>
            </div>
            {loadError ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void loadJobs()}
              >
                Retry
              </Button>
            ) : (
              <button
                type="button"
                onClick={() => setActionError(null)}
                aria-label="Dismiss error"
                className="rounded p-1 text-red-700 hover:bg-red-100 cursor-pointer self-end sm:self-center"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {/* 6 Real Firestore Metrics */}
        {isLoading ? (
          <div
            className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4"
            aria-label="Loading job metrics"
          >
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <div
                key={idx}
                className="h-24 rounded-xl border border-slate-200 bg-white animate-pulse"
              />
            ))}
          </div>
        ) : (
          <section
            aria-label="Job Posting Metrics"
            className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4"
          >
            {kpiCards.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="rounded-xl border border-slate-200 bg-white p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-600 truncate">
                      {card.label}
                    </span>
                    <Icon className="h-4 w-4 text-indigo-700 shrink-0" aria-hidden="true" />
                  </div>
                  <p className="font-display text-2xl font-bold tabular-nums text-slate-900">
                    {card.value}
                  </p>
                </div>
              );
            })}
          </section>
        )}

        {/* Search, Filter & Sort Toolbar */}
        <section
          aria-label="Filter and sort jobs"
          className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-4 relative">
              <Search
                className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search jobs by title or skills"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, department, or skill..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <div className="lg:col-span-2">
              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as JobStatus | 'all')
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              >
                <option value="all">All Statuses</option>
                {JOB_STATUSES.map((st) => (
                  <option key={st} value={st} className="capitalize">
                    {st.charAt(0).toUpperCase() + st.slice(1)}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                aria-label="Filter by employment type"
                value={employmentFilter}
                onChange={(e) =>
                  setEmploymentFilter(e.target.value as EmploymentType | 'all')
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              >
                <option value="all">All Types</option>
                {EMPLOYMENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <input
                type="text"
                aria-label="Filter by location"
                value={locationFilter}
                onChange={(e) => setLocationFilter(e.target.value)}
                placeholder="Filter location..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <div className="lg:col-span-2">
              <select
                aria-label="Sort jobs"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as JobSortOrder)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              >
                <option value="newest">Newest First</option>
                <option value="oldest">Oldest First</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span className="tabular-nums">
              Showing {filteredJobs.length} of {jobs.length}{' '}
              {jobs.length === 1 ? 'job' : 'jobs'}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="font-medium text-indigo-700 hover:text-indigo-900 underline underline-offset-4 cursor-pointer"
              >
                Reset filters
              </button>
            )}
          </div>
        </section>

        {/* Job List (Skeletons / Empty States / Desktop Table + Mobile Cards) */}
        {isLoading ? (
          <div className="space-y-3" aria-label="Loading job postings">
            {[1, 2, 3].map((row) => (
              <div
                key={row}
                className="h-20 rounded-xl border border-slate-200 bg-white animate-pulse"
              />
            ))}
          </div>
        ) : jobs.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
            <Briefcase
              className="h-8 w-8 text-slate-400 mx-auto"
              aria-hidden="true"
            />
            <h3 className="font-display text-lg font-semibold text-slate-900">
              No job postings created yet
            </h3>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Start by saving a draft or publishing a complete job specification with structured skills, qualifications, and compensation controls.
            </p>
            <div className="pt-2">
              <Button to={ROUTES.RECRUITER_JOBS_CREATE} variant="primary" size="md">
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Create First Job</span>
              </Button>
            </div>
          </div>
        ) : filteredJobs.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
            <Search className="h-7 w-7 text-slate-400 mx-auto" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-slate-900">
              No jobs match the current filters
            </h3>
            <p className="text-sm text-slate-600">
              Adjust your search terms or reset filters to view all saved requisitions.
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={resetFilters}
            >
              Reset All Filters
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Desktop Table */}
            <div className="hidden md:block rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3.5 px-4">Role &amp; Skills</th>
                      <th className="py-3.5 px-4">Type &amp; Location</th>
                      <th className="py-3.5 px-4">Vacancies</th>
                      <th className="py-3.5 px-4">Deadline</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {paginatedJobs.map((job) => {
                      const deadlineDisplay = formatTimestampForDateInput(
                        job.applicationDeadline,
                      );
                      const isDuplicating = duplicatingJobId === job.jobId;
                      return (
                        <tr
                          key={job.jobId}
                          className="hover:bg-slate-50/70 transition-colors"
                        >
                          <td className="py-4 px-4 align-top max-w-xs">
                            <Link
                              to={ROUTES.recruiterJobDetailPath(job.jobId)}
                              className="font-display font-semibold text-slate-900 hover:text-indigo-700 transition-colors block truncate"
                            >
                              {job.title}
                            </Link>
                            <p className="text-xs text-slate-500 mt-0.5 truncate">
                              {job.companyName}
                              {job.department ? ` · ${job.department}` : ''}
                            </p>
                            {job.requiredSkills.length > 0 && (
                              <p className="text-xs text-slate-600 mt-1.5 truncate">
                                {job.requiredSkills.slice(0, 3).join(', ')}
                                {job.requiredSkills.length > 3
                                  ? ` +${job.requiredSkills.length - 3}`
                                  : ''}
                              </p>
                            )}
                          </td>

                          <td className="py-4 px-4 align-top text-xs text-slate-700">
                            <p className="font-medium text-slate-900">
                              {job.employmentType}
                            </p>
                            <p className="text-slate-500 mt-0.5">
                              {job.workplaceType} · {job.location || 'Location pending'}
                            </p>
                          </td>

                          <td className="py-4 px-4 align-top font-mono tabular-nums text-slate-900">
                            {job.vacancies}
                          </td>

                          <td className="py-4 px-4 align-top font-mono tabular-nums text-xs text-slate-700">
                            {deadlineDisplay || 'Not set'}
                          </td>

                          <td className="py-4 px-4 align-top">
                            <JobStatusBadge status={job.effectiveStatus} />
                          </td>

                          <td className="py-4 px-4 align-top">
                            <div className="flex items-center justify-end gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() =>
                                  navigate(ROUTES.recruiterJobDetailPath(job.jobId))
                                }
                                title="Preview job"
                                aria-label={`Preview ${job.title}`}
                                className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-100 cursor-pointer"
                              >
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  navigate(ROUTES.recruiterJobEditPath(job.jobId))
                                }
                                title="Edit job"
                                aria-label={`Edit ${job.title}`}
                                className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-100 cursor-pointer"
                              >
                                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>

                              <button
                                type="button"
                                disabled={isDuplicating}
                                onClick={() => void handleDuplicate(job)}
                                title="Duplicate as new draft"
                                aria-label={`Duplicate ${job.title} as draft`}
                                className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                              >
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>

                              {job.effectiveStatus === 'draft' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingAction({ type: 'publish', job })
                                  }
                                  title="Publish draft"
                                  aria-label={`Publish ${job.title}`}
                                  className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-xs font-medium text-indigo-800 hover:bg-indigo-100 cursor-pointer"
                                >
                                  <Send className="h-3 w-3" aria-hidden="true" />
                                  <span>Publish</span>
                                </button>
                              )}

                              {job.effectiveStatus === 'published' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingAction({ type: 'close', job })
                                  }
                                  title="Close job"
                                  aria-label={`Close ${job.title}`}
                                  className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 cursor-pointer"
                                >
                                  <PauseCircle className="h-3 w-3" aria-hidden="true" />
                                  <span>Close</span>
                                </button>
                              )}

                              {(job.effectiveStatus === 'closed' ||
                                job.effectiveStatus === 'expired') && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingAction({ type: 'reopen', job })
                                  }
                                  title="Reopen job"
                                  aria-label={`Reopen ${job.title}`}
                                  className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                                >
                                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                                  <span>Reopen</span>
                                </button>
                              )}

                              {job.effectiveStatus === 'draft' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingAction({ type: 'delete', job })
                                  }
                                  title="Delete draft"
                                  aria-label={`Delete draft ${job.title}`}
                                  className="rounded-md border border-red-200 bg-red-50 p-1.5 text-red-700 hover:bg-red-100 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {paginatedJobs.map((job) => {
                const deadlineDisplay = formatTimestampForDateInput(
                  job.applicationDeadline,
                );
                const isDuplicating = duplicatingJobId === job.jobId;
                return (
                  <article
                    key={job.jobId}
                    className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link
                          to={ROUTES.recruiterJobDetailPath(job.jobId)}
                          className="font-display text-base font-semibold text-slate-900 hover:text-indigo-700 block truncate"
                        >
                          {job.title}
                        </Link>
                        <p className="text-xs text-slate-600 mt-0.5 truncate">
                          {job.companyName} · {job.employmentType} ·{' '}
                          {job.workplaceType}
                        </p>
                      </div>
                      <JobStatusBadge status={job.effectiveStatus} />
                    </div>

                    <dl className="grid grid-cols-3 gap-2 text-xs border-y border-slate-100 py-2.5">
                      <div>
                        <dt className="text-slate-500">Location</dt>
                        <dd className="font-medium text-slate-900 truncate">
                          {job.location || 'Pending'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Vacancies</dt>
                        <dd className="font-mono tabular-nums font-medium text-slate-900">
                          {job.vacancies}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Deadline</dt>
                        <dd className="font-mono tabular-nums font-medium text-slate-900">
                          {deadlineDisplay || 'Not set'}
                        </dd>
                      </div>
                    </dl>

                    <div className="flex flex-wrap gap-2">
                      <Link
                        to={ROUTES.recruiterJobDetailPath(job.jobId)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Preview</span>
                      </Link>
                      <Link
                        to={ROUTES.recruiterJobEditPath(job.jobId)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </Link>
                      <button
                        type="button"
                        disabled={isDuplicating}
                        onClick={() => void handleDuplicate(job)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Duplicate</span>
                      </button>

                      {job.effectiveStatus === 'draft' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingAction({ type: 'publish', job })
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-800 cursor-pointer"
                          >
                            <Send className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Publish</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingAction({ type: 'delete', job })
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        </>
                      )}

                      {job.effectiveStatus === 'published' && (
                        <button
                          type="button"
                          onClick={() =>
                            setPendingAction({ type: 'close', job })
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 cursor-pointer"
                        >
                          <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Close</span>
                        </button>
                      )}

                      {(job.effectiveStatus === 'closed' ||
                        job.effectiveStatus === 'expired') && (
                        <button
                          type="button"
                          onClick={() =>
                            setPendingAction({ type: 'reopen', job })
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800 cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Reopen</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <nav
                aria-label="Job list pagination"
                className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600"
              >
                <span className="tabular-nums">
                  Page {safePage} of {totalPages}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Previous</span>
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() =>
                      setCurrentPage((p) => Math.min(totalPages, p + 1))
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <span>Next</span>
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </nav>
            )}
          </div>
        )}
      </div>

      {modalConfig && (
        <ConfirmDialog
          isOpen={Boolean(pendingAction)}
          title={modalConfig.title}
          description={modalConfig.description}
          confirmLabel={modalConfig.confirmLabel}
          variant={modalConfig.variant}
          isLoading={isProcessingAction}
          requireDeadlineInput={modalConfig.requireDeadlineInput}
          initialDeadlineValue={modalConfig.initialDeadlineValue}
          deadlineLabel={modalConfig.deadlineLabel}
          onConfirm={(deadline) => void handleConfirmModal(deadline)}
          onCancel={() => {
            if (!isProcessingAction) setPendingAction(null);
          }}
        />
      )}
    </DashboardLayout>
  );
}
