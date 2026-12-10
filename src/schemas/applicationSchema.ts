import { z } from 'zod';
import {
  EMPLOYMENT_TYPES,
  WORKPLACE_TYPES,
  containsUnsafeMarkup,
  sanitizePlainText,
  type EmploymentType,
  type WorkplaceType,
} from './jobSchema.ts';
import { EXTERNAL_SOURCE_PROVIDERS, type ExternalJobSourceProvider } from './externalJobSchema.ts';
import { formatZodIssuePaths } from './resumeAnalysisSchema.ts';

export const APPLICATION_STATUSES = [
  'Submitted',
  'Under Review',
  'Shortlisted',
  'Assessment',
  'Interview',
  'Offer',
  'Rejected',
  'Withdrawn',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const ACTIVE_APPLICATION_STATUSES: readonly ApplicationStatus[] = [
  'Submitted',
  'Under Review',
  'Shortlisted',
  'Assessment',
  'Interview',
] as const;

export const TERMINAL_APPLICATION_STATUSES: readonly ApplicationStatus[] = [
  'Offer',
  'Rejected',
  'Withdrawn',
] as const;

export const APPLICATION_AVAILABILITY_OPTIONS = [
  'Immediately',
  'Within 15 days',
  'Within 30 days',
  'Within 60 days',
  'Upon graduation',
  'Flexible',
] as const;
export type ApplicationAvailability = (typeof APPLICATION_AVAILABILITY_OPTIONS)[number];

export const RESUME_REFERENCE_MODES = ['saved_analysis', 'uploaded_pdf'] as const;
export type ResumeReferenceMode = (typeof RESUME_REFERENCE_MODES)[number];

export const EXTERNAL_APPLICATION_STATUSES = [
  'Interested',
  'Applied',
  'Assessment Scheduled',
  'Interview Scheduled',
  'Offer Received',
  'Rejected',
  'Withdrawn',
  'Saved to Apply',
  'Redirected to Official Site',
  'Applied Externally (Self-Reported)',
  'Interviewing (Self-Reported)',
  'Offer Received (Self-Reported)',
  'No Longer Pursuing',
] as const;
export type ExternalApplicationStatus = (typeof EXTERNAL_APPLICATION_STATUSES)[number];

export const INTERVIEW_MODES = ['Video', 'Phone', 'In-Person'] as const;
export type InterviewMode = (typeof INTERVIEW_MODES)[number];

export const NOTIFICATION_CATEGORIES = [
  'application_status',
  'new_application',
  'job_match',
  'new_internship',
  'fresher_drive',
  'deadline_reminder',
  'saved_job_status',
  'career_prep',
  'daily_digest',
  'campus_drive',
] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

// 550 KB binary cap ensures Base64-encoded PDF in private Firestore subcollection
// stays safely below Firestore's 1 MiB document ceiling while preserving full PDF bytes.
export const MAX_APPLICATION_RESUME_BYTES = 550 * 1024;
export const MAX_APPLICATION_RESUME_BASE64_LENGTH = 760_000;

export const APPLICATION_FIELD_LIMITS = {
  fullNameMin: 2,
  fullNameMax: 100,
  emailMax: 254,
  contactNumberMin: 7,
  contactNumberMax: 24,
  universityMin: 2,
  universityMax: 140,
  degreeMin: 2,
  degreeMax: 120,
  coverLetterMin: 30,
  coverLetterMax: 3000,
  recruiterNotesMax: 1000,
  urlMax: 280,
  maxSkills: 25,
  skillMaxLen: 60,
} as const;

/**
 * Valid recruiter-driven transitions across the hiring lifecycle.
 * Terminal states (Offer, Rejected, Withdrawn) cannot transition further.
 */
export const RECRUITER_STATUS_TRANSITIONS: Record<
  ApplicationStatus,
  readonly ApplicationStatus[]
> = {
  Submitted: ['Under Review', 'Shortlisted', 'Assessment', 'Interview', 'Offer', 'Rejected'],
  'Under Review': ['Shortlisted', 'Assessment', 'Interview', 'Offer', 'Rejected'],
  Shortlisted: ['Assessment', 'Interview', 'Offer', 'Rejected'],
  Assessment: ['Interview', 'Offer', 'Rejected'],
  Interview: ['Offer', 'Rejected'],
  Offer: [],
  Rejected: [],
  Withdrawn: [],
};

export function canRecruiterTransitionStatus(
  fromStatus: ApplicationStatus,
  toStatus: ApplicationStatus,
): boolean {
  return RECRUITER_STATUS_TRANSITIONS[fromStatus].includes(toStatus);
}

export function canStudentWithdrawApplication(status: ApplicationStatus): boolean {
  return ACTIVE_APPLICATION_STATUSES.includes(status);
}

export function isValidFirestoreId(value: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}

/**
 * Deterministic ID `${studentId}__${jobId}` prevents duplicate internal applications
 * even under concurrent submissions and is verifiable in Firestore Security Rules.
 */
export function buildInternalApplicationId(studentId: string, jobId: string): string {
  const cleanStudent = studentId.trim();
  const cleanJob = jobId.trim();
  if (!isValidFirestoreId(cleanStudent) || !isValidFirestoreId(cleanJob)) {
    throw new Error('Invalid student or job identifier for application ID.');
  }
  const combined = `${cleanStudent}__${cleanJob}`;
  if (combined.length > 128) {
    throw new Error('Combined student and job identifier exceeds 128 characters.');
  }
  return combined;
}

export function buildExternalTrackingId(jobId: string): string {
  const cleanJob = jobId.trim();
  if (!isValidFirestoreId(cleanJob)) {
    throw new Error('Invalid external job identifier.');
  }
  const combined = `ext__${cleanJob}`;
  return combined.length <= 128 ? combined : cleanJob;
}

const SAFE_TEXT_NO_MARKUP = (label: string) =>
  z.string().refine((val) => !containsUnsafeMarkup(val), {
    message: `${label} cannot contain HTML or script tags.`,
  });

export function isValidOptionalHttpsUrl(
  raw: string,
  requiredDomainPattern?: RegExp,
): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length > APPLICATION_FIELD_LIMITS.urlMax) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    if (requiredDomainPattern && !requiredDomainPattern.test(parsed.hostname)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export const InternalApplicantDetailsSchema = z.object({
  fullName: SAFE_TEXT_NO_MARKUP('Full name')
    .transform((v) => sanitizePlainText(v))
    .pipe(
      z
        .string()
        .min(APPLICATION_FIELD_LIMITS.fullNameMin, 'Full name must be at least 2 characters.')
        .max(APPLICATION_FIELD_LIMITS.fullNameMax, 'Full name cannot exceed 100 characters.'),
    ),
  email: z
    .string()
    .trim()
    .email('Enter a valid email address.')
    .max(APPLICATION_FIELD_LIMITS.emailMax, 'Email cannot exceed 254 characters.'),
  contactNumber: SAFE_TEXT_NO_MARKUP('Contact number')
    .transform((v) => sanitizePlainText(v))
    .pipe(
      z
        .string()
        .min(
          APPLICATION_FIELD_LIMITS.contactNumberMin,
          'Enter a valid contact phone number (at least 7 characters).',
        )
        .max(
          APPLICATION_FIELD_LIMITS.contactNumberMax,
          'Contact number cannot exceed 24 characters.',
        )
        .refine(
          (val) => /^[+()\d\s.-]+$/.test(val) && val.replace(/\D/g, '').length >= 7,
          'Contact number may only contain digits, spaces, +, -, and parentheses.',
        ),
    ),
  university: SAFE_TEXT_NO_MARKUP('University or institution')
    .transform((v) => sanitizePlainText(v))
    .pipe(
      z
        .string()
        .min(
          APPLICATION_FIELD_LIMITS.universityMin,
          'University or institution name is required.',
        )
        .max(
          APPLICATION_FIELD_LIMITS.universityMax,
          'University name cannot exceed 140 characters.',
        ),
    ),
  degreeSpecialization: SAFE_TEXT_NO_MARKUP('Degree and specialization')
    .transform((v) => sanitizePlainText(v))
    .pipe(
      z
        .string()
        .min(
          APPLICATION_FIELD_LIMITS.degreeMin,
          'Degree and specialization are required.',
        )
        .max(
          APPLICATION_FIELD_LIMITS.degreeMax,
          'Degree and specialization cannot exceed 120 characters.',
        ),
    ),
  graduationYear: z
    .number()
    .int('Graduation year must be a whole year.')
    .min(2005, 'Enter a valid graduation year (2005–2035).')
    .max(2035, 'Enter a valid graduation year (2005–2035).'),
  relevantSkills: z
    .array(
      SAFE_TEXT_NO_MARKUP('Skill')
        .transform((v) => sanitizePlainText(v).replace(/\s+/g, ' '))
        .pipe(z.string().min(1).max(APPLICATION_FIELD_LIMITS.skillMaxLen)),
    )
    .min(1, 'List at least 1 relevant skill.')
    .max(
      APPLICATION_FIELD_LIMITS.maxSkills,
      `Select up to ${APPLICATION_FIELD_LIMITS.maxSkills} relevant skills.`,
    ),
  portfolioUrl: z
    .string()
    .trim()
    .max(APPLICATION_FIELD_LIMITS.urlMax, 'Portfolio URL is too long.')
    .refine(
      (v) => isValidOptionalHttpsUrl(v),
      'Portfolio URL must start with https:// or http://.',
    ),
  githubUrl: z
    .string()
    .trim()
    .max(APPLICATION_FIELD_LIMITS.urlMax, 'GitHub URL is too long.')
    .refine(
      (v) => isValidOptionalHttpsUrl(v, /(^|\.)github\.com$/i),
      'GitHub URL must be a valid github.com link.',
    ),
  linkedInUrl: z
    .string()
    .trim()
    .max(APPLICATION_FIELD_LIMITS.urlMax, 'LinkedIn URL is too long.')
    .refine(
      (v) => isValidOptionalHttpsUrl(v, /(^|\.)linkedin\.com$/i),
      'LinkedIn URL must be a valid linkedin.com link.',
    ),
  availability: z.enum(APPLICATION_AVAILABILITY_OPTIONS, {
    message: 'Select a valid joining availability window.',
  }),
  consentSharedWithRecruiter: z.literal(true, {
    message: 'You must consent to share your application information with the recruiter.',
  }),
});

export const ResumeReferenceInputSchema = z
  .object({
    mode: z.enum(RESUME_REFERENCE_MODES),
    fileName: SAFE_TEXT_NO_MARKUP('Resume file name')
      .transform((v) => sanitizePlainText(v))
      .pipe(
        z
          .string()
          .min(1, 'Resume file name is required.')
          .max(180, 'Resume file name cannot exceed 180 characters.')
          .refine(
            (name) => name.toLowerCase().endsWith('.pdf'),
            'Only PDF (.pdf) resumes are accepted.',
          ),
      ),
    mimeType: z.literal('application/pdf', {
      message: 'Only PDF (application/pdf) resumes are accepted.',
    }),
    sizeBytes: z
      .number()
      .int()
      .min(0)
      .max(
        MAX_APPLICATION_RESUME_BYTES,
        `Uploaded PDF resumes cannot exceed ${Math.round(MAX_APPLICATION_RESUME_BYTES / 1024)} KB.`,
      ),
    resumeAnalysisId: z
      .string()
      .trim()
      .refine((v) => !v || isValidFirestoreId(v), 'Invalid resume analysis ID.')
      .nullable(),
    resumeScore: z.number().int().min(0).max(100).nullable(),
    targetRole: z.string().trim().max(120).nullable(),
    uploadedPdfBase64: z
      .string()
      .max(
        MAX_APPLICATION_RESUME_BASE64_LENGTH,
        `Encoded PDF exceeds the ${Math.round(MAX_APPLICATION_RESUME_BYTES / 1024)} KB limit.`,
      )
      .optional(),
  })
  .superRefine((val, ctx) => {
    if (val.mode === 'saved_analysis' && !val.resumeAnalysisId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['resumeAnalysisId'],
        message: 'Select a saved resume analysis report or upload a PDF resume.',
      });
    }
    if (val.mode === 'uploaded_pdf') {
      if (!val.uploadedPdfBase64 || val.uploadedPdfBase64.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['uploadedPdfBase64'],
          message: 'Attach a valid non-empty PDF resume file.',
        });
      }
      if (val.sizeBytes <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['sizeBytes'],
          message: 'Uploaded PDF file cannot be empty.',
        });
      }
    }
  });

export const SubmitInternalApplicationRequestSchema = z.object({
  jobId: z
    .string()
    .trim()
    .refine(isValidFirestoreId, 'Valid job ID is required.'),
  applicantDetails: InternalApplicantDetailsSchema,
  resume: ResumeReferenceInputSchema,
  coverLetter: SAFE_TEXT_NO_MARKUP('Cover letter')
    .transform((v) => sanitizePlainText(v))
    .pipe(
      z
        .string()
        .min(
          APPLICATION_FIELD_LIMITS.coverLetterMin,
          `Cover letter must be at least ${APPLICATION_FIELD_LIMITS.coverLetterMin} characters.`,
        )
        .max(
          APPLICATION_FIELD_LIMITS.coverLetterMax,
          `Cover letter cannot exceed ${APPLICATION_FIELD_LIMITS.coverLetterMax} characters.`,
        ),
    ),
});

export const InterviewScheduleSchema = z.object({
  scheduledAtMs: z.number().int().positive('Interview date and time must be valid.'),
  durationMinutes: z.number().int().min(15).max(240),
  mode: z.enum(INTERVIEW_MODES),
  roundName: SAFE_TEXT_NO_MARKUP('Interview round')
    .transform((v) => sanitizePlainText(v))
    .pipe(z.string().min(2, 'Round name must be at least 2 characters.').max(100)),
  meetingLinkOrLocation: SAFE_TEXT_NO_MARKUP('Meeting link or location')
    .transform((v) => sanitizePlainText(v))
    .pipe(z.string().min(3, 'Provide a meeting link or interview location.').max(300)),
  interviewerName: SAFE_TEXT_NO_MARKUP('Interviewer name')
    .transform((v) => sanitizePlainText(v))
    .pipe(z.string().max(100))
    .default(''),
  instructions: SAFE_TEXT_NO_MARKUP('Interview instructions')
    .transform((v) => sanitizePlainText(v))
    .pipe(z.string().max(600))
    .default(''),
  updatedAtMs: z.number().int().positive().optional(),
});

export const UpdateApplicationStatusRequestSchema = z.object({
  nextStatus: z.enum(APPLICATION_STATUSES),
  note: SAFE_TEXT_NO_MARKUP('Status update note')
    .transform((v) => sanitizePlainText(v))
    .pipe(z.string().max(400, 'Status note cannot exceed 400 characters.'))
    .optional()
    .default(''),
  recruiterNotes: SAFE_TEXT_NO_MARKUP('Recruiter notes')
    .transform((v) => sanitizePlainText(v))
    .pipe(
      z
        .string()
        .max(
          APPLICATION_FIELD_LIMITS.recruiterNotesMax,
          `Recruiter notes cannot exceed ${APPLICATION_FIELD_LIMITS.recruiterNotesMax} characters.`,
        ),
    )
    .optional(),
  interviewSchedule: InterviewScheduleSchema.nullable().optional(),
});

export const ExternalApplicationTrackerInputSchema = z.object({
  jobId: z.string().trim().refine(isValidFirestoreId, 'Valid external job ID is required.'),
  source: z.enum(EXTERNAL_SOURCE_PROVIDERS),
  sourceLabel: SAFE_TEXT_NO_MARKUP('Source label')
    .transform((v) => sanitizePlainText(v))
    .pipe(z.string().min(1).max(80)),
  jobTitle: SAFE_TEXT_NO_MARKUP('Job title')
    .transform((v) => sanitizePlainText(v))
    .pipe(z.string().min(2).max(180)),
  companyName: SAFE_TEXT_NO_MARKUP('Company name')
    .transform((v) => sanitizePlainText(v))
    .pipe(z.string().min(1).max(160)),
  location: SAFE_TEXT_NO_MARKUP('Location')
    .transform((v) => sanitizePlainText(v))
    .pipe(z.string().max(160)),
  employmentType: z.enum(EMPLOYMENT_TYPES),
  workplaceType: z.enum(WORKPLACE_TYPES),
  applicationUrl: z
    .string()
    .trim()
    .url('Official application URL must be valid.')
    .refine((u) => u.startsWith('https://'), 'External application URL must use HTTPS.'),
  status: z.enum(EXTERNAL_APPLICATION_STATUSES),
  notes: SAFE_TEXT_NO_MARKUP('Notes')
    .transform((v) => sanitizePlainText(v))
    .pipe(z.string().max(1000, 'Notes cannot exceed 1000 characters.'))
    .default(''),
  redirectedAtMs: z.number().int().positive().nullable().optional().default(null),
  appliedAtMs: z.number().int().positive().nullable().optional().default(null),
});

export interface EligibilityValidationResult {
  eligible: boolean;
  reasons: string[];
  advisoryNotes: string[];
}

/**
 * Evaluates structured mandatory eligibility requirements specified by the recruiter
 * (education, degree/graduation year when explicitly constrained).
 * NEVER rejects solely on AI compatibility score.
 */
export function evaluateMandatoryJobEligibility(params: {
  job: {
    eligibleDegrees: readonly string[];
    graduationYears: readonly number[];
    education?: string;
    applicationDeadlineMs?: number | null;
    status?: string;
  };
  applicant: {
    degreeSpecialization: string;
    graduationYear: number;
  };
  nowMs?: number;
}): EligibilityValidationResult {
  const nowMs = params.nowMs ?? Date.now();
  const reasons: string[] = [];
  const advisoryNotes: string[] = [];

  if (params.job.status && params.job.status !== 'published') {
    reasons.push('This job posting is no longer open for applications.');
  }

  if (
    typeof params.job.applicationDeadlineMs === 'number' &&
    params.job.applicationDeadlineMs <= nowMs
  ) {
    reasons.push('The application deadline for this role has passed.');
  }

  if (params.job.graduationYears.length > 0) {
    if (!params.job.graduationYears.includes(params.applicant.graduationYear)) {
      reasons.push(
        `Eligible graduation years for this role are ${params.job.graduationYears.join(', ')}. Your entered graduation year (${params.applicant.graduationYear}) does not match the stated batch requirement.`,
      );
    }
  }

  if (params.job.eligibleDegrees.length > 0) {
    const normalizedDegree = params.applicant.degreeSpecialization
      .toLowerCase()
      .replace(/\./g, '')
      .trim();
    const matchesAnyDegree = params.job.eligibleDegrees.some((deg) => {
      const cleanDeg = deg.toLowerCase().replace(/\./g, '').trim();
      if (!cleanDeg) return false;
      if (cleanDeg === 'any' || cleanDeg === 'any graduate') return true;
      return (
        normalizedDegree.includes(cleanDeg) || cleanDeg.includes(normalizedDegree)
      );
    });
    if (!matchesAnyDegree) {
      advisoryNotes.push(
        `Employer listed preferred/eligible degrees: ${params.job.eligibleDegrees.join(', ')}. Verify your degree wording matches if applicable.`,
      );
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    advisoryNotes,
  };
}

export function isPdfBufferValid(buffer: Buffer): boolean {
  if (buffer.length < 5 || buffer.length > MAX_APPLICATION_RESUME_BYTES) {
    return false;
  }
  return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

export function normalizeApplicationSkillsInput(rawText: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of rawText.split(/[,;\n]/)) {
    const cleaned = sanitizePlainText(part).replace(/\s+/g, ' ');
    if (!cleaned || containsUnsafeMarkup(cleaned)) continue;
    const bounded = cleaned.slice(0, APPLICATION_FIELD_LIMITS.skillMaxLen);
    const key = bounded.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(bounded);
    }
    if (out.length >= APPLICATION_FIELD_LIMITS.maxSkills) break;
  }
  return out;
}

export function formatApplicationValidationError(
  issues: z.ZodError,
): string {
  const first = issues.issues[0];
  if (first?.message) return first.message;
  return `Invalid application fields (${formatZodIssuePaths(issues).join(', ')}).`;
}

export type ExternalTrackingPayload = {
  jobId: string;
  source: ExternalJobSourceProvider;
  sourceLabel: string;
  jobTitle: string;
  companyName: string;
  location: string;
  employmentType: EmploymentType;
  workplaceType: WorkplaceType;
  applicationUrl: string;
  status: ExternalApplicationStatus;
  notes: string;
  redirectedAtMs?: number | null;
  appliedAtMs?: number | null;
};
