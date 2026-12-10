import { z } from 'zod';

export const COMPANY_SIZE_OPTIONS = [
  '1-10',
  '11-50',
  '51-200',
  '201-500',
  '501-1000',
  '1000+',
] as const;

export type CompanySizeOption = (typeof COMPANY_SIZE_OPTIONS)[number];

export const RECRUITER_PROFILE_LIMITS = {
  fullNameMin: 2,
  fullNameMax: 100,
  companyNameMin: 2,
  companyNameMax: 140,
  industryMin: 2,
  industryMax: 80,
  locationMin: 2,
  locationMax: 120,
  descriptionMin: 20,
  descriptionMax: 1200,
  designationMin: 2,
  designationMax: 80,
  departmentMin: 2,
  departmentMax: 80,
  workEmailMin: 5,
  workEmailMax: 254,
  websiteMax: 200,
  linkedInUrlMax: 220,
} as const;

export const RECRUITER_URL_PATTERN = /^https?:\/\/[^\s/$.?#].[^\s]*$/i;
export const RECRUITER_LINKEDIN_PATTERN =
  /^https:\/\/([a-z0-9-]+\.)?linkedin\.com\/[^\s]+$/i;
export const RECRUITER_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeWebUrlOrigin(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  return trimmed.replace(/^(https?:\/\/[^/?#]+)/i, (prefix) => prefix.toLowerCase());
}

export function isValidSafeWebsiteUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.length > RECRUITER_PROFILE_LIMITS.websiteMax) return false;
  if (!RECRUITER_URL_PATTERN.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isValidCompanyLinkedInUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.length > RECRUITER_PROFILE_LIMITS.linkedInUrlMax) return false;
  if (!RECRUITER_LINKEDIN_PATTERN.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    return (
      parsed.protocol === 'https:' &&
      (host === 'linkedin.com' || host.endsWith('.linkedin.com'))
    );
  } catch {
    return false;
  }
}

export const RecruiterCompanyProfileFormSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(
      RECRUITER_PROFILE_LIMITS.fullNameMin,
      'Recruiter full name must be at least 2 characters.',
    )
    .max(
      RECRUITER_PROFILE_LIMITS.fullNameMax,
      'Recruiter full name must be 100 characters or fewer.',
    ),
  companyName: z
    .string()
    .trim()
    .min(
      RECRUITER_PROFILE_LIMITS.companyNameMin,
      'Company name must be at least 2 characters.',
    )
    .max(
      RECRUITER_PROFILE_LIMITS.companyNameMax,
      'Company name must be 140 characters or fewer.',
    ),
  industry: z
    .string()
    .trim()
    .min(
      RECRUITER_PROFILE_LIMITS.industryMin,
      'Industry must be at least 2 characters.',
    )
    .max(
      RECRUITER_PROFILE_LIMITS.industryMax,
      'Industry must be 80 characters or fewer.',
    ),
  companySize: z.enum(COMPANY_SIZE_OPTIONS, {
    error: 'Select a valid company size range.',
  }),
  website: z
    .string()
    .trim()
    .max(
      RECRUITER_PROFILE_LIMITS.websiteMax,
      'Company website URL must be 200 characters or fewer.',
    )
    .transform(normalizeWebUrlOrigin)
    .refine(
      isValidSafeWebsiteUrl,
      'Enter a valid website URL starting with https:// or http:// (or leave blank).',
    ),
  location: z
    .string()
    .trim()
    .min(
      RECRUITER_PROFILE_LIMITS.locationMin,
      'Company location must be at least 2 characters.',
    )
    .max(
      RECRUITER_PROFILE_LIMITS.locationMax,
      'Company location must be 120 characters or fewer.',
    ),
  description: z
    .string()
    .trim()
    .min(
      RECRUITER_PROFILE_LIMITS.descriptionMin,
      'Company description must be at least 20 characters.',
    )
    .max(
      RECRUITER_PROFILE_LIMITS.descriptionMax,
      'Company description must be 1,200 characters or fewer.',
    ),
  designation: z
    .string()
    .trim()
    .min(
      RECRUITER_PROFILE_LIMITS.designationMin,
      'Recruiter designation must be at least 2 characters.',
    )
    .max(
      RECRUITER_PROFILE_LIMITS.designationMax,
      'Recruiter designation must be 80 characters or fewer.',
    ),
  department: z
    .string()
    .trim()
    .min(
      RECRUITER_PROFILE_LIMITS.departmentMin,
      'Hiring department must be at least 2 characters.',
    )
    .max(
      RECRUITER_PROFILE_LIMITS.departmentMax,
      'Hiring department must be 80 characters or fewer.',
    ),
  workEmail: z
    .string()
    .trim()
    .toLowerCase()
    .min(
      RECRUITER_PROFILE_LIMITS.workEmailMin,
      'Enter a valid recruiter work email address.',
    )
    .max(
      RECRUITER_PROFILE_LIMITS.workEmailMax,
      'Work email must be 254 characters or fewer.',
    )
    .regex(RECRUITER_EMAIL_PATTERN, 'Enter a valid recruiter work email address.'),
  linkedInUrl: z
    .string()
    .trim()
    .max(
      RECRUITER_PROFILE_LIMITS.linkedInUrlMax,
      'LinkedIn company URL must be 220 characters or fewer.',
    )
    .transform(normalizeWebUrlOrigin)
    .refine(
      isValidCompanyLinkedInUrl,
      'Enter a valid LinkedIn URL starting with https://linkedin.com/ (or leave blank).',
    ),
});

export type RecruiterCompanyProfileFormValues = z.infer<
  typeof RecruiterCompanyProfileFormSchema
>;

export const RecruiterCompanyProfileDocSchema = z.object({
  uid: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[a-zA-Z0-9_-]+$/),
  companyName: z
    .string()
    .trim()
    .min(RECRUITER_PROFILE_LIMITS.companyNameMin)
    .max(RECRUITER_PROFILE_LIMITS.companyNameMax),
  industry: z
    .string()
    .trim()
    .min(RECRUITER_PROFILE_LIMITS.industryMin)
    .max(RECRUITER_PROFILE_LIMITS.industryMax),
  companySize: z.enum(COMPANY_SIZE_OPTIONS),
  website: z
    .string()
    .trim()
    .max(RECRUITER_PROFILE_LIMITS.websiteMax)
    .transform(normalizeWebUrlOrigin)
    .refine(isValidSafeWebsiteUrl),
  location: z
    .string()
    .trim()
    .min(RECRUITER_PROFILE_LIMITS.locationMin)
    .max(RECRUITER_PROFILE_LIMITS.locationMax),
  description: z
    .string()
    .trim()
    .min(RECRUITER_PROFILE_LIMITS.descriptionMin)
    .max(RECRUITER_PROFILE_LIMITS.descriptionMax),
  designation: z
    .string()
    .trim()
    .min(RECRUITER_PROFILE_LIMITS.designationMin)
    .max(RECRUITER_PROFILE_LIMITS.designationMax),
  department: z
    .string()
    .trim()
    .min(RECRUITER_PROFILE_LIMITS.departmentMin)
    .max(RECRUITER_PROFILE_LIMITS.departmentMax),
  workEmail: z
    .string()
    .trim()
    .toLowerCase()
    .min(RECRUITER_PROFILE_LIMITS.workEmailMin)
    .max(RECRUITER_PROFILE_LIMITS.workEmailMax)
    .regex(RECRUITER_EMAIL_PATTERN),
  linkedInUrl: z
    .string()
    .trim()
    .max(RECRUITER_PROFILE_LIMITS.linkedInUrlMax)
    .transform(normalizeWebUrlOrigin)
    .refine(isValidCompanyLinkedInUrl),
});

export interface CompanyProfileCompletionSummary {
  percentage: number;
  completedCount: number;
  totalCount: number;
  missingFields: string[];
  hasSavedCompanyProfile: boolean;
}

export function calculateCompanyProfileCompletion(input: {
  fullName?: string | null;
  companyName?: string | null;
  industry?: string | null;
  companySize?: string | null;
  website?: string | null;
  location?: string | null;
  description?: string | null;
  designation?: string | null;
  department?: string | null;
  workEmail?: string | null;
  linkedInUrl?: string | null;
  hasSavedCompanyProfile?: boolean;
}): CompanyProfileCompletionSummary {
  const trackedFields: { label: string; filled: boolean }[] = [
    { label: 'Recruiter full name', filled: Boolean(input.fullName?.trim()) },
    { label: 'Company name', filled: Boolean(input.companyName?.trim()) },
    { label: 'Industry', filled: Boolean(input.industry?.trim()) },
    { label: 'Company size', filled: Boolean(input.companySize?.trim()) },
    { label: 'Company website', filled: Boolean(input.website?.trim()) },
    { label: 'Company location', filled: Boolean(input.location?.trim()) },
    { label: 'Company description', filled: Boolean(input.description?.trim()) },
    { label: 'Recruiter designation', filled: Boolean(input.designation?.trim()) },
    { label: 'Hiring department', filled: Boolean(input.department?.trim()) },
    { label: 'Work email', filled: Boolean(input.workEmail?.trim()) },
    { label: 'LinkedIn company URL', filled: Boolean(input.linkedInUrl?.trim()) },
  ];

  const completedCount = trackedFields.filter((item) => item.filled).length;
  const totalCount = trackedFields.length;
  const percentage = Math.round((completedCount / totalCount) * 100);
  const missingFields = trackedFields
    .filter((item) => !item.filled)
    .map((item) => item.label);

  return {
    percentage,
    completedCount,
    totalCount,
    missingFields,
    hasSavedCompanyProfile: Boolean(input.hasSavedCompanyProfile),
  };
}
