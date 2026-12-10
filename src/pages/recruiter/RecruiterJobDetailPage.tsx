import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Edit3,
  PauseCircle,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/recruiter/ConfirmDialog';
import { JobPreviewCard } from '../../components/recruiter/JobPreviewCard';
import { mapFirebaseError } from '../../firebase';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { extractNormalizedJobRequirements } from '../../schemas/jobSchema';
import {
  formatTimestampForDateInput,
  jobRecordToFormValues,
  jobService,
} from '../../services/jobService';
import { JobPostingRecord } from '../../types';
import { ROUTES } from '../../utils/routes';

type DetailAction = 'publish' | 'close' | 'reopen' | 'delete' | null;

export function RecruiterJobDetailPage() {
  const { jobId } = useParams<{ jobId: string }>();
  useDocumentTitle('Job Details — TalentIQ AI');

  const navigate = useNavigate();
  const location = useLocation();
  const {
    userProfile,
    firebaseUser,
    isLoading: isAuthLoading,
    isProfileLoading,
  } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';

  const [job, setJob] = useState<JobPostingRecord | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(() => {
    const state = location.state as { notice?: string } | null;
    return state?.notice ?? null;
  });

  const [pendingAction, setPendingAction] = useState<DetailAction>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isDuplicating, setIsDuplicating] = useState(false);

  const loadJob = useCallback(async () => {
    if (isAuthLoading || isProfileLoading) {
      return;
    }

    if (!uid || !jobId) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);
    try {
      const record = await jobService.getJobById(jobId, true);
      if (!record) {
        setLoadError('Job posting not found.');
        setJob(null);
        return;
      }
      if (record.recruiterId !== uid) {
        setLoadError('You do not have permission to view this job posting.');
        setJob(null);
        return;
      }
      setJob(record);
    } catch (error) {
      setLoadError(mapFirebaseError(error));
    } finally {
      setIsLoading(false);
    }
  }, [uid, jobId, isAuthLoading, isProfileLoading]);

  useEffect(() => {
    void loadJob();
  }, [loadJob]);

  const formPreviewValues = useMemo(
    () => (job ? jobRecordToFormValues(job) : null),
    [job],
  );

  const matchingReadiness = useMemo(
    () => (job ? extractNormalizedJobRequirements(job) : null),
    [job],
  );

  const handleDuplicate = async () => {
    if (!uid || !job || isDuplicating) return;
    setIsDuplicating(true);
    setActionError(null);
    try {
      const copy = await jobService.duplicateJobAsDraft(uid, job);
      navigate(ROUTES.recruiterJobEditPath(copy.jobId), {
        state: { notice: `Duplicated as draft "${copy.title}".` },
      });
    } catch (error) {
      setActionError(mapFirebaseError(error));
    } finally {
      setIsDuplicating(false);
    }
  };

  const handleConfirmAction = async (deadlineOverride?: string) => {
    if (!uid || !job || !pendingAction) return;
    setIsProcessing(true);
    setActionError(null);

    try {
      if (pendingAction === 'publish' && formPreviewValues) {
        const nextValues = deadlineOverride
          ? { ...formPreviewValues, applicationDeadline: deadlineOverride }
          : formPreviewValues;
        const updated = await jobService.publishJob(uid, nextValues, job.jobId);
        setJob(updated);
        setSuccessNotice(`Published "${updated.title}".`);
      } else if (pendingAction === 'close') {
        const updated = await jobService.closeJob(uid, job);
        setJob(updated);
        setSuccessNotice(`Closed "${updated.title}".`);
      } else if (pendingAction === 'reopen') {
        const updated = await jobService.reopenJob(uid, job, deadlineOverride);
        setJob(updated);
        setSuccessNotice(`Reopened "${updated.title}".`);
      } else if (pendingAction === 'delete') {
        await jobService.deleteDraftJob(uid, job);
        navigate(ROUTES.RECRUITER_JOBS, {
          replace: true,
          state: { notice: `Deleted draft "${job.title}".` },
        });
        return;
      }
      setPendingAction(null);
    } catch (error) {
      setActionError(mapFirebaseError(error));
      setPendingAction(null);
    } finally {
      setIsProcessing(false);
    }
  };

  const hasFutureDeadline = Boolean(
    job?.applicationDeadline && job.applicationDeadline.toMillis() > Date.now(),
  );
  const existingDeadlineInput = job
    ? formatTimestampForDateInput(job.applicationDeadline)
    : '';

  return (
    <DashboardLayout
      pageTitle={job ? job.title : 'Job Details'}
      breadcrumb="Recruiter Workspace / Jobs / Detail"
    >
      <div className="space-y-6 max-w-5xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={ROUTES.RECRUITER_JOBS}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Job Management</span>
          </Link>

          {job && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                to={ROUTES.recruiterJobEditPath(job.jobId)}
                variant="secondary"
                size="sm"
              >
                <Edit3 className="h-4 w-4" aria-hidden="true" />
                <span>Edit Job</span>
              </Button>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isDuplicating}
                onClick={() => void handleDuplicate()}
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                <span>{isDuplicating ? 'Duplicating...' : 'Duplicate Draft'}</span>
              </Button>

              {job.effectiveStatus === 'draft' && (
                <>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => setPendingAction('publish')}
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span>Publish Job</span>
                  </Button>
                  <button
                    type="button"
                    onClick={() => setPendingAction('delete')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-sm font-medium text-red-700 hover:bg-red-100 cursor-pointer min-h-10"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    <span>Delete Draft</span>
                  </button>
                </>
              )}

              {job.effectiveStatus === 'published' && (
                <button
                  type="button"
                  onClick={() => setPendingAction('close')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-sm font-medium text-amber-800 hover:bg-amber-100 cursor-pointer min-h-10"
                >
                  <PauseCircle className="h-4 w-4" aria-hidden="true" />
                  <span>Close Job</span>
                </button>
              )}

              {(job.effectiveStatus === 'closed' ||
                job.effectiveStatus === 'expired') && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => setPendingAction('reopen')}
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Reopen Job</span>
                </Button>
              )}
            </div>
          )}
        </div>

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
            {loadError && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void loadJob()}
              >
                Retry
              </Button>
            )}
          </div>
        )}

        {isLoading ? (
          <div className="h-96 rounded-xl border border-slate-200 bg-white animate-pulse" />
        ) : (
          job &&
          formPreviewValues && (
            <div className="space-y-6">
              <JobPreviewCard
                values={formPreviewValues}
                status={job.effectiveStatus}
                ownerView
              />

              {matchingReadiness && (
                <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                    <h3 className="font-display text-sm font-semibold text-slate-900">
                      Structured Requirements Index (Prepared for Stage 3.4 Matching)
                    </h3>
                  </div>
                  <p className="text-xs text-slate-600">
                    Skill keys are normalized identically to the student Skill Gap Analysis inventory without exposing private recruiter compensation.
                  </p>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs pt-1">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <dt className="text-slate-500">Mandatory Keys</dt>
                      <dd className="mt-1 font-mono text-slate-900 break-words">
                        {matchingReadiness.mandatoryTechnicalSkills.join(', ') || 'None'}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <dt className="text-slate-500">Preferred Keys</dt>
                      <dd className="mt-1 font-mono text-slate-900 break-words">
                        {matchingReadiness.preferredTechnicalSkills.join(', ') || 'None'}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <dt className="text-slate-500">Soft Skill Keys</dt>
                      <dd className="mt-1 font-mono text-slate-900 break-words">
                        {matchingReadiness.softSkills.join(', ') || 'None'}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <dt className="text-slate-500">Education &amp; Experience</dt>
                      <dd className="mt-1 font-medium text-slate-900">
                        {matchingReadiness.educationRequirements.minimumEducation} ·{' '}
                        <span className="tabular-nums">
                          {matchingReadiness.experienceRequirements.minYears}–
                          {matchingReadiness.experienceRequirements.maxYears} yrs
                        </span>
                      </dd>
                    </div>
                  </dl>
                </section>
              )}
            </div>
          )
        )}
      </div>

      {job && pendingAction && (
        <ConfirmDialog
          isOpen
          title={
            pendingAction === 'publish'
              ? 'Publish Job Posting'
              : pendingAction === 'close'
                ? 'Close Job Posting'
                : pendingAction === 'reopen'
                  ? 'Reopen Job Posting'
                  : 'Delete Draft Job'
          }
          description={
            pendingAction === 'publish'
              ? `Publish "${job.title}" so verified students can discover the role?`
              : pendingAction === 'close'
                ? `Closing "${job.title}" removes it from student discovery immediately.`
                : pendingAction === 'reopen'
                  ? `Set or confirm a valid future deadline before republishing "${job.title}".`
                  : `Permanently delete unpublished draft "${job.title}"?`
          }
          confirmLabel={
            pendingAction === 'publish'
              ? 'Publish Job'
              : pendingAction === 'close'
                ? 'Close Job'
                : pendingAction === 'reopen'
                  ? 'Republish Job'
                  : 'Delete Draft'
          }
          variant={
            pendingAction === 'close' || pendingAction === 'delete'
              ? 'danger'
              : 'primary'
          }
          isLoading={isProcessing}
          requireDeadlineInput={
            pendingAction === 'reopen' ||
            (pendingAction === 'publish' && !hasFutureDeadline)
          }
          initialDeadlineValue={hasFutureDeadline ? existingDeadlineInput : ''}
          onConfirm={(deadline) => void handleConfirmAction(deadline)}
          onCancel={() => {
            if (!isProcessing) setPendingAction(null);
          }}
        />
      )}
    </DashboardLayout>
  );
}
