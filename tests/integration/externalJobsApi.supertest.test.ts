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

  it('auto-seeds empty externalJobs when admin visits and reports initialSyncRequired honestly for students when unseeded', async () => {
    const seededJob = makeValidExternalJob({
      jobId: 'ext_autoseed_01',
      title: 'Full Stack Developer',
      companyName: 'Bengaluru Cloud',
      location: 'Bengaluru, India',
    });

    let activeJobs: ExternalJobRecord[] = [];
    const runJobSyncMock = vi.fn().mockImplementation(async () => {
      activeJobs = [seededJob];
      return {
        log: {
          syncId: 'sync_test_01',
          triggeredBy: 'auto_admin_visit:kavyasalannagari@gmail.com',
          triggerType: 'manual_admin' as const,
          startedAtMs: Date.now(),
          completedAtMs: Date.now(),
          durationMs: 25,
          overallStatus: 'success' as const,
          totalRetrieved: 1,
          totalNew: 1,
          totalUpdated: 0,
          totalDuplicatesSkipped: 0,
          totalMarkedStaleOrExpired: 0,
          totalFailed: 0,
          providerResults: [],
          errorSummary: null,
        },
        sources: [],
      };
    });

    const studentUnseededApp = buildExternalJobsApp({
      email: 'student@example.edu',
      externalStore: {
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
      },
    });
    const studentRes = await request(studentUnseededApp)
      .get('/api/jobs/external')
      .set('Authorization', 'Bearer valid-student-token');
    expect(studentRes.status).toBe(200);
    expect(studentRes.body.jobs).toEqual([]);
    expect(studentRes.body.initialSyncRequired).toBe(true);
    expect(studentRes.body.syncStatusNote).toContain('not been synced');

    const adminApp = createApiApp({
      verifyIdToken: async () => ({
        uid: SYNTHETIC_STUDENT_UID,
        aud: TEST_PROJECT_ID,
        email: 'kavyasalannagari@gmail.com',
        email_verified: true,
        admin: true,
      }),
      verifyStudentRole: async () => ({
        authorized: false,
        status: 403,
        stage: 'student_role',
        message: 'Admin account does not have student doc',
      }),
      fetchPublishedJobsFromFirestore: async () => ({
        ok: true,
        jobs: [],
      }),
      externalJobStore: {
        listActiveExternalJobs: vi.fn().mockImplementation(async () => [...activeJobs]),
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
      runJobSync: runJobSyncMock,
      waitMs: async () => {},
    });

    const adminExtRes = await request(adminApp)
      .get('/api/jobs/external')
      .set('Authorization', 'Bearer admin-token');
    expect(adminExtRes.status).toBe(200);
    expect(runJobSyncMock).toHaveBeenCalledTimes(1);
    expect(adminExtRes.body.jobs).toHaveLength(1);
    expect(adminExtRes.body.jobs[0].jobId).toBe('ext_autoseed_01');
    expect(adminExtRes.body.initialSyncRequired).toBe(false);

    // Admin visiting /api/jobs/published does not get blocked by student-only 403
    const adminPubRes = await request(adminApp)
      .get('/api/jobs/published')
      .set('Authorization', 'Bearer admin-token');
    expect(adminPubRes.status).toBe(200);
    expect(adminPubRes.body.jobs).toEqual([]);
  });

  it('isolates listJobSources, listRecentSyncLogs, and listActiveExternalJobs independently on GET /api/jobs/sync/status', async () => {
    const store = new FirestoreRestStore({
      projectId: TEST_PROJECT_ID,
      databaseId: 'ai-studio-talentiqai-1b281cae-34d8-402d-a86c-25eebae0b3af',
    });
    const originalFetch = globalThis.fetch;

    const scenarios = ['jobSources', 'jobSyncLogs', 'externalJobs'] as const;

    try {
      for (const failingCollection of scenarios) {
        globalThis.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = String(input);
          expect(url).toContain(':runQuery');
          expect(init?.method).toBe('POST');
          const query = JSON.parse(String(init?.body)).structuredQuery;
          if (query.from[0].collectionId === failingCollection) {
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

          return new Response(JSON.stringify([{ readTime: new Date().toISOString() }]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }) as unknown as typeof fetch;

        const ownerAdminApp = buildExternalJobsApp({
          email: 'kavyasalannagari@gmail.com',
          // Owner allowlist without custom admin claim
          admin: undefined,
          externalStore: store,
        });

        const res = await request(ownerAdminApp)
          .get('/api/jobs/sync/status')
          .set('Authorization', 'Bearer owner-allowlist-token');

        expect(res.status).toBe(403);
        expect(res.body.stage).toBe('firestore_rules');
        expect(res.body.code).toBe('permission-denied');
        expect(res.body.error).toContain(failingCollection);
      }
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('queries empty and populated admin collections with the original Firebase token and bounded limits', async () => {
    const store = new FirestoreRestStore({
      projectId: TEST_PROJECT_ID,
      databaseId: 'named-app-database',
    });
    const originalFetch = globalThis.fetch;
    const calls: Array<{ collectionId: string; limit: number }> = [];
    try {
      globalThis.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        expect(String(input)).toContain('/databases/named-app-database/documents:runQuery');
        expect(init?.method).toBe('POST');
        expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer owner-id-token');
        const query = JSON.parse(String(init?.body)).structuredQuery;
        const collectionId = query.from[0].collectionId;
        calls.push({ collectionId, limit: query.limit });
        const rows = collectionId === 'jobSources'
          ? [{ document: { fields: { sourceId: { stringValue: 'greenhouse' } } } }]
          : collectionId === 'jobSyncLogs'
            ? [
                { document: { fields: { syncId: { stringValue: 'old' }, startedAtMs: { integerValue: '1' } } } },
                { document: { fields: { syncId: { stringValue: 'new' }, startedAtMs: { integerValue: '2' } } } },
              ]
            : [{ readTime: new Date().toISOString() }];
        return new Response(JSON.stringify(rows), { status: 200 });
      }) as unknown as typeof fetch;

      expect(await store.listJobSources('owner-id-token')).toEqual([{ sourceId: 'greenhouse' }]);
      expect(await store.listRecentSyncLogs('owner-id-token', 1)).toEqual([{ syncId: 'new', startedAtMs: 2 }]);
      expect(await store.listAllExternalJobsForAdmin('owner-id-token', 600)).toEqual([]);
      expect(calls).toEqual([
        { collectionId: 'jobSources', limit: 20 },
        { collectionId: 'jobSyncLogs', limit: 50 },
        { collectionId: 'externalJobs', limit: 600 },
      ]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('persists synced jobs via POST /api/admin/jobs/sync and surfaces them on GET /api/jobs/external and GET /api/jobs/recommended', async () => {
    const syncedJob = makeValidExternalJob({
      jobId: 'ext_greenhouse_groww_101',
      source: 'greenhouse',
      sourceType: 'ats_feed',
      sourceLabel: 'Greenhouse ATS',
      title: 'Full Stack Engineer (React + Node.js)',
      companyName: 'Groww',
      location: 'Bengaluru, Karnataka, India',
      country: 'India',
      isIndiaOrRemote: true,
    });

    const storedJobs: ExternalJobRecord[] = [];
    const upsertJobsMock = vi.fn().mockImplementation(async (_tok, jobs: ExternalJobRecord[]) => {
      storedJobs.splice(0, storedJobs.length, ...jobs);
      return jobs.length;
    });
    const upsertSourceMock = vi.fn().mockResolvedValue(undefined);
    const createSyncLogMock = vi.fn().mockResolvedValue(undefined);

    const app = createApiApp({
      verifyIdToken: async (tok) => ({
        uid: tok === 'admin-token' ? 'admin-owner-uid' : SYNTHETIC_STUDENT_UID,
        aud: TEST_PROJECT_ID,
        email:
          tok === 'admin-token' ? 'kavyasalannagari@gmail.com' : 'student@example.edu',
        email_verified: true,
      }),
      verifyStudentRole: async () => ({
        authorized: true,
        status: 200,
        serverTimeMs: Date.now(),
      }),
      externalJobStore: {
        listActiveExternalJobs: vi.fn().mockImplementation(async () => [...storedJobs]),
        listAllExternalJobsForAdmin: vi.fn().mockImplementation(async () => [...storedJobs]),
        getExternalJobById: vi.fn().mockResolvedValue(null),
        upsertExternalJobsBatch: upsertJobsMock,
        listJobSources: vi.fn().mockResolvedValue([]),
        upsertJobSource: upsertSourceMock,
        listRecentSyncLogs: vi.fn().mockResolvedValue([]),
        createSyncLog: createSyncLogMock,
        getStudentJobPreferences: vi.fn().mockResolvedValue(null),
        getLatestResumeAnalysis: vi.fn().mockResolvedValue(null),
        listPublishedRecruiterJobs: vi.fn().mockResolvedValue([]),
        tryGetCronServiceAccessToken: vi
          .fn()
          .mockResolvedValue({ token: null, reason: 'No ADC' }),
      },
      runJobSync: async ({ authToken, store, triggeredBy, triggerType }) => {
        await store.upsertExternalJobsBatch(authToken, [syncedJob]);
        const log = {
          syncId: 'sync_verified_01',
          triggeredBy,
          triggerType,
          startedAtMs: Date.now(),
          completedAtMs: Date.now(),
          durationMs: 42,
          overallStatus: 'success' as const,
          totalRetrieved: 1,
          totalNew: 1,
          totalUpdated: 0,
          totalDuplicatesSkipped: 0,
          totalMarkedStaleOrExpired: 0,
          totalFailed: 0,
          providerResults: [],
          errorSummary: null,
        };
        await store.createSyncLog(authToken, log);
        return { log, sources: [] };
      },
      waitMs: async () => {},
    });

    const syncRes = await request(app)
      .post('/api/admin/jobs/sync')
      .set('Authorization', 'Bearer admin-token')
      .send({ force: true });

    expect(syncRes.status).toBe(200);
    expect(syncRes.body.log.overallStatus).toBe('success');
    expect(syncRes.body.log.totalNew).toBe(1);
    expect(upsertJobsMock).toHaveBeenCalledTimes(1);
    expect(createSyncLogMock).toHaveBeenCalledTimes(1);

    const extRes = await request(app)
      .get('/api/jobs/external')
      .set('Authorization', 'Bearer student-token');
    expect(extRes.status).toBe(200);
    expect(extRes.body.jobs).toHaveLength(1);
    expect(extRes.body.jobs[0].title).toBe('Full Stack Engineer (React + Node.js)');
    expect(extRes.body.jobs[0].companyName).toBe('Groww');

    const recRes = await request(app)
      .get('/api/jobs/recommended')
      .set('Authorization', 'Bearer student-token');
    expect(recRes.status).toBe(200);
    expect(recRes.body.recommendations).toHaveLength(1);
    expect(recRes.body.recommendations[0].job.jobId).toBe('ext_greenhouse_groww_101');
  });

  it('does not acquire unprivileged runtime ADC tokens without explicit config and keeps admin auto-seed independent of cron cooldowns', async () => {
    const prevCreds = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    const prevImpersonate = process.env.FIREBASE_ADMIN_IMPERSONATE_SA;
    const prevAllowRuntimeAdc = process.env.ALLOW_RUNTIME_ADC_JOB_SYNC;
    delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
    delete process.env.FIREBASE_ADMIN_IMPERSONATE_SA;
    delete process.env.ALLOW_RUNTIME_ADC_JOB_SYNC;

    try {
      const store = new FirestoreRestStore({
        projectId: TEST_PROJECT_ID,
        databaseId: 'ai-studio-talentiqai-1b281cae-34d8-402d-a86c-25eebae0b3af',
      });
      const cronTokenResult = await store.tryGetCronServiceAccessToken();
      expect(cronTokenResult.token).toBeNull();
      expect(cronTokenResult.reason).toContain('Manual admin sync remains operational');
    } finally {
      if (prevCreds !== undefined) process.env.GOOGLE_APPLICATION_CREDENTIALS = prevCreds;
      if (prevImpersonate !== undefined) process.env.FIREBASE_ADMIN_IMPERSONATE_SA = prevImpersonate;
      if (prevAllowRuntimeAdc !== undefined) process.env.ALLOW_RUNTIME_ADC_JOB_SYNC = prevAllowRuntimeAdc;
    }

    const seededJob = makeValidExternalJob({
      jobId: 'ext_admin_after_cron_01',
      title: 'Backend Engineer',
      companyName: 'Zeta',
    });
    let activeJobs: ExternalJobRecord[] = [];

    const app = createApiApp({
      verifyIdToken: async (tok) => ({
        uid: tok === 'admin-token' ? 'admin-owner-uid' : SYNTHETIC_STUDENT_UID,
        aud: TEST_PROJECT_ID,
        email:
          tok === 'admin-token' ? 'kavyasalannagari@gmail.com' : 'student@example.edu',
        email_verified: true,
      }),
      verifyStudentRole: async () => ({
        authorized: true,
        status: 200,
        serverTimeMs: Date.now(),
      }),
      externalJobStore: {
        listActiveExternalJobs: vi.fn().mockImplementation(async () => [...activeJobs]),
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
          .mockResolvedValue({ token: 'unprivileged-cron-token', reason: 'test' }),
      },
      runJobSync: vi.fn().mockImplementation(async ({ triggerType }) => {
        if (triggerType === 'scheduled_cron') {
          throw Object.assign(new Error('PERMISSION_DENIED: Missing or insufficient permissions.'), {
            statusCode: 403,
          });
        }
        activeJobs = [seededJob];
        return {
          log: {
            syncId: 'sync_admin_recovery_01',
            triggeredBy: 'auto_admin_visit:kavyasalannagari@gmail.com',
            triggerType: 'manual_admin' as const,
            startedAtMs: Date.now(),
            completedAtMs: Date.now(),
            durationMs: 12,
            overallStatus: 'success' as const,
            totalRetrieved: 1,
            totalNew: 1,
            totalUpdated: 0,
            totalDuplicatesSkipped: 0,
            totalMarkedStaleOrExpired: 0,
            totalFailed: 0,
            providerResults: [],
            errorSummary: null,
          },
          sources: [],
        };
      }),
      waitMs: async () => {},
    });

    const studentRes = await request(app)
      .get('/api/jobs/external')
      .set('Authorization', 'Bearer student-token');
    expect(studentRes.status).toBe(200);
    expect(studentRes.body.jobs).toEqual([]);
    expect(studentRes.body.initialSyncRequired).toBe(true);

    // Admin request right after failed cron seed must NOT be blocked by cron cooldown
    const adminRes = await request(app)
      .get('/api/jobs/external')
      .set('Authorization', 'Bearer admin-token');
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.jobs).toHaveLength(1);
    expect(adminRes.body.jobs[0].jobId).toBe('ext_admin_after_cron_01');
  });
});



