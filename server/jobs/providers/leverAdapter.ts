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
import type {
  ExternalJobRecord,
  JobSourceConfigRecord,
  SalaryCurrency,
  SalaryFrequency,
} from '../../../src/types/index.ts';
import {
  fetchWithTimeoutAndRetry,
  type JobProviderAdapter,
  type ProviderAdapterContext,
  type ProviderFetchResult,
} from './types.ts';

interface LeverRawPosting {
  id?: string;
  text?: string;
  categories?: {
    commitment?: string;
    department?: string;
    location?: string;
    team?: string;
    allLocations?: string[];
  };
  country?: string;
  workplaceType?: string;
  hostedUrl?: string;
  applyUrl?: string;
  createdAt?: number;
  descriptionPlain?: string;
  description?: string;
  additionalPlain?: string;
  lists?: Array<{ text?: string; content?: string }>;
  salaryRange?: {
    min?: number;
    max?: number;
    currency?: string;
    interval?: string;
  };
}

// Verified live HTTP 200 Lever boards with genuine India fresher, intern, and engineering postings.
const DEFAULT_LEVER_SLUGS = ['meesho', 'paytm', 'zeta', 'cred'];
const MAX_POSTINGS_PER_COMPANY = 25;

export function getAllowlistedLeverSlugs(
  existing?: JobSourceConfigRecord,
): string[] {
  const fromExisting = existing?.leverCompanySlugs?.filter((s) =>
    /^[a-zA-Z0-9_-]{2,64}$/.test(s),
  );
  if (fromExisting && fromExisting.length > 0) {
    return fromExisting;
  }

  const rawEnv = (process.env.LEVER_COMPANY_SLUGS ?? '').trim();
  if (rawEnv) {
    const parsed = rawEnv
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^[a-zA-Z0-9_-]{2,64}$/.test(s));
    if (parsed.length > 0) return parsed;
  }

  return DEFAULT_LEVER_SLUGS;
}

function formatSlugAsCompanyName(slug: string): string {
  if (slug.toLowerCase() === 'cred') return 'CRED';
  return slug
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function mapCurrency(raw?: string): SalaryCurrency {
  const up = (raw ?? '').toUpperCase();
  if (up === 'INR') return 'INR';
  if (up === 'EUR') return 'EUR';
  if (up === 'GBP') return 'GBP';
  return 'USD';
}

function mapFrequency(raw?: string): SalaryFrequency {
  const low = (raw ?? '').toLowerCase();
  if (low.includes('month')) return 'Monthly';
  if (low.includes('hour')) return 'Hourly';
  return 'Yearly';
}

export const leverAdapter: JobProviderAdapter = {
  sourceId: 'lever',

  getDefaultConfig(existing): JobSourceConfigRecord {
    const slugs = getAllowlistedLeverSlugs(existing);
    return {
      sourceId: 'lever',
      name: 'Lever Public Postings API',
      sourceType: 'ats_feed',
      enabled: existing?.enabled ?? true,
      configured: slugs.length > 0,
      connectionStatus:
        existing?.connectionStatus ??
        (slugs.length > 0 ? 'connected' : 'configuration_required'),
      statusMessage:
        slugs.length > 0
          ? existing?.statusMessage || `Allowlisted companies ready: ${slugs.join(', ')}.`
          : 'Add one or more allowlisted Lever company slugs.',
      attributionRequired: true,
      attributionText: 'Official company ATS posting retrieved via Lever Postings API.',
      rateLimitNote:
        'Public Lever Postings API; prioritizes India, fresher/intern, and remote roles (25 per board).',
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
      leverCompanySlugs: slugs,
    };
  },

  async fetchJobs(context: ProviderAdapterContext): Promise<ProviderFetchResult> {
    const slugs = getAllowlistedLeverSlugs(context.existingConfig);
    if (slugs.length === 0) {
      return {
        sourceId: 'lever',
        status: 'configuration_required',
        httpStatus: null,
        configured: false,
        jobs: [],
        failedCount: 0,
        message: 'No Lever company slugs configured.',
        cooldownUntilMs: null,
      };
    }

    const jobs: ExternalJobRecord[] = [];
    let failedCount = 0;
    const slugErrors: string[] = [];
    let successBoardCount = 0;
    let lastNon200Status: number | null = null;
    const nowInt = Math.trunc(context.nowMs);

    for (const slug of slugs.slice(0, 8)) {
      const endpoint = `https://api.lever.co/v0/postings/${encodeURIComponent(
        slug,
      )}?mode=json`;

      try {
        const res = await fetchWithTimeoutAndRetry(endpoint, {
          fetchImpl: context.fetchImpl,
          timeoutMs: 12_000,
        });

        if (!res.ok) {
          failedCount += 1;
          lastNon200Status = res.status;
          slugErrors.push(`${slug} (HTTP ${res.status})`);
          continue;
        }

        const rawPostings = (await res.json()) as unknown;
        if (!Array.isArray(rawPostings)) {
          failedCount += 1;
          slugErrors.push(`${slug} (unexpected JSON shape)`);
          continue;
        }

        successBoardCount += 1;
        const postings = rawPostings as LeverRawPosting[];
        const prioritized = [...postings].sort((a, b) => {
          const scoreA = scoreStudentJobRelevancePriority({
            title: a.text ?? '',
            location: a.categories?.location ?? '',
            explicitCountry: a.country ?? null,
            category: a.categories?.department ?? a.categories?.team ?? null,
          });
          const scoreB = scoreStudentJobRelevancePriority({
            title: b.text ?? '',
            location: b.categories?.location ?? '',
            explicitCountry: b.country ?? null,
            category: b.categories?.department ?? b.categories?.team ?? null,
          });
          if (scoreA !== scoreB) return scoreB - scoreA;
          return (b.createdAt ?? 0) - (a.createdAt ?? 0);
        });

        for (const row of prioritized.slice(0, MAX_POSTINGS_PER_COMPANY)) {
          const rawId = row.id ? String(row.id) : '';
          const title = sanitizePlainText(row.text ?? '').slice(0, 180);
          const applyUrl =
            sanitizeExternalUrlOrNull(row.applyUrl) ??
            sanitizeExternalUrlOrNull(row.hostedUrl);
          const hostedUrl = sanitizeExternalUrlOrNull(row.hostedUrl) ?? applyUrl;

          if (!rawId || title.length < 2 || !applyUrl || !hostedUrl) {
            failedCount += 1;
            continue;
          }

          const companyName = formatSlugAsCompanyName(slug).slice(0, 160);
          const location =
            sanitizePlainText(row.categories?.location ?? '').slice(0, 160) ||
            'Location Listed on ATS';

          const listText = Array.isArray(row.lists)
            ? row.lists
                .map((l) => `${l.text ?? ''}\n${stripHtmlToPlainText(l.content ?? '', 2000)}`)
                .join('\n\n')
            : '';

          const fullDescription = [
            row.descriptionPlain
              ? sanitizePlainText(row.descriptionPlain)
              : stripHtmlToPlainText(row.description ?? '', 4000),
            listText,
            row.additionalPlain ? sanitizePlainText(row.additionalPlain) : '',
          ]
            .filter(Boolean)
            .join('\n\n')
            .slice(0, 7500);

          const workplaceType = inferWorkplaceType(
            row.workplaceType,
            location,
            title,
            fullDescription,
          );
          const employmentType = inferEmploymentType(row.categories?.commitment, title);
          const { country, isIndiaOrRemote } = inferCountryAndIndiaPriority(
            location,
            row.country ?? null,
          );
          const exp = inferExperienceRangeFromText(title, fullDescription);

          const salaryParsed = parseSalaryRangeSafely({
            salaryMin: row.salaryRange?.min ?? null,
            salaryMax: row.salaryRange?.max ?? null,
            defaultCurrency: mapCurrency(row.salaryRange?.currency),
            defaultFrequency: mapFrequency(row.salaryRange?.interval),
          });

          const tagHints = [row.categories?.team, row.categories?.department].filter(
            (v): v is string => Boolean(v && v.trim()),
          );

          jobs.push({
            jobId: generateDeterministicExternalJobId('lever', `${slug}_${rawId}`),
            externalJobId: `${slug}_${rawId}`.slice(0, 200),
            dedupKey: computeDeduplicationFingerprint(
              companyName,
              title,
              location,
              workplaceType,
            ),
            source: 'lever',
            sourceType: 'ats_feed',
            sourceLabel: 'Lever ATS',
            attributionText: `Official ${companyName} ATS posting via Lever Postings API.`.slice(0, 240),
            title,
            companyName,
            companyWebsite: null,
            companyLogoUrl: null,
            description:
              fullDescription || `${title} at ${companyName} (${location}).`,
            location,
            country: country.slice(0, 80) || 'International',
            isIndiaOrRemote,
            workplaceType,
            employmentType,
            experienceMin: exp.experienceMin,
            experienceMax: exp.experienceMax,
            requiredSkills: extractKnownSkillsFromText(
              `${title}\n${fullDescription}`,
              tagHints,
            ),
            preferredSkills: [],
            educationRequirements: null,
            salaryMin: salaryParsed.salaryMin,
            salaryMax: salaryParsed.salaryMax,
            currency: salaryParsed.salaryVisible ? salaryParsed.currency : null,
            salaryFrequency: salaryParsed.salaryVisible ? salaryParsed.salaryFrequency : null,
            salaryVisible: salaryParsed.salaryVisible,
            applicationUrl: applyUrl,
            sourceUrl: hostedUrl,
            postedAtMs:
              typeof row.createdAt === 'number' && Number.isFinite(row.createdAt)
                ? Math.trunc(row.createdAt)
                : nowInt,
            applicationDeadlineMs: null,
            fetchedAtMs: nowInt,
            lastSeenAtMs: nowInt,
            lastVerifiedAtMs: nowInt,
            status: 'active',
          });
        }
      } catch (err) {
        failedCount += 1;
        slugErrors.push(
          `${slug} (${err instanceof Error ? err.message : 'network error'})`,
        );
      }
    }

    const status =
      successBoardCount === 0 && slugErrors.length > 0
        ? 'error'
        : slugErrors.length > 0
          ? 'partial'
          : 'connected';

    const httpStatus = successBoardCount > 0 ? 200 : lastNon200Status;

    return {
      sourceId: 'lever',
      status,
      httpStatus,
      configured: true,
      jobs,
      failedCount,
      message:
        slugErrors.length > 0
          ? `Synced ${jobs.length} Lever jobs across ${successBoardCount} company board(s); failed companies: ${slugErrors.join(', ')}.`
          : `Synced ${jobs.length} live postings across ${successBoardCount} Lever ATS board(s) (HTTP 200).`,
      cooldownUntilMs: null,
    };
  },
};
