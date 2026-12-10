import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchPublishedJobsApiResponse } from '../../src/services/jobService';

describe('Published Jobs API Error Parsing', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('preserves structured JSON error, code, and stage even when Content-Type is not application/json', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            stage: 'firestore_rules',
            code: 'permission-denied',
            error:
              'Permission denied by Firestore security rules on jobs in talentiq-ai-9837e (default). Publish the updated firestore.rules.',
          }),
          {
            status: 403,
            headers: { 'Content-Type': 'text/plain' },
          },
        ),
      ),
    );

    const res = await fetchPublishedJobsApiResponse('/api/jobs/published', 'synthetic-token');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.fallbackToDirectFirestore).toBe(false);
      expect(res.error?.code).toBe('permission-denied');
      expect(res.error?.stage).toBe('firestore_rules');
      expect(res.error?.status).toBe(403);
      expect(res.error?.message).toContain('talentiq-ai-9837e (default)');
    }
  });

  it('falls back to direct Firestore only when 404 is non-JSON (SPA HTML fallback)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('<!doctype html><html><body>Not found</body></html>', {
          status: 404,
          headers: { 'Content-Type': 'text/html' },
        }),
      ),
    );

    const html404 = await fetchPublishedJobsApiResponse('/api/jobs/published', 'synthetic-token');
    expect(html404.ok).toBe(false);
    if (!html404.ok) {
      expect(html404.fallbackToDirectFirestore).toBe(true);
    }

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            stage: 'not_found',
            code: 'not-found',
            error: 'Published job not found or no longer active.',
          }),
          {
            status: 404,
            headers: { 'Content-Type': 'text/plain' },
          },
        ),
      ),
    );

    const json404 = await fetchPublishedJobsApiResponse(
      '/api/jobs/published/missing001',
      'synthetic-token',
    );
    expect(json404.ok).toBe(false);
    if (!json404.ok) {
      expect(json404.fallbackToDirectFirestore).toBe(false);
      expect(json404.error?.stage).toBe('not_found');
      expect(json404.error?.code).toBe('not-found');
    }
  });

  it('forces an ID token refresh and retries once on 401 or 403 email_verification responses', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            stage: 'firebase_auth',
            code: 'unauthenticated',
            error: 'Token expired.',
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ jobs: [{ jobId: 'refreshed-job-1' }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    vi.stubGlobal('fetch', fetchMock);
    const getIdTokenMock = vi.fn().mockResolvedValue('fresh-refreshed-jwt');

    const res = await fetchPublishedJobsApiResponse(
      '/api/jobs/published',
      'stale-jwt',
      { getIdToken: getIdTokenMock },
    );

    expect(res.ok).toBe(true);
    expect(getIdTokenMock).toHaveBeenCalledWith(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1]).toMatchObject({
      headers: { Authorization: 'Bearer fresh-refreshed-jwt' },
    });
  });
});
