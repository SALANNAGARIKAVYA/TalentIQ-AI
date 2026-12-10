import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { type ServerApiDependencies, createApiApp } from '../../server';
import { FirestoreRestStore } from '../../server/jobs/firestoreRestStore';
import type {
  ExternalJobRecord,
  JobSourceConfigRecord,
} from '../../src/types';
import {
  SYNTHETIC_RECRUITER_UID,
  SYNTHETIC_STUDENT_UID,
  SYNTHETIC_UNVERIFIED_UID,
  TEST_PROJECT_ID,
} from '../fixtures/syntheticAuthFixtures';

function makeValidExternalJob(
  overrides: Partial<ExternalJobRecord> = {},
): ExternalJobRecord {
  const nowMs = Date.now();
  return {
    jobId: 'ext_remotive_9001_aabbccdd',
    externalJobId: '9001',
    dedupKey: 'dedup_9001',
    source: 'remotive',
    sourceType: 'aggregator_api',
    sourceLabel: 'Remotive',
    attributionText: 'Aggregated from Remotive Public Jobs API.',
    title: 'Frontend TypeScript Engineer',
    companyName: 'Orbit Systems',
    companyWebsite: 'https://orbitsystems.example.com',
    companyLogoUrl: null,
    description: 'Build accessible React and TypeScript interfaces.',
    location: 'Remote - India',
    country: 'India',
    isIndiaOrRemote: true,
    workplaceType: 'Remote',
    employmentType: 'Full-time',
    experienceMin: 0,
    experienceMax: 2,
    requiredSkills: ['React', 'TypeScript'],
    preferredSkills: ['Vitest'],
    educationRequirements: "Bachelor's Degree",
    salaryMin: 1200000,
    salaryMax: 1600000,
    currency: 'INR',
    salaryFrequency: 'Yearly',
    salaryVisible: true,
    applicationUrl: 'https://orbitsystems.example.com/careers/9001',
    sourceUrl: 'https://remotive.com/remote-jobs/9001',
    postedAtMs: nowMs - 3600_000,
    applicationDeadlineMs: nowMs + 7 * 86_400_000,
    fetchedAtMs: nowMs - 1800_000,
    lastSeenAtMs: nowMs - 1800_000,
    lastVerifiedAtMs: nowMs - 1800_000,
    status: 'active',
    ...overrides,
  };
}

function makeSourceConfig(): JobSourceConfigRecord {
  return {
    sourceId: 'greenhouse',
    name: 'Greenhouse',
    sourceType: 'ats_feed',
    enabled: true,
    configured: true,
    connectionStatus: 'connected',
    statusMessage: 'Connected to 1 board',
    attributionRequired: true,
    attributionText: 'Official Greenhouse Job Board API',
    rateLimitNote: 'Public endpoint',
    lastSyncAtMs: Date.now() - 60_000,
    lastSuccessAtMs: Date.now() - 60_000,
    lastRetrievedCount: 12,
    lastNewCount: 4,
    lastUpdatedCount: 8,
    lastDuplicateCount: 0,
    lastFailedCount: 0,
    consecutiveFailures: 0,
    cooldownUntilMs: null,
    greenhouseBoardTokens: ['internal-secret-board-token'],
    leverCompanySlugs: ['internal-lever-slug'],
    companyFeedUrls: ['https://internal-feed.example.com/jobs.json'],
    adzunaCountries: ['in'],
  };
}

function buildExternalJobsApp(options?: {
  emailVerified?: boolean;
  email?: string;
  admin?: boolean;
  roleAuthorized?: boolean;
  externalStore?: ServerApiDependencies['externalJobStore'];
}) {
  const defaultStore: ServerApiDependencies['externalJobStore'] = {
    listActiveExternalJobs: vi.fn().mockResolvedValue([]),
    listAllExternalJobsForAdmin: vi.fn().mockResolvedValue([]),
    getExternalJobById: vi.fn().mockResolvedValue(null),
    upsertExternalJobsBatch: vi.fn().mockResolvedValue(0),
    listJobSources: vi.fn().mockResolvedValue([]),
    upsertJobSource: vi.fn().mockResolvedValue(undefined),
    listRecentSyncLogs: vi.fn().mockResolvedValue([]),
    createSyncLog: vi.fn().mockResolvedValue(undefined),
    getStudentJobPreferences: vi.fn().mockResolvedValue(null),
    getLatestResumeAnalysis: vi.fn().mockResolvedValue(null),
    listPublishedRecruiterJobs: vi.fn().mockResolvedValue([]),
    tryGetCronServiceAccessToken: vi
      .fn()
      .mockResolvedValue({ token: null, reason: 'No ADC' }),
  };

  return createApiApp({
    verifyIdToken: async () => ({
      uid:
        options?.emailVerified === false
          ? SYNTHETIC_UNVERIFIED_UID
          : SYNTHETIC_STUDENT_UID,
      aud: TEST_PROJECT_ID,
      email: options?.email ?? 'student@example.edu',
      email_verified: options?.emailVerified ?? true,
      admin: options?.admin,
    }),
    verifyStudentRole: async (uid) => {
      if (options?.roleAuthorized === false || uid === SYNTHETIC_RECRUITER_UID) {
        return {
          authorized: false,
          status: 403,
          stage: 'student_role',
          message: 'Student role required.',
        };
      }
      return { authorized: true, status: 200, serverTimeMs: Date.now() };
    },
    externalJobStore: options?.externalStore ?? defaultStore,
    waitMs: async () => {},
  });
}

describe('External Jobs Retrieval API & Permission Error Isolation (Supertest)', () => {
  it('enforces auth, email verification, and student role on GET /api/jobs/external', async () => {
    const unauthApp = buildExternalJobsApp();
    const unauthRes = await request(unauthApp).get('/api/jobs/external');
    expect(unauthRes.status).toBe(401);
    expect(unauthRes.body.code).toBe('unauthenticated');

    const unverifiedApp = buildExternalJobsApp({ emailVerified: false });
    const unverifiedRes = await request(unverifiedApp)
      .get('/api/jobs/external')
      .set('Authorization', 'Bearer unverified-token');
    expect(unverifiedRes.status).toBe(403);
    expect(unverifiedRes.body.code).toBe('email-not-verified');

    const recruiterApp = buildExternalJobsApp({ roleAuthorized: false });
    const recruiterRes = await request(recruiterApp)
      .get('/api/jobs/external')
      .set('Authorization', 'Bearer recruiter-token');
    expect(recruiterRes.status).toBe(403);
    expect(recruiterRes.body.code).toBe('permission-denied');
  });

  it('distinguishes 200 empty state from 403 PERMISSION_DENIED using FirestoreRestStore', async () => {
    const store = new FirestoreRestStore({
      projectId: TEST_PROJECT_ID,
      databaseId: 'ai-studio-talentiqai-1b281cae-34d8-402d-a86c-25eebae0b3af',
    });

    const originalFetch = globalThis.fetch;
    try {
      // 1. Simulate deployed-rules missing / PERMISSION_DENIED array payload from :runQuery
      globalThis.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes(':runQuery')) {
          return new Response(
            JSON.stringify([
              {
                error: {
                  code: 403,
                  message: 'Missing or insufficient permissions.',
                  status: 'PERMISSION_DENIED',
                },
              },
            ]),
            { status: 403, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({ documents: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }) as unknown as typeof fetch;

      const deniedApp = buildExternalJobsApp({
        externalStore: store,
      });
      const deniedRes = await request(deniedApp)
        .get('/api/jobs/external')
        .set('Authorization', 'Bearer valid-student-token');

      expect(deniedRes.status).toBe(403);
      expect(deniedRes.body.stage).toBe('firestore_rules');
      expect(deniedRes.body.code).toBe('permission-denied');
      expect(deniedRes.body.error).toContain('Permission denied');

      // 2. Simulate successful 200 empty response from :runQuery (0 active external jobs)
      globalThis.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes(':runQuery')) {
          return new Response(
            JSON.stringify([{ readTime: new Date().toISOString() }]),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({ documents: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }) as unknown as typeof fetch;

      const emptyRes = await request(deniedApp)
        .get('/api/jobs/external')
        .set('Authorization', 'Bearer valid-student-token');

      expect(emptyRes.status).toBe(200);
      expect(emptyRes.body.jobs).toEqual([]);
      expect(emptyRes.body.totalCount).toBe(0);
      expect(emptyRes.body.activeCount).toBe(0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('sanitizes public external job DTOs, strips hidden salary/internal fields & admin source config, and isolates optional jobSources failure', async () => {
    const nowMs = Date.now();
    const visibleJob = makeValidExternalJob({
      jobId: 'ext_visible_01',
      salaryVisible: true,
      salaryMin: 1000000,
      salaryMax: 1500000,
    });
    const hiddenSalaryJob = makeValidExternalJob({
      jobId: 'ext_hidden_sal_02',
      salaryVisible: false,
      salaryMin: 9999999,
      salaryMax: 12000000,
      currency: 'USD',
      salaryFrequency: 'Yearly',
    });
    const expiredJob = makeValidExternalJob({
      jobId: 'ext_expired_03',
      applicationDeadlineMs: nowMs - 86_400_000,
    });
    const inactiveJob = makeValidExternalJob({
      jobId: 'ext_inactive_04',
      status: 'inactive',
    });
    const unsafeUrlJob = makeValidExternalJob({
      jobId: 'ext_unsafe_url_05',
      applicationUrl: 'http://insecure.example.com/apply',
    });

    const permissionError = Object.assign(new Error('PERMISSION_DENIED'), {
      statusCode: 403,
      rawErrorBody: '{"error":{"status":"PERMISSION_DENIED"}}',
    });

    const app = buildExternalJobsApp({
      externalStore: {
        listActiveExternalJobs: vi
          .fn()
          .mockResolvedValue([
            visibleJob,
            hiddenSalaryJob,
            expiredJob,
            inactiveJob,
            unsafeUrlJob,
          ]),
        listAllExternalJobsForAdmin: vi.fn().mockResolvedValue([]),
        getExternalJobById: vi.fn().mockImplementation(async (_tok, id) => {
          if (id === 'ext_hidden_sal_02') return hiddenSalaryJob;
          if (id === 'ext_expired_03') return expiredJob;
          return null;
        }),
        upsertExternalJobsBatch: vi.fn().mockResolvedValue(0),
        // Simulate jobSources permission error - should NOT fail GET /api/jobs/external!
        listJobSources: vi.fn().mockRejectedValue(permissionError),
        upsertJobSource: vi.fn().mockResolvedValue(undefined),
        listRecentSyncLogs: vi.fn().mockResolvedValue([]),
        createSyncLog: vi.fn().mockResolvedValue(undefined),
        getStudentJobPreferences: vi.fn().mockResolvedValue(null),
        getLatestResumeAnalysis: vi.fn().mockResolvedValue(null),
        listPublishedRecruiterJobs: vi.fn().mockResolvedValue([]),
        tryGetCronServiceAccessToken: vi
          .fn()
          .mockResolvedValue({ token: null, reason: 'No ADC' }),
      },
    });

    const res = await request(app)
      .get('/api/jobs/external')
      .set('Authorization', 'Bearer valid-student-token');

    expect(res.status).toBe(200);
    expect(res.body.jobs).toHaveLength(2);
    const ids = res.body.jobs.map((j: { jobId: string }) => j.jobId);
    expect(ids).toContain('ext_visible_01');
    expect(ids).toContain('ext_hidden_sal_02');
    expect(ids).not.toContain('ext_expired_03');
    expect(ids).not.toContain('ext_inactive_04');
    expect(ids).not.toContain('ext_unsafe_url_05');

    const hiddenReturned = res.body.jobs.find(
      (j: { jobId: string }) => j.jobId === 'ext_hidden_sal_02',
    );
    expect(hiddenReturned.salaryVisible).toBe(false);
    expect(hiddenReturned.salaryMin).toBeNull();
    expect(hiddenReturned.salaryMax).toBeNull();
    expect(hiddenReturned.currency).toBeNull();
    expect(hiddenReturned.salaryFrequency).toBeNull();
    expect(hiddenReturned.externalJobId).toBeUndefined();
    expect(hiddenReturned.dedupKey).toBeUndefined();
    expect(hiddenReturned.lastSeenAtMs).toBeUndefined();

    // Detail endpoint enforces same DTO sanitization & active checks
    const detailOk = await request(app)
      .get('/api/jobs/external/ext_hidden_sal_02')
      .set('Authorization', 'Bearer valid-student-token');
    expect(detailOk.status).toBe(200);
    expect(detailOk.body.job.salaryMin).toBeNull();
    expect(detailOk.body.job.dedupKey).toBeUndefined();

    const detailExpired = await request(app)
      .get('/api/jobs/external/ext_expired_03')
      .set('Authorization', 'Bearer valid-student-token');
    expect(detailExpired.status).toBe(404);
    expect(detailExpired.body.stage).toBe('not_found');

    // When jobSources succeeds, non-admin callers never see admin allowlist arrays
    const appWithSources = buildExternalJobsApp({
      externalStore: {
        listActiveExternalJobs: vi.fn().mockResolvedValue([visibleJob]),
        listAllExternalJobsForAdmin: vi.fn().mockResolvedValue([]),
        getExternalJobById: vi.fn().mockResolvedValue(visibleJob),
        upsertExternalJobsBatch: vi.fn().mockResolvedValue(0),
        listJobSources: vi.fn().mockResolvedValue([makeSourceConfig()]),
        upsertJobSource: vi.fn().mockResolvedValue(undefined),
        listRecentSyncLogs: vi.fn().mockResolvedValue([]),
        createSyncLog: vi.fn().mockResolvedValue(undefined),
        getStudentJobPreferences: vi.fn().mockResolvedValue(null),
        getLatestResumeAnalysis: vi.fn().mockResolvedValue(null),
        listPublishedRecruiterJobs: vi.fn().mockResolvedValue([]),
        tryGetCronServiceAccessToken: vi
          .fn()
          .mockResolvedValue({ token: null, reason: 'No ADC' }),
      },
    });
    const srcRes = await request(appWithSources)
      .get('/api/jobs/external')
      .set('Authorization', 'Bearer valid-student-token');
    expect(srcRes.status).toBe(200);
    const ghSource = srcRes.body.sources.find(
      (s: { sourceId: string }) => s.sourceId === 'greenhouse',
    );
    expect(ghSource).toBeDefined();
    expect(ghSource.greenhouseBoardTokens).toBeUndefined();
    expect(ghSource.leverCompanySlugs).toBeUndefined();
    expect(ghSource.companyFeedUrls).toBeUndefined();
    expect(ghSource.adzunaCountries).toBeUndefined();
  });

  it('enforces administrator-only authorization on sync status, source updates, and manual sync triggers', async () => {
    const studentApp = buildExternalJobsApp({
      email: 'student@example.edu',
    });

    const statusDenied = await request(studentApp)
      .get('/api/jobs/sync/status')
      .set('Authorization', 'Bearer valid-student-token');
    expect(statusDenied.status).toBe(403);
    expect(statusDenied.body.code).toBe('permission-denied');

    const sourceUpdateDenied = await request(studentApp)
      .post('/api/admin/jobs/sources')
      .set('Authorization', 'Bearer valid-student-token')
      .send({ sourceId: 'greenhouse', enabled: false });
    expect(sourceUpdateDenied.status).toBe(403);
    expect(sourceUpdateDenied.body.code).toBe('permission-denied');

    const syncTriggerDenied = await request(studentApp)
      .post('/api/admin/jobs/sync')
      .set('Authorization', 'Bearer valid-student-token')
      .send({});
    expect(syncTriggerDenied.status).toBe(403);
    expect(syncTriggerDenied.body.code).toBe('permission-denied');

    const adminApp = buildExternalJobsApp({
      email: 'kavyasalannagari@gmail.com',
      externalStore: {
        listActiveExternalJobs: vi.fn().mockResolvedValue([]),
        listAllExternalJobsForAdmin: vi.fn().mockResolvedValue([]),
        getExternalJobById: vi.fn().mockResolvedValue(null),
        upsertExternalJobsBatch: vi.fn().mockResolvedValue(0),
        listJobSources: vi.fn().mockResolvedValue([makeSourceConfig()]),
        upsertJobSource: vi.fn().mockResolvedValue(undefined),
        listRecentSyncLogs: vi.fn().mockResolvedValue([]),
        createSyncLog: vi.fn().mockResolvedValue(undefined),
        getStudentJobPreferences: vi.fn().mockResolvedValue(null),
        getLatestResumeAnalysis: vi.fn().mockResolvedValue(null),
        listPublishedRecruiterJobs: vi.fn().mockResolvedValue([]),
        tryGetCronServiceAccessToken: vi
          .fn()
          .mockResolvedValue({ token: null, reason: 'No ADC' }),
      },
    });

    const statusAllowed = await request(adminApp)
      .get('/api/jobs/sync/status')
      .set('Authorization', 'Bearer valid-admin-token');
    expect(statusAllowed.status).toBe(200);
    expect(statusAllowed.body.isAdmin).toBe(true);
    expect(statusAllowed.body.adminAuthMode).toBe('owner_allowlist');
    expect(Array.isArray(statusAllowed.body.sources)).toBe(true);

    // Verified Firebase custom claim (admin: true) grants admin privileges even with a non-allowlisted email
    const customClaimAdminApp = buildExternalJobsApp({
      email: 'ops-admin@talentiq.ai',
      admin: true,
      externalStore: {
        listActiveExternalJobs: vi.fn().mockResolvedValue([]),
        listAllExternalJobsForAdmin: vi.fn().mockResolvedValue([]),
        getExternalJobById: vi.fn().mockResolvedValue(null),
        upsertExternalJobsBatch: vi.fn().mockResolvedValue(0),
        listJobSources: vi.fn().mockResolvedValue([makeSourceConfig()]),
        upsertJobSource: vi.fn().mockResolvedValue(undefined),
        listRecentSyncLogs: vi.fn().mockResolvedValue([]),
        createSyncLog: vi.fn().mockResolvedValue(undefined),
        getStudentJobPreferences: vi.fn().mockResolvedValue(null),
        getLatestResumeAnalysis: vi.fn().mockResolvedValue(null),
        listPublishedRecruiterJobs: vi.fn().mockResolvedValue([]),
        tryGetCronServiceAccessToken: vi
          .fn()
          .mockResolvedValue({ token: null, reason: 'No ADC' }),
      },
    });
    const claimSourcesRes = await request(customClaimAdminApp)
      .get('/api/jobs/sources')
      .set('Authorization', 'Bearer custom-claim-admin-token');
    expect(claimSourcesRes.status).toBe(200);
    expect(claimSourcesRes.body.isAdmin).toBe(true);
    expect(claimSourcesRes.body.adminAuthMode).toBe('custom_claim');

    const claimStatusRes = await request(customClaimAdminApp)
      .get('/api/jobs/sync/status')
      .set('Authorization', 'Bearer custom-claim-admin-token');
    expect(claimStatusRes.status).toBe(200);
    expect(claimStatusRes.body.isAdmin).toBe(true);
    expect(claimStatusRes.body.adminAuthMode).toBe('custom_claim');

    // Unverified email with admin: true claim must still be denied (403 email-not-verified)
    const unverifiedAdminApp = buildExternalJobsApp({
      email: 'ops-admin@talentiq.ai',
      emailVerified: false,
      admin: true,
    });
    const unverifiedClaimRes = await request(unverifiedAdminApp)
      .get('/api/jobs/sync/status')
      .set('Authorization', 'Bearer unverified-claim-token');
    expect(unverifiedClaimRes.status).toBe(403);
    expect(unverifiedClaimRes.body.code).toBe('email-not-verified');

    // Standard student sees isAdmin: false on /api/jobs/sources
    const studentSourcesRes = await request(studentApp)
      .get('/api/jobs/sources')
      .set('Authorization', 'Bearer valid-student-token');
    expect(studentSourcesRes.status).toBe(200);
    expect(studentSourcesRes.body.isAdmin).toBe(false);
    expect(studentSourcesRes.body.adminAuthMode).toBe('none');
  });

  it('strips internal identifiers and hidden salaries on GET /api/jobs/recommended', async () => {
    const hiddenSalaryExternal = makeValidExternalJob({
      jobId: 'ext_rec_hidden_01',
      salaryVisible: false,
      salaryMin: 5000000,
      salaryMax: 7000000,
    });

    const app = buildExternalJobsApp({
      externalStore: {
        listActiveExternalJobs: vi.fn().mockResolvedValue([hiddenSalaryExternal]),
        listAllExternalJobsForAdmin: vi.fn().mockResolvedValue([]),
        getExternalJobById: vi.fn().mockResolvedValue(null),
        upsertExternalJobsBatch: vi.fn().mockResolvedValue(0),
        listJobSources: vi.fn().mockResolvedValue([]),
        upsertJobSource: vi.fn().mockResolvedValue(undefined),
        listRecentSyncLogs: vi.fn().mockResolvedValue([]),
        createSyncLog: vi.fn().mockResolvedValue(undefined),
        getStudentJobPreferences: vi.fn().mockResolvedValue(null),
        getLatestResumeAnalysis: vi.fn().mockResolvedValue(null),
        listPublishedRecruiterJobs: vi.fn().mockResolvedValue([]),
        tryGetCronServiceAccessToken: vi
          .fn()
          .mockResolvedValue({ token: null, reason: 'No ADC' }),
      },
    });

    const res = await request(app)
      .get('/api/jobs/recommended')
      .set('Authorization', 'Bearer valid-student-token');
    expect(res.status).toBe(200);
    expect(res.body.recommendations).toHaveLength(1);
    const recJob = res.body.recommendations[0].job;
    expect(recJob.salaryMin).toBeNull();
    expect(recJob.salaryMax).toBeNull();
    expect(recJob.dedupKey).toBeUndefined();
    expect(recJob.externalJobId).toBeUndefined();
    expect(recJob.lastSeenAtMs).toBeUndefined();
  });
});

