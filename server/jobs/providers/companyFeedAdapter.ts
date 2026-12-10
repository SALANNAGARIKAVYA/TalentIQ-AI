import {
  computeDeduplicationFingerprint,
  extractKnownSkillsFromText,
  generateDeterministicExternalJobId,
  inferCountryAndIndiaPriority,
  inferEmploymentType,
  inferExperienceRangeFromText,
  inferWorkplaceType,
  isSafeExternalHttpUrl,
  sanitizeExternalUrlOrNull,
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

const MAX_ITEMS_PER_FEED = 25;

export function getAllowlistedCompanyFeedUrls(
  existing?: JobSourceConfigRecord,
): string[] {
  const fromExisting = existing?.companyFeedUrls?.filter((u) =>
    isSafeExternalHttpUrl(u),
  );
  if (fromExisting && fromExisting.length > 0) {
    return fromExisting;
  }

  const rawEnv = (process.env.COMPANY_CAREER_FEEDS ?? '').trim();
  if (!rawEnv) return [];

  return rawEnv
    .split(',')
    .map((u) => u.trim())
    .filter((u) => isSafeExternalHttpUrl(u));
}

function extractXmlTag(block: string, tagName: string): string {
  const regex = new RegExp(
    `<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`,
    'i',
  );
  const match = block.match(regex);
  if (!match || !match[1]) return '';
  return match[1]
    .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, '$1')
    .trim();
}

function extractAtomLink(block: string): string {
  const attrMatch = block.match(/<link[^>]+href=["']([^"']+)["'][^>]*>/i);
  if (attrMatch && attrMatch[1]) return attrMatch[1].trim();
  return extractXmlTag(block, 'link');
}

function parseXmlCareerFeed(
  xmlText: string,
  feedUrl: string,
  nowMs: number,
): ExternalJobRecord[] {
  const hostname = new URL(feedUrl).hostname.replace(/^www\./, '');
  const companyFallback = hostname.split('.')[0] || 'Company Career Feed';
  const blocks = [
    ...Array.from(xmlText.matchAll(/<item\b[\s\S]*?<\/item>/gi)).map((m) => m[0]),
    ...Array.from(xmlText.matchAll(/<entry\b[\s\S]*?<\/entry>/gi)).map((m) => m[0]),
  ];

  const out: ExternalJobRecord[] = [];
  for (const block of blocks.slice(0, MAX_ITEMS_PER_FEED)) {
    const rawTitle = stripHtmlToPlainText(extractXmlTag(block, 'title'), 180);
    const link = sanitizeExternalUrlOrNull(extractAtomLink(block));
    if (!rawTitle || !link) continue;

    const guid =
      stripHtmlToPlainText(extractXmlTag(block, 'guid'), 120) ||
      stripHtmlToPlainText(extractXmlTag(block, 'id'), 120) ||
      link;
    const rawDesc =
      extractXmlTag(block, 'content:encoded') ||
      extractXmlTag(block, 'description') ||
      extractXmlTag(block, 'summary') ||
      extractXmlTag(block, 'content');
    const description =
      stripHtmlToPlainText(rawDesc, 7500) ||
      `${rawTitle} — Official career feed listing from ${companyFallback}.`;
    const pubDate =
      extractXmlTag(block, 'pubDate') ||
      extractXmlTag(block, 'updated') ||
      extractXmlTag(block, 'published');
    const postedMs = pubDate ? Date.parse(pubDate) : NaN;
    const location =
      stripHtmlToPlainText(extractXmlTag(block, 'location'), 120) ||
      'See Official Career Page';
    const companyName =
      stripHtmlToPlainText(extractXmlTag(block, 'company'), 120) ||
      companyFallback.charAt(0).toUpperCase() + companyFallback.slice(1);

    const workplaceType = inferWorkplaceType(null, location, rawTitle, description);
    const employmentType = inferEmploymentType(null, rawTitle);
    const { country, isIndiaOrRemote } = inferCountryAndIndiaPriority(location);
    const exp = inferExperienceRangeFromText(rawTitle, description);

    out.push({
      jobId: generateDeterministicExternalJobId('company_feed', `${hostname}_${guid}`),
      externalJobId: `${hostname}_${guid}`.slice(0, 180),
      dedupKey: computeDeduplicationFingerprint(
        companyName,
        rawTitle,
        location,
        workplaceType,
      ),
      source: 'company_feed',
      sourceType: 'company_feed',
      sourceLabel: 'Company Career Feed',
      attributionText: `Official company career feed (${hostname}).`,
      title: rawTitle,
      companyName,
      companyWebsite: `https://${hostname}`,
      companyLogoUrl: null,
      description,
      location,
      country,
      isIndiaOrRemote,
      workplaceType,
      employmentType,
      experienceMin: exp.experienceMin,
      experienceMax: exp.experienceMax,
      requiredSkills: extractKnownSkillsFromText(`${rawTitle}\n${description}`),
      preferredSkills: [],
      educationRequirements: null,
      salaryMin: null,
      salaryMax: null,
      currency: null,
      salaryFrequency: null,
      salaryVisible: false,
      applicationUrl: link,
      sourceUrl: link,
      postedAtMs: Number.isFinite(postedMs) ? postedMs : nowMs,
      applicationDeadlineMs: null,
      fetchedAtMs: nowMs,
      lastSeenAtMs: nowMs,
      lastVerifiedAtMs: nowMs,
      status: 'active',
    });
  }
  return out;
}

function parseJsonCareerFeed(
  jsonPayload: unknown,
  feedUrl: string,
  nowMs: number,
): ExternalJobRecord[] {
  const hostname = new URL(feedUrl).hostname.replace(/^www\./, '');
  const companyFallback = hostname.split('.')[0] || 'Company Career Feed';
  let rows: Array<Record<string, unknown>> = [];

  if (Array.isArray(jsonPayload)) {
    rows = jsonPayload.filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'));
  } else if (jsonPayload && typeof jsonPayload === 'object') {
    const obj = jsonPayload as Record<string, unknown>;
    if (Array.isArray(obj.items)) rows = obj.items as Array<Record<string, unknown>>;
    else if (Array.isArray(obj.jobs)) rows = obj.jobs as Array<Record<string, unknown>>;
  }

  const out: ExternalJobRecord[] = [];
  for (const row of rows.slice(0, MAX_ITEMS_PER_FEED)) {
    const title = sanitizePlainText(String(row.title ?? row.name ?? '')).slice(0, 180);
    const url = sanitizeExternalUrlOrNull(row.url ?? row.applicationUrl ?? row.applyUrl);
    if (!title || !url) continue;

    const rawId = String(row.id ?? url).slice(0, 180);
    const companyName =
      sanitizePlainText(
        String(
          (row.hiringOrganization as { name?: string } | undefined)?.name ??
            row.companyName ??
            companyFallback,
        ),
      ).slice(0, 160) || companyFallback;
    const location =
      sanitizePlainText(String(row.location ?? 'See Official Career Page')).slice(0, 160) ||
      'See Official Career Page';
    const description =
      stripHtmlToPlainText(
        String(row.description ?? row.content_html ?? row.content_text ?? ''),
        7500,
      ) || `${title} at ${companyName}.`;
    const workplaceType = inferWorkplaceType(null, location, title, description);
    const employmentType = inferEmploymentType(
      typeof row.employmentType === 'string' ? row.employmentType : null,
      title,
    );
    const { country, isIndiaOrRemote } = inferCountryAndIndiaPriority(location);
    const exp = inferExperienceRangeFromText(title, description);
    const postedRaw = String(row.date_published ?? row.datePosted ?? '');
    const postedMs = postedRaw ? Date.parse(postedRaw) : NaN;

    out.push({
      jobId: generateDeterministicExternalJobId('company_feed', `${hostname}_${rawId}`),
      externalJobId: `${hostname}_${rawId}`.slice(0, 180),
      dedupKey: computeDeduplicationFingerprint(
        companyName,
        title,
        location,
        workplaceType,
      ),
      source: 'company_feed',
      sourceType: 'company_feed',
      sourceLabel: 'Company Career Feed',
      attributionText: `Official company career feed (${hostname}).`,
      title,
      companyName,
      companyWebsite: `https://${hostname}`,
      companyLogoUrl: null,
      description,
      location,
      country,
      isIndiaOrRemote,
      workplaceType,
      employmentType,
      experienceMin: exp.experienceMin,
      experienceMax: exp.experienceMax,
      requiredSkills: extractKnownSkillsFromText(`${title}\n${description}`),
      preferredSkills: [],
      educationRequirements: null,
      salaryMin: null,
      salaryMax: null,
      currency: null,
      salaryFrequency: null,
      salaryVisible: false,
      applicationUrl: url,
      sourceUrl: url,
      postedAtMs: Number.isFinite(postedMs) ? postedMs : nowMs,
      applicationDeadlineMs: null,
      fetchedAtMs: nowMs,
      lastSeenAtMs: nowMs,
      lastVerifiedAtMs: nowMs,
      status: 'active',
    });
  }

  return out;
}

export const companyFeedAdapter: JobProviderAdapter = {
  sourceId: 'company_feed',

  getDefaultConfig(existing): JobSourceConfigRecord {
    const feedUrls = getAllowlistedCompanyFeedUrls(existing);
    return {
      sourceId: 'company_feed',
      name: 'Authorized Company Career Feeds (RSS/JSON)',
      sourceType: 'company_feed',
      enabled: existing?.enabled ?? feedUrls.length > 0,
      configured: feedUrls.length > 0,
      connectionStatus:
        existing?.connectionStatus ??
        (feedUrls.length > 0 ? 'connected' : 'configuration_required'),
      statusMessage:
        feedUrls.length > 0
          ? existing?.statusMessage || `Configured ${feedUrls.length} allowlisted HTTPS feed(s).`
          : 'Optional: Add public HTTPS RSS/Atom or JSON career feed URLs via Admin console or COMPANY_CAREER_FEEDS.',
      attributionRequired: true,
      attributionText: 'Official company career RSS/JSON feed.',
      rateLimitNote: 'SSRF-protected public HTTPS feeds only; 25 items max per feed.',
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
      companyFeedUrls: feedUrls,
    };
  },

  async fetchJobs(context: ProviderAdapterContext): Promise<ProviderFetchResult> {
    const feedUrls = getAllowlistedCompanyFeedUrls(context.existingConfig);
    const nowInt = Math.trunc(context.nowMs);
    if (feedUrls.length === 0) {
      return {
        sourceId: 'company_feed',
        status: 'configuration_required',
        httpStatus: null,
        configured: false,
        jobs: [],
        failedCount: 0,
        message: 'No allowlisted public HTTPS company career feeds configured.',
        cooldownUntilMs: null,
      };
    }

    const jobs: ExternalJobRecord[] = [];
    let failedCount = 0;
    let lastHttpStatus: number | null = null;
    const feedErrors: string[] = [];

    for (const feedUrl of feedUrls.slice(0, 8)) {
      if (!isSafeExternalHttpUrl(feedUrl)) {
        failedCount += 1;
        feedErrors.push(`Blocked unsafe URL`);
        continue;
      }

      try {
        const res = await fetchWithTimeoutAndRetry(feedUrl, {
          fetchImpl: context.fetchImpl,
          timeoutMs: 10_000,
        });
        lastHttpStatus = res.status;
        if (!res.ok) {
          failedCount += 1;
          feedErrors.push(`${new URL(feedUrl).hostname} (HTTP ${res.status})`);
          continue;
        }
        const text = await res.text();
        if (text.trim().startsWith('{') || text.trim().startsWith('[')) {
          try {
            jobs.push(...parseJsonCareerFeed(JSON.parse(text), feedUrl, nowInt));
          } catch {
            failedCount += 1;
            feedErrors.push(`${new URL(feedUrl).hostname} (invalid JSON)`);
          }
        } else if (text.includes('<rss') || text.includes('<feed') || text.includes('<item') || text.includes('<entry')) {
          jobs.push(...parseXmlCareerFeed(text, feedUrl, nowInt));
        } else {
          failedCount += 1;
          feedErrors.push(`${new URL(feedUrl).hostname} (unsupported format)`);
        }
      } catch (err) {
        failedCount += 1;
        feedErrors.push(
          `${new URL(feedUrl).hostname} (${err instanceof Error ? err.message : 'network error'})`,
        );
      }
    }

    const status =
      jobs.length === 0 && failedCount > 0
        ? 'error'
        : failedCount > 0
          ? 'partial'
          : 'connected';

    return {
      sourceId: 'company_feed',
      status,
      httpStatus: jobs.length > 0 ? 200 : lastHttpStatus,
      configured: true,
      jobs,
      failedCount,
      message:
        feedErrors.length > 0
          ? `Retrieved ${jobs.length} postings; feed errors: ${feedErrors.join(', ')}.`
          : jobs.length > 0
            ? `Retrieved ${jobs.length} postings from ${feedUrls.length} allowlisted career feed(s) (HTTP ${lastHttpStatus ?? 200}).`
            : `Allowlisted company career feeds returned 0 valid items (HTTP ${lastHttpStatus ?? 200}).`,
      cooldownUntilMs: null,
    };
  },
};
