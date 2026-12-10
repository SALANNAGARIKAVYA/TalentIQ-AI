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
  scoreStudentJobRelevancePriority,
  stripHtmlToPlainText,
} from '../../../src/schemas/externalJobSchema.ts';
import { sanitizePlainText } from '../../../src/schemas/jobSchema.ts';
import type { ExternalJobRecord, JobSourceConfigRecord } from '../../../src/types/index.ts';
import {
  fetchWithTimeoutAndRetry,
  type JobProviderAdapter,
  type ProviderAdapterContext,
  type ProviderFetchResult,
} from './types.ts';

interface RemotiveRawJob {
  id?: number | string;
  url?: string;
  title?: string;
  company_name?: string;
  company_logo?: string;
  category?: string;
  tags?: string[];
  job_type?: string;
  publication_date?: string;
  candidate_required_location?: string;
  salary?: string;
  description?: string;
}

interface RemotiveApiResponse {
  jobs?: RemotiveRawJob[];
}

const REMOTIVE_ENDPOINT = 'https://remotive.com/api/remote-jobs';
const REMOTIVE_MIN_SYNC_INTERVAL_MS = 60 * 60 * 1000;
const REMOTIVE_MAX_JOBS_PER_SYNC = 45;

export const remotiveAdapter: JobProviderAdapter = {
  sourceId: 'remotive',

  getDefaultConfig(existing): JobSourceConfigRecord {
    return {
      sourceId: 'remotive',
      name: 'Remotive Remote Jobs API',
      sourceType: 'aggregator_api',
      enabled: existing?.enabled ?? true,
      configured: true,
      connectionStatus: existing?.connectionStatus ?? 'connected',
      statusMessage:
        existing?.statusMessage ||
        'Public remote jobs feed ready. Attribution to Remotive required on all cards.',
      attributionRequired: true,
      attributionText: 'Source: Remotive — Remote software & product jobs (attribution required).',
      rateLimitNote:
        'Remotive public API policy: max ~4 syncs/day; hard blocked above 2 req/min (public unauthenticated tier returns recent sample).',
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
    const existingCooldown = context.existingConfig?.cooldownUntilMs ?? null;
    const nowInt = Math.trunc(context.nowMs);
    if (
      !context.forceBypassCooldown &&
      existingCooldown &&
      existingCooldown > nowInt
    ) {
      return {
        sourceId: 'remotive',
        status: 'rate_limited',
        httpStatus: 429,
        configured: true,
        jobs: [],
        failedCount: 0,
        message: 'Remotive cooldown window active to honor public API rate limits.',
        cooldownUntilMs: Math.trunc(existingCooldown),
      };
    }

    try {
      const res = await fetchWithTimeoutAndRetry(REMOTIVE_ENDPOINT, {
        fetchImpl: context.fetchImpl,
        timeoutMs: 12_000,
      });

      if (res.status === 429) {
        const nextCooldown = nowInt + REMOTIVE_MIN_SYNC_INTERVAL_MS;
        return {
          sourceId: 'remotive',
          status: 'rate_limited',
          httpStatus: 429,
          configured: true,
          jobs: [],
          failedCount: 1,
          message: 'Remotive API returned HTTP 429 rate limit; cooldown enforced.',
          cooldownUntilMs: nextCooldown,
        };
      }

      if (!res.ok) {
        return {
          sourceId: 'remotive',
          status: 'error',
          httpStatus: res.status,
          configured: true,
          jobs: [],
          failedCount: 1,
          message: `Remotive API returned HTTP ${res.status}.`,
          cooldownUntilMs: null,
        };
      }

      const payload = (await res.json()) as RemotiveApiResponse;
      const rawJobs = Array.isArray(payload.jobs) ? payload.jobs : [];
      const normalized: ExternalJobRecord[] = [];
      let failedCount = 0;

      // Prioritize India / Worldwide / APAC + Intern / Tech roles first, then newest publication date
      const sorted = [...rawJobs].sort((a, b) => {
        const scoreA = scoreStudentJobRelevancePriority({
          title: a.title ?? '',
          location: a.candidate_required_location ?? '',
          explicitCountry: 'Remote',
          category: a.category ?? null,
        });
        const scoreB = scoreStudentJobRelevancePriority({
          title: b.title ?? '',
          location: b.candidate_required_location ?? '',
          explicitCountry: 'Remote',
          category: b.category ?? null,
        });
        if (scoreA !== scoreB) return scoreB - scoreA;
        const tA = Date.parse(a.publication_date ?? '') || 0;
        const tB = Date.parse(b.publication_date ?? '') || 0;
        return tB - tA;
      });

      for (const row of sorted.slice(0, REMOTIVE_MAX_JOBS_PER_SYNC)) {
        const rawId = row.id != null ? String(row.id) : '';
        const title = sanitizePlainText(row.title ?? '').slice(0, 180);
        const sourceUrl = sanitizeExternalUrlOrNull(row.url);
        if (!rawId || title.length < 2 || !sourceUrl) {
          failedCount += 1;
          continue;
        }

        const companyName =
          sanitizePlainText(row.company_name ?? '').slice(0, 160) || 'Remote Employer';
        const location =
          sanitizePlainText(row.candidate_required_location ?? '').slice(0, 160) ||
          'Worldwide (Remote)';
        const description =
          stripHtmlToPlainText(row.description ?? '', 7500) ||
          `${title} — Remote opportunity at ${companyName}.`;
        const workplaceType = inferWorkplaceType('Remote', location, title, description);
        const employmentType = inferEmploymentType(row.job_type, title);
        const { country, isIndiaOrRemote } = inferCountryAndIndiaPriority(location, 'Remote');
        const exp = inferExperienceRangeFromText(title, description);
        const salaryParsed = parseSalaryRangeSafely({
          salaryText: row.salary ?? null,
          defaultCurrency: 'USD',
          defaultFrequency: 'Yearly',
        });

        const explicitTags = Array.isArray(row.tags) ? row.tags : [];
        const skills = extractKnownSkillsFromText(
          `${title}\n${description}`,
          explicitTags,
        );
        const postedParsed = row.publication_date ? Date.parse(row.publication_date) : NaN;
        const logoUrl = sanitizeExternalUrlOrNull(row.company_logo);

        normalized.push({
          jobId: generateDeterministicExternalJobId('remotive', rawId),
          externalJobId: rawId.slice(0, 200),
          dedupKey: computeDeduplicationFingerprint(
            companyName,
            title,
            location,
            workplaceType,
          ),
          source: 'remotive',
          sourceType: 'aggregator_api',
          sourceLabel: 'Remotive',
          attributionText: 'Source: Remotive — Attribution and original Remotive listing link provided.',
          title,
          companyName,
          companyWebsite: null,
          companyLogoUrl: logoUrl,
          description,
          location,
          country: country.slice(0, 80) || 'Global / Remote',
          isIndiaOrRemote,
          workplaceType,
          employmentType,
          experienceMin: exp.experienceMin,
          experienceMax: exp.experienceMax,
          requiredSkills: skills,
          preferredSkills: [],
          educationRequirements: null,
          salaryMin: salaryParsed.salaryMin,
          salaryMax: salaryParsed.salaryMax,
          currency: salaryParsed.salaryVisible ? salaryParsed.currency : null,
          salaryFrequency: salaryParsed.salaryVisible ? salaryParsed.salaryFrequency : null,
          salaryVisible: salaryParsed.salaryVisible,
          applicationUrl: sourceUrl,
          sourceUrl,
          postedAtMs: Number.isFinite(postedParsed) ? Math.trunc(postedParsed) : nowInt,
          applicationDeadlineMs: null,
          fetchedAtMs: nowInt,
          lastSeenAtMs: nowInt,
          lastVerifiedAtMs: nowInt,
          status: 'active',
        });
      }

      return {
        sourceId: 'remotive',
        status: failedCount > 0 && normalized.length === 0 ? 'error' : 'connected',
        httpStatus: res.status,
        configured: true,
        jobs: normalized,
        failedCount,
        message: `Retrieved ${normalized.length} remote listings from Remotive (HTTP ${res.status}).`,
        cooldownUntilMs: nowInt + 5 * 60 * 1000,
      };
    } catch (error) {
      return {
        sourceId: 'remotive',
        status: 'error',
        httpStatus: null,
        configured: true,
        jobs: [],
        failedCount: 1,
        message:
          error instanceof Error
            ? `Remotive fetch failed: ${error.message}`
            : 'Remotive fetch failed.',
        cooldownUntilMs: null,
      };
    }
  },
};
