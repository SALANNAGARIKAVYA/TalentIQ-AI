import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { buildOfficialPlatformSearchLinks } from '../../schemas/externalJobSchema';
import { campusDriveService } from '../../services/campusDriveService';
import { externalJobService, ExternalJobApiError } from '../../services/externalJobService';
import type {
  ExternalJobSourceProvider,
  JobSourceConfigRecord,
  JobSyncStatusApiResponse,
  PlacementCoordinatorRecord,
} from '../../types';

function formatTimestamp(ms: number | null): string {
  if (!ms) return 'Never';
  return new Date(ms).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function getEffectiveBadgeState(src: JobSourceConfigRecord): {
  label: string;
  badgeClass: string;
} {
  if (!src.enabled || src.connectionStatus === 'disabled') {
    return {
      label: 'Disabled',
      badgeClass: 'border-slate-200 bg-slate-50 text-slate-500',
    };
  }
  if (!src.configured || src.connectionStatus === 'configuration_required') {
    return {
      label: 'Setup Required',
      badgeClass: 'border-slate-200 bg-slate-100 text-slate-700',
    };
  }
  if (src.connectionStatus === 'error') {
    return {
      label: 'Error',
      badgeClass: 'border-red-200 bg-red-50 text-red-800',
    };
  }
  if (src.connectionStatus === 'rate_limited') {
    return {
      label: 'Cooldown Active',
      badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    };
  }
  if (src.connectionStatus === 'partial') {
    return {
      label: 'Partial',
      badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    };
  }
  if (src.lastSyncAtMs === null) {
    return {
      label: 'Ready (Not Synced)',
      badgeClass: 'border-sky-200 bg-sky-50 text-sky-800',
    };
  }
  return {
    label: 'Connected',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  };
}

export function AdminJobSourcesPage() {
  const [syncStatus, setSyncStatus] = useState<JobSyncStatusApiResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorMeta, setErrorMeta] = useState<{
    status?: number;
    code?: string;
    stage?: string;
    endpoint?: string;
  } | null>(null);
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [syncingSource, setSyncingSource] = useState<ExternalJobSourceProvider | null>(null);
  const [savingSource, setSavingSource] = useState<ExternalJobSourceProvider | null>(null);

  const [greenhouseDraft, setGreenhouseDraft] = useState('');
  const [leverDraft, setLeverDraft] = useState('');
  const [feedsDraft, setFeedsDraft] = useState('');

  const [coordinators, setCoordinators] = useState<PlacementCoordinatorRecord[]>([]);
  const [coordUid, setCoordUid] = useState('');
  const [coordEmail, setCoordEmail] = useState('');
  const [coordFullName, setCoordFullName] = useState('');
  const [coordInstitution, setCoordInstitution] = useState('');
  const [isSavingCoord, setIsSavingCoord] = useState(false);

  const applyActionError = useCallback(
    (err: unknown, endpoint: string, fallbackMessage: string) => {
      if (err instanceof ExternalJobApiError) {
        setErrorMeta({
          status: err.status,
          code: err.code,
          stage: err.stage,
          endpoint,
        });
        setErrorMsg(err.message);
        return;
      }
      setErrorMeta({ endpoint });
      setErrorMsg(err instanceof Error && err.message ? err.message : fallbackMessage);
    },
    [],
  );

  const loadStatus = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    setErrorMeta(null);
    try {
      const [data, coordsList] = await Promise.all([
        externalJobService.getJobSyncStatus(),
        campusDriveService.listPlacementCoordinators().catch(() => []),
      ]);
      setSyncStatus(data);
      setCoordinators(coordsList);

      const gh = data.sources.find((s) => s.sourceId === 'greenhouse');
      const lv = data.sources.find((s) => s.sourceId === 'lever');
      const cf = data.sources.find((s) => s.sourceId === 'company_feed');

      setGreenhouseDraft((gh?.greenhouseBoardTokens ?? []).join(', '));
      setLeverDraft((lv?.leverCompanySlugs ?? []).join(', '));
      setFeedsDraft((cf?.companyFeedUrls ?? []).join('\n'));
    } catch (err) {
      applyActionError(
        err,
        'GET /api/jobs/sync/status',
        'Unable to load job aggregation source status.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [applyActionError]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleGrantCoordinator = async () => {
    setErrorMsg(null);
    setErrorMeta(null);
    setActionMsg(null);
    setIsSavingCoord(true);
    try {
      const granted = await campusDriveService.grantPlacementCoordinator({
        uid: coordUid.trim(),
        email: coordEmail.trim(),
        fullName: coordFullName.trim(),
        institution: coordInstitution.trim(),
      });
      setCoordinators((prev) => [
        granted,
        ...prev.filter((c) => c.uid !== granted.uid),
      ]);
      setCoordUid('');
      setCoordEmail('');
      setCoordFullName('');
      setCoordInstitution('');
      setActionMsg(
        `Authorized ${granted.fullName} (${granted.email}) as Placement Coordinator.`,
      );
    } catch (err) {
      applyActionError(
        err,
        'POST /api/admin/placement-coordinators',
        'Unable to authorize placement coordinator.',
      );
    } finally {
      setIsSavingCoord(false);
    }
  };

  const handleRevokeCoordinator = async (uid: string, email: string) => {
    setErrorMsg(null);
    setErrorMeta(null);
    setActionMsg(null);
    try {
      await campusDriveService.revokePlacementCoordinator(uid);
      setCoordinators((prev) => prev.filter((c) => c.uid !== uid));
      setActionMsg(`Revoked placement coordinator access for ${email}.`);
    } catch (err) {
      applyActionError(
        err,
        'DELETE /api/admin/placement-coordinators',
        'Unable to revoke coordinator.',
      );
    }
  };

  const handleRunSync = async (sourceId?: ExternalJobSourceProvider) => {
    setErrorMsg(null);
    setErrorMeta(null);
    setWarningMsg(null);
    setActionMsg(null);
    if (sourceId) setSyncingSource(sourceId);
    else setIsSyncingAll(true);

    try {
      const res = await externalJobService.triggerAdminJobSync({
        sources: sourceId ? [sourceId] : undefined,
        force: true,
      });

      const summarySuffix = res.log.errorSummary ? ` Details: ${res.log.errorSummary}` : '';
      if (res.log.overallStatus === 'failed') {
        setErrorMeta({
          status: 200,
          stage: 'provider_sync',
          code: 'sync-failed',
          endpoint: 'POST /api/admin/jobs/sync',
        });
        setErrorMsg(
          `Sync failed (${res.log.totalRetrieved} retrieved, ${res.log.totalFailed} failed).${summarySuffix}`,
        );
      } else if (res.log.overallStatus === 'partial') {
        setWarningMsg(
          `Sync completed with partial errors: ${res.log.totalRetrieved} retrieved, ${res.log.totalNew} new, ${res.log.totalUpdated} updated, ${res.log.totalDuplicatesSkipped} duplicates skipped, ${res.log.totalFailed} failed.${summarySuffix}`,
        );
      } else {
        setActionMsg(
          `Sync completed (${res.log.overallStatus}): ${res.log.totalRetrieved} retrieved, ${res.log.totalNew} new, ${res.log.totalUpdated} updated, ${res.log.totalDuplicatesSkipped} duplicates skipped, ${res.log.totalMarkedStaleOrExpired} marked stale/expired.`,
        );
      }
      await loadStatus();
    } catch (err) {
      applyActionError(
        err,
        'POST /api/admin/jobs/sync',
        'Job aggregation sync failed.',
      );
    } finally {
      setIsSyncingAll(false);
      setSyncingSource(null);
    }
  };

  const handleToggleEnabled = async (source: JobSourceConfigRecord) => {
    setSavingSource(source.sourceId);
    setErrorMsg(null);
    setErrorMeta(null);
    setWarningMsg(null);
    setActionMsg(null);
    try {
      await externalJobService.updateAdminJobSource({
        sourceId: source.sourceId,
        enabled: !source.enabled,
      });
      setActionMsg(
        `${source.name} is now ${!source.enabled ? 'enabled' : 'disabled'}.`,
      );
      await loadStatus();
    } catch (err) {
      applyActionError(
        err,
        'POST /api/admin/jobs/sources',
        'Unable to update source toggle.',
      );
    } finally {
      setSavingSource(null);
    }
  };

  const handleSaveAllowlist = async (sourceId: ExternalJobSourceProvider) => {
    setSavingSource(sourceId);
    setErrorMsg(null);
    setErrorMeta(null);
    setWarningMsg(null);
    setActionMsg(null);

    try {
      if (sourceId === 'greenhouse') {
        const tokens = greenhouseDraft
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        await externalJobService.updateAdminJobSource({
          sourceId: 'greenhouse',
          greenhouseBoardTokens: tokens,
        });
      } else if (sourceId === 'lever') {
        const slugs = leverDraft
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        await externalJobService.updateAdminJobSource({
          sourceId: 'lever',
          leverCompanySlugs: slugs,
        });
      } else if (sourceId === 'company_feed') {
        const urls = feedsDraft
          .split(/[\n,]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        await externalJobService.updateAdminJobSource({
          sourceId: 'company_feed',
          companyFeedUrls: urls,
          enabled: urls.length > 0,
        });
      }
      setActionMsg(`Saved allowlist configuration for ${sourceId}.`);
      await loadStatus();
    } catch (err) {
      applyActionError(
        err,
        'POST /api/admin/jobs/sources',
        'Unable to save provider configuration.',
      );
    } finally {
      setSavingSource(null);
    }
  };

  const officialLinks = buildOfficialPlatformSearchLinks('Software Engineer', 'India');
  const erroredEnabledSources = (syncStatus?.sources ?? []).filter(
    (s) => s.enabled && (s.connectionStatus === 'error' || s.connectionStatus === 'rate_limited'),
  );
  const latestLog = syncStatus?.recentLogs[0] ?? null;

  return (
    <DashboardLayout
      pageTitle="Job Sources & Aggregation Control"
      breadcrumb="Admin · Real-World Job Intelligence"
    >
      <div className="space-y-6">
        {/* Top Action Bar */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wide text-indigo-700">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>Authorized Job Feed Governance</span>
                {syncStatus && (
                  <span
                    className={`rounded border px-2 py-0.5 text-[11px] font-medium normal-case ${
                      syncStatus.adminAuthMode === 'custom_claim'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-sky-200 bg-sky-50 text-sky-800'
                    }`}
                  >
                    {syncStatus.adminAuthMode === 'custom_claim'
                      ? 'Firebase Custom Claim (admin: true)'
                      : 'Verified Owner Allowlist'}
                  </span>
                )}
              </div>
              <h2 className="font-display text-xl font-bold text-slate-900">
                Daily Job Aggregation & Source Health
              </h2>
              <p className="text-sm text-slate-600 max-w-2xl">
                Monitor API providers, inspect HTTP connectivity, deduplication, and stale-listing logs, manage public ATS board allowlists, and run real-time synchronization.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => void loadStatus()}
                disabled={isLoading || isSyncingAll}
                className="whitespace-nowrap"
              >
                <RefreshCw
                  className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Refresh Status</span>
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={() => void handleRunSync()}
                disabled={isSyncingAll || isLoading || !syncStatus}
                className="whitespace-nowrap"
              >
                <RefreshCw
                  className={`h-4 w-4 ${isSyncingAll ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{isSyncingAll ? 'Syncing Providers...' : 'Run Sync Now'}</span>
              </Button>
            </div>
          </div>

          {actionMsg && (
            <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900">
              <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{actionMsg}</span>
            </div>
          )}

          {warningMsg && (
            <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{warningMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900"
            >
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
              <div className="space-y-1.5">
                <p className="font-semibold">
                  {errorMeta?.status === 403
                    ? `Access Denied (HTTP 403${errorMeta.stage ? ` · ${errorMeta.stage}` : ''})`
                    : errorMeta?.status === 401
                      ? `Authentication Session Expired (HTTP 401${errorMeta.stage ? ` · ${errorMeta.stage}` : ''})`
                      : errorMeta?.status
                        ? `Request Failed (HTTP ${errorMeta.status}${errorMeta.stage ? ` · ${errorMeta.stage}` : ''})`
                        : 'Provider Status Request Failed'}
                </p>
                <p>{errorMsg}</p>
                {(errorMeta?.stage || errorMeta?.code || errorMeta?.endpoint) && (
                  <p className="text-xs text-red-800">
                    {errorMeta.endpoint && (
                      <span>
                        Endpoint: <code>{errorMeta.endpoint}</code>
                      </span>
                    )}
                    {errorMeta.stage && (
                      <span>
                        {errorMeta.endpoint ? ' · ' : ''}Stage:{' '}
                        <code>{errorMeta.stage}</code>
                      </span>
                    )}
                    {errorMeta.code && (
                      <span>
                        {errorMeta.endpoint || errorMeta.stage ? ' · ' : ''}Code:{' '}
                        <code>{errorMeta.code}</code>
                      </span>
                    )}
                  </p>
                )}
              </div>
            </div>
          )}

          {!errorMsg &&
            !warningMsg &&
            (latestLog?.overallStatus === 'failed' || erroredEnabledSources.length > 0) && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-950"
              >
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-amber-800" aria-hidden="true" />
                <div>
                  <p className="font-medium">
                    Provider sync attention required ({erroredEnabledSources.length} enabled provider
                    {erroredEnabledSources.length === 1 ? '' : 's'} reported errors)
                  </p>
                  <p className="mt-0.5 text-xs text-amber-900">
                    {latestLog?.errorSummary ||
                      erroredEnabledSources
                        .map((s) => `${s.name}: ${s.lastErrorMessage || s.statusMessage}`)
                        .join(' | ')}
                  </p>
                </div>
              </div>
            )}
        </section>

        {/* KPI Strip */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Active External Jobs</p>
            <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
              {syncStatus ? syncStatus.activeExternalJobsCount : errorMsg ? 'Unavailable' : 0}
            </p>
            <p className="mt-1 text-xs text-slate-500">Live non-expired records</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Enabled Providers</p>
            <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
              {syncStatus
                ? `${syncStatus.sources.filter((s) => s.enabled && s.configured).length} / ${syncStatus.sources.length}`
                : errorMsg
                  ? 'Unavailable'
                  : '0 / 6'}
            </p>
            <p className="mt-1 text-xs text-slate-500">Authorized feeds & APIs</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Last Successful Sync</p>
            <p className="mt-2 text-sm font-semibold text-slate-900">
              {syncStatus
                ? formatTimestamp(syncStatus.lastSuccessfulSyncAtMs)
                : errorMsg
                  ? 'Unavailable'
                  : 'Never'}
            </p>
            <p className="mt-1 text-xs text-slate-500">Timezone: Asia/Kolkata (IST)</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Stale / Expired Cleanup</p>
            <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
              {syncStatus ? syncStatus.staleOrExpiredCount : errorMsg ? 'Unavailable' : 0}
            </p>
            <p className="mt-1 text-xs text-slate-500">Deactivated on latest run</p>
          </div>
        </section>

        {/* Daily Scheduler & Email Digest Readiness */}
        {syncStatus && (
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Clock className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                  <span>Daily Aggregation Cadence (Asia/Kolkata)</span>
                </div>
                <span
                  className={`rounded-md border px-2 py-0.5 text-xs font-medium ${
                    syncStatus.schedulerMode === 'cloud_cron_configured'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                  }`}
                >
                  {syncStatus.schedulerMode === 'cloud_cron_configured'
                    ? 'Cloud Cron Ready'
                    : 'Manual Trigger Active'}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-600">
                {syncStatus.schedulerNote}
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1">
                {syncStatus.cadenceWindowsIst.map((win) => (
                  <div
                    key={win}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700"
                  >
                    {win}
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <ShieldAlert className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                  <span>Student Alerts & Email Digest Delivery</span>
                </div>
                <span
                  className={`rounded-md border px-2 py-0.5 text-xs font-medium ${
                    syncStatus.emailDigestStatus.smtpConfigured
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 bg-slate-100 text-slate-700'
                  }`}
                >
                  {syncStatus.emailDigestStatus.smtpConfigured
                    ? 'SMTP Active'
                    : 'In-App Alerts Only'}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-600">
                {syncStatus.emailDigestStatus.note}
              </p>
              <p className="text-xs text-slate-500">
                API keys (`ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, `JOB_SYNC_CRON_SECRET`, `SMTP_*`) are isolated strictly in server environment variables and never persisted in Firestore or client code.
              </p>
            </div>
          </section>
        )}

        {/* Provider Status & Configuration Cards */}
        <section className="space-y-4">
          <h3 className="font-display text-lg font-semibold text-slate-900">
            Authorized Providers
          </h3>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {(syncStatus?.sources ?? []).map((src) => {
              const badge = getEffectiveBadgeState(src);
              return (
                <div
                  key={src.sourceId}
                  className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-display text-base font-semibold text-slate-900">
                          {src.name}
                        </h4>
                        <span
                          className={`rounded-md border px-2 py-0.5 text-xs font-medium ${badge.badgeClass}`}
                        >
                          {badge.label}
                        </span>
                        {typeof src.lastHttpStatus === 'number' && src.lastHttpStatus > 0 && (
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-mono tabular-nums ${
                              src.lastHttpStatus >= 200 && src.lastHttpStatus < 300
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : 'border-red-200 bg-red-50 text-red-800'
                            }`}
                          >
                            HTTP {src.lastHttpStatus}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-600">{src.statusMessage}</p>
                      {src.lastErrorMessage && (
                        <p className="mt-1.5 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-800">
                          {src.lastErrorMessage}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={savingSource === src.sourceId}
                        onClick={() => void handleToggleEnabled(src)}
                        className="whitespace-nowrap"
                      >
                        {src.enabled ? 'Disable' : 'Enable'}
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={
                          !src.enabled ||
                          syncingSource === src.sourceId ||
                          isSyncingAll
                        }
                        onClick={() => void handleRunSync(src.sourceId)}
                        className="whitespace-nowrap"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${
                            syncingSource === src.sourceId ? 'animate-spin' : ''
                          }`}
                          aria-hidden="true"
                        />
                        <span>Sync</span>
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-5 gap-2 rounded-lg border border-slate-100 bg-slate-50 p-3 text-center">
                    <div>
                      <p className="text-[11px] text-slate-500">Retrieved</p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900 tabular-nums">
                        {src.lastRetrievedCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">New</p>
                      <p className="mt-0.5 text-sm font-semibold text-emerald-700 tabular-nums">
                        {src.lastNewCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">Updated</p>
                      <p className="mt-0.5 text-sm font-semibold text-indigo-700 tabular-nums">
                        {src.lastUpdatedCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">Duplicates</p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-700 tabular-nums">
                        {src.lastDuplicateCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">Errors</p>
                      <p className="mt-0.5 text-sm font-semibold text-red-700 tabular-nums">
                        {src.lastFailedCount}
                      </p>
                    </div>
                  </div>

                  <div className="text-xs text-slate-500 space-y-1">
                    <p>
                      <span className="font-medium text-slate-700">Last Sync Attempt:</span>{' '}
                      {formatTimestamp(src.lastSyncAtMs)}
                      {src.lastSuccessAtMs ? (
                        <span className="ml-2 text-slate-400">
                          (Last success: {formatTimestamp(src.lastSuccessAtMs)})
                        </span>
                      ) : null}
                    </p>
                    <p>
                      <span className="font-medium text-slate-700">Rate Limit & Terms:</span>{' '}
                      {src.rateLimitNote}
                    </p>
                  </div>

                  {/* Non-secret ATS / Career Feed Allowlist Controls */}
                  {src.sourceId === 'greenhouse' && (
                    <div className="pt-2 border-t border-slate-100 space-y-2">
                      <label className="block text-xs font-medium text-slate-700">
                        Allowlisted Greenhouse Board Tokens (comma-separated)
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={greenhouseDraft}
                          onChange={(e) => setGreenhouseDraft(e.target.value)}
                          placeholder="groww, rubrik, stripe, databricks"
                          className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                        />
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={savingSource === 'greenhouse'}
                          onClick={() => void handleSaveAllowlist('greenhouse')}
                          className="whitespace-nowrap"
                        >
                          <Save className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Save</span>
                        </Button>
                      </div>
                    </div>
                  )}

                  {src.sourceId === 'lever' && (
                    <div className="pt-2 border-t border-slate-100 space-y-2">
                      <label className="block text-xs font-medium text-slate-700">
                        Allowlisted Lever Company Slugs (comma-separated)
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={leverDraft}
                          onChange={(e) => setLeverDraft(e.target.value)}
                          placeholder="meesho, paytm, zeta, cred"
                          className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                        />
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={savingSource === 'lever'}
                          onClick={() => void handleSaveAllowlist('lever')}
                          className="whitespace-nowrap"
                        >
                          <Save className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Save</span>
                        </Button>
                      </div>
                    </div>
                  )}

                  {src.sourceId === 'company_feed' && (
                    <div className="pt-2 border-t border-slate-100 space-y-2">
                      <label className="block text-xs font-medium text-slate-700">
                        Allowlisted Public HTTPS RSS / JSON Career Feeds (one per line)
                      </label>
                      <textarea
                        rows={2}
                        value={feedsDraft}
                        onChange={(e) => setFeedsDraft(e.target.value)}
                        placeholder="https://careers.example.com/jobs.json"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                      />
                      <div className="flex justify-end">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={savingSource === 'company_feed'}
                          onClick={() => void handleSaveAllowlist('company_feed')}
                          className="whitespace-nowrap"
                        >
                          <Save className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Save Feed Allowlist</span>
                        </Button>
                      </div>
                    </div>
                  )}

                  {src.sourceId === 'agensi' && (
                    <div className="pt-2 border-t border-slate-100 text-xs text-slate-600 space-y-1">
                      <p>
                        <span className="font-medium text-slate-800">Supported Schemas:</span>{' '}
                        Indeed, Google Jobs, Y Combinator (isolated adapter, zero unauthorized scraping).
                      </p>
                      <p>
                        <span className="font-medium text-slate-800">Server Activation:</span>{' '}
                        Configure <code className="rounded bg-slate-100 px-1 py-0.5">AGENSI_API_KEY</code> and HTTPS{' '}
                        <code className="rounded bg-slate-100 px-1 py-0.5">AGENSI_ENDPOINT_URL</code> in server secrets.
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Official External Search Links Policy Compliance */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Globe className="h-4 w-4 text-indigo-700" aria-hidden="true" />
            <span>Official Search Redirect Links (Zero Scraping Policy)</span>
          </div>
          <p className="text-xs text-slate-600">
            Platforms without open public job APIs are integrated strictly as safe official search redirects without scraping or third-party credential storage.
          </p>
          <div className="flex flex-wrap gap-2.5">
            {officialLinks.map((link) => (
              <a
                key={link.platform}
                href={link.searchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <span>{link.platform}</span>
                <ExternalLink className="h-3 w-3 text-slate-400" aria-hidden="true" />
              </a>
            ))}
          </div>
        </section>

        {/* Sync Audit Logs Table */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Recent Aggregation Sync Logs
          </h3>
          {!syncStatus || syncStatus.recentLogs.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">
              No sync logs recorded yet. Click &ldquo;Run Sync Now&rdquo; above to run your first real-world job aggregation cycle.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 pr-4 font-medium">Started</th>
                    <th className="py-2.5 pr-4 font-medium">Trigger</th>
                    <th className="py-2.5 pr-4 font-medium">Status</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Retrieved</th>
                    <th className="py-2.5 pr-4 font-medium text-right">New</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Duplicates</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Failed</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Duration</th>
                    <th className="py-2.5 font-medium">Diagnostics</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {syncStatus.recentLogs.map((log) => (
                    <tr key={log.syncId} className="text-slate-700 align-top">
                      <td className="py-2.5 pr-4 whitespace-nowrap">
                        {formatTimestamp(log.startedAtMs)}
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap">
                        {log.triggerType === 'scheduled_cron' ? 'Scheduled Cron' : 'Manual Admin'}
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap">
                        <span
                          className={`rounded border px-1.5 py-0.5 font-medium ${
                            log.overallStatus === 'success'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : log.overallStatus === 'partial'
                                ? 'border-amber-200 bg-amber-50 text-amber-800'
                                : 'border-red-200 bg-red-50 text-red-800'
                          }`}
                        >
                          {log.overallStatus}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 text-right tabular-nums">{log.totalRetrieved}</td>
                      <td className="py-2.5 pr-4 text-right tabular-nums text-emerald-700 font-medium">
                        {log.totalNew}
                      </td>
                      <td className="py-2.5 pr-4 text-right tabular-nums">
                        {log.totalDuplicatesSkipped}
                      </td>
                      <td className="py-2.5 pr-4 text-right tabular-nums text-red-700">
                        {log.totalFailed}
                      </td>
                      <td className="py-2.5 pr-4 text-right tabular-nums whitespace-nowrap">
                        {(log.durationMs / 1000).toFixed(1)}s
                      </td>
                      <td className="py-2.5 max-w-xs text-slate-500 break-words">
                        {log.errorSummary ? (
                          <span className="text-red-700">{log.errorSummary}</span>
                        ) : (
                          <span>All enabled providers healthy</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Admin Placement Coordinator Allowlist */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="space-y-1">
            <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <span>Authorized Campus Placement Coordinators ({coordinators.length})</span>
            </h3>
            <p className="text-xs text-slate-600">
              Grant explicit Campus Placement Drive publishing rights to verified university placement officers. Ordinary student accounts remain strictly blocked (403).
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              type="text"
              placeholder="Firebase User UID *"
              value={coordUid}
              onChange={(e) => setCoordUid(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
            <input
              type="email"
              placeholder="Coordinator Email *"
              value={coordEmail}
              onChange={(e) => setCoordEmail(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
            <input
              type="text"
              placeholder="Coordinator Full Name *"
              value={coordFullName}
              onChange={(e) => setCoordFullName(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Institution Name *"
                value={coordInstitution}
                onChange={(e) => setCoordInstitution(e.target.value)}
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={isSavingCoord}
                onClick={() => void handleGrantCoordinator()}
              >
                {isSavingCoord ? 'Saving...' : 'Authorize'}
              </Button>
            </div>
          </div>

          {coordinators.length > 0 && (
            <div className="divide-y divide-slate-100 border-t border-slate-200 pt-2">
              {coordinators.map((coord) => (
                <div
                  key={coord.uid}
                  className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      {coord.fullName} &middot; {coord.institution}
                    </p>
                    <p className="text-slate-500">
                      {coord.email} &middot; UID: {coord.uid}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleRevokeCoordinator(coord.uid, coord.email)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
                    <span>Revoke</span>
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
}

