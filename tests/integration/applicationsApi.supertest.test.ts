import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiApp, type ServerApiDependencies } from '../../server';
import type {
  AppNotificationRecord,
  ApplicationStatus,
  JobApplicationRecord,
  PrivateApplicationResumeDoc,
} from '../../src/types';
import {
  SYNTHETIC_RECRUITER_UID,
  SYNTHETIC_SECOND_STUDENT_UID,
  SYNTHETIC_STUDENT_UID,
  TEST_PROJECT_ID,
} from '../fixtures/syntheticAuthFixtures';

const VALID_PDF_BASE64 = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n').toString('base64');

function buildInMemoryApplicationApi(
  initialJobs?: Map<string, Record<string, unknown> & { jobId: string }>,
) {
  const applications = new Map<string, JobApplicationRecord>();
  const privateResumes = new Map<string, PrivateApplicationResumeDoc>();
  const notifications = new Map<string, AppNotificationRecord>();

  const jobs =
    initialJobs ??
    new Map<string, Record<string, unknown> & { jobId: string }>([
      [
        'jobOpen01',
        {
          jobId: 'jobOpen01',
          recruiterId: SYNTHETIC_RECRUITER_UID,
          title: 'Backend TypeScript Engineer',
          companyName: 'Northstar Systems Inc.',
          department: 'Platform',
          category: 'Software Engineering',
          employmentType: 'Full-time',
          workplaceType: 'Remote',
          location: 'Bengaluru, India',
          vacancies: 2,
          education: "Bachelor's Degree",
          eligibleDegrees: ['B.Tech'],
          graduationYears: [2026],
          experienceMin: 0,
          experienceMax: 2,
          requiredSkills: ['TypeScript', 'Node.js'],
          preferredSkills: [],
          softSkills: [],
          certifications: [],
          description: 'Build cloud services.',
          responsibilities: ['API dev'],
          qualifications: ['TypeScript'],
          preferredQualifications: [],
          selectionProcess: 'Test -> Interview',
          status: 'published',
          applicationDeadline: Date.now() + 7 * 86_400_000,
        },
      ],
      [
        'jobClosed01',
        {
          jobId: 'jobClosed01',
          recruiterId: SYNTHETIC_RECRUITER_UID,
          title: 'Closed Legacy Role',
          companyName: 'Northstar Systems Inc.',
          location: 'Bengaluru, India',
          eligibleDegrees: [],
          graduationYears: [],
          status: 'closed',
          applicationDeadline: Date.now() + 7 * 86_400_000,
        },
      ],
    ]);

  const applicationStore: NonNullable<ServerApiDependencies['applicationStore']> = {
    getJobRawById: vi.fn(async (_idToken, jobId) => jobs.get(jobId) ?? null),
    getResumeAnalysisById: vi.fn(async () => null),
    getLatestResumeAnalysis: vi.fn(async () => null),
    getApplicationById: vi.fn(async (_idToken, appId) => applications.get(appId) ?? null),
    createInternalApplication: vi.fn(async (_idToken, params) => {
      if (applications.has(params.record.applicationId)) {
        const err = new Error('Duplicate') as Error & { statusCode?: number };
        err.statusCode = 409;
        throw err;
      }
      const now = Date.now();
      const created: JobApplicationRecord = {
        ...params.record,
        submittedAtMs: now,
        updatedAtMs: now,
      };
      applications.set(created.applicationId, created);
      if (params.privateResume) {
        privateResumes.set(created.applicationId, {
          applicationId: created.applicationId,
          studentId: created.studentId,
          recruiterId: created.recruiterId,
          fileName: params.privateResume.fileName,
          mimeType: 'application/pdf',
          sizeBytes: params.privateResume.sizeBytes,
          contentBase64: params.privateResume.contentBase64,
          createdAtMs: now,
        });
      }
      for (const notif of params.notifications) {
        if (!notifications.has(notif.notificationId)) {
          notifications.set(notif.notificationId, notif);
        }
      }
      return created;
    }),
    listStudentApplications: vi.fn(async (_idToken, studentUid) =>
      Array.from(applications.values()).filter((a) => a.studentId === studentUid),
    ),
    listRecruiterApplications: vi.fn(async (_idToken, recruiterUid) =>
      Array.from(applications.values()).filter((a) => a.recruiterId === recruiterUid),
    ),
    updateApplicationStatus: vi.fn(async (_idToken, params) => {
      const existing = applications.get(params.applicationId);
      if (!existing) throw new Error('Not found');
      const updated: JobApplicationRecord = {
        ...existing,
        status: params.status as ApplicationStatus,
        statusHistory: params.statusHistory,
        recruiterNotes: params.includeRecruiterNotes
          ? params.recruiterNotes ?? existing.recruiterNotes
          : existing.recruiterNotes,
        updatedAtMs: Date.now(),
      };
      applications.set(updated.applicationId, updated);
      if (params.notification && !notifications.has(params.notification.notificationId)) {
        notifications.set(params.notification.notificationId, params.notification);
      }
      return updated;
    }),
    getPrivateApplicationResume: vi.fn(
      async (_idToken, applicationId) => privateResumes.get(applicationId) ?? null,
    ),
    listUserNotifications: vi.fn(async (_idToken, uid) =>
      Array.from(notifications.values()).filter((n) => n.recipientUid === uid),
    ),
    markUserNotificationRead: vi.fn(async (_idToken, uid, notifId) => {
      const item = notifications.get(notifId);
      if (item && item.recipientUid === uid) {
        notifications.set(notifId, { ...item, read: true, readAtMs: Date.now() });
      }
    }),
  };

  const app = createApiApp({
    verifyIdToken: async (idToken) => {
      if (idToken === 'recruiter-token') {
        return { uid: SYNTHETIC_RECRUITER_UID, aud: TEST_PROJECT_ID, email_verified: true };
      }
      if (idToken === 'other-student-token') {
        return {
          uid: SYNTHETIC_SECOND_STUDENT_UID,
          aud: TEST_PROJECT_ID,
          email_verified: true,
        };
      }
      if (idToken === 'other-recruiter-token') {
        return {
          uid: 'otherRecruiter002',
          aud: TEST_PROJECT_ID,
          email_verified: true,
        };
      }
      return { uid: SYNTHETIC_STUDENT_UID, aud: TEST_PROJECT_ID, email_verified: true };
    },
    verifyStudentRole: async (uid) => {
      if (uid === SYNTHETIC_STUDENT_UID || uid === SYNTHETIC_SECOND_STUDENT_UID) {
        return { authorized: true, status: 200, serverTimeMs: Date.now() };
      }
      return { authorized: false, status: 403, message: 'Student role required.' };
    },
    verifyRecruiterRole: async (uid) => {
      if (uid === SYNTHETIC_RECRUITER_UID || uid === 'otherRecruiter002') {
        return { authorized: true, status: 200, serverTimeMs: Date.now() };
      }
      return { authorized: false, status: 403, message: 'Recruiter role required.' };
    },
    fetchPublishedJobsFromFirestore: async () => ({ ok: true, jobs: [] }),
    fetchPublishedJobByIdFromFirestore: async () => ({ ok: true, job: null }),
    getGeminiClient: () =>
      ({ models: { generateContent: vi.fn() } }) as unknown as ReturnType<
        ServerApiDependencies['getGeminiClient']
      >,
    waitMs: async () => {},
    applicationStore,
  });

  return { app, applications, privateResumes, notifications };
}

function validApplicationBody(jobId = 'jobOpen01') {
  return {
    jobId,
    applicantDetails: {
      fullName: 'Jordan Synthetic Student',
      email: 'jordan.student@example.edu',
      contactNumber: '+91 98765 43210',
      university: 'Synthetic Institute of Technology',
      degreeSpecialization: 'B.Tech Computer Science',
      graduationYear: 2026,
      relevantSkills: ['TypeScript', 'Node.js'],
      portfolioUrl: 'https://jordan.example.dev',
      githubUrl: 'https://github.com/jordan-example',
      linkedInUrl: 'https://linkedin.com/in/jordan-example',
      availability: 'Immediately',
      consentSharedWithRecruiter: true,
    },
    resume: {
      mode: 'uploaded_pdf',
      fileName: 'Jordan_Resume.pdf',
      mimeType: 'application/pdf',
      sizeBytes: Buffer.from(VALID_PDF_BASE64, 'base64').length,
      resumeAnalysisId: null,
      resumeScore: null,
      targetRole: null,
      uploadedPdfBase64: VALID_PDF_BASE64,
    },
    coverLetter:
      'I enjoy designing secure TypeScript APIs and cloud-backed React interfaces and would value joining this engineering team.',
  };
}

describe('Stage 3.5 Job Applications, Private Resumes & Notifications API (Supertest)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('submits internal application with private PDF, enforces duplicate check (409), closed job check (409), eligibility check (422), and PDF signature check (400)', async () => {
    const { app, notifications } = buildInMemoryApplicationApi();

    // Non-PDF rejected (400)
    const badPdfBody = validApplicationBody();
    badPdfBody.resume.uploadedPdfBase64 = Buffer.from('NOT_A_PDF_HEADER').toString('base64');
    const badPdfRes = await request(app)
      .post('/api/applications')
      .set('Authorization', 'Bearer student-token')
      .send(badPdfBody);
    expect(badPdfRes.status).toBe(400);

    // Closed job rejected (409)
    const closedRes = await request(app)
      .post('/api/applications')
      .set('Authorization', 'Bearer student-token')
      .send(validApplicationBody('jobClosed01'));
    expect(closedRes.status).toBe(409);

    // Graduation year eligibility mismatch rejected (422)
    const wrongBatchBody = validApplicationBody();
    wrongBatchBody.applicantDetails.graduationYear = 2024;
    const ineligibleRes = await request(app)
      .post('/api/applications')
      .set('Authorization', 'Bearer student-token')
      .send(wrongBatchBody);
    expect(ineligibleRes.status).toBe(422);

    // Recruiter cannot submit student application (403)
    const recruiterSubmitRes = await request(app)
      .post('/api/applications')
      .set('Authorization', 'Bearer recruiter-token')
      .send(validApplicationBody());
    expect(recruiterSubmitRes.status).toBe(403);

    // Valid student application succeeds (201)
    const createRes = await request(app)
      .post('/api/applications')
      .set('Authorization', 'Bearer student-token')
      .send(validApplicationBody());
    expect(createRes.status).toBe(201);
    expect(createRes.body.application.applicationId).toBe(
      `${SYNTHETIC_STUDENT_UID}__jobOpen01`,
    );
    expect(createRes.body.application.status).toBe('Submitted');
    expect(notifications.size).toBe(2);

    // Duplicate submission rejected (409)
    const dupRes = await request(app)
      .post('/api/applications')
      .set('Authorization', 'Bearer student-token')
      .send(validApplicationBody());
    expect(dupRes.status).toBe(409);
  });

  it('enforces private PDF resume authorization (owner & job recruiter only; unrelated user 403)', async () => {
    const { app } = buildInMemoryApplicationApi();
    const created = await request(app)
      .post('/api/applications')
      .set('Authorization', 'Bearer student-token')
      .send(validApplicationBody());
    const appId = created.body.application.applicationId as string;

    // Student applicant reads PDF (200)
    const studentPdf = await request(app)
      .get(`/api/applications/${appId}/resume`)
      .set('Authorization', 'Bearer student-token');
    expect(studentPdf.status).toBe(200);
    expect(studentPdf.headers['content-type']).toContain('application/pdf');

    // Job owning recruiter reads PDF (200)
    const recruiterPdf = await request(app)
      .get(`/api/applications/${appId}/resume`)
      .set('Authorization', 'Bearer recruiter-token');
    expect(recruiterPdf.status).toBe(200);

    // Other student denied (403)
    const otherStudentPdf = await request(app)
      .get(`/api/applications/${appId}/resume`)
      .set('Authorization', 'Bearer other-student-token');
    expect(otherStudentPdf.status).toBe(403);

    // Unrelated recruiter denied (403)
    const otherRecruiterPdf = await request(app)
      .get(`/api/applications/${appId}/resume`)
      .set('Authorization', 'Bearer other-recruiter-token');
    expect(otherRecruiterPdf.status).toBe(403);
  });

  it('handles recruiter transitions, student withdrawal, cross-recruiter rejection, and persisted notifications', async () => {
    const { app } = buildInMemoryApplicationApi();
    const created = await request(app)
      .post('/api/applications')
      .set('Authorization', 'Bearer student-token')
      .send(validApplicationBody());
    const appId = created.body.application.applicationId as string;

    // Unrelated recruiter blocked (403)
    const crossRecruiterPatch = await request(app)
      .patch(`/api/applications/${appId}/status`)
      .set('Authorization', 'Bearer other-recruiter-token')
      .send({ nextStatus: 'Under Review' });
    expect(crossRecruiterPatch.status).toBe(403);

    // Job owning recruiter moves Submitted -> Under Review -> Shortlisted
    const reviewRes = await request(app)
      .patch(`/api/applications/${appId}/status`)
      .set('Authorization', 'Bearer recruiter-token')
      .send({
        nextStatus: 'Under Review',
        note: 'Screening started',
        recruiterNotes: 'Strong TypeScript background',
      });
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.application.status).toBe('Under Review');
    expect(reviewRes.body.application.recruiterNotes).toBe('Strong TypeScript background');

    // Invalid backward transition rejected (409)
    const invalidBack = await request(app)
      .patch(`/api/applications/${appId}/status`)
      .set('Authorization', 'Bearer recruiter-token')
      .send({ nextStatus: 'Submitted' });
    expect(invalidBack.status).toBe(409);

    // Student notifications include submission + Under Review alert
    const studentNotifRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', 'Bearer student-token');
    expect(studentNotifRes.status).toBe(200);
    expect(studentNotifRes.body.unreadCount).toBe(2);

    // Mark all read
    const readAllRes = await request(app)
      .post('/api/notifications/read-all')
      .set('Authorization', 'Bearer student-token');
    expect(readAllRes.status).toBe(200);

    const afterReadRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', 'Bearer student-token');
    expect(afterReadRes.body.unreadCount).toBe(0);

    // Student withdraws active application
    const withdrawRes = await request(app)
      .patch(`/api/applications/${appId}/status`)
      .set('Authorization', 'Bearer student-token')
      .send({ nextStatus: 'Withdrawn', note: 'Accepted another offer' });
    expect(withdrawRes.status).toBe(200);
    expect(withdrawRes.body.application.status).toBe('Withdrawn');

    // Recruiter cannot modify withdrawn application
    const postWithdrawRes = await request(app)
      .patch(`/api/applications/${appId}/status`)
      .set('Authorization', 'Bearer recruiter-token')
      .send({ nextStatus: 'Shortlisted' });
    expect(postWithdrawRes.status).toBe(409);
  });
});
