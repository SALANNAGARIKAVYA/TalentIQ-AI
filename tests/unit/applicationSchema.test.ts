import { describe, expect, it } from 'vitest';
import {
  MAX_APPLICATION_RESUME_BYTES,
  SubmitInternalApplicationRequestSchema,
  buildExternalTrackingId,
  buildInternalApplicationId,
  canRecruiterTransitionStatus,
  canStudentWithdrawApplication,
  evaluateMandatoryJobEligibility,
  isPdfBufferValid,
  normalizeApplicationSkillsInput,
} from '../../src/schemas/applicationSchema';

describe('applicationSchema & lifecycle rules (Stage 3.5)', () => {
  it('builds deterministic internal and external application IDs safely', () => {
    expect(buildInternalApplicationId('student01', 'job99')).toBe('student01__job99');
    expect(buildExternalTrackingId('ext_job_1')).toBe('ext__ext_job_1');
    expect(() => buildInternalApplicationId('../bad', 'job99')).toThrow();
  });

  it('normalizes comma/semicolon skills deduplicating case-insensitively and dropping markup', () => {
    const out = normalizeApplicationSkillsInput(
      'TypeScript, typescript; React, <script>alert(1)</script>, Node.js',
    );
    expect(out).toEqual(['TypeScript', 'React', 'Node.js']);
  });

  it('validates genuine PDF signatures and enforces the 550 KB private Firestore cap', () => {
    const validPdf = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n');
    const fakePdf = Buffer.from('NOT-A-PDF-FILE');
    const oversizedPdf = Buffer.concat([
      Buffer.from('%PDF-1.7\n'),
      Buffer.alloc(MAX_APPLICATION_RESUME_BYTES),
    ]);

    expect(isPdfBufferValid(validPdf)).toBe(true);
    expect(isPdfBufferValid(fakePdf)).toBe(false);
    expect(isPdfBufferValid(oversizedPdf)).toBe(false);
  });

  it('validates internal submission payloads and blocks missing consent or invalid domain URLs', () => {
    const basePayload = {
      jobId: 'jobPub01',
      applicantDetails: {
        fullName: 'Jordan Student',
        email: 'jordan@example.edu',
        contactNumber: '+91 98765 43210',
        university: 'Synthetic Tech University',
        degreeSpecialization: 'B.Tech Computer Science',
        graduationYear: 2026,
        relevantSkills: ['TypeScript', 'React'],
        portfolioUrl: 'https://jordan.dev',
        githubUrl: 'https://github.com/jordan-dev',
        linkedInUrl: 'https://www.linkedin.com/in/jordan-dev',
        availability: 'Immediately' as const,
        consentSharedWithRecruiter: true as const,
      },
      resume: {
        mode: 'saved_analysis' as const,
        fileName: 'Jordan_Resume.pdf',
        mimeType: 'application/pdf' as const,
        sizeBytes: 0,
        resumeAnalysisId: 'res001',
        resumeScore: 84,
        targetRole: 'Frontend Engineer',
      },
      coverLetter:
        'I built accessible full-stack applications in TypeScript and React and would love to contribute.',
    };

    expect(SubmitInternalApplicationRequestSchema.safeParse(basePayload).success).toBe(true);

    const noConsent = {
      ...basePayload,
      applicantDetails: {
        ...basePayload.applicantDetails,
        consentSharedWithRecruiter: false,
      },
    };
    expect(SubmitInternalApplicationRequestSchema.safeParse(noConsent).success).toBe(false);

    const badGithub = {
      ...basePayload,
      applicantDetails: {
        ...basePayload.applicantDetails,
        githubUrl: 'https://evil-example.com/user',
      },
    };
    expect(SubmitInternalApplicationRequestSchema.safeParse(badGithub).success).toBe(false);
  });

  it('enforces valid recruiter stage progressions and active student withdrawal rules', () => {
    expect(canRecruiterTransitionStatus('Submitted', 'Under Review')).toBe(true);
    expect(canRecruiterTransitionStatus('Shortlisted', 'Interview')).toBe(true);
    expect(canRecruiterTransitionStatus('Interview', 'Submitted')).toBe(false);
    expect(canRecruiterTransitionStatus('Withdrawn', 'Under Review')).toBe(false);
    expect(canRecruiterTransitionStatus('Offer', 'Rejected')).toBe(false);

    expect(canStudentWithdrawApplication('Submitted')).toBe(true);
    expect(canStudentWithdrawApplication('Shortlisted')).toBe(true);
    expect(canStudentWithdrawApplication('Interview')).toBe(true);
    expect(canStudentWithdrawApplication('Offer')).toBe(false);
    expect(canStudentWithdrawApplication('Rejected')).toBe(false);
    expect(canStudentWithdrawApplication('Withdrawn')).toBe(false);
  });

  it('evaluates mandatory job eligibility deterministically without auto-rejecting on AI score', () => {
    const now = Date.now();
    const future = now + 7 * 86_400_000;
    const past = now - 86_400_000;

    const passed = evaluateMandatoryJobEligibility({
      job: {
        eligibleDegrees: ['B.Tech', 'B.E.'],
        graduationYears: [2026],
        applicationDeadlineMs: future,
        status: 'published',
      },
      applicant: {
        degreeSpecialization: 'B.Tech Computer Science',
        graduationYear: 2026,
      },
      nowMs: now,
    });
    expect(passed.eligible).toBe(true);
    expect(passed.reasons).toEqual([]);

    const wrongBatch = evaluateMandatoryJobEligibility({
      job: {
        eligibleDegrees: ['B.Tech'],
        graduationYears: [2025],
        applicationDeadlineMs: future,
        status: 'published',
      },
      applicant: {
        degreeSpecialization: 'B.Tech Computer Science',
        graduationYear: 2026,
      },
      nowMs: now,
    });
    expect(wrongBatch.eligible).toBe(false);
    expect(wrongBatch.reasons[0]).toMatch(/2025/);

    const expiredOrClosed = evaluateMandatoryJobEligibility({
      job: {
        eligibleDegrees: [],
        graduationYears: [],
        applicationDeadlineMs: past,
        status: 'closed',
      },
      applicant: {
        degreeSpecialization: 'B.Tech',
        graduationYear: 2026,
      },
      nowMs: now,
    });
    expect(expiredOrClosed.eligible).toBe(false);
    expect(expiredOrClosed.reasons.length).toBe(2);
  });
});
