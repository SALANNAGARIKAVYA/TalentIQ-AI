import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FileText,
  Info,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { ApplicationStatusBadge } from '../../components/applications/ApplicationStatusBadge';
import { ExternalApplicationTrackerModal } from '../../components/applications/ExternalApplicationTrackerModal';
import { PrivateResumeModal } from '../../components/applications/PrivateResumeModal';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import {
  ACTIVE_APPLICATION_STATUSES,
  APPLICATION_STATUSES,
  EXTERNAL_APPLICATION_STATUSES,
  canStudentWithdrawApplication,
} from '../../schemas/applicationSchema';
import { applicationService } from '../../services/applicationService';
import type {
  ApplicationStatus,
  ExternalApplicationStatus,
  ExternalJobRecord,
  ExternalTrackedApplicationRecord,
  JobApplicationRecord,
} from '../../types';
import { ROUTES } from '../../utils/routes';

type ApplicationsTab = 'internal' | 'external';
type ApplicationSortOrder = 'newest' | 'oldest' | 'status';

function formatTimestampMs(ms: number | null | undefined): string {
  if (!ms || !Number.isFinite(ms)) return 'Not recorded';
  return new Date(ms).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function toModalExternalJob(record: ExternalTrackedApplicationRecord): ExternalJobRecord {
  return {
    jobId: record.jobId,
    externalJobId: record.jobId,
    dedupKey: `${record.source}_${record.jobId}`,
    source: record.source,
    sourceType:
      record.source === 'greenhouse' || record.source === 'lever'
        ? 'ats_feed'
        : record.source === 'company_feed'
          ? 'company_feed'
          : 'aggregator_api',
    sourceLabel: record.sourceLabel,
    attributionText: `Hosted on ${record.sourceLabel}.`,
    title: record.jobTitle,
    companyName: record.companyName,
    companyWebsite: null,
    companyLogoUrl: null,
    description: '',
    location: record.location,
    country: 'External',
    isIndiaOrRemote: true,
    workplaceType: record.workplaceType,
    employmentType: record.employmentType,
    experienceMin: 0,
    experienceMax: 0,
    requiredSkills: [],
    preferredSkills: [],
    educationRequirements: null,
    salaryMin: null,
    salaryMax: null,
    currency: null,
    salaryFrequency: null,
    salaryVisible: false,
    applicationUrl: record.applicationUrl,
    sourceUrl: record.applicationUrl,
    postedAtMs: null,
    applicationDeadlineMs: null,
    fetchedAtMs: record.updatedAtMs,
    lastSeenAtMs: record.updatedAtMs,
    lastVerifiedAtMs: record.updatedAtMs,
    status: 'active',
  };
}

export function StudentMyApplicationsPage() {
  useDocumentTitle('My Applications — TalentIQ AI');
  const {
    userProfile,
    firebaseUser,
    isLoading: isAuthLoading,
    isProfileLoading,
  } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';

  const [internalApps, setInternalApps] = useState<JobApplicationRecord[]>([]);
  const [externalApps, setExternalApps] = useState<ExternalTrackedApplicationRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [internalError, setInternalError] = useState<string | null>(null);
  const [externalError, setExternalError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ApplicationsTab>('internal');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<ApplicationStatus | 'all'>('all');
  const [extStatusFilter, setExtStatusFilter] = useState<
    ExternalApplicationStatus | 'all'
  >('all');
  const [sortOrder, setSortOrder] = useState<ApplicationSortOrder>('newest');

  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [confirmWithdrawId, setConfirmWithdrawId] = useState<string | null>(null);
  const [isWithdrawing, setIsWithdrawing] = useState(false);

  const [resumeModalApp, setResumeModalApp] = useState<JobApplicationRecord | null>(null);
  const [editingExternalRecord, setEditingExternalRecord] =
    useState<ExternalTrackedApplicationRecord | null>(null);
  const [confirmDeleteExtId, setConfirmDeleteExtId] = useState<string | null>(null);

  const loadApplications = useCallback(async () => {
    if (isAuthLoading || isProfileLoading) return;
    if (!uid) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setInternalError(null);
    setExternalError(null);

    try {
      const [internalResult, externalResult] = await Promise.allSettled([
        applicationService.getStudentApplications(),
        applicationService.listExternalTrackedApplications(uid),
      ]);

      if (internalResult.status === 'fulfilled') {
        const list = internalResult.value;
        setInternalApps(list);
        setSelectedAppId((prev) =>
          prev && list.some((a) => a.applicationId === prev)
            ? prev
            : list[0]?.applicationId ?? null,
        );
      } else {
        setInternalApps([]);
        setInternalError(
          internalResult.reason instanceof Error
            ? internalResult.reason.message
            : 'Unable to load direct TalentIQ applications.',
        );
      }

      if (externalResult.status === 'fulfilled') {
        setExternalApps(externalResult.value);
      } else {
        setExternalApps([]);
        setExternalError(
          externalResult.reason instanceof Error
            ? externalResult.reason.message
            : 'Unable to load external application tracker records.',
        );
      }
    } finally {
      setIsLoading(false);
    }
  }, [uid, isAuthLoading, isProfileLoading]);

  useEffect(() => {
    void loadApplications();
  }, [loadApplications]);

  const kpis = useMemo(() => {
    const activeCount = internalApps.filter((a) =>
      ACTIVE_APPLICATION_STATUSES.includes(a.status),
    ).length;
    const shortlistedOrInterview = internalApps.filter((a) =>
      a.status === 'Shortlisted' ||
      a.status === 'Assessment' ||
      a.status === 'Interview',
    ).length;
    const offersCount = internalApps.filter((a) => a.status === 'Offer').length;
    const closedCount = internalApps.filter(
      (a) => a.status === 'Rejected' || a.status === 'Withdrawn',
    ).length;

    return {
      totalDirect: internalApps.length,
      activeCount,
      shortlistedOrInterview,
      offersCount,
      closedCount,
      externalTracked: externalApps.length,
    };
  }, [internalApps, externalApps]);

  const statusBreakdown = useMemo(() => {
    const counts = new Map<ApplicationStatus, number>();
    for (const s of APPLICATION_STATUSES) counts.set(s, 0);
    for (const app of internalApps) {
      counts.set(app.status, (counts.get(app.status) ?? 0) + 1);
    }
    return APPLICATION_STATUSES.map((status) => ({
      status,
      count: counts.get(status) ?? 0,
    })).filter((entry) => entry.count > 0 || internalApps.length > 0);
  }, [internalApps]);

  const filteredInternalApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = internalApps.filter((app) => {
      if (statusFilter !== 'all' && app.status !== statusFilter) return false;
      if (!q) return true;
      return (
        app.jobTitle.toLowerCase().includes(q) ||
        app.companyName.toLowerCase().includes(q) ||
        app.location.toLowerCase().includes(q) ||
        app.applicantDetails.relevantSkills.some((s) => s.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      if (sortOrder === 'oldest') {
        return (a.submittedAtMs ?? 0) - (b.submittedAtMs ?? 0);
      }
      if (sortOrder === 'status') {
        return a.status.localeCompare(b.status);
      }
      return (b.submittedAtMs ?? 0) - (a.submittedAtMs ?? 0);
    });
  }, [internalApps, searchQuery, statusFilter, sortOrder]);

  const filteredExternalApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return externalApps.filter((record) => {
      if (extStatusFilter !== 'all' && record.status !== extStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        record.jobTitle.toLowerCase().includes(q) ||
        record.companyName.toLowerCase().includes(q) ||
        record.sourceLabel.toLowerCase().includes(q) ||
        record.location.toLowerCase().includes(q)
      );
    });
  }, [externalApps, searchQuery, extStatusFilter]);

  const selectedInternalApp = useMemo(
    () =>
      filteredInternalApps.find((a) => a.applicationId === selectedAppId) ??
      filteredInternalApps[0] ??
      null,
    [filteredInternalApps, selectedAppId],
  );

  const handleWithdrawApplication = async (app: JobApplicationRecord) => {
    setIsWithdrawing(true);
    setActionError(null);
    setActionNotice(null);
    try {
      const updated = await applicationService.updateApplicationStatus(
        app.applicationId,
        {
          nextStatus: 'Withdrawn',
          note: 'Withdrawn by student from My Applications.',
        },
      );
      setInternalApps((prev) =>
        prev.map((item) =>
          item.applicationId === updated.applicationId ? updated : item,
        ),
      );
      setConfirmWithdrawId(null);
      setActionNotice(
        `Withdrew your application for "${app.jobTitle}" at ${app.companyName}.`,
      );
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Unable to withdraw application.',
      );
    } finally {
      setIsWithdrawing(false);
    }
  };

  const handleDeleteExternal = async (record: ExternalTrackedApplicationRecord) => {
    if (!uid) return;
    setActionError(null);
    setActionNotice(null);
    try {
      await applicationService.deleteExternalTrackedApplication(
        uid,
        record.applicationId,
      );
      setExternalApps((prev) =>
        prev.filter((item) => item.applicationId !== record.applicationId),
      );
      setConfirmDeleteExtId(null);
      setActionNotice(
        `Removed "${record.jobTitle}" from your external application tracker.`,
      );
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Unable to remove external application entry.',
      );
    }
  };

  const maxStatusCount = Math.max(
    ...statusBreakdown.map((item) => item.count),
    1,
  );

  return (
    <DashboardLayout
      pageTitle="My Applications"
      breadcrumb="Student Workspace / Applications"
    >
      <div className="space-y-6">
        {/* Header + 6-Card Real KPI Grid */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-indigo-700">
                Module 03 &middot; Stage 3.5 Application Lifecycle &amp; Tracking
              </p>
              <h2 className="font-display text-2xl font-bold text-slate-900">
                My Job Applications
              </h2>
              <p className="text-sm text-slate-600 max-w-2xl">
                Track direct TalentIQ recruiter-reviewed submissions separately from self-reported external redirects. Every metric below reflects live stored records.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void loadApplications()}
                disabled={isLoading}
              >
                <RefreshCw
                  className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </Button>
              <Button to={ROUTES.STUDENT_JOB_MATCHING} variant="primary" size="sm">
                Browse Open Jobs
              </Button>
            </div>
          </div>

          <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-4 border-t border-slate-200">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
              <dt className="text-xs font-medium text-slate-500">Total Direct</dt>
              <dd className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
                {kpis.totalDirect}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
              <dt className="text-xs font-medium text-slate-500">Active</dt>
              <dd className="mt-1 font-display text-2xl font-bold text-indigo-700 tabular-nums">
                {kpis.activeCount}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
              <dt className="text-xs font-medium text-slate-500">
                Shortlisted / Interview
              </dt>
              <dd className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
                {kpis.shortlistedOrInterview}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
              <dt className="text-xs font-medium text-slate-500">Offers</dt>
              <dd className="mt-1 font-display text-2xl font-bold text-emerald-700 tabular-nums">
                {kpis.offersCount}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
              <dt className="text-xs font-medium text-slate-500">
                Closed / Withdrawn
              </dt>
              <dd className="mt-1 font-display text-2xl font-bold text-slate-700 tabular-nums">
                {kpis.closedCount}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
              <dt className="text-xs font-medium text-slate-500">
                External Tracked
              </dt>
              <dd className="mt-1 font-display text-2xl font-bold text-sky-800 tabular-nums">
                {kpis.externalTracked}
              </dd>
            </div>
          </dl>
        </section>

        {/* Real Status Breakdown Chart (shown only when direct applications exist) */}
        {!isLoading && internalApps.length > 0 && (
          <section
            aria-label="Direct application stage breakdown"
            className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Direct Application Pipeline Distribution (Recruiter-Confirmed)
              </h3>
              <span className="text-xs text-slate-500 tabular-nums">
                {internalApps.length}{' '}
                {internalApps.length === 1 ? 'submission' : 'submissions'}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
              {statusBreakdown.map((item) => {
                const pct =
                  item.count > 0
                    ? Math.max(12, Math.round((item.count / maxStatusCount) * 100))
                    : 0;
                return (
                  <div
                    key={item.status}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-1 text-xs">
                      <span className="font-medium text-slate-700 truncate">
                        {item.status}
                      </span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {item.count}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded bg-slate-200 overflow-hidden">
                      <div
                        className="h-full bg-indigo-700 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Feedback Banners */}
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

        {(internalError || externalError || actionError) && (
          <div className="space-y-2.5">
            {internalError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 flex items-start gap-2.5"
              >
                <AlertCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Direct Applications: {internalError}</span>
              </div>
            )}
            {externalError && (
              <div
                role="alert"
                className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 flex items-start gap-2.5"
              >
                <AlertCircle className="h-4 w-4 text-amber-800 shrink-0 mt-0.5" aria-hidden="true" />
                <span>External Tracker: {externalError}</span>
              </div>
            )}
            {actionError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 flex items-start gap-2.5"
              >
                <AlertCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{actionError}</span>
              </div>
            )}
          </div>
        )}

        {/* Tabs & Search / Filter Toolbar */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div
              role="tablist"
              aria-label="Application type tabs"
              className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'internal'}
                onClick={() => setActiveTab('internal')}
                className={`rounded-md px-3.5 py-1.5 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'internal'
                    ? 'bg-white text-indigo-700 border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                TalentIQ Direct Applications ({internalApps.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'external'}
                onClick={() => setActiveTab('external')}
                className={`rounded-md px-3.5 py-1.5 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'external'
                    ? 'bg-white text-indigo-700 border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                External Applications ({externalApps.length})
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label htmlFor="my-apps-search" className="block text-xs font-medium text-slate-700 mb-1">
                Search Role, Company, or Skill
              </label>
              <div className="relative">
                <Search
                  className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="my-apps-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by role, company, or skill..."
                  className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                />
              </div>
            </div>

            {activeTab === 'internal' ? (
              <>
                <div>
                  <label htmlFor="my-apps-status" className="block text-xs font-medium text-slate-700 mb-1">
                    Pipeline Status
                  </label>
                  <select
                    id="my-apps-status"
                    value={statusFilter}
                    onChange={(e) =>
                      setStatusFilter(e.target.value as ApplicationStatus | 'all')
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  >
                    <option value="all">All Pipeline Statuses</option>
                    {APPLICATION_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="my-apps-sort" className="block text-xs font-medium text-slate-700 mb-1">
                    Sort Order
                  </label>
                  <select
                    id="my-apps-sort"
                    value={sortOrder}
                    onChange={(e) =>
                      setSortOrder(e.target.value as ApplicationSortOrder)
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  >
                    <option value="newest">Newest Submitted</option>
                    <option value="oldest">Oldest Submitted</option>
                    <option value="status">Status (A–Z)</option>
                  </select>
                </div>
              </>
            ) : (
              <div>
                <label htmlFor="my-ext-status" className="block text-xs font-medium text-slate-700 mb-1">
                  Self-Reported Status
                </label>
                <select
                  id="my-ext-status"
                  value={extStatusFilter}
                  onChange={(e) =>
                    setExtStatusFilter(
                      e.target.value as ExternalApplicationStatus | 'all',
                    )
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                >
                  <option value="all">All External Statuses</option>
                  {EXTERNAL_APPLICATION_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </section>

        {/* Main Content Area */}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4" aria-label="Loading applications">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-36 rounded-xl border border-slate-200 bg-white animate-pulse"
              />
            ))}
          </div>
        ) : activeTab === 'internal' ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 px-4 py-3 text-xs text-indigo-950 flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 text-indigo-700 shrink-0 mt-0.5" aria-hidden="true" />
              <p>
                <strong>Recruiter-Confirmed Lifecycle:</strong> Direct TalentIQ applications use deterministic duplicate prevention and display verified stage transitions updated directly by the hiring recruiter.
              </p>
            </div>

            {internalApps.length === 0 ? (
              <section className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-indigo-700">
                  <ClipboardList className="h-6 w-6" aria-hidden="true" />
                </div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  No direct applications submitted yet
                </h3>
                <p className="text-sm text-slate-600 max-w-md mx-auto">
                  Explore open recruiter-posted roles in Job Matching or check your compatibility in the AI Job Matching Engine to submit your first application.
                </p>
                <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                  <Button to={ROUTES.STUDENT_JOB_MATCHING} variant="primary" size="sm">
                    Browse Available Jobs
                  </Button>
                  <Button to={ROUTES.STUDENT_AI_JOB_MATCHING} variant="secondary" size="sm">
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    <span>Open AI Job Matching</span>
                  </Button>
                </div>
              </section>
            ) : filteredInternalApps.length === 0 ? (
              <section className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-2">
                <p className="font-display text-base font-semibold text-slate-900">
                  No direct applications match your current search or filter
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('all');
                  }}
                >
                  Clear Filters
                </Button>
              </section>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Application List */}
                <div className="lg:col-span-5 space-y-3">
                  {filteredInternalApps.map((app) => {
                    const isSelected =
                      selectedInternalApp?.applicationId === app.applicationId;
                    return (
                      <button
                        key={app.applicationId}
                        type="button"
                        onClick={() => {
                          setSelectedAppId(app.applicationId);
                          setConfirmWithdrawId(null);
                        }}
                        className={`w-full text-left rounded-xl border p-4 transition-colors cursor-pointer space-y-2 ${
                          isSelected
                            ? 'border-indigo-600 bg-indigo-50/40 ring-1 ring-indigo-600/20'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-display text-sm font-bold text-slate-900 truncate">
                              {app.jobTitle}
                            </p>
                            <p className="text-xs text-slate-600 flex items-center gap-1 mt-0.5 truncate">
                              <Building2 className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                              <span>{app.companyName}</span>
                            </p>
                          </div>
                          <ApplicationStatusBadge status={app.status} />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{app.location}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Applied {formatTimestampMs(app.submittedAtMs)}</span>
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Selected Application Detail Panel */}
                {selectedInternalApp && (
                  <article className="lg:col-span-7 rounded-xl border border-slate-200 bg-white overflow-hidden">
                    <div className="border-b border-slate-200 bg-slate-50/70 p-5 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-medium text-indigo-800">
                              Recruiter-Confirmed
                            </span>
                            <span className="text-slate-500">
                              {selectedInternalApp.employmentType} &middot;{' '}
                              {selectedInternalApp.workplaceType}
                            </span>
                          </div>
                          <h3 className="font-display text-xl font-bold text-slate-900">
                            {selectedInternalApp.jobTitle}
                          </h3>
                          <p className="text-sm text-slate-700 font-medium">
                            {selectedInternalApp.companyName} &middot;{' '}
                            {selectedInternalApp.location}
                          </p>
                        </div>
                        <ApplicationStatusBadge status={selectedInternalApp.status} />
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Link
                          to={ROUTES.studentJobDetailPath(selectedInternalApp.jobId)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <span>View Job Posting</span>
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>

                        {selectedInternalApp.resumeReference.hasPrivateFile && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setResumeModalApp(selectedInternalApp)}
                          >
                            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>View Private Resume PDF</span>
                          </Button>
                        )}

                        {canStudentWithdrawApplication(selectedInternalApp.status) && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              setConfirmWithdrawId(selectedInternalApp.applicationId)
                            }
                          >
                            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Withdraw Application</span>
                          </Button>
                        )}
                      </div>

                      {confirmWithdrawId === selectedInternalApp.applicationId && (
                        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-2.5">
                          <p className="font-semibold">
                            Confirm Application Withdrawal
                          </p>
                          <p>
                            Withdrawing marks this submission as <strong>Withdrawn</strong> in the recruiter&apos;s pipeline. Because TalentIQ enforces one submission per posting, you will not be able to re-submit for this job ID.
                          </p>
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              variant="primary"
                              size="sm"
                              disabled={isWithdrawing}
                              onClick={() =>
                                void handleWithdrawApplication(selectedInternalApp)
                              }
                            >
                              {isWithdrawing ? 'Withdrawing...' : 'Confirm Withdrawal'}
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              disabled={isWithdrawing}
                              onClick={() => setConfirmWithdrawId(null)}
                            >
                              Keep Active
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="p-5 space-y-5 text-xs">
                      {/* Submitted Applicant Snapshot */}
                      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
                        <div>
                          <dt className="text-slate-500">Submitted By</dt>
                          <dd className="mt-0.5 font-medium text-slate-900">
                            {selectedInternalApp.applicantDetails.fullName} (
                            {selectedInternalApp.applicantDetails.email})
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Contact &amp; Availability</dt>
                          <dd className="mt-0.5 font-medium text-slate-900">
                            {selectedInternalApp.applicantDetails.contactNumber} &middot;{' '}
                            {selectedInternalApp.applicantDetails.availability}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">University &amp; Degree</dt>
                          <dd className="mt-0.5 font-medium text-slate-900">
                            {selectedInternalApp.applicantDetails.university} &middot;{' '}
                            {selectedInternalApp.applicantDetails.degreeSpecialization} (
                            {selectedInternalApp.applicantDetails.graduationYear})
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Resume Reference</dt>
                          <dd className="mt-0.5 font-medium text-slate-900">
                            {selectedInternalApp.resumeReference.fileName}
                            {selectedInternalApp.compatibilityScore !== null && (
                              <span className="text-slate-500 tabular-nums">
                                {' '}
                                &middot; Advisory Match {selectedInternalApp.compatibilityScore}%
                              </span>
                            )}
                          </dd>
                        </div>
                      </dl>

                      {/* Skills */}
                      <div className="space-y-1.5">
                        <p className="font-semibold text-slate-900">
                          Submitted Relevant Skills
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedInternalApp.applicantDetails.relevantSkills.map(
                            (skill) => (
                              <span
                                key={skill}
                                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-slate-800"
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
                          {selectedInternalApp.coverLetter}
                        </div>
                      </div>

                      {/* Status History Timeline */}
                      <div className="space-y-2 border-t border-slate-200 pt-4">
                        <p className="font-semibold text-slate-900">
                          Application Status Timeline
                        </p>
                        <ol className="space-y-2.5">
                          {[...selectedInternalApp.statusHistory]
                            .reverse()
                            .map((entry, idx) => (
                              <li
                                key={`${entry.status}-${entry.changedAtMs}-${idx}`}
                                className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3"
                              >
                                <div className="space-y-1">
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
        ) : (
          /* External Applications Tab */
          <div className="space-y-4">
            <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-950 flex items-start gap-2.5">
              <Info className="h-4 w-4 text-sky-700 shrink-0 mt-0.5" aria-hidden="true" />
              <p>
                <strong>External Redirect Disclaimer (Student-Reported Only):</strong>{' '}
                External jobs redirect you to the official employer website. TalentIQ AI never submits external applications automatically—entries below are personal self-reported bookmarks and notes.
              </p>
            </div>

            {externalApps.length === 0 ? (
              <section className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-sky-700">
                  <ExternalLink className="h-6 w-6" aria-hidden="true" />
                </div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  No external applications tracked yet
                </h3>
                <p className="text-sm text-slate-600 max-w-md mx-auto">
                  When browsing external aggregated roles in the Job Portal, you can open the official employer website and log your personal progress here.
                </p>
                <div className="pt-2">
                  <Button to={ROUTES.STUDENT_JOB_MATCHING} variant="secondary" size="sm">
                    Open Job Portal
                  </Button>
                </div>
              </section>
            ) : filteredExternalApps.length === 0 ? (
              <section className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-2">
                <p className="font-display text-base font-semibold text-slate-900">
                  No tracked external roles match your filter
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSearchQuery('');
                    setExtStatusFilter('all');
                  }}
                >
                  Reset Filters
                </Button>
              </section>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredExternalApps.map((record) => (
                  <article
                    key={record.applicationId}
                    className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 font-medium text-sky-900">
                              Student-Reported &middot; {record.sourceLabel}
                            </span>
                          </div>
                          <h3 className="font-display text-base font-bold text-slate-900 pt-1">
                            {record.jobTitle}
                          </h3>
                          <p className="text-xs text-slate-600 font-medium">
                            {record.companyName} &middot; {record.location}
                          </p>
                        </div>
                        <ApplicationStatusBadge status={record.status} />
                      </div>

                      <div className="text-xs text-slate-500 flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
                        <span>
                          Redirected: {formatTimestampMs(record.redirectedAtMs)}
                        </span>
                        {record.appliedAtMs && (
                          <span>
                            Applied Date: {formatTimestampMs(record.appliedAtMs)}
                          </span>
                        )}
                      </div>

                      {record.notes && (
                        <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 whitespace-pre-line">
                          {record.notes}
                        </p>
                      )}
                    </div>

                    <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <a
                        href={record.applicationUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:text-indigo-900 underline underline-offset-4"
                      >
                        <span>Open Official Website</span>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>

                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => setEditingExternalRecord(record)}
                        >
                          Update Status
                        </Button>
                        {confirmDeleteExtId === record.applicationId ? (
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={() => void handleDeleteExternal(record)}
                          >
                            Confirm Remove
                          </Button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteExtId(record.applicationId)}
                            aria-label={`Remove tracker for ${record.jobTitle}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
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

      {editingExternalRecord && (
        <ExternalApplicationTrackerModal
          job={toModalExternalJob(editingExternalRecord)}
          existingRecord={editingExternalRecord}
          onClose={() => setEditingExternalRecord(null)}
          onSaved={(updated) => {
            setExternalApps((prev) => [
              updated,
              ...prev.filter((item) => item.applicationId !== updated.applicationId),
            ]);
            setEditingExternalRecord(null);
            setActionNotice(
              `Updated self-reported status for "${updated.jobTitle}" to "${updated.status}".`,
            );
          }}
        />
      )}
    </DashboardLayout>
  );
}
