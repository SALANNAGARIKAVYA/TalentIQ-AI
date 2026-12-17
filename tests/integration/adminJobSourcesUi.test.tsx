import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SYNTHETIC_STUDENT_PROFILE,
  createMockFirebaseUser,
} from '../fixtures/syntheticAuthFixtures';

const adminMocks = vi.hoisted(() => ({
  getJobSyncStatus: vi.fn(),
  triggerAdminJobSync: vi.fn(),
  updateAdminJobSource: vi.fn(),
  listPlacementCoordinators: vi.fn(),
}));

vi.mock('../../src/hooks/useAuth', () => ({
  useAuth: () => ({
    firebaseUser: createMockFirebaseUser({
      email: 'kavyasalannagari@gmail.com',
      emailVerified: true,
    }),
    userProfile: {
      ...SYNTHETIC_STUDENT_PROFILE,
      email: 'kavyasalannagari@gmail.com',
      fullName: 'Kavya Admin',
    },
    emailVerified: true,
    isLoading: false,
    isProfileLoading: false,
    configError: null,
    profileError: null,
    refreshAuthAndProfile: vi.fn(),
    refreshProfile: vi.fn(),
    setUserProfile: vi.fn(),
    logout: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock('../../src/services/externalJobService', async () => {
  const actual = await vi.importActual<typeof import('../../src/services/externalJobService')>(
    '../../src/services/externalJobService',
  );
  return {
    ...actual,
    externalJobService: {
      ...actual.externalJobService,
      getJobSyncStatus: adminMocks.getJobSyncStatus,
      triggerAdminJobSync: adminMocks.triggerAdminJobSync,
      updateAdminJobSource: adminMocks.updateAdminJobSource,
    },
  };
});

vi.mock('../../src/services/campusDriveService', () => ({
  campusDriveService: {
    listPlacementCoordinators: adminMocks.listPlacementCoordinators,
    grantPlacementCoordinator: vi.fn(),
    revokePlacementCoordinator: vi.fn(),
  },
}));

import { AdminJobSourcesPage } from '../../src/pages/admin/AdminJobSourcesPage';
import { ExternalJobApiError } from '../../src/services/externalJobService';
import type { JobSyncStatusApiResponse } from '../../src/types';

function makeStatusResponse(): JobSyncStatusApiResponse {
  const nowMs = Date.now();
  return {
    isAdmin: true,
    adminAuthMode: 'owner_allowlist',
    schedulerMode: 'manual_trigger_only',
    schedulerNote: 'Manual sync via Admin Console is active.',
    timezone: 'Asia/Kolkata',
    cadenceWindowsIst: ['06:00 IST', '12:00 IST', '18:00 IST', '23:00 IST'],
    emailDigestStatus: {
      smtpConfigured: false,
      note: 'In-app job notifications are active.',
    },
    lastSuccessfulSyncAtMs: nowMs - 60_000,
    activeExternalJobsCount: 48,
    staleOrExpiredCount: 2,
    sources: [
      {
        sourceId: 'remotive',
        name: 'Remotive Remote Jobs API',
        sourceType: 'aggregator_api',
        enabled: true,
        configured: true,
        connectionStatus: 'connected',
        statusMessage: 'Retrieved 20 remote listings from Remotive (HTTP 200).',
        attributionRequired: true,
        attributionText: 'Source: Remotive',
        rateLimitNote: 'Public API',
        lastSyncAtMs: nowMs - 60_000,
        lastSuccessAtMs: nowMs - 60_000,
        lastRetrievedCount: 20,
        lastNewCount: 15,
        lastUpdatedCount: 5,
        lastDuplicateCount: 0,
        lastFailedCount: 0,
        consecutiveFailures: 0,
        cooldownUntilMs: null,
        lastHttpStatus: 200,
        lastErrorMessage: null,
      },
    ],
    recentLogs: [
      {
        syncId: 'sync_ui_01',
        triggeredBy: 'kavyasalannagari@gmail.com',
        triggerType: 'manual_admin',
        startedAtMs: nowMs - 65_000,
        completedAtMs: nowMs - 60_000,
        durationMs: 5000,
        overallStatus: 'success',
        totalRetrieved: 20,
        totalNew: 15,
        totalUpdated: 5,
        totalDuplicatesSkipped: 0,
        totalMarkedStaleOrExpired: 2,
        totalFailed: 0,
        providerResults: [],
        errorSummary: null,
      },
    ],
  };
}

describe('AdminJobSourcesPage diagnostics & manual sync UI (Integration)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminMocks.listPlacementCoordinators.mockResolvedValue([]);
  });

  it('displays sanitized backend stage, error code, endpoint, and message when GET /api/jobs/sync/status returns HTTP 403', async () => {
    adminMocks.getJobSyncStatus.mockRejectedValueOnce(
      new ExternalJobApiError(
        'Permission denied by Firestore security rules on jobSyncLogs in talentiq-ai-9837e.',
        403,
        'permission-denied',
        'firestore_rules',
      ),
    );

    render(
      <MemoryRouter>
        <AdminJobSourcesPage />
      </MemoryRouter>,
    );

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Access Denied (HTTP 403 · firestore_rules)');
    expect(alert.textContent).toContain(
      'Permission denied by Firestore security rules on jobSyncLogs in talentiq-ai-9837e.',
    );
    expect(alert.textContent).toContain('Endpoint: GET /api/jobs/sync/status');
    expect(alert.textContent).toContain('Stage: firestore_rules');
    expect(alert.textContent).toContain('Code: permission-denied');
  });

  it('loads sync status and triggers POST /api/admin/jobs/sync via Run Sync Now, surfacing sanitized 403 details if sync fails', async () => {
    adminMocks.getJobSyncStatus.mockResolvedValue(makeStatusResponse());
    adminMocks.triggerAdminJobSync
      .mockResolvedValueOnce({
        log: makeStatusResponse().recentLogs[0],
        sources: makeStatusResponse().sources,
      })
      .mockRejectedValueOnce(
        new ExternalJobApiError(
          'Permission denied by Firestore security rules on externalJobs.',
          403,
          'permission-denied',
          'firestore_rules',
        ),
      );

    render(
      <MemoryRouter>
        <AdminJobSourcesPage />
      </MemoryRouter>,
    );

    await screen.findByText('Verified Owner Allowlist');
    expect(screen.getByText('48')).toBeTruthy();

    const runSyncBtn = screen.getByRole('button', { name: /run sync now/i });
    fireEvent.click(runSyncBtn);

    await waitFor(() => {
      expect(adminMocks.triggerAdminJobSync).toHaveBeenCalledTimes(1);
    });
    expect(
      await screen.findByText(/Sync completed \(success\): 20 retrieved, 15 new/i),
    ).toBeTruthy();

    // Verify action error preserves endpoint/stage/code for POST /api/admin/jobs/sync
    fireEvent.click(screen.getByRole('button', { name: /run sync now/i }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Access Denied (HTTP 403 · firestore_rules)');
    expect(alert.textContent).toContain('Endpoint: POST /api/admin/jobs/sync');
    expect(alert.textContent).toContain('Code: permission-denied');
  });
});
