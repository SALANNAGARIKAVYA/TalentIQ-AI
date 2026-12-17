import crypto from 'node:crypto';
import {
  EXTERNAL_SOURCE_PROVIDERS,
  ExternalJobRecordSchema,
  IST_SYNC_SCHEDULE_WINDOWS,
  isExternalJobActiveAndUnexpired,
  isSafeExternalHttpUrl,
} from '../../src/schemas/externalJobSchema.ts';
import type {
  ExternalJobRecord,
  ExternalJobSourceProvider,
  JobSourceConfigRecord,
  JobSyncLogRecord,
  ProviderSyncMetrics,
  SourceConnectionStatus,
} from '../../src/types/index.ts';
import type { FirestoreRestStore } from './firestoreRestStore.ts';
import { adzunaAdapter } from './providers/adzunaAdapter.ts';
import { agensiAdapter } from './providers/agensiAdapter.ts';
import { companyFeedAdapter } from './providers/companyFeedAdapter.ts';
import { greenhouseAdapter } from './providers/greenhouseAdapter.ts';
import { leverAdapter } from './providers/leverAdapter.ts';
import { remotiveAdapter } from './providers/remotiveAdapter.ts';
import type { JobProviderAdapter, ProviderFetchResult } from './providers/types.ts';

export const JOB_PROVIDER_ADAPTERS: Record<
  ExternalJobSourceProvider,
  JobProviderAdapter
> = {
  adzuna: adzunaAdapter,
  remotive: remotiveAdapter,
  greenhouse: greenhouseAdapter,
  lever: leverAdapter,
  company_feed: companyFeedAdapter,
  agensi: agensiAdapter,
};

const STALE_AFTER_UNSEEN_MS = 7 * 24 * 60 * 60 * 1000;

export function buildMergedSourceConfigs(
  persisted: readonly JobSourceConfigRecord[],
): JobSourceConfigRecord[] {
  const byId = new Map<ExternalJobSourceProvider, JobSourceConfigRecord>();
  for (const item of persisted) {
    byId.set(item.sourceId, item);
  }
  return EXTERNAL_SOURCE_PROVIDERS.map((sourceId) =>
    JOB_PROVIDER_ADAPTERS[sourceId].getDefaultConfig(byId.get(sourceId)),
  );
}

function scoreRecordRichness(job: ExternalJobRecord): number {
  let score = 0;
  if (job.salaryVisible) score += 4;
  if (job.requiredSkills.length > 0) score += 3;
  if (job.experienceMin !== null) score += 2;
  if (job.applicationDeadlineMs !== null) score += 2;
  if (job.isIndiaOrRemote) score += 2;
  score += Math.min(2, Math.floor(job.description.length / 400));
  return score;
}

function hasJobRecordMeaningfulChange(
  prev: ExternalJobRecord,
  next: ExternalJobRecord,
): boolean {
  return (
    prev.title !== next.title ||
    prev.companyName !== next.companyName ||
    prev.location !== next.location ||
    prev.description !== next.description ||
    prev.applicationUrl !== next.applicationUrl ||
    prev.salaryMin !== next.salaryMin ||
    prev.salaryMax !== next.salaryMax ||
    prev.status !== next.status
  );
}

function normalizeIntegersForValidation(
  candidate: ExternalJobRecord,
  nowInt: number,
): ExternalJobRecord {
  return {
    ...candidate,
    postedAtMs:
      typeof candidate.postedAtMs === 'number' && Number.isFinite(candidate.postedAtMs)
        ? Math.trunc(candidate.postedAtMs)
        : null,
    applicationDeadlineMs:
      typeof candidate.applicationDeadlineMs === 'number' &&
      Number.isFinite(candidate.applicationDeadlineMs)
        ? Math.trunc(candidate.applicationDeadlineMs)
        : null,
    fetchedAtMs: Number.isFinite(candidate.fetchedAtMs)
      ? Math.trunc(candidate.fetchedAtMs)
      : nowInt,
    lastSeenAtMs: Number.isFinite(candidate.lastSeenAtMs)
      ? Math.trunc(candidate.lastSeenAtMs)
      : nowInt,
    lastVerifiedAtMs: Number.isFinite(candidate.lastVerifiedAtMs)
      ? Math.trunc(candidate.lastVerifiedAtMs)
      : nowInt,
  };
}

function validateExternalJobForPersistence(
  candidate: ExternalJobRecord,
  nowInt: number,
): { ok: true; record: ExternalJobRecord } | { ok: false; reason: string } {
  const normalized = normalizeIntegersForValidation(candidate, nowInt);
  const parsed = ExternalJobRecordSchema.safeParse(normalized);
  if (!parsed.success) {
    const issuePaths = parsed.error.issues
      .slice(0, 3)
      .map((i) => i.path.join('.') || 'record')
      .join(', ');
    return { ok: false, reason: `Schema validation failed (${issuePaths})` };
  }
  if (
    !isSafeExternalHttpUrl(parsed.data.applicationUrl) ||
    !isSafeExternalHttpUrl(parsed.data.sourceUrl)
  ) {
    return { ok: false, reason: 'Unsafe or non-HTTPS job URL rejected' };
  }
  return { ok: true, record: parsed.data };
}

export function getSchedulerDiagnostics(): {
  schedulerMode: 'manual_trigger_only' | 'cloud_cron_configured';
  schedulerNote: string;
  timezone: 'Asia/Kolkata';
  cadenceWindowsIst: string[];
  emailDigestStatus: { smtpConfigured: boolean; note: string };
} {
  const hasCronSecret = Boolean(process.env.JOB_SYNC_CRON_SECRET?.trim());
  const hasAdc = Boolean(
    process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim() ||
      process.env.FIREBASE_ADMIN_IMPERSONATE_SA?.trim(),
  );
  const smtpConfigured = Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim(),
  );

  return {
    schedulerMode:
      hasCronSecret && hasAdc ? 'cloud_cron_configured' : 'manual_trigger_only',
    schedulerNote:
      hasCronSecret && hasAdc
        ? 'Cloud Scheduler endpoint and keyless/ADC credentials configured for 4x daily Asia/Kolkata runs.'
        : 'Manual sync via Admin Console is active. Unattended Cloud Scheduler execution (06:00, 12:00, 18:00, 23:00 IST) requires JOB_SYNC_CRON_SECRET plus ADC (roles/datastore.user) or keyless FIREBASE_ADMIN_IMPERSONATE_SA.',
    timezone: 'Asia/Kolkata',
    cadenceWindowsIst: IST_SYNC_SCHEDULE_WINDOWS.map((w) => w.label),
    emailDigestStatus: {
      smtpConfigured,
      note: smtpConfigured
        ? 'SMTP email relay configured for opt-in daily digest delivery.'
        : 'In-app job notifications are active. Email digest delivery requires SMTP_HOST, SMTP_USER, and SMTP_PASS server configuration.',
    },
  };
}

export interface RunAggregationSyncOptions {
  authToken: string;
  store: FirestoreRestStore;
  triggeredBy: string;
  triggerType: 'manual_admin' | 'scheduled_cron';
  targetSources?: ExternalJobSourceProvider[];
  forceBypassCooldown?: boolean;
  fetchImpl?: typeof fetch;
  nowMs?: number;
}

export async function runJobAggregationSync(
  options: RunAggregationSyncOptions,
): Promise<{
  log: JobSyncLogRecord;
  sources: JobSourceConfigRecord[];
}> {
  const nowMs = Math.trunc(options.nowMs ?? Date.now());
  const startedAtMs = nowMs;

  const [persistedSources, existingJobs] = await Promise.all([
    options.store.listJobSources(options.authToken),
    options.store.listAllExternalJobsForAdmin(options.authToken, 600),
  ]);

  const mergedConfigs = buildMergedSourceConfigs(persistedSources);
  const configById = new Map<ExternalJobSourceProvider, JobSourceConfigRecord>(
    mergedConfigs.map((c) => [c.sourceId, c]),
  );

  const selectedSources =
    options.targetSources && options.targetSources.length > 0
      ? options.targetSources
      : EXTERNAL_SOURCE_PROVIDERS;

  // Fetch enabled providers concurrently with full error isolation
  const providerOutcomes = await Promise.all(
    selectedSources.map(async (sourceId): Promise<{
      sourceId: ExternalJobSourceProvider;
      config: JobSourceConfigRecord;
      skipped: boolean;
      result?: ProviderFetchResult;
    }> => {
      const cfg = configById.get(sourceId)!;
      if (!cfg.enabled) {
        return {
          sourceId,
          config: {
            ...cfg,
            connectionStatus: 'disabled',
            statusMessage: 'Disabled by administrator.',
          },
          skipped: true,
        };
      }
      const result = await JOB_PROVIDER_ADAPTERS[sourceId].fetchJobs({
        nowMs,
        existingConfig: cfg,
        forceBypassCooldown: options.forceBypassCooldown,
        fetchImpl: options.fetchImpl,
      });
      return { sourceId, config: cfg, skipped: !result.configured, result };
    }),
  );

  // Deduplicate fetched jobs across all providers in this run
  const existingById = new Map<string, ExternalJobRecord>(
    existingJobs.map((j) => [j.jobId, j]),
  );
  const existingByDedupKey = new Map<string, ExternalJobRecord>();
  for (const job of existingJobs) {
    if (job.status === 'active') {
      existingByDedupKey.set(job.dedupKey, job);
    }
  }

  const dedupedBatch = new Map<string, ExternalJobRecord>();
  const batchSeenJobIds = new Set<string>();
  const succeededProviders = new Set<ExternalJobSourceProvider>();

  const perProviderCounts = new Map<
    ExternalJobSourceProvider,
    {
      retrieved: number;
      newCount: number;
      updatedCount: number;
      duplicateCount: number;
      expiredOrStaleCount: number;
      failedCount: number;
      durationMs: number;
      status: SourceConnectionStatus;
      httpStatus: number | null;
      message: string;
      errorDetail: string | null;
      cooldownUntilMs: number | null;
    }
  >();

  for (const outcome of providerOutcomes) {
    const res = outcome.result;
    if (!res) {
      perProviderCounts.set(outcome.sourceId, {
        retrieved: 0,
        newCount: 0,
        updatedCount: 0,
        duplicateCount: 0,
        expiredOrStaleCount: 0,
        failedCount: 0,
        durationMs: 0,
        status: outcome.config.connectionStatus,
        httpStatus: outcome.config.lastHttpStatus ?? null,
        message: outcome.config.statusMessage,
        errorDetail: outcome.config.lastErrorMessage ?? null,
        cooldownUntilMs: outcome.config.cooldownUntilMs,
      });
      continue;
    }

    if (res.status === 'connected' || res.status === 'partial') {
      succeededProviders.add(outcome.sourceId);
    }

    let newCount = 0;
    let updatedCount = 0;
    let duplicateCount = 0;
    let validationFailureCount = 0;
    let firstValidationReason: string | null = null;

    for (const candidate of res.jobs) {
      const checkedCandidate = validateExternalJobForPersistence(candidate, nowMs);
      if (!checkedCandidate.ok) {
        validationFailureCount += 1;
        if (!firstValidationReason) {
          firstValidationReason = checkedCandidate.reason;
        }
        continue;
      }

      const validJob = checkedCandidate.record;
      batchSeenJobIds.add(validJob.jobId);

      // Cross-provider deduplication inside current batch
      const collidingBatch = dedupedBatch.get(validJob.dedupKey);
      if (collidingBatch && collidingBatch.jobId !== validJob.jobId) {
        duplicateCount += 1;
        if (scoreRecordRichness(validJob) > scoreRecordRichness(collidingBatch)) {
          dedupedBatch.set(validJob.dedupKey, validJob);
        }
        continue;
      }

      // Cross-provider deduplication against already persisted active job from another source
      const existingByDedup = existingByDedupKey.get(validJob.dedupKey);
      if (existingByDedup && existingByDedup.jobId !== validJob.jobId) {
        duplicateCount += 1;
        continue;
      }

      const prev = existingById.get(validJob.jobId);
      if (!prev) {
        newCount += 1;
        dedupedBatch.set(validJob.dedupKey, validJob);
      } else {
        const mergedDraft: ExternalJobRecord = {
          ...validJob,
          fetchedAtMs: Math.trunc(prev.fetchedAtMs || nowMs),
          lastSeenAtMs: nowMs,
          lastVerifiedAtMs: nowMs,
          status: isExternalJobActiveAndUnexpired(validJob, nowMs)
            ? 'active'
            : 'expired',
        };
        const checkedMerged = validateExternalJobForPersistence(mergedDraft, nowMs);
        if (!checkedMerged.ok) {
          validationFailureCount += 1;
          if (!firstValidationReason) {
            firstValidationReason = checkedMerged.reason;
          }
          continue;
        }
        if (hasJobRecordMeaningfulChange(prev, checkedMerged.record)) {
          updatedCount += 1;
        } else {
          duplicateCount += 1;
        }
        dedupedBatch.set(validJob.dedupKey, checkedMerged.record);
      }
    }

    const totalProviderFailures = res.failedCount + validationFailureCount;
    const isErrorStatus = res.status === 'error' || res.status === 'rate_limited';
    const combinedMessage = firstValidationReason
      ? `${res.message} (${validationFailureCount} record(s) skipped: ${firstValidationReason})`
      : res.message;

    perProviderCounts.set(outcome.sourceId, {
      retrieved: res.jobs.length,
      newCount,
      updatedCount,
      duplicateCount,
      expiredOrStaleCount: 0,
      failedCount: totalProviderFailures,
      durationMs: Math.max(1, Date.now() - startedAtMs),
      status: res.status,
      httpStatus: res.httpStatus ?? null,
      message: combinedMessage,
      errorDetail: isErrorStatus
        ? combinedMessage
        : firstValidationReason
          ? `${validationFailureCount} record(s) skipped: ${firstValidationReason}`
          : null,
      cooldownUntilMs: res.cooldownUntilMs,
    });
  }

  // Detect expired deadlines & stale records on providers that ran cleanly
  const staleOrExpiredUpdates: ExternalJobRecord[] = [];
  for (const prev of existingJobs) {
    if (prev.status !== 'active') continue;

    if (
      typeof prev.applicationDeadlineMs === 'number' &&
      prev.applicationDeadlineMs > 0 &&
      prev.applicationDeadlineMs < nowMs
    ) {
      const checked = validateExternalJobForPersistence(
        { ...prev, status: 'expired' },
        nowMs,
      );
      if (checked.ok) {
        staleOrExpiredUpdates.push(checked.record);
        const counts = perProviderCounts.get(prev.source);
        if (counts) counts.expiredOrStaleCount += 1;
      }
      continue;
    }

    if (
      succeededProviders.has(prev.source) &&
      !batchSeenJobIds.has(prev.jobId) &&
      nowMs - (prev.lastSeenAtMs ?? prev.fetchedAtMs ?? 0) > STALE_AFTER_UNSEEN_MS
    ) {
      const checked = validateExternalJobForPersistence(
        { ...prev, status: 'stale' },
        nowMs,
      );
      if (checked.ok) {
        staleOrExpiredUpdates.push(checked.record);
        const counts = perProviderCounts.get(prev.source);
        if (counts) counts.expiredOrStaleCount += 1;
      }
    }
  }

  const jobsToWrite = [...dedupedBatch.values(), ...staleOrExpiredUpdates];
  if (jobsToWrite.length > 0) {
    await options.store.upsertExternalJobsBatch(options.authToken, jobsToWrite);
  }

  const updatedSources: JobSourceConfigRecord[] = [];
  const providerResults: ProviderSyncMetrics[] = [];

  for (const sourceId of EXTERNAL_SOURCE_PROVIDERS) {
    const baseCfg = configById.get(sourceId)!;
    const metrics = perProviderCounts.get(sourceId);
    if (!metrics) {
      updatedSources.push(baseCfg);
      continue;
    }

    const isSuccess = metrics.status === 'connected' || metrics.status === 'partial';
    const nextCfg: JobSourceConfigRecord = {
      ...baseCfg,
      connectionStatus: metrics.status,
      statusMessage: metrics.message,
      lastSyncAtMs: nowMs,
      lastSuccessAtMs: isSuccess ? nowMs : baseCfg.lastSuccessAtMs,
      lastRetrievedCount: metrics.retrieved,
      lastNewCount: metrics.newCount,
      lastUpdatedCount: metrics.updatedCount,
      lastDuplicateCount: metrics.duplicateCount,
      lastFailedCount: metrics.failedCount,
      lastHttpStatus: metrics.httpStatus,
      lastErrorMessage: isSuccess ? null : metrics.errorDetail ?? baseCfg.lastErrorMessage ?? null,
      consecutiveFailures: isSuccess
        ? 0
        : metrics.status === 'error'
          ? baseCfg.consecutiveFailures + 1
          : baseCfg.consecutiveFailures,
      cooldownUntilMs: metrics.cooldownUntilMs,
    };

    updatedSources.push(nextCfg);
    await options.store.upsertJobSource(options.authToken, nextCfg);

    providerResults.push({
      sourceId,
      status: metrics.status,
      httpStatus: metrics.httpStatus,
      retrievedCount: metrics.retrieved,
      newCount: metrics.newCount,
      updatedCount: metrics.updatedCount,
      duplicateCount: metrics.duplicateCount,
      expiredOrStaleCount: metrics.expiredOrStaleCount,
      failedCount: metrics.failedCount,
      durationMs: metrics.durationMs,
      message: metrics.message,
    });
  }

  const completedAtMs = Math.trunc(Date.now());
  const totalRetrieved = providerResults.reduce((s, r) => s + r.retrievedCount, 0);
  const totalNew = providerResults.reduce((s, r) => s + r.newCount, 0);
  const totalUpdated = providerResults.reduce((s, r) => s + r.updatedCount, 0);
  const totalDuplicatesSkipped = providerResults.reduce(
    (s, r) => s + r.duplicateCount,
    0,
  );
  const totalMarkedStaleOrExpired = providerResults.reduce(
    (s, r) => s + r.expiredOrStaleCount,
    0,
  );
  const totalFailed = providerResults.reduce((s, r) => s + r.failedCount, 0);

  const errorProviders = providerResults.filter(
    (r) => r.status === 'error' || r.status === 'rate_limited',
  );
  const partialOrValidationIssues = providerResults.filter(
    (r) => r.status === 'partial' || (r.failedCount > 0 && r.status !== 'error'),
  );
  const successProviders = providerResults.filter(
    (r) => r.status === 'connected' || r.status === 'partial',
  );

  const overallStatus: JobSyncLogRecord['overallStatus'] =
    successProviders.length === 0 && errorProviders.length > 0
      ? 'failed'
      : errorProviders.length > 0 || totalFailed > 0 || partialOrValidationIssues.length > 0
        ? 'partial'
        : 'success';

  const summaryParts = [
    ...errorProviders.map((e) => `${e.sourceId}: ${e.message}`),
    ...partialOrValidationIssues.map((e) => `${e.sourceId}: ${e.message}`),
  ];

  const syncLog: JobSyncLogRecord = {
    syncId: `sync_${startedAtMs}_${crypto.randomUUID().slice(0, 8)}`,
    triggeredBy: options.triggeredBy,
    triggerType: options.triggerType,
    startedAtMs,
    completedAtMs,
    durationMs: Math.max(1, completedAtMs - startedAtMs),
    overallStatus,
    totalRetrieved,
    totalNew,
    totalUpdated,
    totalDuplicatesSkipped,
    totalMarkedStaleOrExpired,
    totalFailed,
    providerResults,
    errorSummary: summaryParts.length > 0 ? summaryParts.join(' | ') : null,
  };

  await options.store.createSyncLog(options.authToken, syncLog);

  return {
    log: syncLog,
    sources: updatedSources,
  };
}

