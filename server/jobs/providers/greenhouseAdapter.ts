import {
  computeDeduplicationFingerprint,
  extractKnownSkillsFromText,
  generateDeterministicExternalJobId,
  inferCountryAndIndiaPriority,
  inferEmploymentType,
  inferExperienceRangeFromText,
  inferWorkplaceType,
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

interface GreenhouseRawJob {
  id?: number | string;
  internal_job_id?: number | string;
  title?: string;
  company_name?: string;
  absolute_url?: string;
  location?: { name?: string };
  first_published?: string;
  updated_at?: string;
  application_deadline?: string | null;
  content?: string;
  departments?: Array<{ name?: string }>;
  education?: string | null;
}

interface GreenhouseApiResponse {
  jobs?: GreenhouseRawJob[];
}

// Verified live HTTP 200 Greenhouse boards with strong India, remote, intern, and fresher coverage.
const DEFAULT_GREENHOUSE_TOKENS = [
  'groww',
  'rubrik',
  'stripe',
  'databricks',
  'coinbase',
  'gitlab',
];
const MAX_JOBS_PER_BOARD = 25;

export function getAllowlistedGreenhouseTokens(
  existing?: JobSourceConfigRecord,
): string[] {
  const fromExisting = existing?.greenhouseBoardTokens?.filter((t) =>
    /^[a-zA-Z0-9_-]{2,64}$/.test(t),
  );
  if (fromExisting && fromExisting.length > 0) {
    return fromExisting;
  }

  const rawEnv = (process.env.GREENHOUSE_BOARD_TOKENS ?? '').trim();
  if (rawEnv) {
    const parsed = rawEnv
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^[a-zA-Z0-9_-]{2,64}$/.test(s));
    if (parsed.length > 0) return parsed;
  }

  return DEFAULT_GREENHOUSE_TOKENS;
}

function formatTokenAsCompanyName(token: string): string {
  return token
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export const greenhouseAdapter: JobProviderAdapter = {
  sourceId: 'greenhouse',

  getDefaultConfig(existing): JobSourceConfigRecord {
    const tokens = getAllowlistedGreenhouseTokens(existing);
    return {
      sourceId: 'greenhouse',
      name: 'Greenhouse Public Job Boards',
      sourceType: 'ats_feed',
      enabled: existing?.enabled ?? true,
      configured: tokens.length > 0,
      connectionStatus:
        existing?.connectionStatus ??
        (tokens.length > 0 ? 'connected' : 'configuration_required'),
      statusMessage:
        tokens.length > 0
          ? existing?.statusMessage || `Allowlisted boards ready: ${tokens.join(', ')}.`
          : 'Add one or more allowlisted Greenhouse board tokens.',
      attributionRequired: true,
      attributionText: 'Official company ATS posting retrieved via Greenhouse Job Board API.',
      rateLimitNote:
        'Public Greenhouse boards API; prioritizes India, fresher/intern, and remote roles (25 per board).',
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
      greenhouseBoardTokens: tokens,
    };
  },

  async fetchJobs(context: ProviderAdapterContext): Promise<ProviderFetchResult> {
    const tokens = getAllowlistedGreenhouseTokens(context.existingConfig);
    if (tokens.length === 0) {
      return {
        sourceId: 'greenhouse',
        status: 'configuration_required',
        httpStatus: null,
        configured: false,
        jobs: [],
        failedCount: 0,
        message: 'No Greenhouse board tokens configured.',
        cooldownUntilMs: null,
      };
    }

    const jobs: ExternalJobRecord[] = [];
    let failedCount = 0;
    const boardErrors: string[] = [];
    let successBoardCount = 0;
    let lastNon200Status: number | null = null;
    const nowInt = Math.trunc(context.nowMs);

    for (const token of tokens.slice(0, 8)) {
      const endpoint = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(
        token,
      )}/jobs?content=true`;

      try {
        const res = await fetchWithTimeoutAndRetry(endpoint, {
          fetchImpl: context.fetchImpl,
          timeoutMs: 12_000,
        });

        if (!res.ok) {
          failedCount += 1;
          lastNon200Status = res.status;
          boardErrors.push(`${token} (HTTP ${res.status})`);
          continue;
        }

        const payload = (await res.json()) as GreenhouseApiResponse;
        const rawJobs = Array.isArray(payload.jobs) ? payload.jobs : [];
        successBoardCount += 1;

        // Prioritize India + Fresher/Intern/Graduate + Remote + Tech roles, then newest
        const prioritized = [...rawJobs].sort((a, b) => {
          const scoreA = scoreStudentJobRelevancePriority({
            title: a.title ?? '',
            location: a.location?.name ?? '',
          });
          const scoreB = scoreStudentJobRelevancePriority({
            title: b.title ?? '',
            location: b.location?.name ?? '',
          });
          if (scoreA !== scoreB) return scoreB - scoreA;
          const timeA = Date.parse(a.updated_at ?? a.first_published ?? '') || 0;
          const timeB = Date.parse(b.updated_at ?? b.first_published ?? '') || 0;
          return timeB - timeA;
        });

        for (const row of prioritized.slice(0, MAX_JOBS_PER_BOARD)) {
          const rawId = row.id != null ? String(row.id) : '';
          const title = sanitizePlainText(row.title ?? '').slice(0, 180);
          const applyUrl = sanitizeExternalUrlOrNull(row.absolute_url);
          if (!rawId || title.length < 2 || !applyUrl) {
            failedCount += 1;
            continue;
          }

          const companyName =
            sanitizePlainText(row.company_name ?? '').slice(0, 160) ||
            formatTokenAsCompanyName(token);
          const location =
            sanitizePlainText(row.location?.name ?? '').slice(0, 160) ||
            'Location Listed on ATS';
          const description =
            stripHtmlToPlainText(row.content ?? '', 7500) ||
            `${title} at ${companyName} (${location}).`;

          const workplaceType = inferWorkplaceType(null, location, title, description);
          const employmentType = inferEmploymentType(null, title);
          const { country, isIndiaOrRemote } = inferCountryAndIndiaPriority(location);
          const exp = inferExperienceRangeFromText(title, description);

          const deptTags = Array.isArray(row.departments)
            ? row.departments.map((d) => d.name ?? '').filter(Boolean)
            : [];
          const postedParsed = Date.parse(row.first_published ?? row.updated_at ?? '');
          const deadlineParsed = row.application_deadline
            ? Date.parse(row.application_deadline)
            : NaN;

          jobs.push({
            jobId: generateDeterministicExternalJobId('greenhouse', `${token}_${rawId}`),
            externalJobId: `${token}_${rawId}`.slice(0, 200),
            dedupKey: computeDeduplicationFingerprint(
              companyName,
              title,
              location,
              workplaceType,
            ),
            source: 'greenhouse',
            sourceType: 'ats_feed',
            sourceLabel: 'Greenhouse ATS',
            attributionText: `Official ${companyName} ATS posting via Greenhouse Job Board API.`.slice(0, 240),
            title,
            companyName,
            companyWebsite: null,
            companyLogoUrl: null,
            description,
            location,
            country: country.slice(0, 80) || 'International',
            isIndiaOrRemote,
            workplaceType,
            employmentType,
            experienceMin: exp.experienceMin,
            experienceMax: exp.experienceMax,
            requiredSkills: extractKnownSkillsFromText(`${title}\n${description}`, deptTags),
            preferredSkills: [],
            educationRequirements: row.education
              ? sanitizePlainText(row.education).slice(0, 300) || null
              : null,
            salaryMin: null,
            salaryMax: null,
            currency: null,
            salaryFrequency: null,
            salaryVisible: false,
            applicationUrl: applyUrl,
            sourceUrl: applyUrl,
            postedAtMs: Number.isFinite(postedParsed) ? Math.trunc(postedParsed) : nowInt,
            applicationDeadlineMs: Number.isFinite(deadlineParsed)
              ? Math.trunc(deadlineParsed)
              : null,
            fetchedAtMs: nowInt,
            lastSeenAtMs: nowInt,
            lastVerifiedAtMs: nowInt,
            status: 'active',
          });
        }
      } catch (err) {
        failedCount += 1;
        boardErrors.push(
          `${token} (${err instanceof Error ? err.message : 'network error'})`,
        );
      }
    }

    const status =
      successBoardCount === 0 && boardErrors.length > 0
        ? 'error'
        : boardErrors.length > 0
          ? 'partial'
          : 'connected';

    const httpStatus = successBoardCount > 0 ? 200 : lastNon200Status;

    return {
      sourceId: 'greenhouse',
      status,
      httpStatus,
      configured: true,
      jobs,
      failedCount,
      message:
        boardErrors.length > 0
          ? `Synced ${jobs.length} Greenhouse jobs across ${successBoardCount} board(s); failed boards: ${boardErrors.join(', ')}.`
          : `Synced ${jobs.length} live jobs across ${successBoardCount} Greenhouse ATS board(s) (HTTP 200).`,
      cooldownUntilMs: null,
    };
  },
};
