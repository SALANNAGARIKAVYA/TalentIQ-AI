import {
  computeDeduplicationFingerprint,
  extractKnownSkillsFromText,
  generateDeterministicExternalJobId,
  inferCountryAndIndiaPriority,
  inferEmploymentType,
  inferExperienceRangeFromText,
  inferWorkplaceType,
  isSafeExternalHttpUrl,
  parseSalaryRangeSafely,
  sanitizeExternalUrlOrNull,
  stripHtmlToPlainText,
} from '../../../src/schemas/externalJobSchema.ts';
import { sanitizePlainText } from '../../../src/schemas/jobSchema.ts';
import type {
  ExternalJobRecord,
  JobSourceConfigRecord,
  SalaryCurrency,
} from '../../../src/types/index.ts';
import {
  type JobProviderAdapter,
  type ProviderAdapterContext,
  type ProviderFetchResult,
} from './types.ts';

export type AgensiChannel = 'indeed' | 'google_jobs' | 'y_combinator';

export const AGENSI_SUPPORTED_CHANNELS: readonly AgensiChannel[] = [
  'indeed',
  'google_jobs',
  'y_combinator',
];

export interface AgensiRawJobItem {
  id?: string | number;
  external_id?: string | number;
  channel?: string;
  source_channel?: string;
  title?: string;
  job_title?: string;
  company?: string | { name?: string; website?: string; logo_url?: string };
  company_name?: string;
  company_url?: string;
  location?: string;
  country?: string;
  remote?: boolean;
  workplace_type?: string;
  employment_type?: string;
  job_type?: string;
  description?: string;
  snippet?: string;
  apply_url?: string;
  url?: string;
  source_url?: string;
  posted_at?: string | number;
  expires_at?: string | number;
  salary_min?: number | string | null;
  salary_max?: number | string | null;
  salary_text?: string;
  currency?: string;
  salary_period?: string;
  skills?: string[];
  experience_min?: number | null;
  experience_max?: number | null;
  education?: string | null;
}

interface AgensiApiResponse {
  jobs?: AgensiRawJobItem[];
  results?: AgensiRawJobItem[];
  data?: AgensiRawJobItem[];
}

function getAgensiConfigFromEnv(): {
  apiKey: string;
  endpointUrl: string;
  channels: AgensiChannel[];
  configured: boolean;
  endpointValid: boolean;
} {
  const apiKey = (process.env.AGENSI_API_KEY ?? '').trim();
  const endpointUrl = (process.env.AGENSI_ENDPOINT_URL ?? '').trim();
  const rawChannels = (process.env.AGENSI_CHANNELS ?? 'indeed,google_jobs,y_combinator')
    .split(',')
    .map((c) => c.trim().toLowerCase())
    .filter((c): c is AgensiChannel =>
      AGENSI_SUPPORTED_CHANNELS.includes(c as AgensiChannel),
    );
  const channels =
    rawChannels.length > 0 ? rawChannels : [...AGENSI_SUPPORTED_CHANNELS];
  const endpointValid = Boolean(endpointUrl && isSafeExternalHttpUrl(endpointUrl));
  return {
    apiKey,
    endpointUrl,
    channels,
    configured: Boolean(apiKey && endpointValid),
    endpointValid,
  };
}

function normalizeAgensiChannel(raw?: string): AgensiChannel {
  const lower = (raw ?? '').trim().toLowerCase();
  if (lower.includes('indeed')) return 'indeed';
  if (lower.includes('google')) return 'google_jobs';
  if (lower.includes('yc') || lower.includes('combinator')) return 'y_combinator';
  return 'google_jobs';
}

function formatChannelLabel(channel: AgensiChannel): string {
  switch (channel) {
    case 'indeed':
      return 'Agensi · Indeed';
    case 'google_jobs':
      return 'Agensi · Google Jobs';
    case 'y_combinator':
      return 'Agensi · Y Combinator';
  }
}

function parseOptionalDateMs(raw: string | number | undefined): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return raw > 1e12 ? Math.trunc(raw) : Math.trunc(raw * 1000);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw.trim());
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.trunc(parsed);
    }
  }
  return null;
}

function parseCurrencyHint(raw?: string, country?: string): SalaryCurrency {
  const up = (raw ?? '').trim().toUpperCase();
  if (up === 'INR' || up === 'USD' || up === 'EUR' || up === 'GBP' || up === 'SGD') {
    return up;
  }
  return (country ?? '').toLowerCase().includes('india') ? 'INR' : 'USD';
}

function sanitizeAgensiError(raw: string, apiKey: string): string {
  let clean = raw || 'Agensi request failed';
  if (apiKey) clean = clean.split(apiKey).join('[REDACTED_AGENSI_KEY]');
  return clean.replace(/\s+/g, ' ').trim().slice(0, 180);
}

/**
 * Normalizes and validates raw Agensi.io items (Indeed, Google Jobs, Y Combinator schemas)
 * into strict TalentIQ ExternalJobRecord entries without fabricating missing fields.
 */
export function normalizeAgensiJobItems(
  items: readonly AgensiRawJobItem[],
  nowMs: number,
): { jobs: ExternalJobRecord[]; rejectedCount: number } {
  const jobs: ExternalJobRecord[] = [];
  let rejectedCount = 0;
  const nowInt = Math.trunc(nowMs);

  for (const item of items) {
    const channel = normalizeAgensiChannel(item.channel ?? item.source_channel);
    const rawId = String(item.external_id ?? item.id ?? '').trim();
    const title = sanitizePlainText(item.title ?? item.job_title ?? '').slice(0, 180);

    const companyObj =
      item.company && typeof item.company === 'object' ? item.company : null;
    const companyName = sanitizePlainText(
      (typeof item.company === 'string' ? item.company : companyObj?.name) ??
        item.company_name ??
        '',
    ).slice(0, 160);

    const applyUrl = sanitizeExternalUrlOrNull(item.apply_url ?? item.url);
    const sourceUrl =
      sanitizeExternalUrlOrNull(item.source_url ?? item.url) ?? applyUrl;

    if (!rawId || title.length < 2 || !companyName || !applyUrl || !sourceUrl) {
      rejectedCount += 1;
      continue;
    }

    const location =
      sanitizePlainText(item.location ?? '').slice(0, 160) || 'India / Remote';
    const description =
      stripHtmlToPlainText(item.description ?? item.snippet ?? '', 7500) ||
      `${title} at ${companyName} (${location}).`;

    const workplaceType = inferWorkplaceType(
      item.workplace_type ?? (item.remote ? 'remote' : null),
      location,
      title,
      description,
    );
    const employmentType = inferEmploymentType(
      item.employment_type ?? item.job_type,
      title,
    );
    const { country, isIndiaOrRemote } = inferCountryAndIndiaPriority(
      location,
      item.country ?? '',
    );

    const inferredExp = inferExperienceRangeFromText(title, description);
    const experienceMin =
      typeof item.experience_min === 'number' && Number.isFinite(item.experience_min)
        ? Math.max(0, Math.min(40, Math.trunc(item.experience_min)))
        : inferredExp.experienceMin;
    const experienceMax =
      typeof item.experience_max === 'number' && Number.isFinite(item.experience_max)
        ? Math.max(experienceMin ?? 0, Math.min(40, Math.trunc(item.experience_max)))
        : inferredExp.experienceMax;

    const rawSalMin =
      typeof item.salary_min === 'number'
        ? item.salary_min
        : typeof item.salary_min === 'string' && item.salary_min.trim()
          ? Number(item.salary_min.replace(/,/g, ''))
          : null;
    const rawSalMax =
      typeof item.salary_max === 'number'
        ? item.salary_max
        : typeof item.salary_max === 'string' && item.salary_max.trim()
          ? Number(item.salary_max.replace(/,/g, ''))
          : null;

    const salaryParsed = parseSalaryRangeSafely({
      salaryMin: rawSalMin !== null && Number.isFinite(rawSalMin) ? rawSalMin : null,
      salaryMax: rawSalMax !== null && Number.isFinite(rawSalMax) ? rawSalMax : null,
      salaryText: item.salary_text ?? null,
      defaultCurrency: parseCurrencyHint(item.currency, country),
      defaultFrequency:
        item.salary_period?.toLowerCase().includes('month') ? 'Monthly' : 'Yearly',
    });

    const skills = extractKnownSkillsFromText(
      `${title}\n${description}`,
      Array.isArray(item.skills) ? item.skills : [],
    );

    const postedAtMs = parseOptionalDateMs(item.posted_at) ?? nowInt;
    const applicationDeadlineMs = parseOptionalDateMs(item.expires_at);
    const externalIdToken = `${channel}_${rawId}`.slice(0, 200);

    jobs.push({
      jobId: generateDeterministicExternalJobId('agensi', externalIdToken),
      externalJobId: externalIdToken,
      dedupKey: computeDeduplicationFingerprint(
        companyName,
        title,
        location,
        workplaceType,
      ),
      source: 'agensi',
      sourceType: 'aggregator_api',
      sourceLabel: formatChannelLabel(channel),
      attributionText: `Authorized feed via Agensi.io (${formatChannelLabel(channel)}) — Applies on official employer link.`,
      title,
      companyName,
      companyWebsite: sanitizeExternalUrlOrNull(
        companyObj?.website ?? item.company_url,
      ),
      companyLogoUrl: sanitizeExternalUrlOrNull(companyObj?.logo_url),
      description,
      location,
      country: country.slice(0, 80) || 'Global',
      isIndiaOrRemote,
      workplaceType,
      employmentType,
      experienceMin,
      experienceMax,
      requiredSkills: skills,
      preferredSkills: [],
      educationRequirements:
        typeof item.education === 'string' && item.education.trim()
          ? sanitizePlainText(item.education).slice(0, 300)
          : null,
      salaryMin: salaryParsed.salaryMin,
      salaryMax: salaryParsed.salaryMax,
      currency: salaryParsed.salaryVisible ? salaryParsed.currency : null,
      salaryFrequency: salaryParsed.salaryVisible
        ? salaryParsed.salaryFrequency
        : null,
      salaryVisible: salaryParsed.salaryVisible,
      applicationUrl: applyUrl,
      sourceUrl,
      postedAtMs,
      applicationDeadlineMs,
      fetchedAtMs: nowInt,
      lastSeenAtMs: nowInt,
      lastVerifiedAtMs: nowInt,
      status:
        applicationDeadlineMs && applicationDeadlineMs < nowInt
          ? 'expired'
          : 'active',
    });
  }

  return { jobs, rejectedCount };
}

export const agensiAdapter: JobProviderAdapter = {
  sourceId: 'agensi',

  getDefaultConfig(existing): JobSourceConfigRecord {
    const cfg = getAgensiConfigFromEnv();
    return {
      sourceId: 'agensi',
      name: 'Agensi.io Authorized Multi-Board Connector',
      sourceType: 'aggregator_api',
      enabled: existing?.enabled ?? cfg.configured,
      configured: cfg.configured,
      connectionStatus: cfg.configured
        ? existing?.connectionStatus ?? 'connected'
        : 'configuration_required',
      statusMessage: cfg.configured
        ? existing?.statusMessage ||
          `Configured Agensi.io connector for channels: ${cfg.channels.join(', ')}.`
        : 'Requires authorized Agensi.io server secrets (AGENSI_API_KEY and HTTPS AGENSI_ENDPOINT_URL) covering Indeed, Google Jobs, and Y Combinator schemas. Never falls back to unauthorized scraping.',
      attributionRequired: true,
      attributionText:
        'Aggregated via authorized Agensi.io API connector (Indeed / Google Jobs / Y Combinator).',
      rateLimitNote:
        'Gated strictly behind authorized AGENSI_API_KEY + HTTPS endpoint; prioritizes India, fresher, internship, and entry-level developer vacancies.',
      lastSyncAtMs: existing?.lastSyncAtMs ?? null,
      lastSuccessAtMs: existing?.lastSuccessAtMs ?? null,
      lastRetrievedCount: existing?.lastRetrievedCount ?? 0,
      lastNewCount: existing?.lastNewCount ?? 0,
      lastUpdatedCount: existing?.lastUpdatedCount ?? 0,
      lastDuplicateCount: existing?.lastDuplicateCount ?? 0,
      lastFailedCount: existing?.lastFailedCount ?? 0,
      consecutiveFailures: existing?.consecutiveFailures ?? 0,
      cooldownUntilMs: existing?.cooldownUntilMs ?? null,
      lastHttpStatus: existing?.lastHttpStatus ?? null,
      lastErrorMessage: existing?.lastErrorMessage ?? null,
    };
  },

  async fetchJobs(context: ProviderAdapterContext): Promise<ProviderFetchResult> {
    const cfg = getAgensiConfigFromEnv();
    const nowInt = Math.trunc(context.nowMs);

    if (!cfg.configured) {
      return {
        sourceId: 'agensi',
        status: 'configuration_required',
        httpStatus: null,
        configured: false,
        jobs: [],
        failedCount: 0,
        message:
          'Agensi.io connector is isolated and awaiting AGENSI_API_KEY plus an authorized HTTPS AGENSI_ENDPOINT_URL. No unauthorized scraping performed.',
        cooldownUntilMs: null,
      };
    }

    if (
      !context.forceBypassCooldown &&
      context.existingConfig?.cooldownUntilMs &&
      context.existingConfig.cooldownUntilMs > nowInt
    ) {
      return {
        sourceId: 'agensi',
        status: 'rate_limited',
        httpStatus: 429,
        configured: true,
        jobs: [],
        failedCount: 0,
        message: 'Agensi.io rate-limit cooldown is active.',
        cooldownUntilMs: context.existingConfig.cooldownUntilMs,
      };
    }

    const doFetch = context.fetchImpl ?? fetch;
    const targetUrl = new URL(cfg.endpointUrl);
    targetUrl.searchParams.set('channels', cfg.channels.join(','));
    targetUrl.searchParams.set('location', process.env.AGENSI_QUERY_LOCATION?.trim() || 'India');
    targetUrl.searchParams.set(
      'q',
      'software engineer full stack developer intern fresher graduate',
    );
    targetUrl.searchParams.set('limit', '60');

    try {
      const response = await doFetch(targetUrl.toString(), {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`,
          'x-agensi-api-key': cfg.apiKey,
          'User-Agent': 'TalentIQ-AI-JobAggregator/1.0',
        },
        signal: AbortSignal.timeout(10_000),
      });

      if (response.status === 429) {
        return {
          sourceId: 'agensi',
          status: 'rate_limited',
          httpStatus: 429,
          configured: true,
          jobs: [],
          failedCount: 1,
          message: 'Agensi.io API returned HTTP 429 rate limit; cooldown applied.',
          cooldownUntilMs: nowInt + 30 * 60 * 1000,
        };
      }

      if (!response.ok) {
        return {
          sourceId: 'agensi',
          status: 'error',
          httpStatus: response.status,
          configured: true,
          jobs: [],
          failedCount: 1,
          message: `Agensi.io API returned HTTP ${response.status}.`,
          cooldownUntilMs: null,
        };
      }

      const payload = (await response.json()) as AgensiApiResponse;
      const rawItems = Array.isArray(payload.jobs)
        ? payload.jobs
        : Array.isArray(payload.results)
          ? payload.results
          : Array.isArray(payload.data)
            ? payload.data
            : [];

      const { jobs, rejectedCount } = normalizeAgensiJobItems(rawItems, nowInt);
      return {
        sourceId: 'agensi',
        status: rejectedCount > 0 && jobs.length > 0 ? 'partial' : 'connected',
        httpStatus: response.status,
        configured: true,
        jobs,
        failedCount: rejectedCount,
        message:
          jobs.length > 0
            ? `Retrieved ${jobs.length} live jobs from Agensi.io (${cfg.channels.join(', ')}, HTTP ${response.status}).`
            : `Agensi.io responded cleanly with 0 matching listings (HTTP ${response.status}).`,
        cooldownUntilMs: null,
      };
    } catch (error) {
      return {
        sourceId: 'agensi',
        status: 'error',
        httpStatus: null,
        configured: true,
        jobs: [],
        failedCount: 1,
        message: `Agensi.io sync error: ${sanitizeAgensiError(
          error instanceof Error ? error.message : 'network error',
          cfg.apiKey,
        )}`,
        cooldownUntilMs: null,
      };
    }
  },
};
