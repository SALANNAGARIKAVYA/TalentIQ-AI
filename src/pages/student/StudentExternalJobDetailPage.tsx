import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Briefcase,
  Building2,
  Calendar,
  ExternalLink,
  EyeOff,
  Globe,
  IndianRupee,
  MapPin,
  Sparkles,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { AiApplicationAssistantModal } from '../../components/applications/AiApplicationAssistantModal';
import { ExternalApplicationTrackerModal } from '../../components/applications/ExternalApplicationTrackerModal';
import { formatCompensationSummary } from '../../components/recruiter/JobPreviewCard';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { applicationService } from '../../services/applicationService';
import { externalJobService } from '../../services/externalJobService';
import { savedJobService } from '../../services/savedJobService';
import { universalProfileService } from '../../services/universalProfileService';
import type {
  ExternalTrackedApplicationRecord,
  PublicExternalJobDto,
  UniversalStudentProfileRecord,
} from '../../types';
import { ROUTES } from '../../utils/routes';

function formatEpochDate(ms: number | null): string {
  if (!ms || !Number.isFinite(ms)) return 'Not disclosed';
  return new Date(ms).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function StudentExternalJobDetailPage() {
  const { jobId = '' } = useParams<{ jobId: string }>();
  const {
    userProfile,
    firebaseUser,
    isLoading: isAuthLoading,
    isProfileLoading,
  } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';

  const [job, setJob] = useState<PublicExternalJobDto | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [trackedRecord, setTrackedRecord] =
    useState<ExternalTrackedApplicationRecord | null>(null);
  const [universalProfile, setUniversalProfile] =
    useState<UniversalStudentProfileRecord | null>(null);
  const [showAssistant, setShowAssistant] = useState(false);
  const [showTracker, setShowTracker] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [isTogglingSave, setIsTogglingSave] = useState(false);

  useDocumentTitle(
    job ? `${job.title} — TalentIQ AI` : 'External Opportunity — TalentIQ AI',
  );

  const loadDetail = useCallback(async () => {
    if (isAuthLoading || isProfileLoading) return;
    if (!jobId.trim()) {
      setJob(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);
    setActionError(null);
    try {
      const [jobRes, savedRes, trackedRes, profileRes] = await Promise.allSettled([
        externalJobService.getExternalJobById(jobId),
        uid ? savedJobService.getSavedExternalJobs(uid) : Promise.resolve([]),
        uid
          ? applicationService.listExternalTrackedApplications(uid).catch(() => [])
          : Promise.resolve([]),
        uid
          ? universalProfileService.getUniversalProfile(uid).catch(() => null)
          : Promise.resolve(null),
      ]);

      if (jobRes.status === 'fulfilled') {
        setJob(jobRes.value);
      } else {
        setJob(null);
        setLoadError(
          jobRes.reason instanceof Error
            ? jobRes.reason.message
            : 'Unable to load this external opportunity.',
        );
      }

      if (savedRes.status === 'fulfilled') {
        setIsSaved(savedRes.value.some((s) => s.jobId === jobId));
      }

      if (trackedRes.status === 'fulfilled') {
        setTrackedRecord(
          trackedRes.value.find((item) => item.jobId === jobId) ?? null,
        );
      }

      if (profileRes.status === 'fulfilled') {
        setUniversalProfile(profileRes.value);
      }
    } finally {
      setIsLoading(false);
    }
  }, [jobId, uid, isAuthLoading, isProfileLoading]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleToggleSave = async () => {
    if (!uid || !job || isTogglingSave) return;
    setIsTogglingSave(true);
    setActionError(null);
    setActionNotice(null);
    try {
      if (isSaved) {
        await savedJobService.removeSavedExternalJob(uid, job.jobId);
        setIsSaved(false);
        setActionNotice('Removed external opportunity from Saved Jobs.');
      } else {
        await savedJobService.saveExternalJob(uid, job);
        setIsSaved(true);
        setActionNotice('Saved external opportunity to Saved Jobs.');
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to update Saved Jobs.',
      );
    } finally {
      setIsTogglingSave(false);
    }
  };

  return (
    <DashboardLayout
      pageTitle={job?.title ?? 'External Opportunity'}
      breadcrumb="Student Workspace / Job Portal / External Opportunity"
    >
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-3">
          <Link
            to={ROUTES.STUDENT_JOB_MATCHING}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-700 hover:text-indigo-900"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Recruitment Marketplace</span>
          </Link>
        </div>

        {actionNotice && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
          >
            {actionNotice}
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
          >
            {actionError}
          </div>
        )}

        {isLoading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 space-y-4 animate-pulse">
            <div className="h-4 w-40 rounded bg-slate-200" />
            <div className="h-7 w-2/3 rounded bg-slate-200" />
            <div className="h-24 w-full rounded bg-slate-200" />
          </div>
        ) : loadError ? (
          <section className="rounded-xl border border-rose-200 bg-white p-8 text-center space-y-3">
            <AlertCircle className="h-8 w-8 text-rose-700 mx-auto" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Unable to Load External Opportunity
            </h2>
            <p className="text-sm text-slate-600 max-w-lg mx-auto">{loadError}</p>
            <Button type="button" variant="secondary" size="sm" onClick={() => void loadDetail()}>
              Retry
            </Button>
          </section>
        ) : !job ? (
          <section className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-3">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              External opportunity unavailable
            </h2>
            <p className="text-sm text-slate-600">
              This aggregated posting may have expired or been removed from the employer feed.
            </p>
            <Button to={ROUTES.STUDENT_JOB_MATCHING} variant="secondary" size="sm">
              Return to Marketplace
            </Button>
          </section>
        ) : (
          <>
            <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <p className="text-xs font-medium text-sky-800 flex items-center gap-1.5">
                    <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {job.sourceLabel} &middot; External Redirect &middot; {job.employmentType}
                    </span>
                  </p>
                  <h2 className="font-display text-2xl font-bold text-slate-900 break-words">
                    {job.title}
                  </h2>
                  <p className="text-sm font-medium text-slate-700 flex items-center gap-1.5">
                    <Building2 className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                    <span>{job.companyName}</span>
                  </p>
                  <p className="text-xs text-slate-500">{job.attributionText}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={isTogglingSave}
                    onClick={() => void handleToggleSave()}
                  >
                    {isSaved ? (
                      <BookmarkCheck className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                    ) : (
                      <Bookmark className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>{isSaved ? 'Saved' : 'Save Job'}</span>
                  </Button>

                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowAssistant(true)}
                  >
                    <Sparkles className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                    <span>AI Application Prep</span>
                  </Button>

                  <a
                    href={job.applicationUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-800 transition-colors whitespace-nowrap"
                  >
                    <span>Apply on Official Website</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>

                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowTracker(true)}
                  >
                    {trackedRecord ? `Tracked: ${trackedRecord.status}` : 'Track External Application'}
                  </Button>
                </div>
              </div>

              <div className="rounded-lg border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs text-sky-950">
                External job submissions are completed strictly on the employer&apos;s official website. TalentIQ AI never submits external forms automatically; tracker entries remain labeled Student-Reported.
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 border-t border-slate-200 pt-4 text-xs">
                <div>
                  <dt className="text-slate-500 flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Location &amp; Mode</span>
                  </dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {job.location} &middot; {job.workplaceType}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 flex items-center gap-1">
                    <Briefcase className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Experience</span>
                  </dt>
                  <dd className="mt-1 font-medium text-slate-900 tabular-nums">
                    {job.experienceMin !== null
                      ? `${job.experienceMin}${job.experienceMax !== null ? `–${job.experienceMax}` : '+'} yrs`
                      : 'See employer listing'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 flex items-center gap-1">
                    <IndianRupee className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Disclosed Compensation</span>
                  </dt>
                  <dd className="mt-1 font-medium text-slate-900 tabular-nums">
                    {job.salaryVisible ? (
                      formatCompensationSummary({
                        salaryMin: job.salaryMin,
                        salaryMax: job.salaryMax,
                        stipend: null,
                        currency: job.currency ?? 'INR',
                        salaryFrequency: job.salaryFrequency ?? 'Yearly',
                      })
                    ) : (
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        Undisclosed by employer
                      </span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Posted &amp; Deadline</span>
                  </dt>
                  <dd className="mt-1 font-medium text-slate-900 tabular-nums">
                    Posted {formatEpochDate(job.postedAtMs)}
                    {job.applicationDeadlineMs
                      ? ` · Due ${formatEpochDate(job.applicationDeadlineMs)}`
                      : ''}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
              {job.requiredSkills.length > 0 && (
                <div className="space-y-2">
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    Required Skills
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {job.requiredSkills.map((skill) => (
                      <span
                        key={skill}
                        className="rounded-md border border-indigo-200 bg-indigo-50/70 px-2.5 py-1 text-xs font-medium text-indigo-900"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {job.preferredSkills.length > 0 && (
                <div className="space-y-2">
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    Preferred / Bonus Skills
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {job.preferredSkills.map((skill) => (
                      <span
                        key={skill}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2 border-t border-slate-200 pt-4">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Role Description
                </h3>
                <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-line">
                  {job.description}
                </p>
              </div>
            </section>
          </>
        )}
      </div>

      {showAssistant && job && (
        <AiApplicationAssistantModal
          targetType="external"
          jobId={job.jobId}
          universalProfile={universalProfile}
          jobSnapshot={{
            title: job.title,
            companyName: job.companyName,
            location: job.location,
            workplaceType: job.workplaceType,
            employmentType: job.employmentType,
            requiredSkills: job.requiredSkills,
            description: job.description,
          }}
          onClose={() => setShowAssistant(false)}
        />
      )}

      {showTracker && job && (
        <ExternalApplicationTrackerModal
          job={job}
          existingRecord={trackedRecord}
          universalProfile={universalProfile}
          onClose={() => setShowTracker(false)}
          onSaved={(saved) => {
            setTrackedRecord(saved);
            setShowTracker(false);
            setActionNotice(
              `Saved Student-Reported tracker update for "${saved.jobTitle}" (${saved.status}).`,
            );
          }}
        />
      )}
    </DashboardLayout>
  );
}
