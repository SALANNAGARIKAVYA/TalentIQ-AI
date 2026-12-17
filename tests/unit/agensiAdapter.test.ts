import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  agensiAdapter,
  normalizeAgensiJobItems,
} from '../../server/jobs/providers/agensiAdapter';

describe('Agensi.io Isolated Provider Adapter', () => {
  const originalKey = process.env.AGENSI_API_KEY;
  const originalUrl = process.env.AGENSI_ENDPOINT_URL;
  const originalChannels = process.env.AGENSI_CHANNELS;

  afterEach(() => {
    if (originalKey === undefined) delete process.env.AGENSI_API_KEY;
    else process.env.AGENSI_API_KEY = originalKey;

    if (originalUrl === undefined) delete process.env.AGENSI_ENDPOINT_URL;
    else process.env.AGENSI_ENDPOINT_URL = originalUrl;

    if (originalChannels === undefined) delete process.env.AGENSI_CHANNELS;
    else process.env.AGENSI_CHANNELS = originalChannels;
  });

  it('stays strictly disabled/configuration_required without secrets and performs zero network scraping', async () => {
    delete process.env.AGENSI_API_KEY;
    delete process.env.AGENSI_ENDPOINT_URL;

    const cfg = agensiAdapter.getDefaultConfig();
    expect(cfg.sourceId).toBe('agensi');
    expect(cfg.configured).toBe(false);
    expect(cfg.enabled).toBe(false);
    expect(cfg.connectionStatus).toBe('configuration_required');

    const mockFetch = vi.fn();
    const res = await agensiAdapter.fetchJobs({
      nowMs: 1_750_000_000_000,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(res.status).toBe('configuration_required');
    expect(res.configured).toBe(false);
    expect(res.jobs).toEqual([]);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('normalizes Indeed, Google Jobs, and Y Combinator schemas and rejects unsafe URLs', () => {
    const nowMs = 1_750_000_000_000;
    const { jobs, rejectedCount } = normalizeAgensiJobItems(
      [
        {
          id: 'ind_101',
          channel: 'indeed',
          title: 'Full Stack Developer Intern',
          company: 'Bengaluru Cloud Labs',
          location: 'Bengaluru, Karnataka, India',
          employment_type: 'Internship',
          description:
            'Work with React, TypeScript, Node.js, and PostgreSQL for entry-level full stack apps.',
          apply_url: 'https://careers.bengalurucloud.example.com/apply/101',
          salary_min: 25000,
          salary_max: 35000,
          currency: 'INR',
          salary_period: 'monthly',
          posted_at: '2026-12-01T10:00:00Z',
        },
        {
          id: 'gj_202',
          source_channel: 'google_jobs',
          job_title: 'Junior Software Engineer (Fresher)',
          company_name: 'Deccan FinTech',
          location: 'Hyderabad, India',
          workplace_type: 'Hybrid',
          description: 'Build JavaScript, TypeScript, and Express REST APIs.',
          url: 'https://deccanfintech.example.com/jobs/202',
        },
        {
          id: 'yc_303',
          channel: 'y_combinator',
          title: 'Founding Full Stack Engineer',
          company: { name: 'ShipFast AI', website: 'https://shipfast.example.com' },
          location: 'Remote',
          remote: true,
          description: 'TypeScript, React, Firebase, and Cloud Run services.',
          apply_url: 'https://www.workatastartup.com/jobs/303',
        },
        {
          id: 'bad_404',
          channel: 'indeed',
          title: 'Unsafe HTTP Job',
          company: 'Insecure Corp',
          apply_url: 'http://insecure.example.com/apply',
        },
        {
          id: 'bad_405',
          channel: 'google_jobs',
          title: 'Script URI Job',
          company: 'XSS Corp',
          apply_url: 'javascript:alert(1)',
        },
      ],
      nowMs,
    );

    expect(rejectedCount).toBe(2);
    expect(jobs).toHaveLength(3);

    expect(jobs[0].source).toBe('agensi');
    expect(jobs[0].sourceLabel).toBe('Agensi · Indeed');
    expect(jobs[0].employmentType).toBe('Internship');
    expect(jobs[0].isIndiaOrRemote).toBe(true);
    expect(jobs[0].salaryVisible).toBe(true);
    expect(jobs[0].currency).toBe('INR');
    expect(jobs[0].salaryFrequency).toBe('Monthly');
    expect(jobs[0].requiredSkills).toContain('React');
    expect(jobs[0].requiredSkills).toContain('TypeScript');

    expect(jobs[1].sourceLabel).toBe('Agensi · Google Jobs');
    expect(jobs[1].workplaceType).toBe('Hybrid');
    expect(jobs[1].salaryVisible).toBe(false);
    expect(jobs[1].salaryMin).toBeNull();

    expect(jobs[2].sourceLabel).toBe('Agensi · Y Combinator');
    expect(jobs[2].workplaceType).toBe('Remote');
    expect(jobs[2].isIndiaOrRemote).toBe(true);
  });

  it('redacts secrets on failure and enforces HTTP 429 cooldown when configured', async () => {
    process.env.AGENSI_API_KEY = 'secret-agensi-token-999';
    process.env.AGENSI_ENDPOINT_URL = 'https://api.agensi.example.com/v1/jobs';
    process.env.AGENSI_CHANNELS = 'indeed,y_combinator';

    const cfg = agensiAdapter.getDefaultConfig();
    expect(cfg.configured).toBe(true);
    expect(cfg.enabled).toBe(true);

    const rateLimitedRes = await agensiAdapter.fetchJobs({
      nowMs: 1_750_000_000_000,
      fetchImpl: (async () =>
        new Response('Rate limited', { status: 429 })) as unknown as typeof fetch,
    });
    expect(rateLimitedRes.status).toBe('rate_limited');
    expect(rateLimitedRes.cooldownUntilMs).toBeGreaterThan(1_750_000_000_000);

    const networkErrRes = await agensiAdapter.fetchJobs({
      nowMs: 1_750_000_000_000,
      fetchImpl: (async () => {
        throw new Error('Auth failure for key secret-agensi-token-999');
      }) as unknown as typeof fetch,
    });
    expect(networkErrRes.status).toBe('error');
    expect(networkErrRes.message).not.toContain('secret-agensi-token-999');
    expect(networkErrRes.message).toContain('[REDACTED_AGENSI_KEY]');
  });
});
