import { describe, expect, it } from 'vitest';
import {
  JobDraftSchema,
  JobPublishSchema,
  containsUnsafeMarkup,
  extractNormalizedJobRequirements,
  isAllowedJobStatusTransition,
  normalizeAndDeduplicateTags,
  normalizeSkillBuckets,
} from '../../src/schemas/jobSchema';
import { JobFormValues } from '../../src/types';

function makeCompleteValidJob(overrides?: Partial<JobFormValues>): JobFormValues {
  const futureYear = new Date().getUTCFullYear() + 1;
  return {
    companyName: 'Northstar Systems Inc.',
    title: 'Senior Full-Stack Engineer',
    department: 'Platform Engineering',
    category: 'Software Engineering',
    employmentType: 'Full-time',
    workplaceType: 'Hybrid',
    location: 'Bengaluru, India',
    vacancies: 3,
    education: "Bachelor's Degree",
    eligibleDegrees: ['B.Tech', 'MCA'],
    graduationYears: [2025, 2026],
    experienceMin: 1,
    experienceMax: 4,
    requiredSkills: ['TypeScript', 'React', 'PostgreSQL'],
    preferredSkills: ['Docker', 'Kubernetes'],
    softSkills: ['Communication', 'Ownership'],
    certifications: ['AWS Certified Developer'],
    salaryMin: 1200000,
    salaryMax: 1800000,
    stipend: null,
    currency: 'INR',
    salaryFrequency: 'Yearly',
    benefits: ['Health Insurance', 'Flexible Work Hours'],
    salaryVisible: true,
    description:
      'Design, build, and scale full-stack TypeScript services and candidate analytics workflows.',
    responsibilities: [
      'Architect modular React and Node.js services',
      'Collaborate across product and QA engineering loops',
    ],
    qualifications: [
      'Strong proficiency in TypeScript and relational SQL modeling',
      'Hands-on testing experience with Vitest or Playwright',
    ],
    preferredQualifications: ['Experience with Cloud Firestore security rules'],
    selectionProcess: '1. Resume review -> 2. Technical coding -> 3. System design panel',
    applicationDeadline: `${futureYear}-11-30`,
    additionalInfo: 'Equal opportunity workplace.',
    ...overrides,
  };
}

describe('Stage 3.2 Job Schema Validation, Normalization & Lifecycle Guards', () => {
  it('allows incomplete drafts while validating core safe fields and positive vacancies', () => {
    const partialDraft: JobFormValues = makeCompleteValidJob({
      department: '',
      location: '',
      requiredSkills: [],
      description: '',
      responsibilities: [],
      qualifications: [],
      selectionProcess: '',
      applicationDeadline: '',
      salaryMin: null,
      salaryMax: null,
      stipend: null,
    });

    const draftResult = JobDraftSchema.safeParse(partialDraft);
    expect(draftResult.success).toBe(true);

    const publishResult = JobPublishSchema.safeParse(partialDraft);
    expect(publishResult.success).toBe(false);
  });

  it('rejects negative vacancies, inverted salary ranges, inverted experience ranges, and expired deadlines', () => {
    const invalidVacancies = JobDraftSchema.safeParse(
      makeCompleteValidJob({ vacancies: 0 }),
    );
    expect(invalidVacancies.success).toBe(false);

    const invalidSalary = JobPublishSchema.safeParse(
      makeCompleteValidJob({ salaryMin: 2000000, salaryMax: 1000000 }),
    );
    expect(invalidSalary.success).toBe(false);
    if (!invalidSalary.success) {
      expect(invalidSalary.error.issues[0].message).toMatch(/Maximum salary/i);
    }

    const negativeSalary = JobDraftSchema.safeParse(
      makeCompleteValidJob({ salaryMin: -500 }),
    );
    expect(negativeSalary.success).toBe(false);

    const invalidExp = JobDraftSchema.safeParse(
      makeCompleteValidJob({ experienceMin: 5, experienceMax: 2 }),
    );
    expect(invalidExp.success).toBe(false);

    const pastDeadline = JobPublishSchema.safeParse(
      makeCompleteValidJob({ applicationDeadline: '2020-01-15' }),
    );
    expect(pastDeadline.success).toBe(false);
    if (!pastDeadline.success) {
      expect(pastDeadline.error.issues[0].message).toMatch(/future date/i);
    }
  });

  it('normalizes duplicate skills consistently with Skill Gap normalization and separates skill buckets', () => {
    const deduped = normalizeAndDeduplicateTags(
      ['TypeScript', ' typescript ', 'React', 'REACT  ', 'SQL'],
      30,
      60,
    );
    expect(deduped).toEqual(['TypeScript', 'React', 'SQL']);

    const buckets = normalizeSkillBuckets({
      requiredSkills: ['TypeScript', 'typescript', 'Node.js'],
      preferredSkills: ['Node.js', 'Docker', 'docker'],
      softSkills: ['Communication', ' communication '],
    });
    expect(buckets.requiredSkills).toEqual(['TypeScript', 'Node.js']);
    expect(buckets.preferredSkills).toEqual(['Docker']);
    expect(buckets.softSkills).toEqual(['Communication']);

    const stage34 = extractNormalizedJobRequirements({
      jobId: 'job-001',
      ...buckets,
      education: "Bachelor's Degree",
      eligibleDegrees: ['B.Tech'],
      graduationYears: [2026],
      certifications: ['AWS Cloud Practitioner'],
      experienceMin: 1,
      experienceMax: 3,
    });
    expect(stage34.mandatoryTechnicalSkills).toEqual(['typescript', 'node.js']);
    expect(stage34.preferredTechnicalSkills).toEqual(['docker']);
    expect(stage34.softSkills).toEqual(['communication']);
    expect(stage34.experienceRequirements).toEqual({ minYears: 1, maxYears: 3 });
  });

  it('blocks HTML tags, event handlers, and script injection payloads', () => {
    expect(containsUnsafeMarkup('<script>alert(1)</script>')).toBe(true);
    expect(containsUnsafeMarkup('javascript:alert(1)')).toBe(true);
    expect(containsUnsafeMarkup('<img src=x onerror=alert(1)>')).toBe(true);
    expect(containsUnsafeMarkup('Build scalable APIs & React UIs')).toBe(false);

    const xssPublish = JobPublishSchema.safeParse(
      makeCompleteValidJob({
        description:
          '<script>fetch("https://evil.test")</script> Full stack role description with enough chars.',
      }),
    );
    expect(xssPublish.success).toBe(false);
  });

  it('enforces valid lifecycle status transitions', () => {
    expect(isAllowedJobStatusTransition('draft', 'published')).toBe(true);
    expect(isAllowedJobStatusTransition('published', 'closed')).toBe(true);
    expect(isAllowedJobStatusTransition('published', 'expired')).toBe(true);
    expect(isAllowedJobStatusTransition('closed', 'published')).toBe(true);
    expect(isAllowedJobStatusTransition('expired', 'published')).toBe(true);

    expect(isAllowedJobStatusTransition('published', 'draft')).toBe(false);
    expect(isAllowedJobStatusTransition('closed', 'draft')).toBe(false);
    expect(isAllowedJobStatusTransition('expired', 'draft')).toBe(false);
    expect(isAllowedJobStatusTransition('draft', 'closed')).toBe(false);
  });
});
