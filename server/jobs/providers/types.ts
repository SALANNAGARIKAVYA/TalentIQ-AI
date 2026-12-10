import type {
  ExternalJobRecord,
  ExternalJobSourceProvider,
  JobSourceConfigRecord,
  SourceConnectionStatus,
} from '../../../src/types/index.ts';

export interface ProviderAdapterContext {
  nowMs: number;
  existingConfig?: JobSourceConfigRecord;
  forceBypassCooldown?: boolean;
  fetchImpl?: typeof fetch;
}

export interface ProviderFetchResult {
  sourceId: ExternalJobSourceProvider;
  status: SourceConnectionStatus;
  httpStatus?: number | null;
  configured: boolean;
  jobs: ExternalJobRecord[];
  failedCount: number;
  message: string;
  cooldownUntilMs: number | null;
}

export interface JobProviderAdapter {
  readonly sourceId: ExternalJobSourceProvider;
  getDefaultConfig(existing?: JobSourceConfigRecord): JobSourceConfigRecord;
  fetchJobs(context: ProviderAdapterContext): Promise<ProviderFetchResult>;
}

export async function fetchWithTimeoutAndRetry(
  url: string,
  options: {
    timeoutMs?: number;
    maxRetries?: number;
    headers?: Record<string, string>;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? 10_000;
  const maxRetries = options.maxRetries ?? 2;
  const doFetch = options.fetchImpl ?? fetch;

  let lastError: unknown = null;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const response = await doFetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json, application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9',
          'User-Agent': 'TalentIQ-AI-JobAggregator/1.0',
          ...(options.headers ?? {}),
        },
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (response.status === 429 || (response.status >= 500 && response.status < 600)) {
        if (attempt < maxRetries) {
          const delayMs = 250 * Math.pow(2, attempt);
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          continue;
        }
      }

      return response;
    } catch (error) {
      lastError = error;
      if (attempt < maxRetries) {
        const delayMs = 250 * Math.pow(2, attempt);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('External job provider request failed after retries.');
}
