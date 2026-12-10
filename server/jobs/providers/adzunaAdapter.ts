import {
  computeDeduplicationFingerprint,
  extractKnownSkillsFromText,
  generateDeterministicExternalJobId,
  inferCountryAndIndiaPriority,
  inferEmploymentType,
  inferExperienceRangeFromText,
  inferWorkplaceType,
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
  fetchWithTimeoutAndRetry,
  type JobProviderAdapter,
  type ProviderAdapterContext,
  type ProviderFetchResult,
} from './types.ts';

interface AdzunaRawResult {
  id?: string | number;
  title?: string;
  description?: string;
  created?: string;
  redirect_url?: string;
  salary_min?: number;
  salary_max?: number;
  salary_is_predicted?: string;
  contract_time?: string;
  contract_type?: string;
  category?: { label?: string };
  company?: { display_name?: string };
  location?: { display_name?: string; area?: string[] };
}

interface AdzunaApiResponse {
  results?: AdzunaRawResult[];
  count?: number;
}

const COUNTRY_CURRENCY_MAP: Record<string, SalaryCurrency> = {
  in: 'INR',
  us: 'USD',
  gb: 'GBP',
  de: 'EUR',
  fr: 'EUR',
  nl: 'EUR',
  ie: 'EUR',
};

function getConfiguredAdzunaCountries(existing?: JobSourceConfigRecord): string[] {
  const fromExisting = existing?.adzunaCountries?.filter((c) => /^[a-z]{2}$/i.test(c));
  if (fromExisting && fromExisting.length > 0) {
    return fromExisting.map((c) => c.toLowerCase());
  }
  const envVal = (process.env.ADZUNA_COUNTRIES ?? 'in').trim();
  const parsed = envVal
    .split(',')
    .map((c) => c.trim().toLowerCase())
    .filter((c) => /^[a-z]{2}$/.test(c));
  return parsed.length > 0 ? parsed : ['in'];
}

function hasAdzunaCredentials(): boolean {
  return Boolean(
    process.env.ADZUNA_APP_ID?.trim() && process.env.ADZUNA_APP_KEY?.trim(),
  );
}

function sanitizeAdzunaErrorText(
  raw: string,
  appId?: string,
  appKey?: string,
): string {
  let clean = raw;
  if (appId) clean = clean.split(appId).join('[REDACTED_APP_ID]');
  if (appKey) clean = clean.split(appKey).join('[REDACTED_APP_KEY]');
  return clean.replace(/\s+/g, ' ').trim().slice(0, 180);
}

export const adzunaAdapter: JobProviderAdapter = {
  sourceId: 'adzuna',

  getDefaultConfig(existing): JobSourceConfigRecord {
    const configured = hasAdzunaCredentials();
    const countries = getConfiguredAdzunaCountries(existing);
    return {
      sourceId: 'adzuna',
      name: 'Adzuna Job Search API',
      sourceType: 'aggregator_api',
      enabled: existing?.enabled ?? configured,
      configured,
      connectionStatus:
        existing?.connectionStatus ??
        (configured ? 'connected' : 'configuration_required'),
      statusMessage: configured
        ? existing?.statusMessage || `Configured for countries: ${countries.join(', ').toUpperCase()}.`
        : 'Server secrets ADZUNA_APP_ID and ADZUNA_APP_KEY are required for Adzuna aggregation.',
      attributionRequired: true,
      attributionText: 'Jobs powered by Adzuna — Applies on official employer/partner link.',
      rateLimitNote: 'Standard Adzuna API quota applies; 30 India/tech results capped per country.',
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
      adzunaCountries: countries,
    };
  },

  async fetchJobs(context: ProviderAdapterContext): Promise<ProviderFetchResult> {
    const appId = process.env.ADZUNA_APP_ID?.trim();
    const appKey = process.env.ADZUNA_APP_KEY?.trim();

    if (!appId || !appKey) {
      return {
        sourceId: 'adzuna',
        status: 'configuration_required',
        httpStatus: null,
        configured: false,
        jobs: [],
        failedCount: 0,
        message: 'ADZUNA_APP_ID and ADZUNA_APP_KEY are not configured on the server.',
        cooldownUntilMs: null,
      };
    }

    const countries = getConfiguredAdzunaCountries(context.existingConfig);
    const jobs: ExternalJobRecord[] = [];
    let failedCount = 0;
    let lastHttpStatus: number | null = null;
    const countryErrors: string[] = [];
    const nowInt = Math.trunc(context.nowMs);

    for (const country of countries.slice(0, 2)) {
      const endpoint = `https://api.adzuna.com/v1/api/jobs/${encodeURIComponent(
        country,
      )}/search/1?app_id=${encodeURIComponent(appId)}&app_key=${encodeURIComponent(
        appKey,
      )}&results_per_page=30&what_or=${encodeURIComponent(
        'software developer engineer data analyst intern fresher graduate trainee',
      )}&sort_by=date&content-type=application/json`;

      try {
        const res = await fetchWithTimeoutAndRetry(endpoint, {
          fetchImpl: context.fetchImpl,
          timeoutMs: 10_000,
        });
        lastHttpStatus = res.status;

        if (res.status === 429) {
          return {
            sourceId: 'adzuna',
            status: 'rate_limited',
            httpStatus: 429,
            configured: true,
            jobs,
            failedCount: failedCount + 1,
            message: 'Adzuna API returned HTTP 429 rate limit; try again later.',
            cooldownUntilMs: nowInt + 30 * 60 * 1000,
          };
        }

        if (!res.ok) {
          failedCount += 1;
          countryErrors.push(`${country.toUpperCase()} (HTTP ${res.status})`);
          continue;
        }

        const payload = (await res.json()) as AdzunaApiResponse;
        const rows = Array.isArray(payload.results) ? payload.results : [];

        for (const row of rows) {
          const rawId = row.id != null ? String(row.id) : '';
          const title = sanitizePlainText(row.title ?? '').slice(0, 180);
          const applyUrl = sanitizeExternalUrlOrNull(row.redirect_url);
          if (!rawId || title.length < 2 || !applyUrl) {
            failedCount += 1;
            continue;
          }

          const companyName =
            sanitizePlainText(row.company?.display_name ?? '').slice(0, 160) ||
            'Employer via Adzuna';
          const location =
            sanitizePlainText(row.location?.display_name ?? '').slice(0, 160) ||
            (country === 'in' ? 'India' : country.toUpperCase());
          const description =
            stripHtmlToPlainText(row.description ?? '', 7500) ||
            `${title} at ${companyName} (${location}).`;

          const workplaceType = inferWorkplaceType(null, location, title, description);
          const employmentType = inferEmploymentType(
            `${row.contract_time ?? ''} ${row.contract_type ?? ''}`,
            title,
          );
          const { country: mappedCountry, isIndiaOrRemote } = inferCountryAndIndiaPriority(
            location,
            country === 'in' ? 'India' : country.toUpperCase(),
          );
          const exp = inferExperienceRangeFromText(title, description);

          const isPredicted = row.salary_is_predicted === '1';
          const salaryParsed = parseSalaryRangeSafely({
            salaryMin: !isPredicted && typeof row.salary_min === 'number' ? row.salary_min : null,
            salaryMax: !isPredicted && typeof row.salary_max === 'number' ? row.salary_max : null,
            defaultCurrency: COUNTRY_CURRENCY_MAP[country] ?? 'USD',
            defaultFrequency: 'Yearly',
          });

          const postedParsed = row.created ? Date.parse(row.created) : NaN;
          const jobId = generateDeterministicExternalJobId('adzuna', `${country}_${rawId}`);

          jobs.push({
            jobId,
            externalJobId: `${country}_${rawId}`.slice(0, 200),
            dedupKey: computeDeduplicationFingerprint(
              companyName,
              title,
              location,
              workplaceType,
            ),
            source: 'adzuna',
            sourceType: 'aggregator_api',
            sourceLabel: 'Adzuna',
            attributionText: 'Powered by Adzuna — Opens official listing on external portal.',
            title,
            companyName,
            companyWebsite: null,
            companyLogoUrl: null,
            description,
            location,
            country: mappedCountry.slice(0, 80) || 'India',
            isIndiaOrRemote,
            workplaceType,
            employmentType,
            experienceMin: exp.experienceMin,
            experienceMax: exp.experienceMax,
            requiredSkills: extractKnownSkillsFromText(
              `${title}\n${description}`,
              row.category?.label ? [row.category.label] : [],
            ),
            preferredSkills: [],
            educationRequirements: null,
            salaryMin: salaryParsed.salaryMin,
            salaryMax: salaryParsed.salaryMax,
            currency: salaryParsed.salaryVisible ? salaryParsed.currency : null,
            salaryFrequency: salaryParsed.salaryVisible ? salaryParsed.salaryFrequency : null,
            salaryVisible: salaryParsed.salaryVisible,
            applicationUrl: applyUrl,
            sourceUrl: applyUrl,
            postedAtMs: Number.isFinite(postedParsed) ? Math.trunc(postedParsed) : nowInt,
            applicationDeadlineMs: null,
            fetchedAtMs: nowInt,
            lastSeenAtMs: nowInt,
            lastVerifiedAtMs: nowInt,
            status: 'active',
          });
        }
      } catch (err) {
        failedCount += 1;
        const errDetail = err instanceof Error
          ? sanitizeAdzunaErrorText(err.message, appId, appKey)
          : 'network error';
        countryErrors.push(`${country.toUpperCase()} (${errDetail})`);
      }
    }

    const status =
      jobs.length === 0 && (failedCount > 0 || countryErrors.length > 0)
        ? 'error'
        : countryErrors.length > 0 || failedCount > 0
          ? 'partial'
          : 'connected';

    return {
      sourceId: 'adzuna',
      status,
      httpStatus: lastHttpStatus,
      configured: true,
      jobs,
      failedCount,
      message:
        countryErrors.length > 0
          ? `Adzuna sync issue: ${countryErrors.join(', ')}. Retrieved ${jobs.length} jobs.`
          : jobs.length > 0
            ? `Retrieved ${jobs.length} live jobs from Adzuna (${countries.join(', ').toUpperCase()}, HTTP ${lastHttpStatus ?? 200}).`
            : `Adzuna returned 0 matching records (HTTP ${lastHttpStatus ?? 200}).`,
      cooldownUntilMs: null,
    };
  },
};
