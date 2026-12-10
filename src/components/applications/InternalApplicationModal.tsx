import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Lock,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { Button } from '../Button';
import { AiApplicationAssistantModal } from './AiApplicationAssistantModal';
import {
  APPLICATION_AVAILABILITY_OPTIONS,
  MAX_APPLICATION_RESUME_BYTES,
  SubmitInternalApplicationRequestSchema,
  evaluateMandatoryJobEligibility,
  formatApplicationValidationError,
  normalizeApplicationSkillsInput,
} from '../../schemas/applicationSchema';
import { applicationService } from '../../services/applicationService';
import { resumeService } from '../../services/resumeService';
import { universalProfileService } from '../../services/universalProfileService';
import type {
  ApplicationAvailability,
  JobApplicationRecord,
  JobPostingRecord,
  ResumeAnalysisRecord,
  ResumeReferenceMode,
  UniversalStudentProfileRecord,
} from '../../types';
import { useAuth } from '../../hooks/useAuth';

interface InternalApplicationModalProps {
  job: JobPostingRecord;
  onClose: () => void;
  onSubmitted: (application: JobApplicationRecord) => void;
}

export function InternalApplicationModal({
  job,
  onClose,
  onSubmitted,
}: InternalApplicationModalProps) {
  const { userProfile, firebaseUser } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';

  const [savedResumes, setSavedResumes] = useState<ResumeAnalysisRecord[]>([]);
  const [universalProfile, setUniversalProfile] =
    useState<UniversalStudentProfileRecord | null>(null);
  const [isLoadingContext, setIsLoadingContext] = useState(true);
  const [showAiAssistant, setShowAiAssistant] = useState(false);
  const [syncBackToUniversalProfile, setSyncBackToUniversalProfile] =
    useState(false);

  const [fullName, setFullName] = useState(
    userProfile?.fullName || firebaseUser?.displayName || '',
  );
  const [email, setEmail] = useState(
    userProfile?.email || firebaseUser?.email || '',
  );
  const [contactNumber, setContactNumber] = useState('');
  const [university, setUniversity] = useState(userProfile?.institution || '');
  const [degreeSpecialization, setDegreeSpecialization] = useState('');
  const [graduationYear, setGraduationYear] = useState<string>('2026');
  const [skillsInput, setSkillsInput] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [linkedInUrl, setLinkedInUrl] = useState('');
  const [coverLetter, setCoverLetter] = useState('');
  const [availability, setAvailability] =
    useState<ApplicationAvailability>('Immediately');
  const [consentChecked, setConsentChecked] = useState(false);

  const [resumeMode, setResumeMode] =
    useState<ResumeReferenceMode>('saved_analysis');
  const [selectedResumeAnalysisId, setSelectedResumeAnalysisId] = useState('');
  const [uploadedPdf, setUploadedPdf] = useState<{
    fileName: string;
    sizeBytes: number;
    base64: string;
  } | null>(null);
  const [resumeFileError, setResumeFileError] = useState<string | null>(null);

  const [step, setStep] = useState<'form' | 'review'>('form');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    if (!uid) {
      setIsLoadingContext(false);
      return;
    }

    Promise.allSettled([
      resumeService.getResumeAnalysisHistory(uid).catch(() => []),
      universalProfileService.getUniversalProfile(uid).catch(() => null),
    ])
      .then(([resumesRes, profRes]) => {
        if (!active) return;
        const reports =
          resumesRes.status === 'fulfilled' ? resumesRes.value : [];
        const prof = profRes.status === 'fulfilled' ? profRes.value : null;
        setSavedResumes(reports);
        setUniversalProfile(prof);

        if (prof) {
          if (prof.fullName) setFullName(prof.fullName);
          if (prof.email) setEmail(prof.email);
          if (prof.contactNumber) setContactNumber(prof.contactNumber);
          if (prof.university) setUniversity(prof.university);
          if (prof.degreeSpecialization) {
            setDegreeSpecialization(prof.degreeSpecialization);
          }
          if (prof.graduationYear) {
            setGraduationYear(String(prof.graduationYear));
          }
          if (prof.technicalSkills.length > 0) {
            setSkillsInput(prof.technicalSkills.join(', '));
          }
          if (prof.portfolioUrl) setPortfolioUrl(prof.portfolioUrl);
          if (prof.githubUrl) setGithubUrl(prof.githubUrl);
          if (prof.linkedInUrl) setLinkedInUrl(prof.linkedInUrl);
          if (prof.availability) setAvailability(prof.availability);
        } else {
          setSyncBackToUniversalProfile(true);
        }

        if (reports.length > 0) {
          const preferred =
            prof?.preferredResumeAnalysisId &&
            reports.some((r) => r.analysisId === prof.preferredResumeAnalysisId)
              ? reports.find(
                  (r) => r.analysisId === prof.preferredResumeAnalysisId,
                ) ?? reports[0]
              : reports[0];

          setSelectedResumeAnalysisId(preferred.analysisId);
          setResumeMode('saved_analysis');

          const combinedSkills = Array.from(
            new Set([
              ...preferred.results.technicalSkills,
              ...preferred.results.matchingSkills,
            ]),
          ).slice(0, 15);
          if (combinedSkills.length > 0) {
            setSkillsInput((prev) => prev || combinedSkills.join(', '));
          }
          if (preferred.results.educationSummary) {
            setDegreeSpecialization((prev) =>
              prev || preferred.results.educationSummary.slice(0, 110),
            );
          }
        } else {
          setResumeMode('uploaded_pdf');
        }
      })
      .catch(() => {
        if (!active) return;
        setResumeMode('uploaded_pdf');
      })
      .finally(() => {
        if (active) setIsLoadingContext(false);
      });

    return () => {
      active = false;
    };
  }, [uid]);

  const parsedGraduationYear = Number(graduationYear);
  const normalizedSkills = useMemo(
    () => normalizeApplicationSkillsInput(skillsInput),
    [skillsInput],
  );

  const eligibilityPreview = useMemo(() => {
    return evaluateMandatoryJobEligibility({
      job: {
        eligibleDegrees: job.eligibleDegrees,
        graduationYears: job.graduationYears,
        education: job.education,
        applicationDeadlineMs: job.applicationDeadline?.toMillis() ?? null,
        status: job.status,
      },
      applicant: {
        degreeSpecialization,
        graduationYear: Number.isInteger(parsedGraduationYear)
          ? parsedGraduationYear
          : 0,
      },
    });
  }, [job, degreeSpecialization, parsedGraduationYear]);

  const selectedSavedReport = useMemo(
    () =>
      savedResumes.find((r) => r.analysisId === selectedResumeAnalysisId) ??
      null,
    [savedResumes, selectedResumeAnalysisId],
  );

  const handlePdfSelect = async (file: File | null) => {
    setResumeFileError(null);
    setValidationError(null);
    if (!file) {
      setUploadedPdf(null);
      return;
    }

    try {
      const processed = await applicationService.readAndValidatePdfFile(file);
      setUploadedPdf(processed);
      setResumeMode('uploaded_pdf');
    } catch (err) {
      setUploadedPdf(null);
      setResumeFileError(
        err instanceof Error ? err.message : 'Invalid PDF file selected.',
      );
    }
  };

  const buildSubmissionPayload = () => {
    const resumePayload =
      resumeMode === 'uploaded_pdf'
        ? {
            mode: 'uploaded_pdf' as const,
            fileName: uploadedPdf?.fileName ?? '',
            mimeType: 'application/pdf' as const,
            sizeBytes: uploadedPdf?.sizeBytes ?? 0,
            resumeAnalysisId: selectedSavedReport?.analysisId ?? null,
            resumeScore: selectedSavedReport?.results.overallScore ?? null,
            targetRole: selectedSavedReport?.targetRole ?? null,
            uploadedPdfBase64: uploadedPdf?.base64 ?? '',
          }
        : {
            mode: 'saved_analysis' as const,
            fileName: selectedSavedReport?.fileName ?? 'resume.pdf',
            mimeType: 'application/pdf' as const,
            sizeBytes: 0,
            resumeAnalysisId: selectedSavedReport?.analysisId ?? null,
            resumeScore: selectedSavedReport?.results.overallScore ?? null,
            targetRole: selectedSavedReport?.targetRole ?? null,
          };

    return {
      jobId: job.jobId,
      applicantDetails: {
        fullName,
        email,
        contactNumber,
        university,
        degreeSpecialization,
        graduationYear: Number.isInteger(parsedGraduationYear)
          ? parsedGraduationYear
          : 0,
        relevantSkills: normalizedSkills,
        portfolioUrl,
        githubUrl,
        linkedInUrl,
        availability,
        consentSharedWithRecruiter: consentChecked as true,
      },
      resume: resumePayload,
      coverLetter,
    };
  };

  const handleProceedToReview = (e: FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    setSubmitError(null);

    const payload = buildSubmissionPayload();
    const check = SubmitInternalApplicationRequestSchema.safeParse(payload);
    if (!check.success) {
      setValidationError(formatApplicationValidationError(check.error));
      return;
    }

    if (!eligibilityPreview.eligible) {
      setValidationError(eligibilityPreview.reasons.join(' '));
      return;
    }

    setStep('review');
  };

  const handleFinalSubmit = async () => {
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      const payload = buildSubmissionPayload();
      const created = await applicationService.submitInternalApplication(payload);

      if (syncBackToUniversalProfile && uid) {
        universalProfileService
          .saveUniversalProfile(uid, {
            fullName: fullName.trim(),
            email: email.trim(),
            contactNumber: contactNumber.trim(),
            location: universalProfile?.location ?? '',
            university: university.trim(),
            degreeSpecialization: degreeSpecialization.trim(),
            graduationYear: Number.isInteger(parsedGraduationYear)
              ? parsedGraduationYear
              : null,
            cgpa: universalProfile?.cgpa ?? null,
            cgpaScale: universalProfile?.cgpaScale ?? '10',
            technicalSkills: normalizedSkills,
            softSkills: universalProfile?.softSkills ?? [],
            academicProjects: universalProfile?.academicProjects ?? [],
            certifications: universalProfile?.certifications ?? [],
            internshipExperience: universalProfile?.internshipExperience ?? [],
            preferredResumeAnalysisId:
              selectedSavedReport?.analysisId ??
              universalProfile?.preferredResumeAnalysisId ??
              null,
            portfolioUrl: portfolioUrl.trim(),
            githubUrl: githubUrl.trim(),
            linkedInUrl: linkedInUrl.trim(),
            preferredRoles: universalProfile?.preferredRoles ?? [],
            preferredLocations: universalProfile?.preferredLocations ?? [],
            availability,
          })
          .catch(() => {
            // Non-blocking sync back
          });
      }

      onSubmitted(created);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Unable to submit application. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Apply directly for ${job.title}`}
    >
      <div className="my-8 flex max-h-[90vh] w-full max-w-3xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-indigo-700">
              TalentIQ Easy Apply &middot; Verified Internal Posting
            </p>
            <h2 className="font-display text-lg font-bold text-slate-900 truncate">
              {job.title} — {job.companyName}
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {step === 'form'
                ? universalProfile
                  ? 'Step 1 of 2: Pre-filled from your Universal Student Profile. Review, refine, and attach your resume.'
                  : 'Step 1 of 2: Review pre-filled details, attach your PDF resume, and check eligibility.'
                : 'Step 2 of 2: Confirm application summary before sending to recruiter'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close application form"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {validationError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm text-rose-900 flex items-start gap-2.5"
            >
              <AlertCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{validationError}</span>
            </div>
          )}

          {submitError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm text-rose-900 flex items-start gap-2.5"
            >
              <AlertCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          )}

          {!eligibilityPreview.eligible && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 text-amber-800 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold">Mandatory Eligibility Check</p>
                <p>{eligibilityPreview.reasons.join(' ')}</p>
              </div>
            </div>
          )}

          {step === 'form' ? (
            <form id="internal-application-form" onSubmit={handleProceedToReview} className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/50 px-4 py-3">
                <p className="text-xs text-slate-700">
                  Need help tailoring your cover letter or preparing for role-specific questions?
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowAiAssistant(true)}
                >
                  <Sparkles className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                  <span>AI Application Assistant</span>
                </Button>
              </div>

              {/* Academic & Contact Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="app-full-name" className="block text-xs font-medium text-slate-700 mb-1">
                    Full Name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="app-full-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  />
                </div>

                <div>
                  <label htmlFor="app-email" className="block text-xs font-medium text-slate-700 mb-1">
                    Email Address <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="app-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  />
                </div>

                <div>
                  <label htmlFor="app-phone" className="block text-xs font-medium text-slate-700 mb-1">
                    Contact Number <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="app-phone"
                    type="tel"
                    required
                    placeholder="+91 98765 43210"
                    value={contactNumber}
                    onChange={(e) => setContactNumber(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  />
                </div>

                <div>
                  <label htmlFor="app-university" className="block text-xs font-medium text-slate-700 mb-1">
                    University / Institution <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="app-university"
                    type="text"
                    required
                    value={university}
                    onChange={(e) => setUniversity(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  />
                </div>

                <div>
                  <label htmlFor="app-degree" className="block text-xs font-medium text-slate-700 mb-1">
                    Degree &amp; Specialization <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="app-degree"
                    type="text"
                    required
                    placeholder="e.g. B.Tech Computer Science"
                    value={degreeSpecialization}
                    onChange={(e) => setDegreeSpecialization(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="app-grad-year" className="block text-xs font-medium text-slate-700 mb-1">
                      Graduation Year <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="app-grad-year"
                      type="number"
                      min={2005}
                      max={2035}
                      required
                      value={graduationYear}
                      onChange={(e) => setGraduationYear(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                    />
                  </div>
                  <div>
                    <label htmlFor="app-availability" className="block text-xs font-medium text-slate-700 mb-1">
                      Availability <span className="text-rose-600">*</span>
                    </label>
                    <select
                      id="app-availability"
                      value={availability}
                      onChange={(e) =>
                        setAvailability(e.target.value as ApplicationAvailability)
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                    >
                      {APPLICATION_AVAILABILITY_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Relevant Skills */}
              <div>
                <label htmlFor="app-skills" className="block text-xs font-medium text-slate-700 mb-1">
                  Relevant Skills (comma-separated) <span className="text-rose-600">*</span>
                </label>
                <input
                  id="app-skills"
                  type="text"
                  required
                  placeholder="TypeScript, React, Node.js, SQL"
                  value={skillsInput}
                  onChange={(e) => setSkillsInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                />
                {normalizedSkills.length > 0 && (
                  <p className="mt-1.5 text-xs text-slate-600">
                    Parsed skills ({normalizedSkills.length}): {normalizedSkills.join(' · ')}
                  </p>
                )}
              </div>

              {/* Resume Upload or Selection */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div>
                  <p className="text-xs font-semibold text-slate-900">
                    Resume Selection or Private PDF Upload <span className="text-rose-600">*</span>
                  </p>
                  <p className="text-xs text-slate-600">
                    Uploaded PDFs are encrypted in transit and stored in access-controlled storage accessible strictly to you and this job&apos;s recruiter.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={savedResumes.length === 0}
                    onClick={() => setResumeMode('saved_analysis')}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                      resumeMode === 'saved_analysis'
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-900'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Use Saved Resume Profile ({savedResumes.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setResumeMode('uploaded_pdf')}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      resumeMode === 'uploaded_pdf'
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-900'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Upload Private PDF Resume (&le; {Math.round(MAX_APPLICATION_RESUME_BYTES / 1024)} KB)
                  </button>
                </div>

                {isLoadingContext ? (
                  <p className="text-xs text-slate-500">Loading your saved resume reports...</p>
                ) : resumeMode === 'saved_analysis' ? (
                  savedResumes.length > 0 ? (
                    <div>
                      <label htmlFor="app-saved-resume" className="block text-xs font-medium text-slate-700 mb-1">
                        Select Saved Resume Analysis Reference
                      </label>
                      <select
                        id="app-saved-resume"
                        value={selectedResumeAnalysisId}
                        onChange={(e) => setSelectedResumeAnalysisId(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                      >
                        {savedResumes.map((r) => (
                          <option key={r.analysisId} value={r.analysisId}>
                            {r.fileName} — {r.targetRole} (Score {r.results.overallScore}/100)
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-600">
                      No saved resume analyses found. Upload a PDF resume below to apply.
                    </p>
                  )
                ) : (
                  <div className="space-y-2">
                    <label
                      htmlFor="app-resume-file"
                      className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-4 py-4 text-xs text-slate-700 hover:border-indigo-400 cursor-pointer"
                    >
                      <Upload className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                      <span>
                        {uploadedPdf
                          ? `${uploadedPdf.fileName} (${Math.round(uploadedPdf.sizeBytes / 1024)} KB) — Click to replace`
                          : `Choose PDF resume (.pdf, max ${Math.round(MAX_APPLICATION_RESUME_BYTES / 1024)} KB)`}
                      </span>
                      <input
                        id="app-resume-file"
                        type="file"
                        accept=".pdf,application/pdf"
                        onChange={(e) =>
                          void handlePdfSelect(e.target.files?.[0] ?? null)
                        }
                        className="sr-only"
                      />
                    </label>
                    {resumeFileError && (
                      <p className="text-xs text-rose-700">{resumeFileError}</p>
                    )}
                    {uploadedPdf && (
                      <p className="text-xs text-emerald-800 flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          Validated PDF ready for private storage ({uploadedPdf.fileName}).
                        </span>
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Links */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="app-portfolio" className="block text-xs font-medium text-slate-700 mb-1">
                    Portfolio URL
                  </label>
                  <input
                    id="app-portfolio"
                    type="url"
                    placeholder="https://portfolio.example.com"
                    value={portfolioUrl}
                    onChange={(e) => setPortfolioUrl(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  />
                </div>
                <div>
                  <label htmlFor="app-github" className="block text-xs font-medium text-slate-700 mb-1">
                    GitHub URL
                  </label>
                  <input
                    id="app-github"
                    type="url"
                    placeholder="https://github.com/username"
                    value={githubUrl}
                    onChange={(e) => setGithubUrl(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  />
                </div>
                <div>
                  <label htmlFor="app-linkedin" className="block text-xs font-medium text-slate-700 mb-1">
                    LinkedIn URL
                  </label>
                  <input
                    id="app-linkedin"
                    type="url"
                    placeholder="https://linkedin.com/in/username"
                    value={linkedInUrl}
                    onChange={(e) => setLinkedInUrl(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  />
                </div>
              </div>

              {/* Cover Letter */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="app-cover-letter" className="block text-xs font-medium text-slate-700">
                    Cover Letter <span className="text-rose-600">*</span>
                  </label>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {coverLetter.trim().length} / 3000 chars (min 30)
                  </span>
                </div>
                <textarea
                  id="app-cover-letter"
                  rows={4}
                  required
                  minLength={30}
                  maxLength={3000}
                  placeholder="Highlight projects, domain experience, and why your skills align with this opening..."
                  value={coverLetter}
                  onChange={(e) => setCoverLetter(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                />
              </div>

              {/* Save back + Consent */}
              <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncBackToUniversalProfile}
                    onChange={(e) => setSyncBackToUniversalProfile(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-700 cursor-pointer"
                  />
                  <span>
                    Save edits (contact, degree, graduation year, skills, URLs) back to my reusable Universal Student Profile
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer border-t border-slate-200 pt-2.5">
                  <input
                    type="checkbox"
                    checked={consentChecked}
                    onChange={(e) => setConsentChecked(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-700 focus:ring-indigo-600 cursor-pointer"
                  />
                  <span>
                    I consent to share my application profile details, cover letter, and attached resume with <strong>{job.companyName}</strong> strictly for evaluating my candidacy for <strong>{job.title}</strong>.
                  </span>
                </label>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-4 text-xs text-indigo-950 flex items-start gap-2.5">
                <Lock className="h-4 w-4 text-indigo-700 shrink-0 mt-0.5" aria-hidden="true" />
                <p>
                  Verify your information below before submitting. Only one internal application can be submitted per job posting. Your private uploaded PDF is accessible solely to you and the job&apos;s recruiter.
                </p>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-white p-4 text-xs">
                <div>
                  <dt className="text-slate-500">Full Name</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">{fullName}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Email &amp; Phone</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {email} &middot; {contactNumber}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">University &amp; Degree</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {university} &middot; {degreeSpecialization}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Graduation &amp; Availability</dt>
                  <dd className="mt-0.5 font-medium text-slate-900 tabular-nums">
                    Class of {graduationYear} &middot; {availability}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-slate-500">Resume Reference</dt>
                  <dd className="mt-0.5 font-medium text-slate-900 flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                    <span>
                      {resumeMode === 'uploaded_pdf'
                        ? `Uploaded Private PDF: ${uploadedPdf?.fileName} (${Math.round((uploadedPdf?.sizeBytes ?? 0) / 1024)} KB)`
                        : `Saved Resume Profile: ${selectedSavedReport?.fileName}`}
                    </span>
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-slate-500">Relevant Skills</dt>
                  <dd className="mt-0.5 text-slate-800">{normalizedSkills.join(' · ')}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-slate-500">Cover Letter Preview</dt>
                  <dd className="mt-1 rounded-md border border-slate-200 bg-slate-50 p-3 text-slate-800 whitespace-pre-line">
                    {coverLetter}
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
          {step === 'form' ? (
            <>
              <Button type="button" variant="secondary" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" form="internal-application-form" variant="primary" size="sm">
                Review Application
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setStep('form')}
                disabled={isSubmitting}
              >
                Edit Details
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => void handleFinalSubmit()}
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Submitting Application...' : 'Confirm & Submit Application'}
              </Button>
            </>
          )}
        </div>
      </div>

      {showAiAssistant && (
        <AiApplicationAssistantModal
          targetType="internal"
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
            graduationYears: job.graduationYears,
          }}
          onClose={() => setShowAiAssistant(false)}
          onInsertCoverLetter={(draft) => setCoverLetter(draft)}
        />
      )}
    </div>
  );
}
