import {
  applicationDefault,
  getApp,
  getApps,
  initializeApp,
  type App,
  type Credential,
  type GoogleOAuthAccessToken,
} from 'firebase-admin/app';

export type BackendCredentialMode =
  | 'service_account_impersonation'
  | 'application_default';

const SERVICE_ACCOUNT_EMAIL_REGEX =
  /^[a-zA-Z0-9._-]+@[a-zA-Z0-9-]+(?:\.iam)?\.gserviceaccount\.com$/;

const DEFAULT_IMPERSONATION_SCOPES = [
  'https://www.googleapis.com/auth/cloud-platform',
];

const TOKEN_REFRESH_BUFFER_MS = 90_000;

export function parseImpersonatedServiceAccount(
  rawValue: string | undefined = process.env.FIREBASE_ADMIN_IMPERSONATE_SA,
): string | null {
  const trimmed = rawValue?.trim() ?? '';
  if (!trimmed) {
    return null;
  }
  if (!SERVICE_ACCOUNT_EMAIL_REGEX.test(trimmed)) {
    throw new Error(
      'Invalid FIREBASE_ADMIN_IMPERSONATE_SA format. Expected a Google Cloud service account email ending in .iam.gserviceaccount.com.',
    );
  }
  return trimmed;
}

export interface ImpersonatedCredentialOptions {
  targetServiceAccount: string;
  baseCredential?: Credential;
  fetchImpl?: typeof fetch;
  scopes?: string[];
  nowMs?: () => number;
}

/**
 * Keyless OAuth2 credential that exchanges the runtime Application Default Credential
 * for short-lived access tokens of a target Firebase Admin SDK service account via
 * IAM Service Account Credentials API (`iamcredentials.googleapis.com`), without
 * ever storing or generating static private key JSON files.
 */
export function createImpersonatedCredential(
  options: ImpersonatedCredentialOptions,
): Credential {
  const targetServiceAccount = parseImpersonatedServiceAccount(
    options.targetServiceAccount,
  );
  if (!targetServiceAccount) {
    throw new Error('Target service account email is required for impersonation.');
  }

  const baseCredential = options.baseCredential ?? applicationDefault();
  const fetchFn = options.fetchImpl ?? fetch;
  const scopes = options.scopes ?? DEFAULT_IMPERSONATION_SCOPES;
  const nowFn = options.nowMs ?? (() => Date.now());

  let cachedToken: { token: string; expiresAtMs: number } | null = null;

  return {
    async getAccessToken(): Promise<GoogleOAuthAccessToken> {
      const now = nowFn();
      if (
        cachedToken &&
        cachedToken.expiresAtMs - now > TOKEN_REFRESH_BUFFER_MS
      ) {
        return {
          access_token: cachedToken.token,
          expires_in: Math.max(
            60,
            Math.floor((cachedToken.expiresAtMs - now) / 1000),
          ),
        };
      }

      const sourceToken = await baseCredential.getAccessToken();
      if (!sourceToken?.access_token) {
        throw new Error(
          'Source Application Default Credentials returned an empty access token.',
        );
      }

      const endpoint = `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(
        targetServiceAccount,
      )}:generateAccessToken`;

      const response = await fetchFn(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sourceToken.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          scope: scopes,
          lifetime: '3600s',
        }),
      });

      if (!response.ok) {
        let errorReason = `HTTP ${response.status}`;
        try {
          const payload = (await response.json()) as {
            error?: { status?: string; message?: string };
          };
          const status = payload.error?.status;
          if (status) {
            errorReason = `${response.status} ${status}`;
          }
        } catch {
          // Keep HTTP status only; never propagate raw body or headers.
        }
        throw new Error(
          `Keyless service account impersonation failed (${errorReason}) for ${targetServiceAccount}. Grant roles/iam.serviceAccountTokenCreator on ${targetServiceAccount} to the runtime service identity.`,
        );
      }

      const payload = (await response.json()) as {
        accessToken?: string;
        expireTime?: string;
      };
      if (!payload.accessToken) {
        throw new Error(
          'IAM Credentials API returned a response without an accessToken.',
        );
      }

      const parsedExpireMs = payload.expireTime
        ? Date.parse(payload.expireTime)
        : NaN;
      const expiresAtMs = Number.isFinite(parsedExpireMs)
        ? parsedExpireMs
        : now + 3600_000;

      cachedToken = {
        token: payload.accessToken,
        expiresAtMs,
      };

      return {
        access_token: payload.accessToken,
        expires_in: Math.max(60, Math.floor((expiresAtMs - now) / 1000)),
      };
    },
  };
}

export interface ResolvedFirebaseAdminCredential {
  credential: Credential;
  mode: BackendCredentialMode;
  targetServiceAccount: string | null;
}

export function resolveFirebaseAdminCredential(): ResolvedFirebaseAdminCredential {
  const targetServiceAccount = parseImpersonatedServiceAccount();
  if (targetServiceAccount) {
    return {
      credential: createImpersonatedCredential({ targetServiceAccount }),
      mode: 'service_account_impersonation',
      targetServiceAccount,
    };
  }

  return {
    credential: applicationDefault(),
    mode: 'application_default',
    targetServiceAccount: null,
  };
}

export function getOrInitFirebaseAdminApp(projectId: string): {
  app: App;
  mode: BackendCredentialMode;
  targetServiceAccount: string | null;
} {
  const resolved = resolveFirebaseAdminCredential();
  const app = getApps().length
    ? getApp()
    : initializeApp({
        credential: resolved.credential,
        projectId,
      });

  return {
    app,
    mode: resolved.mode,
    targetServiceAccount: resolved.targetServiceAccount,
  };
}
