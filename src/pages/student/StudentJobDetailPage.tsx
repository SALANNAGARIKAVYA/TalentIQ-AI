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
  EyeOff,
  GraduationCap,
  IndianRupee,
  MapPin,
  Send,
  Sparkles,
  Users,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { ApplicationStatusBadge } from '../../components/applications/ApplicationStatusBadge';
import { InternalApplicationModal } from '../../components/applications/InternalApplicationModal';
import { formatCompensationSummary } from '../../components/recruiter/JobPreviewCard';
import {
  classifyFirebaseError,
  getFirebaseErrorLabel,
  mapFirebaseError,
} from '../../firebase';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { applicationService } from '../../services/applicationService';
import { jobService } from '../../services/jobService';
import { savedJobService } from '../../services/savedJobService';
import { JobApplicationRecord, JobPostingRecord } from '../../types';
import { ROUTES } from '../../utils/routes';

export function StudentJobDetailPage() {
  const { jobId = '' } = useParams<{ jobId: string }>();
  const {
    userProfile,
    firebaseUser,
    isLoading: isAuthLoading,
    isProfileLoading,
  } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';

  const [job, setJob] = useState<JobPostingRecord | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [existingApplication, setExistingApplication] =
    useState<JobApplicationRecord | null>(null);
  const [showApplyModal, setShowApplyModal] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<{
    categoryLabel: string;
    message: string;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [isTogglingSave, setIsTogglingSave] = useState(false);

  useDocumentTitle(
    job ? `${job.title} — TalentIQ AI` : 'Job Details — TalentIQ AI',
  );

  const loadJobDetail = useCallback(async () => {
    if (isAuthLoading || isProfileLoading) {
      return;
    }

    if (!jobId.trim()) {
      setJob(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);
    setActionError(null);
    try {
      const [jobResult, savedResult, appsResult] = await Promise.allSettled([
        jobService.getPublishedJobForStudentById(jobId),
        uid ? savedJobService.isJobSaved(uid, jobId) : Promise.resolve(false),
        uid ? applicationService.getStudentApplications().catch(() => []) : Promise.resolve([]),
      ]);

      if (jobResult.status === 'fulfilled') {
        setJob(jobResult.value);
      } else {
        setJob(null);
        setLoadError({
          categoryLabel: getFirebaseErrorLabel(
            classifyFirebaseError(jobResult.reason),
          ),
          message: mapFirebaseError(jobResult.reason),
        });
      }

      if (savedResult.status === 'fulfilled') {
        setIsSaved(savedResult.value);
      } else {
        setIsSaved(false);
        if (jobResult.status === 'fulfilled' && jobResult.value) {
          setActionError(
            `Unable to verify saved bookmark status (${mapFirebaseError(savedResult.reason)}).`,
          );
        }
      }

      if (appsResult.status === 'fulfilled') {
        const matched =
          appsResult.value.find((item) => item.jobId === jobId) ?? null;
        setExistingApplication(matched);
      } else {
        setExistingApplication(null);
      }
    } finally {
      setIsLoading(false);
    }
  }, [jobId, uid, isAuthLoading, isProfileLoading]);

  useEffect(() => {
    void loadJobDetail();
  }, [loadJobDetail]);

  const handleToggleSave = async () => {
    if (!uid || !job || isTogglingSave) return;
    setIsTogglingSave(true);
    setActionError(null);
    setActionNotice(null);

    try {
      if (isSaved) {
        await savedJobService.removeSavedJob(uid, job.jobId);
        setIsSaved(false);
        setActionNotice('Removed this role from your Saved Jobs list.');
      } else {
        await savedJobService.saveJob(uid, job);
        setIsSaved(true);
        setActionNotice('Saved this role to your Saved Jobs list.');
      }
    } catch (error) {
      setActionError(mapFirebaseError(error));
    } finally {
      setIsTogglingSave(false);
    }
  };

  const deadlineDateLabel = job?.applicationDeadline
    ? job.applicationDeadline.toDate().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      })
    : 'Not specified';

  const deadlineDaysRemaining = job?.applicationDeadline
    ? Math.ceil(
        (job.applicationDeadline.toMillis() - Date.now()) /
          (1000 * 60 * 60 * 24),
      )
    : null;

  return (
    <DashboardLayout
      pageTitle="Job Details"
      breadcrumb="Student Workspace / Job Portal / Role Details"
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={ROUTES.STUDENT_JOB_MATCHING}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-indigo-700 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Job Portal</span>
          </Link>
        </div>

        {isLoading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 space-y-4 animate-pulse">
            <div className="h-5 w-36 rounded bg-slate-200" />
            <div className="h-8 w-2/3 rounded bg-slate-200" />
            <div className="h-4 w-1/2 rounded bg-slate-200" />
            <div className="h-32 w-full rounded bg-slate-100" />
          </div>
        ) : loadError ? (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-sm text-rose-900"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="h-5 w-5 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-rose-950">
                  {loadError.categoryLabel}
                </p>
                <p>{loadError.message}</p>
              </div>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void loadJobDetail()}
            >
              Retry
            </Button>
          </div>
        ) : !job ? (
          <section className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
            <h2 className="font-display text-xl font-semibold text-slate-900">
              Job Posting Unavailable
            </h2>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              This job posting either does not exist, has not been published yet, has been closed by the employer, or has passed its application deadline.
            </p>
            <div className="pt-2">
              <Button to={ROUTES.STUDENT_JOB_MATCHING} variant="primary" size="sm">
                Return to Available Jobs
              </Button>
            </div>
          </section>
        ) : (
          <>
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

            {/* Main Header Card */}
            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="border-b border-slate-200 bg-slate-50/70 p-6 space-y-4">
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <p className="text-xs font-medium text-indigo-700">
                      {job.category} &middot; {job.employmentType}
                    </p>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 break-words">
                      {job.title}
                    </h1>
                    <p className="text-sm text-slate-700 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="inline-flex items-center gap-1.5 font-medium text-slate-900">
                        <Building2 className="h-4 w-4 text-slate-500" aria-hidden="true" />
                        <span>{job.companyName}</span>
                      </span>
                      {job.department && (
                        <span className="text-slate-500">&middot; {job.department}</span>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    {existingApplication ? (
                      <Link
                        to={ROUTES.STUDENT_MY_APPLICATIONS}
                        className="inline-flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 transition-colors"
                      >
                        <span>Applied ({existingApplication.status})</span>
                      </Link>
                    ) : (
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => setShowApplyModal(true)}
                      >
                        <Send className="h-4 w-4" aria-hidden="true" />
                        <span>Apply Directly</span>
                      </Button>
                    )}

                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleToggleSave()}
                      disabled={isTogglingSave}
                    >
                      {isSaved ? (
                        <BookmarkCheck className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                      ) : (
                        <Bookmark className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>
                        {isTogglingSave
                          ? 'Updating...'
                          : isSaved
                            ? 'Remove Saved Job'
                            : 'Save Job'}
                      </span>
                    </Button>
                  </div>
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-slate-200 text-xs">
                  <div className="flex items-start gap-2">
                    <MapPin className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <dt className="text-slate-500">Location &amp; Mode</dt>
                      <dd className="mt-0.5 font-medium text-slate-900">
                        {job.location} &middot; {job.workplaceType}
                      </dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <Briefcase className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <dt className="text-slate-500">Experience Range</dt>
                      <dd className="mt-0.5 font-medium text-slate-900 tabular-nums">
                        {job.experienceMin === 0 && job.experienceMax === 0
                          ? 'Fresher / Entry-level (0 yrs)'
                          : `${job.experienceMin} – ${job.experienceMax} yrs`}
                      </dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <Users className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <dt className="text-slate-500">Open Vacancies</dt>
                      <dd className="mt-0.5 font-medium text-slate-900 tabular-nums">
                        {job.vacancies} {job.vacancies === 1 ? 'opening' : 'openings'}
                      </dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <Calendar className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <dt className="text-slate-500">Application Deadline</dt>
                      <dd className="mt-0.5 font-medium text-slate-900 tabular-nums">
                        {deadlineDateLabel}
                        {deadlineDaysRemaining !== null
                          ? ` (${
                              deadlineDaysRemaining <= 0
                                ? 'Closing today'
                                : deadlineDaysRemaining === 1
                                  ? '1 day left'
                                  : `${deadlineDaysRemaining} days left`
                            })`
                          : ''}
                      </dd>
                    </div>
                  </div>
                </dl>
              </div>

              {/* Body Sections */}
              <div className="p-6 space-y-6">
                {/* Stage 3.4 Live AI Matching + Stage 3.5 Callout */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-4 flex flex-col justify-between gap-2.5">
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-indigo-950 flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                        <span>AI Job Matching (Live — Stage 3.4)</span>
                      </p>
                      <p className="text-xs text-slate-700 leading-relaxed">
                        Compare this role against your saved resume analysis for weighted compatibility scoring, eligibility checks, and AI insights.
                      </p>
                    </div>
                    <div>
                      <Link
                        to={ROUTES.STUDENT_AI_JOB_MATCHING}
                        state={{ preselectedJobId: job.jobId }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900 underline underline-offset-4"
                      >
                        Check My AI Match Score
                      </Link>
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 flex flex-col justify-between gap-2.5">
                    {existingApplication ? (
                      <>
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-slate-900">
                              Direct Application Submitted
                            </p>
                            <ApplicationStatusBadge status={existingApplication.status} />
                          </div>
                          <p className="text-xs text-slate-600 leading-relaxed">
                            Your direct application was submitted with resume{' '}
                            <strong>{existingApplication.resumeReference.fileName}</strong>. Track recruiter-confirmed updates or manage withdrawal from My Applications.
                          </p>
                        </div>
                        <div>
                          <Link
                            to={ROUTES.STUDENT_MY_APPLICATIONS}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900 underline underline-offset-4"
                          >
                            View Application in My Applications
                          </Link>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="space-y-1">
                          <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                            <Send className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                            <span>Direct TalentIQ Application (Live — Stage 3.5)</span>
                          </p>
                          <p className="text-xs text-slate-600 leading-relaxed">
                            Apply directly inside TalentIQ AI using your pre-populated profile, private PDF resume upload or saved resume profile, and recruiter consent controls.
                          </p>
                        </div>
                        <div>
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={() => setShowApplyModal(true)}
                          >
                            Apply Directly Now
                          </Button>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Compensation & Benefits */}
                <section className="space-y-2.5 border-t border-slate-200 pt-5">
                  <h2 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <IndianRupee className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                    <span>Compensation &amp; Benefits</span>
                  </h2>
                  {job.salaryVisible ? (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm font-medium text-slate-900 tabular-nums">
                      {formatCompensationSummary({
                        salaryMin: job.salaryMin,
                        salaryMax: job.salaryMax,
                        stipend: job.stipend,
                        currency: job.currency,
                        salaryFrequency: job.salaryFrequency,
                      })}
                    </div>
                  ) : (
                    <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
                      <EyeOff
                        className="h-4 w-4 text-slate-500 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>
                        Compensation undisclosed by employer. Compensation details will be shared directly during the hiring process.
                      </span>
                    </div>
                  )}

                  {job.benefits.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {job.benefits.map((benefit) => (
                        <span
                          key={benefit}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700"
                        >
                          {benefit}
                        </span>
                      ))}
                    </div>
                  )}
                </section>

                {/* Skills & Academic Eligibility */}
                <section className="space-y-4 border-t border-slate-200 pt-5">
                  <h2 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <GraduationCap className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                    <span>Required Skills &amp; Academic Eligibility</span>
                  </h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
                      <p className="text-slate-500">Minimum Education</p>
                      <p className="font-medium text-slate-900">{job.education}</p>
                      {job.eligibleDegrees.length > 0 && (
                        <p className="text-slate-600">
                          Eligible Degrees: {job.eligibleDegrees.join(', ')}
                        </p>
                      )}
                      {job.graduationYears.length > 0 && (
                        <p className="text-slate-600 tabular-nums">
                          Graduation Years: {job.graduationYears.join(', ')}
                        </p>
                      )}
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
                      <p className="text-slate-500">Certifications</p>
                      <p className="font-medium text-slate-900">
                        {job.certifications.length > 0
                          ? job.certifications.join(', ')
                          : 'No specific certification required'}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <p className="text-xs font-medium text-slate-700 mb-1.5">
                        Required Technical Skills ({job.requiredSkills.length})
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {job.requiredSkills.map((skill) => (
                          <span
                            key={skill}
                            className="rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-900"
                          >
                            {skill}
                          </span>
                        ))}
                      </div>
                    </div>

                    {job.preferredSkills.length > 0 && (
                      <div>
                        <p className="text-xs font-medium text-slate-700 mb-1.5">
                          Preferred Technical Skills ({job.preferredSkills.length})
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {job.preferredSkills.map((skill) => (
                            <span
                              key={skill}
                              className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-800"
                            >
                              {skill}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {job.softSkills.length > 0 && (
                      <div>
                        <p className="text-xs font-medium text-slate-700 mb-1.5">
                          Required Soft Skills ({job.softSkills.length})
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {job.softSkills.map((skill) => (
                            <span
                              key={skill}
                              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700"
                            >
                              {skill}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </section>

                {/* Role Description & Hiring Process */}
                <section className="space-y-4 border-t border-slate-200 pt-5">
                  <h2 className="font-display text-sm font-semibold text-slate-900">
                    Role Overview &amp; Hiring Process
                  </h2>

                  <div className="space-y-1.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Job Description
                    </h3>
                    <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-line">
                      {job.description}
                    </p>
                  </div>

                  {job.responsibilities.length > 0 && (
                    <div className="space-y-1.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Key Responsibilities
                      </h3>
                      <ul className="list-disc pl-5 space-y-1 text-sm text-slate-700">
                        {job.responsibilities.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {job.qualifications.length > 0 && (
                    <div className="space-y-1.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Required Qualifications
                      </h3>
                      <ul className="list-disc pl-5 space-y-1 text-sm text-slate-700">
                        {job.qualifications.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {job.preferredQualifications.length > 0 && (
                    <div className="space-y-1.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Preferred Qualifications
                      </h3>
                      <ul className="list-disc pl-5 space-y-1 text-sm text-slate-700">
                        {job.preferredQualifications.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {job.selectionProcess && (
                    <div className="space-y-1.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Selection Process
                      </h3>
                      <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-line">
                        {job.selectionProcess}
                      </p>
                    </div>
                  )}

                  {job.additionalInfo && (
                    <div className="space-y-1.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Additional Information
                      </h3>
                      <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-line">
                        {job.additionalInfo}
                      </p>
                    </div>
                  )}
                </section>

                {/* Company Information Section (strictly public fields from jobs/{jobId}) */}
                <section className="space-y-3 border-t border-slate-200 pt-5">
                  <h2 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                    <span>Company Information</span>
                  </h2>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <dt className="text-slate-500">Organization</dt>
                      <dd className="mt-1 font-medium text-slate-900">
                        {job.companyName}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <dt className="text-slate-500">Hiring Department</dt>
                      <dd className="mt-1 font-medium text-slate-900">
                        {job.department || 'General'}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <dt className="text-slate-500">Role Category</dt>
                      <dd className="mt-1 font-medium text-slate-900">
                        {job.category}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <dt className="text-slate-500">Job Location</dt>
                      <dd className="mt-1 font-medium text-slate-900">
                        {job.location} ({job.workplaceType})
                      </dd>
                    </div>
                  </dl>
                </section>
              </div>
            </section>
          </>
        )}
      </div>

      {showApplyModal && job && (
        <InternalApplicationModal
          job={job}
          onClose={() => setShowApplyModal(false)}
          onSubmitted={(created) => {
            setExistingApplication(created);
            setShowApplyModal(false);
            setActionNotice(
              `Submitted your direct application for "${job.title}". Track updates in My Applications.`,
            );
          }}
        />
      )}
    </DashboardLayout>
  );
}
