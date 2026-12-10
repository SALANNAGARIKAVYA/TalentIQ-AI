import { z } from 'zod';
import {
  APPLICATION_AVAILABILITY_OPTIONS,
  type ApplicationAvailability,
} from './applicationSchema.ts';
import {
  EMPLOYMENT_TYPES,
  WORKPLACE_TYPES,
  containsUnsafeMarkup,
  sanitizePlainText,
} from './jobSchema.ts';
import { isSafeExternalHttpUrl } from './externalJobSchema.ts';
import type {
  JobPostingRecord,
  PublicExternalJobDto,
} from '../types/index.ts';

export const MARKETPLACE_CATEGORY_TABS = [
  { id: 'all', label: 'All Jobs' },
  { id: 'fresher', label: 'Fresher Jobs' },
  { id: 'internship', label: 'Internships' },
  { id: 'off_campus', label: 'Off-Campus Drives' },
  { id: 'campus', label: 'Campus Placements' },
  { id: 'graduate_trainee', label: 'Graduate Trainee Programs' },
  { id: 'remote', label: 'Remote Jobs' },
  { id: 'ai_recommended', label: 'AI Recommended Jobs' },
  { id: 'saved', label: 'Saved Jobs' },
  { id: 'applications', label: 'My Applications' },
] as const;

export type MarketplaceCategoryId = (typeof MARKETPLACE_CATEGORY_TABS)[number]['id'];

export const CGPA_SCALES = ['10', '100', '4'] as const;
export type CgpaScale = (typeof CGPA_SCALES)[number];

export const CAMPUS_DRIVE_TYPES = [
  'On-Campus',
  'Pool-Campus',
  'Virtual Campus',
] as const;
export type CampusDriveType = (typeof CAMPUS_DRIVE_TYPES)[number];

export const CAMPUS_DRIVE_STATUSES = ['active', 'closed'] as const;
export type CampusDriveStatus = (typeof CAMPUS_DRIVE_STATUSES)[number];

export const CAMPUS_STAGE_MODES = ['Online', 'On-Campus', 'Hybrid'] as const;
export type CampusStageMode = (typeof CAMPUS_STAGE_MODES)[number];

export const CAMPUS_REGISTRATION_STATUSES = [
  'Registered',
  'Shortlisted',
  'Assessment Scheduled',
  'Interview Scheduled',
  'Selected',
  'Not Selected',
  'Withdrawn',
] as const;
export type CampusRegistrationStatus = (typeof CAMPUS_REGISTRATION_STATUSES)[number];

export const RECRUITER_VERIFICATION_STATUSES = [
  'pending',
  'verified',
  'rejected',
] as const;
export type RecruiterVerificationStatus =
  (typeof RECRUITER_VERIFICATION_STATUSES)[number];

export const AI_ASSISTANT_FOCUS_AREAS = [
  'resume_tailoring',
  'cover_letter',
  'application_qa',
  'interview_prep',
] as const;
export type AiAssistantFocusArea = (typeof AI_ASSISTANT_FOCUS_AREAS)[number];

const safeOptionalHttpsUrlSchema = z
  .string()
  .trim()
  .max(300)
  .refine((val) => val === '' || isSafeExternalHttpUrl(val), {
    message: 'Enter a valid public https:// URL or leave blank.',
  });

export const AcademicProjectItemSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, 'Project title must be at least 2 characters.')
    .max(120, 'Project title must be 120 characters or fewer.')
    .refine((v) => !containsUnsafeMarkup(v), 'Unsafe markup is not allowed.'),
  description: z
    .string()
    .trim()
    .min(10, 'Project description must be at least 10 characters.')
    .max(500, 'Project description must be 500 characters or fewer.')
    .refine((v) => !containsUnsafeMarkup(v), 'Unsafe markup is not allowed.'),
  techStack: z
    .array(z.string().trim().min(1).max(40))
    .max(10, 'Maximum 10 technologies per project.')
    .default([]),
  link: safeOptionalHttpsUrlSchema.default(''),
});

export type AcademicProjectItem = z.infer<typeof AcademicProjectItemSchema>;

export const InternshipExperienceItemSchema = z.object({
  company: z
    .string()
    .trim()
    .min(2, 'Company or organization name is required.')
    .max(120)
    .refine((v) => !containsUnsafeMarkup(v), 'Unsafe markup is not allowed.'),
  role: z
    .string()
    .trim()
    .min(2, 'Internship role title is required.')
    .max(120)
    .refine((v) => !containsUnsafeMarkup(v), 'Unsafe markup is not allowed.'),
  duration: z
    .string()
    .trim()
    .min(2, 'Duration is required (e.g., May 2025 – Jul 2025).')
    .max(80)
    .refine((v) => !containsUnsafeMarkup(v), 'Unsafe markup is not allowed.'),
  summary: z
    .string()
    .trim()
    .min(10, 'Internship summary must be at least 10 characters.')
    .max(500)
    .refine((v) => !containsUnsafeMarkup(v), 'Unsafe markup is not allowed.'),
});

export type InternshipExperienceItem = z.infer<typeof InternshipExperienceItemSchema>;

export const UniversalStudentProfileSchema = z
  .object({
    uid: z.string().trim().regex(/^[a-zA-Z0-9_-]{1,128}$/),
    fullName: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(254),
    contactNumber: z.string().trim().max(30).default(''),
    location: z.string().trim().max(120).default(''),
    university: z.string().trim().max(160).default(''),
    degreeSpecialization: z.string().trim().max(140).default(''),
    graduationYear: z.number().int().min(2015).max(2035).nullable().default(null),
    cgpa: z.number().min(0).max(100).nullable().default(null),
    cgpaScale: z.enum(CGPA_SCALES).default('10'),
    technicalSkills: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
    softSkills: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
    academicProjects: z.array(AcademicProjectItemSchema).max(8).default([]),
    certifications: z.array(z.string().trim().min(1).max(120)).max(15).default([]),
    internshipExperience: z.array(InternshipExperienceItemSchema).max(8).default([]),
    preferredResumeAnalysisId: z
      .string()
      .trim()
      .max(128)
      .nullable()
      .default(null),
    portfolioUrl: safeOptionalHttpsUrlSchema.default(''),
    githubUrl: safeOptionalHttpsUrlSchema.default(''),
    linkedInUrl: safeOptionalHttpsUrlSchema.default(''),
    preferredRoles: z.array(z.string().trim().min(1).max(80)).max(10).default([]),
    preferredLocations: z.array(z.string().trim().min(1).max(80)).max(10).default([]),
    availability: z
      .enum(APPLICATION_AVAILABILITY_OPTIONS)
      .default('Immediately' satisfies ApplicationAvailability),
    updatedAtMs: z.number().int().nonnegative(),
  })
  .superRefine((val, ctx) => {
    if (val.cgpa !== null) {
      const maxForScale = val.cgpaScale === '4' ? 4 : val.cgpaScale === '10' ? 10 : 100;
      if (val.cgpa > maxForScale) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['cgpa'],
          message: `CGPA / percentage cannot exceed ${maxForScale} on the ${val.cgpaScale} scale.`,
        });
      }
    }
  });

export type UniversalStudentProfileInput = z.infer<typeof UniversalStudentProfileSchema>;

export const CampusDriveStageScheduleSchema = z.object({
  stageName: z
    .string()
    .trim()
    .min(2, 'Stage name must be at least 2 characters.')
    .max(80)
    .refine((v) => !containsUnsafeMarkup(v), 'Unsafe markup is not allowed.'),
  scheduledAtMs: z.number().int().positive().nullable().default(null),
  mode: z.enum(CAMPUS_STAGE_MODES).default('On-Campus'),
  venueOrLink: z
    .string()
    .trim()
    .max(280)
    .refine((v) => !containsUnsafeMarkup(v), 'Unsafe markup is not allowed.')
    .default(''),
});

export type CampusDriveStageSchedule = z.infer<typeof CampusDriveStageScheduleSchema>;

export const CampusPlacementDriveInputSchema = z.object({
  companyName: z
    .string()
    .trim()
    .min(2, 'Company name is required.')
    .max(140)
    .refine((v) => !containsUnsafeMarkup(v), 'Unsafe markup is not allowed.'),
  title: z
    .string()
    .trim()
    .min(3, 'Role title must be at least 3 characters.')
    .max(160)
    .refine((v) => !containsUnsafeMarkup(v), 'Unsafe markup is not allowed.'),
  driveType: z.enum(CAMPUS_DRIVE_TYPES),
  location: z.string().trim().min(2, 'Location is required.').max(140),
  workplaceType: z.enum(WORKPLACE_TYPES),
  employmentType: z.enum(EMPLOYMENT_TYPES),
  eligibleDepartments: z
    .array(z.string().trim().min(1).max(80))
    .min(1, 'Specify at least one eligible department or All Branches.')
    .max(15),
  graduationBatches: z
    .array(z.number().int().min(2020).max(2035))
    .min(1, 'Specify at least one eligible graduation batch.')
    .max(6),
  minCgpa: z.number().min(0).max(10).nullable().default(null),
  registrationDeadlineMs: z
    .number()
    .int()
    .positive('A valid registration deadline is required.'),
  placementStages: z
    .array(z.string().trim().min(2).max(80))
    .min(1, 'Provide at least one selection stage.')
    .max(10),
  scheduledStages: z.array(CampusDriveStageScheduleSchema).max(10).optional().default([]),
  compensationVisible: z.boolean().default(true),
  compensationSummary: z.string().trim().max(140).default(''),
  requiredSkills: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  description: z
    .string()
    .trim()
    .min(20, 'Drive description must be at least 20 characters.')
    .max(4000)
    .refine((v) => !containsUnsafeMarkup(v), 'Unsafe markup is not allowed.'),
  officialRegistrationUrl: z
    .string()
    .trim()
    .max(2000)
    .refine(
      (val) => val === '' || isSafeExternalHttpUrl(val),
      'Official registration link must be a valid public https:// URL.',
    )
    .default(''),
  status: z.enum(CAMPUS_DRIVE_STATUSES).default('active'),
});

export type CampusPlacementDriveInput = z.infer<typeof CampusPlacementDriveInputSchema>;

export const CampusPlacementDriveRecordSchema = CampusPlacementDriveInputSchema.extend({
  driveId: z.string().trim().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  coordinatorUid: z.string().trim().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  coordinatorEmail: z.string().trim().email().max(254),
  createdAtMs: z.number().int().nonnegative(),
  updatedAtMs: z.number().int().nonnegative(),
});

export const CampusDriveRegistrationInputSchema = z.object({
  degreeSpecialization: z
    .string()
    .trim()
    .max(140)
    .refine((v) => !containsUnsafeMarkup(v), 'Unsafe markup is not allowed.')
    .optional(),
  graduationYear: z.number().int().min(2015).max(2035).optional(),
  cgpa: z.number().min(0).max(100).nullable().optional(),
  cgpaScale: z.enum(CGPA_SCALES).optional(),
  note: z
    .string()
    .trim()
    .max(400)
    .refine((v) => !containsUnsafeMarkup(v), 'Unsafe markup is not allowed.')
    .optional()
    .default(''),
});

export const CampusDriveRegistrationStatusUpdateSchema = z.object({
  status: z.enum(CAMPUS_REGISTRATION_STATUSES),
  stageNote: z
    .string()
    .trim()
    .max(300)
    .refine((v) => !containsUnsafeMarkup(v), 'Unsafe markup is not allowed.')
    .optional()
    .default(''),
});

export function buildCampusDriveRegistrationId(studentId: string, driveId: string): string {
  const s = studentId.trim();
  const d = driveId.trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(s) || !/^[a-zA-Z0-9_-]{1,128}$/.test(d)) {
    throw new Error('Invalid student or drive identifier for campus registration.');
  }
  const combined = `${s}__${d}`;
  if (combined.length > 128) {
    throw new Error('Combined campus registration identifier exceeds 128 characters.');
  }
  return combined;
}

export const RecruiterVerificationUpdateSchema = z.object({
  status: z.enum(RECRUITER_VERIFICATION_STATUSES),
  companyName: z
    .string()
    .trim()
    .min(2, 'Company name must be at least 2 characters.')
    .max(140)
    .refine((v) => !containsUnsafeMarkup(v), 'Unsafe markup is not allowed.'),
  verificationNote: z
    .string()
    .trim()
    .max(300)
    .refine((v) => !containsUnsafeMarkup(v), 'Unsafe markup is not allowed.')
    .optional()
    .default(''),
});

export const JobModerationUpdateSchema = z.object({
  status: z.enum(['published', 'closed', 'active', 'inactive']),
  reason: z
    .string()
    .trim()
    .min(3, 'Provide a moderation reason (at least 3 characters).')
    .max(300)
    .refine((v) => !containsUnsafeMarkup(v), 'Unsafe markup is not allowed.'),
});

export const RecruiterWorkspaceSettingsSchema = z.object({
  uid: z.string().trim().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  emailAlertsEnabled: z.boolean().default(true),
  newApplicationAlerts: z.boolean().default(true),
  interviewReminderAlerts: z.boolean().default(true),
  defaultWorkplaceType: z.enum(WORKPLACE_TYPES).default('Hybrid'),
  defaultLocation: z
    .string()
    .trim()
    .max(120)
    .refine((v) => !containsUnsafeMarkup(v), 'Unsafe markup is not allowed.')
    .default('Bengaluru, India'),
  hiringGuidelines: z
    .string()
    .trim()
    .max(1000)
    .refine((v) => !containsUnsafeMarkup(v), 'Unsafe markup is not allowed.')
    .default(''),
  updatedAtMs: z.number().int().nonnegative(),
});

export const PlacementCoordinatorGrantSchema = z.object({
  uid: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{1,128}$/, 'Provide a valid Firebase User UID.'),
  email: z.string().trim().email('Provide a valid email address.').max(254),
  fullName: z.string().trim().min(2).max(120),
  institution: z.string().trim().min(2).max(160),
});

export const AiApplicationAssistantRequestSchema = z.object({
  targetType: z.enum(['internal', 'external', 'campus']),
  jobId: z.string().trim().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  resumeAnalysisId: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{1,128}$/)
    .optional(),
  focusAreas: z.array(z.enum(AI_ASSISTANT_FOCUS_AREAS)).min(1).max(4).optional(),
  customPromptNote: z.string().trim().max(400).optional(),
  jobSnapshot: z
    .object({
      title: z.string().trim().min(2).max(180),
      companyName: z.string().trim().min(1).max(160),
      location: z.string().trim().max(160).default('India'),
      workplaceType: z.enum(WORKPLACE_TYPES).default('On-site'),
      employmentType: z.enum(EMPLOYMENT_TYPES).default('Full-time'),
      requiredSkills: z.array(z.string().trim().min(1).max(60)).max(25).default([]),
      description: z.string().trim().min(1).max(4000),
    })
    .optional(),
});

export const AiApplicationAssistantResponseSchema = z.object({
  jobTitle: z.string().trim().min(1).max(180),
  companyName: z.string().trim().min(1).max(160),
  deterministicSummary: z.object({
    readinessScore: z.number().int().min(0).max(100),
    eligibilityPassed: z.boolean(),
    eligibilityNotes: z.array(z.string().trim().max(240)).max(6),
    matchedSkills: z.array(z.string().trim().max(60)).max(25),
    missingSkills: z.array(z.string().trim().max(60)).max(25),
  }),
  summaryHeadline: z.string().trim().min(10).max(260),
  tailoredResumeHighlights: z.array(z.string().trim().min(8).max(260)).min(2).max(6),
  coverLetterDraft: z.string().trim().min(40).max(2600),
  likelyApplicationQuestions: z
    .array(
      z.object({
        question: z.string().trim().min(6).max(220),
        guidance: z.string().trim().min(10).max(320),
        sampleAnswer: z.string().trim().min(10).max(520),
      }),
    )
    .min(2)
    .max(5),
  interviewPrepRecommendations: z.array(z.string().trim().min(8).max(260)).min(2).max(6),
  groundedNotice: z.string().trim().min(10).max(260),
});

export function isFresherRole(input: {
  title: string;
  experienceMin?: number | null;
  experienceMax?: number | null;
  description?: string;
}): boolean {
  const combined = `${input.title} ${input.description ?? ''}`.toLowerCase();
  if (
    /\b(fresher|entry[-_\s]?level|new grad|junior|associate engineer|sde[-_\s]?1|sde[-_\s]?i|campus)\b/.test(
      combined,
    )
  ) {
    return true;
  }
  return input.experienceMin === 0 && (input.experienceMax ?? 1) <= 2;
}

export function isInternshipRole(input: {
  title: string;
  employmentType: string;
}): boolean {
  return (
    input.employmentType === 'Internship' ||
    /\b(intern|internship|summer intern|winter intern|co-?op|apprentice)\b/i.test(
      input.title,
    )
  );
}

export function isGraduateTraineeRole(input: {
  title: string;
  description?: string;
}): boolean {
  const combined = `${input.title} ${input.description ?? ''}`.toLowerCase();
  return /\b(graduate trainee|get|management trainee|graduate engineer trainee|graduate program|rotational program)\b/.test(
    combined,
  );
}

export function isOffCampusDrive(input: {
  title: string;
  description?: string;
}): boolean {
  const combined = `${input.title} ${input.description ?? ''}`.toLowerCase();
  return /\b(off[-_\s]?campus|hiring challenge|early career|batch\s*202[4-9]|fresher drive|walk[-_\s]?in)\b/.test(
    combined,
  );
}

export function isRemoteRole(input: {
  workplaceType: string;
  location?: string;
  title?: string;
}): boolean {
  return (
    input.workplaceType === 'Remote' ||
    /\b(remote|work from home|wfh|anywhere)\b/i.test(
      `${input.location ?? ''} ${input.title ?? ''}`,
    )
  );
}

export function filterExternalJobsForMarketplace(
  jobs: readonly PublicExternalJobDto[],
  filters: {
    searchQuery: string;
    location: string;
    workplaceType: string;
    employmentType: string;
    requiredSkill: string;
    experiencePreset: string;
    disclosedSalaryOnly: boolean;
    minVisibleSalary: number | null;
    currency: string;
    sortOrder: string;
  },
): PublicExternalJobDto[] {
  const q = sanitizePlainText(filters.searchQuery).toLowerCase();
  const loc = sanitizePlainText(filters.location).toLowerCase();
  const skill = sanitizePlainText(filters.requiredSkill).toLowerCase();

  const filtered = jobs.filter((job) => {
    if (q) {
      const hay = [
        job.title,
        job.companyName,
        job.location,
        job.sourceLabel,
        ...job.requiredSkills,
        ...job.preferredSkills,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    if (loc && !job.location.toLowerCase().includes(loc)) {
      return false;
    }

    if (filters.workplaceType !== 'all' && job.workplaceType !== filters.workplaceType) {
      return false;
    }

    if (filters.employmentType !== 'all' && job.employmentType !== filters.employmentType) {
      return false;
    }

    if (skill) {
      const allSkills = [...job.requiredSkills, ...job.preferredSkills].map((s) =>
        s.toLowerCase(),
      );
      if (!allSkills.some((s) => s.includes(skill))) return false;
    }

    if (filters.experiencePreset === 'fresher') {
      if (!isFresherRole(job)) return false;
    } else if (filters.experiencePreset === '0-2') {
      if ((job.experienceMin ?? 0) > 2) return false;
    } else if (filters.experiencePreset === '2-5') {
      const maxExp = job.experienceMax ?? job.experienceMin ?? 0;
      if (maxExp < 2 || (job.experienceMin ?? 0) > 5) return false;
    } else if (filters.experiencePreset === '5+') {
      if ((job.experienceMin ?? 0) < 5) return false;
    }

    if (filters.disclosedSalaryOnly && !job.salaryVisible) {
      return false;
    }

    if (filters.currency !== 'all') {
      if (!job.salaryVisible || job.currency !== filters.currency) return false;
    }

    if (filters.minVisibleSalary !== null) {
      if (!job.salaryVisible) return false;
      const topComp = job.salaryMax ?? job.salaryMin ?? 0;
      if (topComp < filters.minVisibleSalary) return false;
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    if (filters.sortOrder === 'salary_high') {
      const aComp = a.salaryVisible ? (a.salaryMax ?? a.salaryMin ?? -1) : -1;
      const bComp = b.salaryVisible ? (b.salaryMax ?? b.salaryMin ?? -1) : -1;
      if (bComp !== aComp) return bComp - aComp;
    }
    if (filters.sortOrder === 'deadline_soonest') {
      const aDead = a.applicationDeadlineMs ?? Number.MAX_SAFE_INTEGER;
      const bDead = b.applicationDeadlineMs ?? Number.MAX_SAFE_INTEGER;
      if (aDead !== bDead) return aDead - bDead;
    }
    return (b.postedAtMs ?? b.fetchedAtMs ?? 0) - (a.postedAtMs ?? a.fetchedAtMs ?? 0);
  });
}

export function buildProfileQuickSummaryText(input: {
  fullName: string;
  email: string;
  university?: string;
  degreeSpecialization?: string;
  graduationYear?: number | null;
  cgpa?: number | null;
  cgpaScale?: CgpaScale;
  technicalSkills?: readonly string[];
  portfolioUrl?: string;
  githubUrl?: string;
  linkedInUrl?: string;
}): string {
  const lines = [
    `Name: ${input.fullName}`,
    `Email: ${input.email}`,
  ];
  if (input.university) lines.push(`University: ${input.university}`);
  if (input.degreeSpecialization) {
    lines.push(`Degree: ${input.degreeSpecialization}`);
  }
  if (input.graduationYear) {
    lines.push(`Graduation Year: ${input.graduationYear}`);
  }
  if (typeof input.cgpa === 'number') {
    lines.push(`CGPA / Score: ${input.cgpa} / ${input.cgpaScale ?? '10'}`);
  }
  if (input.technicalSkills && input.technicalSkills.length > 0) {
    lines.push(`Skills: ${input.technicalSkills.join(', ')}`);
  }
  if (input.portfolioUrl) lines.push(`Portfolio: ${input.portfolioUrl}`);
  if (input.githubUrl) lines.push(`GitHub: ${input.githubUrl}`);
  if (input.linkedInUrl) lines.push(`LinkedIn: ${input.linkedInUrl}`);
  return lines.join('\n');
}

export function normalizeCommaSeparatedList(raw: string, maxItems = 25): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const clean = sanitizePlainText(part).trim();
    if (!clean || containsUnsafeMarkup(clean)) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
      if (out.length >= maxItems) break;
    }
  }
  return out;
}

export function isCampusDriveActiveAndOpen(
  drive: { status: CampusDriveStatus; registrationDeadlineMs: number },
  nowMs = Date.now(),
): boolean {
  return drive.status === 'active' && drive.registrationDeadlineMs > nowMs;
}

export function computeMarketplaceProfileCompleteness(input: {
  fullName: string;
  university: string;
  degreeSpecialization: string;
  graduationYear: number | null;
  technicalSkills: readonly string[];
  academicProjects: readonly AcademicProjectItem[];
  preferredResumeAnalysisId: string | null;
  linkedInUrl: string;
  githubUrl: string;
}): { percentage: number; missingFields: string[] } {
  const checks: Array<{ label: string; done: boolean }> = [
    { label: 'Full name', done: input.fullName.trim().length >= 2 },
    { label: 'University / Institution', done: input.university.trim().length >= 2 },
    { label: 'Degree & specialization', done: input.degreeSpecialization.trim().length >= 2 },
    { label: 'Graduation year', done: typeof input.graduationYear === 'number' },
    { label: 'Technical skills', done: input.technicalSkills.length >= 2 },
    { label: 'Academic project', done: input.academicProjects.length >= 1 },
    { label: 'Resume analysis linked', done: Boolean(input.preferredResumeAnalysisId) },
    {
      label: 'GitHub or LinkedIn URL',
      done: Boolean(input.githubUrl.trim() || input.linkedInUrl.trim()),
    },
  ];
  const completed = checks.filter((c) => c.done).length;
  const percentage = Math.round((completed / checks.length) * 100);
  return {
    percentage,
    missingFields: checks.filter((c) => !c.done).map((c) => c.label),
  };
}

export function toJobPostingRecordFromCampusDrive(
  drive: {
    driveId: string;
    coordinatorUid: string;
    companyName: string;
    title: string;
    location: string;
    workplaceType: 'Remote' | 'Hybrid' | 'On-site';
    employmentType: 'Full-time' | 'Part-time' | 'Internship' | 'Contract' | 'Freelance';
    eligibleDepartments: string[];
    graduationBatches: number[];
    requiredSkills: string[];
    description: string;
    placementStages: string[];
    registrationDeadlineMs: number;
    status: CampusDriveStatus;
  },
): JobPostingRecord {
  return {
    jobId: drive.driveId,
    recruiterId: `campus:${drive.coordinatorUid}`,
    companyName: drive.companyName,
    title: drive.title,
    department: drive.eligibleDepartments.join(', ') || 'Campus Placement',
    category: 'Software Engineering',
    employmentType: drive.employmentType,
    workplaceType: drive.workplaceType,
    location: drive.location,
    vacancies: 1,
    education: "Bachelor's Degree",
    eligibleDegrees: drive.eligibleDepartments,
    graduationYears: drive.graduationBatches,
    experienceMin: 0,
    experienceMax: 1,
    requiredSkills: drive.requiredSkills,
    preferredSkills: [],
    softSkills: [],
    certifications: [],
    salaryMin: null,
    salaryMax: null,
    stipend: null,
    currency: 'INR',
    salaryFrequency: 'Yearly',
    salaryVisible: false,
    benefits: [],
    description: drive.description,
    responsibilities: [],
    qualifications: [],
    preferredQualifications: [],
    selectionProcess: drive.placementStages.join(' -> '),
    applicationDeadline: null,
    additionalInfo: '',
    status: drive.status === 'active' ? 'published' : 'closed',
    effectiveStatus: drive.status === 'active' ? 'published' : 'closed',
  };
}
