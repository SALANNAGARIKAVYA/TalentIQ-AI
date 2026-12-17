import { describe, expect, it } from 'vitest';
import { computeCandidateAlignments } from '../../src/pages/recruiter/RecruiterCandidatesPage';
import { computeRecruiterAnalytics } from '../../src/pages/recruiter/RecruiterAnalyticsPage';
import {
  RecruiterWorkspaceSettingsSchema,
  buildDefaultRecruiterSettings,
} from '../../src/services/recruiterSettingsService';
import type { JobApplicationRecord, JobPostingRecord } from '../../src/types';

function makeJob(overrides: Partial<JobPostingRecord> = {}): JobPostingRecord {
  return {
    jobId: 'job-1',
    recruiterId: 'rec-1',
    companyName: 'Northstar Systems',
    title: 'Backend Engineer',
    department: 'Engineering',
    category: 'Software Engineering',
    employmentType: 'Full-time',
    workplaceType: 'Hybrid',
    location: 'Bengaluru, India',
    vacancies: 3,
    education: "Bachelor's Degree",
    eligibleDegrees: ['B.Tech'],
    graduationYears: [2026],
    experienceMin: 0,
    experienceMax: 2,
    requiredSkills: ['TypeScript', 'Node.js', 'PostgreSQL', 'Docker'],
    preferredSkills: ['Redis', 'Kubernetes'],
    softSkills: ['Communication'],
    certifications: [],
    salaryMin: null,
    salaryMax: null,
    stipend: null,
    currency: 'INR',
    salaryFrequency: 'Yearly',
    salaryVisible: false,
    benefits: [],
    description: 'Build reliable backend APIs.',
    responsibilities: ['Design REST endpoints'],
    qualifications: ['CS degree'],
    preferredQualifications: [],
    selectionProcess: 'Coding + System Design',
    applicationDeadline: null,
    additionalInfo: '',
    status: 'published',
    effectiveStatus: 'published',
    ...overrides,
  };
}

function makeApplication(
  overrides: Partial<JobApplicationRecord> = {},
): JobApplicationRecord {
  return {
    applicationId: 'stu-1__job-1',
    jobId: 'job-1',
    recruiterId: 'rec-1',
    studentId: 'stu-1',
    jobTitle: 'Backend Engineer',
    companyName: 'Northstar Systems',
    location: 'Bengaluru, India',
    employmentType: 'Full-time',
    workplaceType: 'Hybrid',
    applicationDeadlineMs: null,
    applicantDetails: {
      fullName: 'Aarav Rao',
      email: 'aarav@example.edu',
      contactNumber: '+91 98765 43210',
      university: 'Synthetic Tech Institute',
      degreeSpecialization: 'B.Tech Computer Science',
      graduationYear: 2026,
      relevantSkills: ['typescript ', 'Node.js', 'Docker', 'Redis'],
      portfolioUrl: '',
      githubUrl: '',
      linkedInUrl: '',
      availability: 'Immediately',
      consentSharedWithRecruiter: true,
    },
    resumeReference: {
      mode: 'saved_analysis',
      fileName: 'Aarav_Resume.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 0,
      resumeAnalysisId: 'res-1',
      resumeScore: 82,
      targetRole: 'Backend Engineer',
      hasPrivateFile: false,
    },
    coverLetter: 'Excited to contribute to Northstar backend services.',
    compatibilityScore: 78,
    eligibilitySummary: {
      passedMandatoryChecks: true,
      advisoryNotes: [],
    },
    status: 'Shortlisted',
    recruiterNotes: '',
    interviewSchedule: null,
    statusHistory: [],
    submittedAtMs: 1736200000000,
    updatedAtMs: 1736200000000,
    ...overrides,
  };
}

describe('Phases B-F — Recruiter Analytics, Candidate Alignment & Workspace Settings', () => {
  it('computes case-insensitive required and preferred skill overlap accurately', () => {
    const job1 = makeJob();
    const job2 = makeJob({
      jobId: 'job-2',
      title: 'General Trainee',
      requiredSkills: [],
      preferredSkills: [],
    });

    const app1 = makeApplication();
    const app2 = makeApplication({
      applicationId: 'stu-2__job-2',
      jobId: 'job-2',
      studentId: 'stu-2',
      jobTitle: 'General Trainee',
      applicantDetails: {
        ...makeApplication().applicantDetails,
        fullName: 'Diya Nair',
        relevantSkills: ['Python'],
      },
    });

    const alignments = computeCandidateAlignments([app1, app2], [job1, job2]);
    expect(alignments).toHaveLength(2);

    expect(alignments[0].matchedRequiredSkills).toEqual([
      'TypeScript',
      'Node.js',
      'Docker',
    ]);
    expect(alignments[0].missingRequiredSkills).toEqual(['PostgreSQL']);
    expect(alignments[0].matchedPreferredSkills).toEqual(['Redis']);
    expect(alignments[0].requiredMatchPercent).toBe(75);

    expect(alignments[1].requiredMatchPercent).toBe(100);
  });

  it('computes zero-fabrication recruiter analytics across empty and active pipelines', () => {
    const emptySummary = computeRecruiterAnalytics([], []);
    expect(emptySummary.totalJobs).toBe(0);
    expect(emptySummary.totalApplications).toBe(0);
    expect(emptySummary.shortlistRatePercent).toBe(0);
    expect(emptySummary.offerRatePercent).toBe(0);
    expect(emptySummary.skillDemand).toEqual([]);

    const jobs = [
      makeJob({ jobId: 'job-1', vacancies: 3, effectiveStatus: 'published' }),
      makeJob({
        jobId: 'job-2',
        title: 'Frontend Intern',
        vacancies: 2,
        status: 'draft',
        effectiveStatus: 'draft',
        requiredSkills: ['React', 'TypeScript'],
      }),
      makeJob({
        jobId: 'job-3',
        title: 'Archived Role',
        vacancies: 1,
        status: 'closed',
        effectiveStatus: 'closed',
        requiredSkills: ['Java'],
      }),
    ];

    const apps = [
      makeApplication({ applicationId: 'a1', jobId: 'job-1', status: 'Offer' }),
      makeApplication({
        applicationId: 'a2',
        jobId: 'job-1',
        status: 'Rejected',
        applicantDetails: {
          ...makeApplication().applicantDetails,
          relevantSkills: ['TypeScript'],
        },
      }),
      makeApplication({
        applicationId: 'a3',
        jobId: 'job-1',
        status: 'Submitted',
        applicantDetails: {
          ...makeApplication().applicantDetails,
          relevantSkills: ['React'],
        },
      }),
      makeApplication({
        applicationId: 'a4',
        jobId: 'job-1',
        status: 'Interview',
      }),
    ];

    const summary = computeRecruiterAnalytics(jobs, apps);
    expect(summary.totalJobs).toBe(3);
    expect(summary.publishedJobs).toBe(1);
    expect(summary.draftJobs).toBe(1);
    expect(summary.closedOrExpiredJobs).toBe(1);
    expect(summary.totalVacancies).toBe(3);
    expect(summary.totalApplications).toBe(4);
    expect(summary.activePipelineCount).toBe(3);
    expect(summary.shortlistRatePercent).toBe(50);
    expect(summary.offerRatePercent).toBe(25);
    expect(summary.jobRows[0].applicants).toBe(4);
    expect(summary.jobRows[0].offers).toBe(1);
    expect(summary.jobRows[0].conversionPercent).toBe(50);

    const tsSkill = summary.skillDemand.find(
      (s) => s.skill.toLowerCase() === 'typescript',
    );
    expect(tsSkill).toBeDefined();
    expect(tsSkill!.jobCount).toBe(2);
    expect(tsSkill!.applicantMatches).toBe(3);
    expect(tsSkill!.coveragePercent).toBe(75);
  });

  it('validates RecruiterWorkspaceSettingsSchema bounds and defaults strictly', () => {
    const defaults = buildDefaultRecruiterSettings('rec-uid-123');
    expect(RecruiterWorkspaceSettingsSchema.safeParse(defaults).success).toBe(true);

    expect(
      RecruiterWorkspaceSettingsSchema.safeParse({
        ...defaults,
        defaultInterviewDurationMinutes: 5,
      }).success,
    ).toBe(false);

    expect(
      RecruiterWorkspaceSettingsSchema.safeParse({
        ...defaults,
        unexpectedField: true,
      }).success,
    ).toBe(false);
  });
});
