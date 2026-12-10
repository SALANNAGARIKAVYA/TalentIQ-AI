import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  EyeOff,
  Save,
  Send,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/recruiter/ConfirmDialog';
import { JobPreviewCard } from '../../components/recruiter/JobPreviewCard';
import { SkillTagInput } from '../../components/recruiter/SkillTagInput';
import { mapFirebaseError } from '../../firebase';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import {
  EDUCATION_LEVELS,
  EMPLOYMENT_TYPES,
  isFutureDeadlineDateString,
  JOB_CATEGORIES,
  JOB_FIELD_LIMITS,
  JobDraftSchema,
  JobPublishSchema,
  normalizeLineItems,
  SALARY_CURRENCIES,
  SALARY_FREQUENCIES,
  WORKPLACE_TYPES,
} from '../../schemas/jobSchema';
import {
  jobRecordToFormValues,
  jobService,
} from '../../services/jobService';
import { recruiterService } from '../../services/recruiterService';
import {
  EducationLevel,
  EmploymentType,
  JobCategory,
  JobFormValues,
  JobStatus,
  SalaryCurrency,
  SalaryFrequency,
  WorkplaceType,
} from '../../types';
import { cn } from '../../utils/cn';
import { ROUTES } from '../../utils/routes';

const WIZARD_STEPS = [
  { id: 'basic', label: 'Basic Info' },
  { id: 'qualifications', label: 'Qualifications' },
  { id: 'compensation', label: 'Compensation' },
  { id: 'description', label: 'Job Description' },
  { id: 'preview', label: 'Preview & Publish' },
] as const;

const TECHNICAL_SUGGESTIONS = [
  'TypeScript',
  'React',
  'Node.js',
  'Python',
  'SQL',
  'PostgreSQL',
  'Docker',
  'AWS',
] as const;

const SOFT_SKILL_SUGGESTIONS = [
  'Communication',
  'Problem Solving',
  'Team Collaboration',
  'Technical Writing',
  'Ownership',
] as const;

const BENEFIT_SUGGESTIONS = [
  'Health Insurance',
  'Flexible Work Hours',
  'Learning & Certification Budget',
  'Performance Bonus',
  'Paid Time Off',
] as const;

const GRADUATION_YEAR_OPTIONS = [
  2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030,
] as const;

function createInitialFormValues(defaultCompanyName = ''): JobFormValues {
  return {
    companyName: defaultCompanyName,
    title: '',
    department: '',
    category: 'Software Engineering',
    employmentType: 'Full-time',
    workplaceType: 'Hybrid',
    location: '',
    vacancies: 1,
    education: "Bachelor's Degree",
    eligibleDegrees: [],
    graduationYears: [],
    experienceMin: 0,
    experienceMax: 2,
    requiredSkills: [],
    preferredSkills: [],
    softSkills: [],
    certifications: [],
    salaryMin: null,
    salaryMax: null,
    stipend: null,
    currency: 'INR',
    salaryFrequency: 'Yearly',
    benefits: [],
    salaryVisible: true,
    description: '',
    responsibilities: [],
    qualifications: [],
    preferredQualifications: [],
    selectionProcess: '',
    applicationDeadline: '',
    additionalInfo: '',
  };
}

function parseNullableNumberInput(raw: string): number | null {
  const cleaned = raw.trim();
  if (cleaned === '') return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

export function RecruiterJobFormPage() {
  const { jobId } = useParams<{ jobId: string }>();
  const isEditMode = Boolean(jobId);
  useDocumentTitle(
    isEditMode ? 'Edit Job Posting — TalentIQ AI' : 'Create Job Posting — TalentIQ AI',
  );

  const navigate = useNavigate();
  const {
    userProfile,
    firebaseUser,
    isLoading: isAuthLoading,
    isProfileLoading,
  } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';

  // Stable session jobId guarantees repeated save/publish clicks never spawn duplicate Firestore docs.
  const sessionJobIdRef = useRef<string>(jobId || jobService.generateJobId());
  const isSubmittingRef = useRef(false);

  const [currentStep, setCurrentStep] = useState(0);
  const [form, setForm] = useState<JobFormValues>(() =>
    createInitialFormValues(userProfile?.companyName ?? ''),
  );
  const [responsibilitiesText, setResponsibilitiesText] = useState('');
  const [qualificationsText, setQualificationsText] = useState('');
  const [preferredQualificationsText, setPreferredQualificationsText] =
    useState('');

  const [existingStatus, setExistingStatus] = useState<JobStatus>('draft');
  const [initialSnapshot, setInitialSnapshot] = useState<string>('');
  const [isLoadingInitial, setIsLoadingInitial] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);

  const [publishConfirmOpen, setPublishConfirmOpen] = useState(false);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);

  const buildSynchronizedForm = useCallback(
    (sourceForm: JobFormValues): JobFormValues => ({
      ...sourceForm,
      responsibilities: normalizeLineItems(
        responsibilitiesText.split('\n'),
        JOB_FIELD_LIMITS.maxResponsibilities,
      ),
      qualifications: normalizeLineItems(
        qualificationsText.split('\n'),
        JOB_FIELD_LIMITS.maxQualifications,
      ),
      preferredQualifications: normalizeLineItems(
        preferredQualificationsText.split('\n'),
        JOB_FIELD_LIMITS.maxQualifications,
      ),
    }),
    [responsibilitiesText, qualificationsText, preferredQualificationsText],
  );

  const loadInitialState = useCallback(async () => {
    if (isAuthLoading || isProfileLoading) {
      return;
    }

    if (!uid) {
      setIsLoadingInitial(false);
      return;
    }

    setIsLoadingInitial(true);
    setLoadError(null);

    try {
      if (isEditMode && jobId) {
        const record = await jobService.getJobById(jobId, true);
        if (!record) {
          setLoadError('Job posting not found.');
          setIsLoadingInitial(false);
          return;
        }
        if (record.recruiterId !== uid) {
          setLoadError('You do not have permission to edit this job posting.');
          setIsLoadingInitial(false);
          return;
        }
        sessionJobIdRef.current = record.jobId;
        const values = jobRecordToFormValues(record);
        setForm(values);
        setResponsibilitiesText(values.responsibilities.join('\n'));
        setQualificationsText(values.qualifications.join('\n'));
        setPreferredQualificationsText(values.preferredQualifications.join('\n'));
        setExistingStatus(record.effectiveStatus);
        setInitialSnapshot(JSON.stringify(values));
      } else {
        const companyProfile = await recruiterService.getCompanyProfile(uid);
        const initialCompanyName =
          companyProfile?.companyName || userProfile?.companyName || '';
        const values = createInitialFormValues(initialCompanyName);
        if (companyProfile?.location) {
          values.location = companyProfile.location;
        }
        setForm(values);
        setResponsibilitiesText('');
        setQualificationsText('');
        setPreferredQualificationsText('');
        setExistingStatus('draft');
        setInitialSnapshot(JSON.stringify(values));
      }
    } catch (error) {
      setLoadError(mapFirebaseError(error));
    } finally {
      setIsLoadingInitial(false);
    }
  }, [uid, isEditMode, jobId, userProfile?.companyName, isAuthLoading, isProfileLoading]);

  useEffect(() => {
    void loadInitialState();
  }, [loadInitialState]);

  const synchronizedForm = useMemo(
    () => buildSynchronizedForm(form),
    [form, buildSynchronizedForm],
  );

  const isDirty = useMemo(() => {
    if (!initialSnapshot || isLoadingInitial) return false;
    return JSON.stringify(synchronizedForm) !== initialSnapshot;
  }, [synchronizedForm, initialSnapshot, isLoadingInitial]);

  useEffect(() => {
    if (!isDirty || isSavingDraft || isPublishing) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty, isSavingDraft, isPublishing]);

  const validateStepFields = (stepIndex: number): boolean => {
    const nextErrors: Record<string, string> = {};
    const current = buildSynchronizedForm(form);

    if (stepIndex === 0) {
      if (current.title.trim().length < JOB_FIELD_LIMITS.titleMin) {
        nextErrors.title = 'Job title must be at least 3 characters.';
      }
      if (current.companyName.trim().length < JOB_FIELD_LIMITS.companyNameMin) {
        nextErrors.companyName = 'Company name is required.';
      }
      if (current.department.trim().length < JOB_FIELD_LIMITS.departmentMin) {
        nextErrors.department = 'Department is required (at least 2 characters).';
      }
      if (current.location.trim().length < JOB_FIELD_LIMITS.locationMin) {
        nextErrors.location = 'Job location is required (at least 2 characters).';
      }
      if (!Number.isInteger(current.vacancies) || current.vacancies < 1) {
        nextErrors.vacancies = 'Vacancies must be a positive whole number.';
      }
    } else if (stepIndex === 1) {
      if (current.experienceMin < 0) {
        nextErrors.experienceMin = 'Minimum experience cannot be negative.';
      }
      if (current.experienceMax < current.experienceMin) {
        nextErrors.experienceMax =
          'Maximum experience must be greater than or equal to minimum experience.';
      }
      if (current.requiredSkills.length === 0) {
        nextErrors.requiredSkills =
          'Add at least 1 mandatory technical skill.';
      }
    } else if (stepIndex === 2) {
      if (current.salaryMin !== null && current.salaryMin < 0) {
        nextErrors.salaryMin = 'Minimum salary cannot be negative.';
      }
      if (current.salaryMax !== null && current.salaryMax < 0) {
        nextErrors.salaryMax = 'Maximum salary cannot be negative.';
      }
      if (
        current.salaryMin !== null &&
        current.salaryMax !== null &&
        current.salaryMin > current.salaryMax
      ) {
        nextErrors.salaryMax =
          'Maximum salary must be greater than or equal to minimum salary.';
      }
      if (current.stipend !== null && current.stipend < 0) {
        nextErrors.stipend = 'Internship stipend cannot be negative.';
      }
      if (
        current.salaryMin === null &&
        current.salaryMax === null &&
        current.stipend === null
      ) {
        nextErrors.salaryMin =
          'Provide a salary range or internship stipend before continuing.';
      }
    } else if (stepIndex === 3) {
      if (current.description.trim().length < JOB_FIELD_LIMITS.descriptionMin) {
        nextErrors.description =
          'Job overview must be at least 30 characters.';
      }
      if (current.responsibilities.length === 0) {
        nextErrors.responsibilities =
          'Add at least 1 key responsibility (one per line).';
      }
      if (current.qualifications.length === 0) {
        nextErrors.qualifications =
          'Add at least 1 required qualification (one per line).';
      }
      if (
        current.selectionProcess.trim().length <
        JOB_FIELD_LIMITS.selectionProcessMin
      ) {
        nextErrors.selectionProcess =
          'Describe the selection process (at least 5 characters).';
      }
      if (!current.applicationDeadline) {
        nextErrors.applicationDeadline = 'Application deadline is required.';
      } else if (!isFutureDeadlineDateString(current.applicationDeadline)) {
        nextErrors.applicationDeadline =
          'Application deadline must be a future date.';
      }
    }

    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleNextStep = () => {
    setSubmitError(null);
    if (!validateStepFields(currentStep)) {
      return;
    }
    setCurrentStep((prev) => Math.min(WIZARD_STEPS.length - 1, prev + 1));
  };

  const handlePrevStep = () => {
    setSubmitError(null);
    setFieldErrors({});
    setCurrentStep((prev) => Math.max(0, prev - 1));
  };

  const handleSaveDraft = async () => {
    if (!uid || isSubmittingRef.current) return;
    setSubmitError(null);
    setFieldErrors({});

    const payload = buildSynchronizedForm(form);
    const parsed = JobDraftSchema.safeParse(payload);
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setFieldErrors(nextErrors);
      setSubmitError(parsed.error.issues[0]?.message ?? 'Fix highlighted draft errors.');
      return;
    }

    isSubmittingRef.current = true;
    setIsSavingDraft(true);
    try {
      const saved = await jobService.saveDraftJob(
        uid,
        parsed.data,
        sessionJobIdRef.current,
      );
      setInitialSnapshot(JSON.stringify(jobRecordToFormValues(saved)));
      navigate(ROUTES.RECRUITER_JOBS, {
        replace: true,
        state: { notice: `Draft "${saved.title}" saved to Firestore.` },
      });
    } catch (error) {
      setSubmitError(mapFirebaseError(error));
    } finally {
      setIsSavingDraft(false);
      isSubmittingRef.current = false;
    }
  };

  const handleRequestPublish = () => {
    setSubmitError(null);
    setFieldErrors({});
    const payload = buildSynchronizedForm(form);
    const parsed = JobPublishSchema.safeParse(payload);
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setFieldErrors(nextErrors);
      setSubmitError(
        parsed.error.issues[0]?.message ??
          'Complete all required fields before publishing.',
      );
      return;
    }
    setPublishConfirmOpen(true);
  };

  const handleConfirmPublish = async () => {
    if (!uid || isSubmittingRef.current) return;
    const payload = buildSynchronizedForm(form);
    const parsed = JobPublishSchema.safeParse(payload);
    if (!parsed.success) {
      setPublishConfirmOpen(false);
      setSubmitError(parsed.error.issues[0]?.message ?? 'Invalid job details.');
      return;
    }

    isSubmittingRef.current = true;
    setIsPublishing(true);
    setSubmitError(null);
    try {
      const published = await jobService.publishJob(
        uid,
        parsed.data,
        sessionJobIdRef.current,
      );
      setInitialSnapshot(JSON.stringify(jobRecordToFormValues(published)));
      setPublishConfirmOpen(false);
      navigate(ROUTES.recruiterJobDetailPath(published.jobId), {
        replace: true,
        state: { notice: `Published "${published.title}".` },
      });
    } catch (error) {
      setPublishConfirmOpen(false);
      setSubmitError(mapFirebaseError(error));
    } finally {
      setIsPublishing(false);
      isSubmittingRef.current = false;
    }
  };

  const handleCancelNavigation = () => {
    if (isDirty) {
      setDiscardConfirmOpen(true);
      return;
    }
    navigate(ROUTES.RECRUITER_JOBS);
  };

  const toggleGraduationYear = (year: number) => {
    setForm((prev) => {
      const exists = prev.graduationYears.includes(year);
      const nextYears = exists
        ? prev.graduationYears.filter((y) => y !== year)
        : [...prev.graduationYears, year].sort((a, b) => a - b);
      return { ...prev, graduationYears: nextYears };
    });
  };

  const canSaveAsDraft = existingStatus === 'draft';
  const primaryPublishLabel =
    existingStatus === 'published'
      ? 'Update Published Job'
      : existingStatus === 'closed' || existingStatus === 'expired'
        ? 'Republish Job'
        : 'Publish Job';

  return (
    <DashboardLayout
      pageTitle={isEditMode ? 'Edit Job Posting' : 'Create Job Posting'}
      breadcrumb={`Recruiter Workspace / Jobs / ${isEditMode ? 'Edit' : 'Create'}`}
    >
      <div className="space-y-6 max-w-4xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleCancelNavigation}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Jobs</span>
          </button>

          {!isLoadingInitial && !loadError && canSaveAsDraft && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isSavingDraft || isPublishing}
              onClick={() => void handleSaveDraft()}
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>{isSavingDraft ? 'Saving Draft...' : 'Save as Draft'}</span>
            </Button>
          )}
        </div>

        {loadError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-5 space-y-3 text-sm text-red-900"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="h-5 w-5 text-red-700 shrink-0" aria-hidden="true" />
              <p>{loadError}</p>
            </div>
            <Link
              to={ROUTES.RECRUITER_JOBS}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-red-800 underline underline-offset-4"
            >
              Return to Job Management
            </Link>
          </div>
        )}

        {isLoadingInitial ? (
          <div className="space-y-4" aria-label="Loading job editor">
            <div className="h-16 rounded-xl border border-slate-200 bg-white animate-pulse" />
            <div className="h-80 rounded-xl border border-slate-200 bg-white animate-pulse" />
          </div>
        ) : (
          !loadError && (
            <>
              {/* Multi-step Progress Indicator */}
              <nav
                aria-label="Job creation progress"
                className="rounded-xl border border-slate-200 bg-white p-4"
              >
                <ol className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {WIZARD_STEPS.map((step, index) => {
                    const isCurrent = index === currentStep;
                    const isCompleted = index < currentStep;
                    return (
                      <li key={step.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setSubmitError(null);
                            setFieldErrors({});
                            setCurrentStep(index);
                          }}
                          aria-current={isCurrent ? 'step' : undefined}
                          className={cn(
                            'w-full flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer',
                            isCurrent
                              ? 'border-indigo-300 bg-indigo-50 text-indigo-900'
                              : isCompleted
                                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:bg-emerald-50'
                                : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100',
                          )}
                        >
                          <span
                            className={cn(
                              'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums',
                              isCurrent
                                ? 'bg-indigo-700 text-white'
                                : isCompleted
                                  ? 'bg-emerald-700 text-white'
                                  : 'bg-slate-200 text-slate-700',
                            )}
                          >
                            {isCompleted ? (
                              <Check className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              index + 1
                            )}
                          </span>
                          <span className="truncate">{step.label}</span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </nav>

              {submitError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
                >
                  <AlertCircle
                    className="h-4 w-4 text-red-700 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{submitError}</span>
                </div>
              )}

              {/* Step Content Card */}
              <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-6">
                {currentStep === 0 && (
                  <div className="space-y-5">
                    <div className="border-b border-slate-100 pb-3">
                      <h2 className="font-display text-lg font-semibold text-slate-900">
                        Step 1 — Basic Information
                      </h2>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Define core role metadata, workplace arrangement, and headcount.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="sm:col-span-2 space-y-1.5">
                        <label
                          htmlFor="job-title"
                          className="block text-sm font-medium text-slate-900"
                        >
                          Job Title <span className="text-red-600">*</span>
                        </label>
                        <input
                          id="job-title"
                          type="text"
                          value={form.title}
                          maxLength={JOB_FIELD_LIMITS.titleMax}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, title: e.target.value }))
                          }
                          placeholder="e.g., Full-Stack Software Engineer"
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                        {fieldErrors.title && (
                          <p className="text-xs text-red-700" role="alert">
                            {fieldErrors.title}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="company-name"
                          className="block text-sm font-medium text-slate-900"
                        >
                          Company Name <span className="text-red-600">*</span>
                        </label>
                        <input
                          id="company-name"
                          type="text"
                          value={form.companyName}
                          maxLength={JOB_FIELD_LIMITS.companyNameMax}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, companyName: e.target.value }))
                          }
                          placeholder="From recruiter company profile"
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                        {fieldErrors.companyName && (
                          <p className="text-xs text-red-700" role="alert">
                            {fieldErrors.companyName}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="department"
                          className="block text-sm font-medium text-slate-900"
                        >
                          Department <span className="text-red-600">*</span>
                        </label>
                        <input
                          id="department"
                          type="text"
                          value={form.department}
                          maxLength={JOB_FIELD_LIMITS.departmentMax}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, department: e.target.value }))
                          }
                          placeholder="e.g., Platform Engineering"
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                        {fieldErrors.department && (
                          <p className="text-xs text-red-700" role="alert">
                            {fieldErrors.department}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="job-category"
                          className="block text-sm font-medium text-slate-900"
                        >
                          Job Category <span className="text-red-600">*</span>
                        </label>
                        <select
                          id="job-category"
                          value={form.category}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              category: e.target.value as JobCategory,
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        >
                          {JOB_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="employment-type"
                          className="block text-sm font-medium text-slate-900"
                        >
                          Employment Type <span className="text-red-600">*</span>
                        </label>
                        <select
                          id="employment-type"
                          value={form.employmentType}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              employmentType: e.target.value as EmploymentType,
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        >
                          {EMPLOYMENT_TYPES.map((type) => (
                            <option key={type} value={type}>
                              {type}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="workplace-type"
                          className="block text-sm font-medium text-slate-900"
                        >
                          Workplace Type <span className="text-red-600">*</span>
                        </label>
                        <select
                          id="workplace-type"
                          value={form.workplaceType}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              workplaceType: e.target.value as WorkplaceType,
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        >
                          {WORKPLACE_TYPES.map((mode) => (
                            <option key={mode} value={mode}>
                              {mode}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="job-location"
                          className="block text-sm font-medium text-slate-900"
                        >
                          Job Location <span className="text-red-600">*</span>
                        </label>
                        <input
                          id="job-location"
                          type="text"
                          value={form.location}
                          maxLength={JOB_FIELD_LIMITS.locationMax}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, location: e.target.value }))
                          }
                          placeholder="e.g., Bengaluru, India"
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                        {fieldErrors.location && (
                          <p className="text-xs text-red-700" role="alert">
                            {fieldErrors.location}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="vacancies"
                          className="block text-sm font-medium text-slate-900"
                        >
                          Number of Vacancies <span className="text-red-600">*</span>
                        </label>
                        <input
                          id="vacancies"
                          type="number"
                          min={1}
                          max={JOB_FIELD_LIMITS.vacanciesMax}
                          step={1}
                          value={form.vacancies}
                          onChange={(e) => {
                            const nextVal = Number(e.target.value);
                            setForm((p) => ({
                              ...p,
                              vacancies: Number.isFinite(nextVal)
                                ? Math.trunc(nextVal)
                                : 1,
                            }));
                          }}
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                        {fieldErrors.vacancies && (
                          <p className="text-xs text-red-700" role="alert">
                            {fieldErrors.vacancies}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {currentStep === 1 && (
                  <div className="space-y-5">
                    <div className="border-b border-slate-100 pb-3">
                      <h2 className="font-display text-lg font-semibold text-slate-900">
                        Step 2 — Qualifications &amp; Skill Requirements
                      </h2>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Separate mandatory technical, preferred technical, and soft skills using consistent Skill Gap normalization.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="education-level"
                          className="block text-sm font-medium text-slate-900"
                        >
                          Minimum Education <span className="text-red-600">*</span>
                        </label>
                        <select
                          id="education-level"
                          value={form.education}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              education: e.target.value as EducationLevel,
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        >
                          {EDUCATION_LEVELS.map((level) => (
                            <option key={level} value={level}>
                              {level}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="experience-min"
                          className="block text-sm font-medium text-slate-900"
                        >
                          Minimum Experience (Years)
                        </label>
                        <input
                          id="experience-min"
                          type="number"
                          min={0}
                          max={60}
                          step="0.5"
                          value={form.experienceMin}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              experienceMin: Number(e.target.value) || 0,
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                        {fieldErrors.experienceMin && (
                          <p className="text-xs text-red-700" role="alert">
                            {fieldErrors.experienceMin}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="experience-max"
                          className="block text-sm font-medium text-slate-900"
                        >
                          Maximum Experience (Years)
                        </label>
                        <input
                          id="experience-max"
                          type="number"
                          min={0}
                          max={60}
                          step="0.5"
                          value={form.experienceMax}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              experienceMax: Number(e.target.value) || 0,
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                        {fieldErrors.experienceMax && (
                          <p className="text-xs text-red-700" role="alert">
                            {fieldErrors.experienceMax}
                          </p>
                        )}
                      </div>
                    </div>

                    <SkillTagInput
                      label="Eligible Degrees (Optional)"
                      values={form.eligibleDegrees}
                      onChange={(vals) =>
                        setForm((p) => ({ ...p, eligibleDegrees: vals }))
                      }
                      maxItems={JOB_FIELD_LIMITS.maxDegrees}
                      placeholder="e.g., B.Tech Computer Science, MCA"
                      suggestions={['B.Tech / B.E.', 'BCA', 'MCA', 'M.Tech', 'B.Sc CS']}
                      dedupeMode="case-insensitive"
                    />

                    <div className="space-y-1.5">
                      <span className="block text-sm font-medium text-slate-900">
                        Eligible Graduation Years (Optional)
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {GRADUATION_YEAR_OPTIONS.map((yr) => {
                          const selected = form.graduationYears.includes(yr);
                          return (
                            <button
                              key={yr}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => toggleGraduationYear(yr)}
                              className={cn(
                                'rounded-md border px-3 py-1.5 text-xs font-mono tabular-nums transition-colors cursor-pointer',
                                selected
                                  ? 'border-indigo-700 bg-indigo-700 text-white'
                                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
                              )}
                            >
                              {yr}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <SkillTagInput
                      label="Required Technical Skills"
                      required
                      values={form.requiredSkills}
                      onChange={(vals) =>
                        setForm((p) => ({ ...p, requiredSkills: vals }))
                      }
                      maxItems={JOB_FIELD_LIMITS.maxSkillsPerBucket}
                      placeholder="Add mandatory skill (e.g., TypeScript, SQL)"
                      helperText="Duplicates are automatically normalized and removed."
                      suggestions={TECHNICAL_SUGGESTIONS}
                      error={fieldErrors.requiredSkills}
                    />

                    <SkillTagInput
                      label="Preferred Technical Skills"
                      values={form.preferredSkills}
                      onChange={(vals) =>
                        setForm((p) => ({ ...p, preferredSkills: vals }))
                      }
                      maxItems={JOB_FIELD_LIMITS.maxSkillsPerBucket}
                      excludedKeys={form.requiredSkills}
                      placeholder="Add nice-to-have skills (e.g., Kubernetes, GraphQL)"
                      suggestions={['Kubernetes', 'GraphQL', 'Redis', 'Terraform']}
                    />

                    <SkillTagInput
                      label="Required Soft Skills"
                      values={form.softSkills}
                      onChange={(vals) =>
                        setForm((p) => ({ ...p, softSkills: vals }))
                      }
                      maxItems={JOB_FIELD_LIMITS.maxSkillsPerBucket}
                      placeholder="Add collaboration or leadership skills"
                      suggestions={SOFT_SKILL_SUGGESTIONS}
                    />

                    <SkillTagInput
                      label="Relevant Certifications (Optional)"
                      values={form.certifications}
                      onChange={(vals) =>
                        setForm((p) => ({ ...p, certifications: vals }))
                      }
                      maxItems={JOB_FIELD_LIMITS.maxCertifications}
                      placeholder="e.g., AWS Certified Developer"
                      dedupeMode="case-insensitive"
                    />
                  </div>
                )}

                {currentStep === 2 && (
                  <div className="space-y-5">
                    <div className="border-b border-slate-100 pb-3">
                      <h2 className="font-display text-lg font-semibold text-slate-900">
                        Step 3 — Compensation &amp; Visibility
                      </h2>
                      <p className="text-xs text-slate-600 mt-0.5">
                        When salary visibility is disabled, figures are stored exclusively in recruiter-only <code className="font-mono">private/compensation</code> and hidden from students.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="currency"
                          className="block text-sm font-medium text-slate-900"
                        >
                          Currency
                        </label>
                        <select
                          id="currency"
                          value={form.currency}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              currency: e.target.value as SalaryCurrency,
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        >
                          {SALARY_CURRENCIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="salary-frequency"
                          className="block text-sm font-medium text-slate-900"
                        >
                          Salary Frequency
                        </label>
                        <select
                          id="salary-frequency"
                          value={form.salaryFrequency}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              salaryFrequency: e.target.value as SalaryFrequency,
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        >
                          {SALARY_FREQUENCIES.map((freq) => (
                            <option key={freq} value={freq}>
                              {freq}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="salary-min"
                          className="block text-sm font-medium text-slate-900"
                        >
                          Minimum Salary
                        </label>
                        <input
                          id="salary-min"
                          type="number"
                          min={0}
                          value={form.salaryMin ?? ''}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              salaryMin: parseNullableNumberInput(e.target.value),
                            }))
                          }
                          placeholder="e.g., 800000"
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                        {fieldErrors.salaryMin && (
                          <p className="text-xs text-red-700" role="alert">
                            {fieldErrors.salaryMin}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="salary-max"
                          className="block text-sm font-medium text-slate-900"
                        >
                          Maximum Salary
                        </label>
                        <input
                          id="salary-max"
                          type="number"
                          min={0}
                          value={form.salaryMax ?? ''}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              salaryMax: parseNullableNumberInput(e.target.value),
                            }))
                          }
                          placeholder="e.g., 1400000"
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                        {fieldErrors.salaryMax && (
                          <p className="text-xs text-red-700" role="alert">
                            {fieldErrors.salaryMax}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5 max-w-sm">
                      <label
                        htmlFor="stipend"
                        className="block text-sm font-medium text-slate-900"
                      >
                        Internship Stipend (Optional / Monthly)
                      </label>
                      <input
                        id="stipend"
                        type="number"
                        min={0}
                        value={form.stipend ?? ''}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            stipend: parseNullableNumberInput(e.target.value),
                          }))
                        }
                        placeholder="e.g., 25000"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                      {fieldErrors.stipend && (
                        <p className="text-xs text-red-700" role="alert">
                          {fieldErrors.stipend}
                        </p>
                      )}
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2">
                      <label className="flex items-start gap-3 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.salaryVisible}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              salaryVisible: e.target.checked,
                            }))
                          }
                          className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
                        />
                        <span className="text-sm text-slate-900">
                          <span className="font-medium block">
                            Display compensation on student-facing job listing
                          </span>
                          <span className="text-xs text-slate-600 block mt-0.5">
                            Uncheck to keep salary figures private in your recruiter-only compensation document while setting visible fields to <code className="font-mono">null</code>.
                          </span>
                        </span>
                      </label>

                      {!form.salaryVisible && (
                        <p className="flex items-center gap-1.5 text-xs font-medium text-indigo-800 pl-7">
                          <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            Private mode active: compensation figures will not be stored on student-readable documents.
                          </span>
                        </p>
                      )}
                    </div>

                    <SkillTagInput
                      label="Benefits & Allowances (Optional)"
                      values={form.benefits}
                      onChange={(vals) => setForm((p) => ({ ...p, benefits: vals }))}
                      maxItems={JOB_FIELD_LIMITS.maxBenefits}
                      placeholder="e.g., Health Insurance, Relocation Support"
                      suggestions={BENEFIT_SUGGESTIONS}
                      dedupeMode="case-insensitive"
                    />
                  </div>
                )}

                {currentStep === 3 && (
                  <div className="space-y-5">
                    <div className="border-b border-slate-100 pb-3">
                      <h2 className="font-display text-lg font-semibold text-slate-900">
                        Step 4 — Job Description &amp; Application Timeline
                      </h2>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Provide clear role expectations, selection stages, and a valid application deadline.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="job-overview"
                        className="block text-sm font-medium text-slate-900"
                      >
                        Job Overview <span className="text-red-600">*</span>
                      </label>
                      <textarea
                        id="job-overview"
                        rows={4}
                        maxLength={JOB_FIELD_LIMITS.descriptionMax}
                        value={form.description}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, description: e.target.value }))
                        }
                        placeholder="Summarize the role scope, team mission, and core impact..."
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                      {fieldErrors.description && (
                        <p className="text-xs text-red-700" role="alert">
                          {fieldErrors.description}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="key-responsibilities"
                          className="block text-sm font-medium text-slate-900"
                        >
                          Key Responsibilities (one per line){' '}
                          <span className="text-red-600">*</span>
                        </label>
                        <textarea
                          id="key-responsibilities"
                          rows={5}
                          value={responsibilitiesText}
                          onChange={(e) => setResponsibilitiesText(e.target.value)}
                          placeholder={'Design and ship TypeScript web modules\nCollaborate with product and QA engineers'}
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                        {fieldErrors.responsibilities && (
                          <p className="text-xs text-red-700" role="alert">
                            {fieldErrors.responsibilities}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="required-qualifications"
                          className="block text-sm font-medium text-slate-900"
                        >
                          Required Qualifications (one per line){' '}
                          <span className="text-red-600">*</span>
                        </label>
                        <textarea
                          id="required-qualifications"
                          rows={5}
                          value={qualificationsText}
                          onChange={(e) => setQualificationsText(e.target.value)}
                          placeholder={'Strong fundamentals in data structures and web APIs\nHands-on experience with relational or NoSQL databases'}
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                        {fieldErrors.qualifications && (
                          <p className="text-xs text-red-700" role="alert">
                            {fieldErrors.qualifications}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="preferred-qualifications"
                        className="block text-sm font-medium text-slate-900"
                      >
                        Preferred Qualifications (Optional, one per line)
                      </label>
                      <textarea
                        id="preferred-qualifications"
                        rows={3}
                        value={preferredQualificationsText}
                        onChange={(e) =>
                          setPreferredQualificationsText(e.target.value)
                        }
                        placeholder="Open-source contributions or production cloud deployments"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="selection-process"
                          className="block text-sm font-medium text-slate-900"
                        >
                          Selection Process <span className="text-red-600">*</span>
                        </label>
                        <textarea
                          id="selection-process"
                          rows={3}
                          maxLength={JOB_FIELD_LIMITS.selectionProcessMax}
                          value={form.selectionProcess}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              selectionProcess: e.target.value,
                            }))
                          }
                          placeholder="e.g., 1. Application review -> 2. Technical assessment -> 3. Panel interview"
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                        {fieldErrors.selectionProcess && (
                          <p className="text-xs text-red-700" role="alert">
                            {fieldErrors.selectionProcess}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="application-deadline"
                          className="block text-sm font-medium text-slate-900"
                        >
                          Application Deadline <span className="text-red-600">*</span>
                        </label>
                        <input
                          id="application-deadline"
                          type="date"
                          value={form.applicationDeadline}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              applicationDeadline: e.target.value,
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                        {fieldErrors.applicationDeadline && (
                          <p className="text-xs text-red-700" role="alert">
                            {fieldErrors.applicationDeadline}
                          </p>
                        )}
                        <p className="text-xs text-slate-500">
                          Must be a future date before publishing.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="additional-info"
                        className="block text-sm font-medium text-slate-900"
                      >
                        Additional Information (Optional)
                      </label>
                      <textarea
                        id="additional-info"
                        rows={2}
                        maxLength={JOB_FIELD_LIMITS.additionalInfoMax}
                        value={form.additionalInfo}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            additionalInfo: e.target.value,
                          }))
                        }
                        placeholder="Work authorization guidance, equipment policy, or equal opportunity statement..."
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                    </div>
                  </div>
                )}

                {currentStep === 4 && (
                  <div className="space-y-5">
                    <div className="border-b border-slate-100 pb-3">
                      <h2 className="font-display text-lg font-semibold text-slate-900">
                        Step 5 — Preview &amp; Publish
                      </h2>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Review the structured student-visible listing and private compensation status before saving or publishing.
                      </p>
                    </div>

                    <JobPreviewCard
                      values={synchronizedForm}
                      status={existingStatus}
                      ownerView
                      onEditStep={(stepIdx) => setCurrentStep(stepIdx)}
                    />
                  </div>
                )}

                {/* Navigation Footer */}
                <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-200">
                  <div className="flex items-center gap-2">
                    {currentStep > 0 && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="md"
                        onClick={handlePrevStep}
                      >
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                        <span>Previous</span>
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="md"
                      onClick={handleCancelNavigation}
                    >
                      Cancel
                    </Button>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2.5">
                    {canSaveAsDraft && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="md"
                        disabled={isSavingDraft || isPublishing}
                        onClick={() => void handleSaveDraft()}
                      >
                        <Save className="h-4 w-4" aria-hidden="true" />
                        <span>{isSavingDraft ? 'Saving...' : 'Save as Draft'}</span>
                      </Button>
                    )}

                    {currentStep < WIZARD_STEPS.length - 1 ? (
                      <Button
                        type="button"
                        variant="primary"
                        size="md"
                        onClick={handleNextStep}
                      >
                        <span>Continue</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="primary"
                        size="md"
                        disabled={isSavingDraft || isPublishing}
                        onClick={handleRequestPublish}
                      >
                        <Send className="h-4 w-4" aria-hidden="true" />
                        <span>{primaryPublishLabel}</span>
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </>
          )
        )}
      </div>

      <ConfirmDialog
        isOpen={publishConfirmOpen}
        title={
          existingStatus === 'published'
            ? 'Update Published Job Posting'
            : 'Confirm Job Publication'
        }
        description={`Ready to publish "${synchronizedForm.title}" for ${synchronizedForm.vacancies} ${synchronizedForm.vacancies === 1 ? 'vacancy' : 'vacancies'} with deadline ${synchronizedForm.applicationDeadline}?`}
        confirmLabel={primaryPublishLabel}
        isLoading={isPublishing}
        onConfirm={() => void handleConfirmPublish()}
        onCancel={() => {
          if (!isPublishing) setPublishConfirmOpen(false);
        }}
      />

      <ConfirmDialog
        isOpen={discardConfirmOpen}
        title="Discard Unsaved Changes?"
        description="You have unsaved changes in this job posting form. Leaving now will discard changes made since your last save."
        confirmLabel="Discard Changes"
        cancelLabel="Continue Editing"
        variant="danger"
        onConfirm={() => {
          setDiscardConfirmOpen(false);
          navigate(ROUTES.RECRUITER_JOBS);
        }}
        onCancel={() => setDiscardConfirmOpen(false)}
      />
    </DashboardLayout>
  );
}
