import { z } from 'zod';
import { normalizeSkillName } from '../utils/skillCoverage.ts';

export const JOB_STATUSES = ['draft', 'published', 'closed', 'expired'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const EMPLOYMENT_TYPES = [
  'Full-time',
  'Part-time',
  'Internship',
  'Contract',
  'Freelance',
] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

export const WORKPLACE_TYPES = ['Remote', 'Hybrid', 'On-site'] as const;
export type WorkplaceType = (typeof WORKPLACE_TYPES)[number];

export const JOB_CATEGORIES = [
  'Software Engineering',
  'Data & AI',
  'Product & Design',
  'Cloud & DevOps',
  'Cybersecurity',
  'Quality Assurance',
  'Business & Analytics',
  'Operations & Support',
  'Other',
] as const;
export type JobCategory = (typeof JOB_CATEGORIES)[number];

export const EDUCATION_LEVELS = [
  'Any Graduate',
  'High School / Diploma',
  "Bachelor's Degree",
  "Master's Degree",
  'PhD / Doctorate',
  'Equivalent Practical Experience',
] as const;
export type EducationLevel = (typeof EDUCATION_LEVELS)[number];

export const SALARY_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'SGD'] as const;
export type SalaryCurrency = (typeof SALARY_CURRENCIES)[number];

export const SALARY_FREQUENCIES = ['Yearly', 'Monthly', 'Hourly'] as const;
export type SalaryFrequency = (typeof SALARY_FREQUENCIES)[number];

export const JOB_FIELD_LIMITS = {
  titleMin: 3,
  titleMax: 120,
  companyNameMin: 2,
  companyNameMax: 140,
  departmentMin: 2,
  departmentMax: 80,
  locationMin: 2,
  locationMax: 120,
  vacanciesMin: 1,
  vacanciesMax: 10000,
  experienceMin: 0,
  experienceMax: 60,
  salaryMin: 0,
  salaryMax: 1_000_000_000,
  descriptionMin: 30,
  descriptionMax: 4000,
  selectionProcessMin: 5,
  selectionProcessMax: 1500,
  additionalInfoMax: 1000,
  maxSkillsPerBucket: 30,
  maxDegrees: 15,
  maxGraduationYears: 12,
  maxCertifications: 15,
  maxResponsibilities: 25,
  maxQualifications: 25,
  maxBenefits: 20,
  listItemMaxLength: 240,
  skillMaxLength: 60,
} as const;

const UNSAFE_HTML_OR_SCRIPT_PATTERN =
  /<\s*\/?\s*(script|iframe|object|embed|style|svg|link|meta)\b|javascript\s*:|data\s*:\s*text\/html|on(?:error|load|click|mouseover|focus|blur)\s*=|<[^>]+>/i;

export function containsUnsafeMarkup(value: string): boolean {
  return UNSAFE_HTML_OR_SCRIPT_PATTERN.test(value);
}

export function sanitizePlainText(value: string): string {
  return value
    .replace(/\r\n/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
}

/**
 * Normalizes and deduplicates skill/tag arrays consistently with Module 02 Skill Gap Analysis
 * (`normalizeSkillName` from src/utils/skillCoverage.ts).
 */
export function normalizeAndDeduplicateTags(
  items: readonly string[],
  maxItems: number,
  maxLen: number,
): string[] {
  const seen = new Map<string, string>();
  for (const raw of items) {
    const cleaned = sanitizePlainText(raw).replace(/\s+/g, ' ');
    if (!cleaned || containsUnsafeMarkup(cleaned)) continue;
    const bounded = cleaned.slice(0, maxLen);
    const key = normalizeSkillName(bounded);
    if (!key) continue;
    if (!seen.has(key)) {
      seen.set(key, bounded);
    }
    if (seen.size >= maxItems) break;
  }
  return Array.from(seen.values());
}

/**
 * Reconciles mandatory vs preferred skills so overlapping entries are not duplicated across buckets.
 */
export function normalizeSkillBuckets(input: {
  requiredSkills: readonly string[];
  preferredSkills: readonly string[];
  softSkills: readonly string[];
}): {
  requiredSkills: string[];
  preferredSkills: string[];
  softSkills: string[];
} {
  const requiredSkills = normalizeAndDeduplicateTags(
    input.requiredSkills,
    JOB_FIELD_LIMITS.maxSkillsPerBucket,
    JOB_FIELD_LIMITS.skillMaxLength,
  );
  const requiredKeys = new Set(requiredSkills.map(normalizeSkillName));

  const preferredRaw = normalizeAndDeduplicateTags(
    input.preferredSkills,
    JOB_FIELD_LIMITS.maxSkillsPerBucket,
    JOB_FIELD_LIMITS.skillMaxLength,
  );
  const preferredSkills = preferredRaw.filter(
    (skill) => !requiredKeys.has(normalizeSkillName(skill)),
  );

  const softSkills = normalizeAndDeduplicateTags(
    input.softSkills,
    JOB_FIELD_LIMITS.maxSkillsPerBucket,
    JOB_FIELD_LIMITS.skillMaxLength,
  );

  return { requiredSkills, preferredSkills, softSkills };
}

export function normalizeLineItems(
  items: readonly string[],
  maxItems: number,
  maxLen = JOB_FIELD_LIMITS.listItemMaxLength,
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of items) {
    const cleaned = sanitizePlainText(raw).replace(/\s+/g, ' ');
    if (!cleaned || containsUnsafeMarkup(cleaned)) continue;
    const bounded = cleaned.slice(0, maxLen);
    const key = bounded.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(bounded);
    }
    if (result.length >= maxItems) break;
  }
  return result;
}

export function normalizeGraduationYears(years: readonly number[]): number[] {
  const unique = new Set<number>();
  for (const y of years) {
    if (Number.isInteger(y) && y >= 2000 && y <= 2040) {
      unique.add(y);
    }
    if (unique.size >= JOB_FIELD_LIMITS.maxGraduationYears) break;
  }
  return Array.from(unique).sort((a, b) => a - b);
}

export function isFutureDeadlineDateString(
  dateStr: string,
  nowMs: number = Date.now(),
): boolean {
  const trimmed = dateStr.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return false;
  }
  const endOfDayUtc = parseDeadlineEndOfDayMs(trimmed);
  return endOfDayUtc !== null && endOfDayUtc > nowMs;
}

export function parseDeadlineEndOfDayMs(dateStr: string): number | null {
  const trimmed = dateStr.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date.getTime();
}

export const ALLOWED_JOB_TRANSITIONS: Record<JobStatus, readonly JobStatus[]> = {
  draft: ['draft', 'published'],
  published: ['published', 'closed', 'expired'],
  closed: ['closed', 'published'],
  expired: ['expired', 'published'],
};

export function isAllowedJobStatusTransition(
  fromStatus: JobStatus,
  toStatus: JobStatus,
): boolean {
  return ALLOWED_JOB_TRANSITIONS[fromStatus].includes(toStatus);
}

const safePlainString = (maxLen: number, label: string) =>
  z
    .string()
    .transform(sanitizePlainText)
    .refine(
      (val) => !containsUnsafeMarkup(val),
      `${label} cannot contain HTML tags or executable script patterns.`,
    )
    .refine(
      (val) => val.length <= maxLen,
      `${label} must be ${maxLen} characters or fewer.`,
    );

const safeTagArray = (maxItems: number, maxLen: number, label: string) =>
  z
    .array(z.string())
    .refine(
      (arr) => arr.every((item) => !containsUnsafeMarkup(item)),
      `${label} entries cannot contain HTML or script tags.`,
    )
    .transform((arr) => normalizeAndDeduplicateTags(arr, maxItems, maxLen));

const safeLineArray = (maxItems: number, label: string) =>
  z
    .array(z.string())
    .refine(
      (arr) => arr.every((item) => !containsUnsafeMarkup(item)),
      `${label} entries cannot contain HTML or script tags.`,
    )
    .transform((arr) =>
      normalizeLineItems(arr, maxItems, JOB_FIELD_LIMITS.listItemMaxLength),
    );

const nullableNonNegativeNumber = (label: string) =>
  z
    .number({ error: `${label} must be a valid number.` })
    .finite(`${label} must be finite.`)
    .min(JOB_FIELD_LIMITS.salaryMin, `${label} cannot be negative.`)
    .max(JOB_FIELD_LIMITS.salaryMax, `${label} exceeds the supported maximum.`)
    .nullable();

const JobBaseObjectSchema = z.object({
  companyName: safePlainString(JOB_FIELD_LIMITS.companyNameMax, 'Company name'),
  title: safePlainString(JOB_FIELD_LIMITS.titleMax, 'Job title'),
  department: safePlainString(JOB_FIELD_LIMITS.departmentMax, 'Department'),
  category: z.enum(JOB_CATEGORIES, {
    error: 'Select a supported job category.',
  }),
  employmentType: z.enum(EMPLOYMENT_TYPES, {
    error: 'Select a supported employment type.',
  }),
  workplaceType: z.enum(WORKPLACE_TYPES, {
    error: 'Select Remote, Hybrid, or On-site.',
  }),
  location: safePlainString(JOB_FIELD_LIMITS.locationMax, 'Job location'),
  vacancies: z
    .number({ error: 'Vacancies must be a whole number.' })
    .int('Vacancies must be a whole number.')
    .min(JOB_FIELD_LIMITS.vacanciesMin, 'Vacancies must be at least 1.')
    .max(JOB_FIELD_LIMITS.vacanciesMax, 'Vacancies cannot exceed 10,000.'),

  education: z.enum(EDUCATION_LEVELS, {
    error: 'Select a minimum education level.',
  }),
  eligibleDegrees: safeTagArray(
    JOB_FIELD_LIMITS.maxDegrees,
    JOB_FIELD_LIMITS.skillMaxLength,
    'Eligible degree',
  ),
  graduationYears: z
    .array(z.number().int().min(2000).max(2040))
    .transform(normalizeGraduationYears),
  experienceMin: z
    .number({ error: 'Minimum experience must be a number.' })
    .min(JOB_FIELD_LIMITS.experienceMin, 'Minimum experience cannot be negative.')
    .max(JOB_FIELD_LIMITS.experienceMax, 'Minimum experience cannot exceed 60 years.'),
  experienceMax: z
    .number({ error: 'Maximum experience must be a number.' })
    .min(JOB_FIELD_LIMITS.experienceMin, 'Maximum experience cannot be negative.')
    .max(JOB_FIELD_LIMITS.experienceMax, 'Maximum experience cannot exceed 60 years.'),
  requiredSkills: safeTagArray(
    JOB_FIELD_LIMITS.maxSkillsPerBucket,
    JOB_FIELD_LIMITS.skillMaxLength,
    'Required technical skill',
  ),
  preferredSkills: safeTagArray(
    JOB_FIELD_LIMITS.maxSkillsPerBucket,
    JOB_FIELD_LIMITS.skillMaxLength,
    'Preferred technical skill',
  ),
  softSkills: safeTagArray(
    JOB_FIELD_LIMITS.maxSkillsPerBucket,
    JOB_FIELD_LIMITS.skillMaxLength,
    'Soft skill',
  ),
  certifications: safeTagArray(
    JOB_FIELD_LIMITS.maxCertifications,
    JOB_FIELD_LIMITS.skillMaxLength,
    'Certification',
  ),

  salaryMin: nullableNonNegativeNumber('Minimum salary'),
  salaryMax: nullableNonNegativeNumber('Maximum salary'),
  stipend: nullableNonNegativeNumber('Internship stipend'),
  currency: z.enum(SALARY_CURRENCIES, {
    error: 'Select a supported currency.',
  }),
  salaryFrequency: z.enum(SALARY_FREQUENCIES, {
    error: 'Select a salary frequency.',
  }),
  benefits: safeTagArray(
    JOB_FIELD_LIMITS.maxBenefits,
    JOB_FIELD_LIMITS.skillMaxLength,
    'Benefit',
  ),
  salaryVisible: z.boolean(),

  description: safePlainString(JOB_FIELD_LIMITS.descriptionMax, 'Job overview'),
  responsibilities: safeLineArray(
    JOB_FIELD_LIMITS.maxResponsibilities,
    'Key responsibilities',
  ),
  qualifications: safeLineArray(
    JOB_FIELD_LIMITS.maxQualifications,
    'Required qualifications',
  ),
  preferredQualifications: safeLineArray(
    JOB_FIELD_LIMITS.maxQualifications,
    'Preferred qualifications',
  ),
  selectionProcess: safePlainString(
    JOB_FIELD_LIMITS.selectionProcessMax,
    'Selection process',
  ),
  applicationDeadline: z
    .string()
    .trim()
    .refine(
      (val) => val === '' || /^\d{4}-\d{2}-\d{2}$/.test(val),
      'Application deadline must use YYYY-MM-DD format.',
    ),
  additionalInfo: safePlainString(
    JOB_FIELD_LIMITS.additionalInfoMax,
    'Additional information',
  ),
});

function applyCrossFieldConsistency(
  data: z.infer<typeof JobBaseObjectSchema>,
  ctx: z.RefinementCtx,
) {
  if (data.experienceMin > data.experienceMax) {
    ctx.addIssue({
      code: 'custom',
      path: ['experienceMax'],
      message: 'Maximum experience must be greater than or equal to minimum experience.',
    });
  }

  if (
    data.salaryMin !== null &&
    data.salaryMax !== null &&
    data.salaryMin > data.salaryMax
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['salaryMax'],
      message: 'Maximum salary must be greater than or equal to minimum salary.',
    });
  }
}

function normalizeFormPayload(data: z.infer<typeof JobBaseObjectSchema>) {
  const buckets = normalizeSkillBuckets({
    requiredSkills: data.requiredSkills,
    preferredSkills: data.preferredSkills,
    softSkills: data.softSkills,
  });
  return {
    ...data,
    ...buckets,
  };
}

/**
 * Draft schema: allows partial fields (description, responsibilities, skills, deadline optional)
 * while still enforcing safe text, positive vacancies, valid ranges, and normalized skills.
 */
export const JobDraftSchema = JobBaseObjectSchema.superRefine((data, ctx) => {
  if (data.title.length < JOB_FIELD_LIMITS.titleMin) {
    ctx.addIssue({
      code: 'custom',
      path: ['title'],
      message: 'Job title must be at least 3 characters to save a draft.',
    });
  }
  if (data.companyName.length < JOB_FIELD_LIMITS.companyNameMin) {
    ctx.addIssue({
      code: 'custom',
      path: ['companyName'],
      message: 'Company name must be at least 2 characters.',
    });
  }
  applyCrossFieldConsistency(data, ctx);
}).transform(normalizeFormPayload);

/**
 * Publish schema: requires complete, non-discriminatory, valid job information and a future deadline.
 */
export const JobPublishSchema = JobBaseObjectSchema.superRefine((data, ctx) => {
  if (data.title.length < JOB_FIELD_LIMITS.titleMin) {
    ctx.addIssue({
      code: 'custom',
      path: ['title'],
      message: 'Job title must be at least 3 characters.',
    });
  }
  if (data.companyName.length < JOB_FIELD_LIMITS.companyNameMin) {
    ctx.addIssue({
      code: 'custom',
      path: ['companyName'],
      message: 'Company name must be at least 2 characters.',
    });
  }
  if (data.department.length < JOB_FIELD_LIMITS.departmentMin) {
    ctx.addIssue({
      code: 'custom',
      path: ['department'],
      message: 'Department must be at least 2 characters.',
    });
  }
  if (data.location.length < JOB_FIELD_LIMITS.locationMin) {
    ctx.addIssue({
      code: 'custom',
      path: ['location'],
      message: 'Job location must be at least 2 characters.',
    });
  }
  if (data.requiredSkills.length === 0) {
    ctx.addIssue({
      code: 'custom',
      path: ['requiredSkills'],
      message: 'Add at least 1 required technical skill before publishing.',
    });
  }
  if (data.description.length < JOB_FIELD_LIMITS.descriptionMin) {
    ctx.addIssue({
      code: 'custom',
      path: ['description'],
      message: 'Job overview must be at least 30 characters before publishing.',
    });
  }
  if (data.responsibilities.length === 0) {
    ctx.addIssue({
      code: 'custom',
      path: ['responsibilities'],
      message: 'Add at least 1 key responsibility before publishing.',
    });
  }
  if (data.qualifications.length === 0) {
    ctx.addIssue({
      code: 'custom',
      path: ['qualifications'],
      message: 'Add at least 1 required qualification before publishing.',
    });
  }
  if (data.selectionProcess.length < JOB_FIELD_LIMITS.selectionProcessMin) {
    ctx.addIssue({
      code: 'custom',
      path: ['selectionProcess'],
      message: 'Describe the selection process (at least 5 characters) before publishing.',
    });
  }
  if (!data.applicationDeadline) {
    ctx.addIssue({
      code: 'custom',
      path: ['applicationDeadline'],
      message: 'Application deadline is required before publishing.',
    });
  } else if (!isFutureDeadlineDateString(data.applicationDeadline)) {
    ctx.addIssue({
      code: 'custom',
      path: ['applicationDeadline'],
      message: 'Application deadline must be a valid future date.',
    });
  }
  if (
    data.salaryMin === null &&
    data.salaryMax === null &&
    data.stipend === null
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['salaryMin'],
      message:
        'Provide a salary range or internship stipend (you can hide it from students using Salary Visibility).',
    });
  }

  applyCrossFieldConsistency(data, ctx);
}).transform(normalizeFormPayload);

export type JobFormValues = z.infer<typeof JobBaseObjectSchema>;

/**
 * Structured requirements projection prepared for Stage 3.4 AI matching without
 * storing redundant copies or exposing private recruiter data.
 */
export interface NormalizedJobRequirementsForMatching {
  jobId: string;
  mandatoryTechnicalSkills: string[];
  preferredTechnicalSkills: string[];
  softSkills: string[];
  educationRequirements: {
    minimumEducation: EducationLevel;
    eligibleDegrees: string[];
    graduationYears: number[];
    certifications: string[];
  };
  experienceRequirements: {
    minYears: number;
    maxYears: number;
  };
}

export function extractNormalizedJobRequirements(job: {
  jobId: string;
  requiredSkills: string[];
  preferredSkills: string[];
  softSkills: string[];
  education: EducationLevel;
  eligibleDegrees: string[];
  graduationYears: number[];
  certifications: string[];
  experienceMin: number;
  experienceMax: number;
}): NormalizedJobRequirementsForMatching {
  const normalizedBuckets = normalizeSkillBuckets({
    requiredSkills: job.requiredSkills,
    preferredSkills: job.preferredSkills,
    softSkills: job.softSkills,
  });

  return {
    jobId: job.jobId,
    mandatoryTechnicalSkills: normalizedBuckets.requiredSkills.map(normalizeSkillName),
    preferredTechnicalSkills: normalizedBuckets.preferredSkills.map(normalizeSkillName),
    softSkills: normalizedBuckets.softSkills.map(normalizeSkillName),
    educationRequirements: {
      minimumEducation: job.education,
      eligibleDegrees: job.eligibleDegrees.map(normalizeSkillName),
      graduationYears: normalizeGraduationYears(job.graduationYears),
      certifications: job.certifications.map(normalizeSkillName),
    },
    experienceRequirements: {
      minYears: job.experienceMin,
      maxYears: job.experienceMax,
    },
  };
}
