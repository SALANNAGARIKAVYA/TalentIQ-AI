import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createImpersonatedCredential,
  parseImpersonatedServiceAccount,
  resolveFirebaseAdminCredential,
} from '../../server/firebase/adminCredential';

describe('Firebase Admin Keyless Credential Resolver', () => {
  const originalEnv = process.env.FIREBASE_ADMIN_IMPERSONATE_SA;

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.FIREBASE_ADMIN_IMPERSONATE_SA;
    } else {
      process.env.FIREBASE_ADMIN_IMPERSONATE_SA = originalEnv;
    }
  });

  it('validates and normalizes FIREBASE_ADMIN_IMPERSONATE_SA', () => {
    expect(parseImpersonatedServiceAccount(undefined)).toBeNull();
    expect(parseImpersonatedServiceAccount('   ')).toBeNull();
    expect(
      parseImpersonatedServiceAccount(
        ' firebase-adminsdk-fbsvc@talentiq-ai-9837e.iam.gserviceaccount.com ',
      ),
    ).toBe('firebase-adminsdk-fbsvc@talentiq-ai-9837e.iam.gserviceaccount.com');

    expect(() =>
      parseImpersonatedServiceAccount('attacker@evil.example.com'),
    ).toThrow(/Invalid FIREBASE_ADMIN_IMPERSONATE_SA/);
    expect(() =>
      parseImpersonatedServiceAccount('sa@talentiq.iam.gserviceaccount.com/../../etc'),
    ).toThrow(/Invalid FIREBASE_ADMIN_IMPERSONATE_SA/);
  });

  it('exchanges ADC token for short-lived impersonated token and caches until near expiry', async () => {
    let now = 1_700_000_000_000;
    const baseGetToken = vi.fn().mockResolvedValue({
      access_token: 'source-adc-token',
      expires_in: 1800,
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          accessToken: 'impersonated-token-1',
          expireTime: new Date(now + 3600_000).toISOString(),
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          accessToken: 'impersonated-token-2',
          expireTime: new Date(now + 7200_000).toISOString(),
        }),
      });

    const credential = createImpersonatedCredential({
      targetServiceAccount:
        'firebase-adminsdk-fbsvc@talentiq-ai-9837e.iam.gserviceaccount.com',
      baseCredential: { getAccessToken: baseGetToken },
      fetchImpl: fetchMock as unknown as typeof fetch,
      nowMs: () => now,
    });

    const first = await credential.getAccessToken();
    expect(first.access_token).toBe('impersonated-token-1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/firebase-adminsdk-fbsvc%40talentiq-ai-9837e.iam.gserviceaccount.com:generateAccessToken',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer source-adc-token',
        }),
      }),
    );

    // Within validity window: returns cached token without calling IAM again
    now += 10 * 60_000;
    const cached = await credential.getAccessToken();
    expect(cached.access_token).toBe('impersonated-token-1');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Within 90s refresh buffer: refreshes cleanly
    now += 49 * 60_000;
    const refreshed = await credential.getAccessToken();
    expect(refreshed.access_token).toBe('impersonated-token-2');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('throws a sanitized error without leaking tokens when IAM denies impersonation', async () => {
    const credential = createImpersonatedCredential({
      targetServiceAccount:
        'firebase-adminsdk-fbsvc@talentiq-ai-9837e.iam.gserviceaccount.com',
      baseCredential: {
        getAccessToken: async () => ({
          access_token: 'super-secret-source-token',
          expires_in: 1800,
        }),
      },
      fetchImpl: (async () => ({
        ok: false,
        status: 403,
        json: async () => ({
          error: {
            status: 'PERMISSION_DENIED',
            message: 'Permission iam.serviceAccounts.getAccessToken denied',
          },
        }),
      })) as unknown as typeof fetch,
    });

    await expect(credential.getAccessToken()).rejects.toThrow(
      /roles\/iam\.serviceAccountTokenCreator/,
    );
    await expect(credential.getAccessToken()).rejects.not.toThrow(
      /super-secret-source-token/,
    );
  });

  it('selects application_default when FIREBASE_ADMIN_IMPERSONATE_SA is unset and impersonation when set', () => {
    delete process.env.FIREBASE_ADMIN_IMPERSONATE_SA;
    const defaultResolved = resolveFirebaseAdminCredential();
    expect(defaultResolved.mode).toBe('application_default');
    expect(defaultResolved.targetServiceAccount).toBeNull();

    process.env.FIREBASE_ADMIN_IMPERSONATE_SA =
      'firebase-adminsdk-fbsvc@talentiq-ai-9837e.iam.gserviceaccount.com';
    const impersonatedResolved = resolveFirebaseAdminCredential();
    expect(impersonatedResolved.mode).toBe('service_account_impersonation');
    expect(impersonatedResolved.targetServiceAccount).toBe(
      'firebase-adminsdk-fbsvc@talentiq-ai-9837e.iam.gserviceaccount.com',
    );
  });
});
