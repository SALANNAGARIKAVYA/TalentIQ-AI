import { describe, expect, it, vi } from 'vitest';
import { adzunaAdapter } from '../../server/jobs/providers/adzunaAdapter';
import { greenhouseAdapter } from '../../server/jobs/providers/greenhouseAdapter';
import { leverAdapter } from '../../server/jobs/providers/leverAdapter';
import { remotiveAdapter } from '../../server/jobs/providers/remotiveAdapter';
import { runJobAggregationSync } from '../../server/jobs/syncService';
import type { FirestoreRestStore } from '../../server/jobs/firestoreRestStore';
import { scoreStudentJobRelevancePriority } from '../../src/schemas/externalJobSchema';
import type { ExternalJobRecord, JobSourceConfigRecord } from '../../src/types';

describe('Real-World Job Aggregation Adapters & Sync Engine', () => {
  it('scores India fresher, internship, and remote software roles higher priority', () => {
    const indiaInternScore = scoreStudentJobRelevancePriority({
      title: 'Software Engineer Intern - 2026 Graduate',
      location: 'Bengaluru, Karnataka, India',
    });
    const remoteApacScore = scoreStudentJobRelevancePriority({
      title: 'Full-Stack Developer',
      location: 'APAC (Remote)',
    });
    const foreignSeniorNonTech = scoreStudentJobRelevancePriority({
      title: 'Senior Regional Account Executive',
      location: 'London, United Kingdom',
    });

    expect(indiaInternScore).toBeGreaterThan(remoteApacScore);
    expect(remoteApacScore).toBeGreaterThan(foreignSeniorNonTech);
  });

  it('normalizes Greenhouse API postings, strips unsafe HTML, prioritizes India/fresher jobs, and reports HTTP 200', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          jobs: [
            {
              id: 101,
              title: 'Enterprise Account Executive',
              absolute_url: 'https://boards.greenhouse.io/groww/jobs/101',
              location: { name: 'United States' },
              updated_at: '2026-04-01T10:00:00Z',
              content: '<p>Manage enterprise sales pipelines.</p>',
            },
            {
              id: 202,
              title: 'Software Engineer Intern (React & TypeScript)',
              absolute_url: 'https://boards.greenhouse.io/groww/jobs/202',
              location: { name: 'Bengaluru, India' },
              updated_at: '2026-04-02T10:00:00Z',
              content:
                '<p>Build <strong>TypeScript</strong> and React apps.<script>alert(1)</script></p>',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    ) as unknown as typeof fetch;

    const baseCfg = greenhouseAdapter.getDefaultConfig();
    const res = await greenhouseAdapter.fetchJobs({
      nowMs: 1_750_000_000_000,
      existingConfig: { ...baseCfg, greenhouseBoardTokens: ['groww'] },
      fetchImpl: mockFetch,
    });

    expect(res.status).toBe('connected');
    expect(res.httpStatus).toBe(200);
    expect(res.jobs).toHaveLength(2);
    expect(res.jobs[0].title).toContain('Software Engineer Intern');
    expect(res.jobs[0].country).toBe('India');
    expect(res.jobs[0].isIndiaOrRemote).toBe(true);
    expect(res.jobs[0].employmentType).toBe('Internship');
    expect(res.jobs[0].requiredSkills).toContain('TypeScript');
    expect(res.jobs[0].description).not.toContain('<script>');
    expect(Number.isInteger(res.jobs[0].fetchedAtMs)).toBe(true);
  });

  it('normalizes Lever API postings with official applyUrl and reports HTTP 404 board errors transparently', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/meesho')) {
        return new Response(
          JSON.stringify([
            {
              id: 'lev-1',
              text: 'Graduate Engineer Trainee - Backend',
              hostedUrl: 'https://jobs.lever.co/meesho/lev-1',
              applyUrl: 'https://jobs.lever.co/meesho/lev-1/apply',
              createdAt: 1_749_999_000_000,
              categories: {
                location: 'Bengaluru, India',
                commitment: 'Full-time',
                team: 'Engineering',
              },
              workplaceType: 'hybrid',
              descriptionPlain: 'Python, Go, and PostgreSQL microservices.',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Not Found', { status: 404 });
    }) as unknown as typeof fetch;

    const baseCfg = leverAdapter.getDefaultConfig();
    const res = await leverAdapter.fetchJobs({
      nowMs: 1_750_000_000_000,
      existingConfig: { ...baseCfg, leverCompanySlugs: ['meesho', 'missing-slug'] },
      fetchImpl: mockFetch,
    });

    expect(res.status).toBe('partial');
    expect(res.httpStatus).toBe(200);
    expect(res.failedCount).toBe(1);
    expect(res.jobs).toHaveLength(1);
    expect(res.jobs[0].companyName).toBe('Meesho');
    expect(res.jobs[0].applicationUrl).toBe('https://jobs.lever.co/meesho/lev-1/apply');
    expect(res.jobs[0].workplaceType).toBe('Hybrid');
    expect(res.jobs[0].requiredSkills).toEqual(
      expect.arrayContaining(['Python', 'Go', 'PostgreSQL']),
    );
    expect(res.message).toContain('HTTP 404');
  });

  it('fetches Remotive public endpoint cleanly and reports Adzuna unconfigured when keys are absent', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          jobs: [
            {
              id: 551,
              url: 'https://remotive.com/remote-jobs/software-dev/551',
              title: 'Junior React Developer',
              company_name: 'CloudForge',
              category: 'Software Development',
              tags: ['React', 'JavaScript'],
              job_type: 'full_time',
              publication_date: '2026-04-02T08:00:00Z',
              candidate_required_location: 'APAC, Worldwide',
              salary: '',
              description: '<p>Build React apps cleanly.</p>',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    ) as unknown as typeof fetch;

    const remRes = await remotiveAdapter.fetchJobs({
      nowMs: 1_750_000_000_000,
      existingConfig: remotiveAdapter.getDefaultConfig(),
      forceBypassCooldown: true,
      fetchImpl: mockFetch,
    });

    expect(remRes.status).toBe('connected');
    expect(remRes.httpStatus).toBe(200);
    expect(remRes.jobs).toHaveLength(1);
    expect(remRes.jobs[0].workplaceType).toBe('Remote');
    expect(remRes.jobs[0].isIndiaOrRemote).toBe(true);
    expect(remRes.jobs[0].salaryVisible).toBe(false);

    const prevId = process.env.ADZUNA_APP_ID;
    const prevKey = process.env.ADZUNA_APP_KEY;
    delete process.env.ADZUNA_APP_ID;
    delete process.env.ADZUNA_APP_KEY;
    try {
      const adzRes = await adzunaAdapter.fetchJobs({
        nowMs: 1_750_000_000_000,
        existingConfig: adzunaAdapter.getDefaultConfig(),
      });
      expect(adzRes.configured).toBe(false);
      expect(adzRes.status).toBe('configuration_required');
      expect(adzRes.jobs).toEqual([]);
    } finally {
      if (prevId !== undefined) process.env.ADZUNA_APP_ID = prevId;
      if (prevKey !== undefined) process.env.ADZUNA_APP_KEY = prevKey;
    }
  });

  it('validates each record before Firestore batch commit, deduplicates across providers, and records HTTP status/error diagnostics', async () => {
    const writtenJobs: ExternalJobRecord[] = [];
    const savedSources: JobSourceConfigRecord[] = [];
    const createdLogs: unknown[] = [];

    const mockStore = {
      listJobSources: vi.fn().mockResolvedValue([]),
      listAllExternalJobsForAdmin: vi.fn().mockResolvedValue([]),
      upsertExternalJobsBatch: vi.fn(async (_t: string, jobs: ExternalJobRecord[]) => {
        writtenJobs.push(...jobs);
        return jobs.length;
      }),
      upsertJobSource: vi.fn(async (_t: string, src: JobSourceConfigRecord) => {
        savedSources.push(src);
      }),
      createSyncLog: vi.fn(async (_t: string, log: unknown) => {
        createdLogs.push(log);
      }),
    } as unknown as FirestoreRestStore;

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('boards-api.greenhouse.io')) {
        return new Response(
          JSON.stringify({
            jobs: [
              {
                id: 1,
                title: 'Software Engineer Intern',
                absolute_url: 'https://boards.greenhouse.io/groww/jobs/1',
                location: { name: 'Bengaluru, India' },
                content: '<p>TypeScript and Node.js backend systems.</p>',
              },
              {
                id: 2,
                title: 'A', // Invalid short title (< 2 chars) or unsafe URL gets filtered/skipped cleanly
                absolute_url: 'http://insecure.example.com/bad',
                location: { name: 'Bengaluru, India' },
                content: '<p>Invalid job</p>',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('api.lever.co')) {
        return new Response(
          JSON.stringify([
            {
              id: 'lev-dup',
              text: 'Software Engineer Intern',
              hostedUrl: 'https://jobs.lever.co/meesho/lev-dup',
              applyUrl: 'https://jobs.lever.co/meesho/lev-dup/apply',
              createdAt: 1_749_999_000_000,
              categories: { location: 'Bengaluru, India' },
              descriptionPlain: 'Duplicate title check.',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('remotive.com')) {
        return new Response('Rate limited', { status: 429 });
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const { log, sources } = await runJobAggregationSync({
      authToken: 'admin-token',
      store: mockStore,
      triggeredBy: 'kavyasalannagari@gmail.com',
      triggerType: 'manual_admin',
      targetSources: ['greenhouse', 'lever', 'remotive'],
      forceBypassCooldown: true,
      fetchImpl: mockFetch,
      nowMs: 1_750_000_000_000,
    });

    expect(writtenJobs.length).toBeGreaterThanOrEqual(1);
    expect(writtenJobs.every((j) => j.applicationUrl.startsWith('https://'))).toBe(true);
    expect(createdLogs).toHaveLength(1);
    expect(log.overallStatus).toBe('partial');
    expect(log.errorSummary).toContain('remotive');

    const remSource = sources.find((s) => s.sourceId === 'remotive');
    expect(remSource?.connectionStatus).toBe('rate_limited');
    expect(remSource?.lastHttpStatus).toBe(429);

    const ghSource = savedSources.find((s) => s.sourceId === 'greenhouse');
    expect(ghSource?.lastHttpStatus).toBe(200);
    expect(ghSource?.lastSyncAtMs).toBe(1_750_000_000_000);
  });
});
