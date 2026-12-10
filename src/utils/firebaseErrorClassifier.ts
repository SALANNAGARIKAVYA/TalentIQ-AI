export type FirestoreErrorCategory =
  | 'permission-denied'
  | 'unauthenticated'
  | 'email-not-verified'
  | 'missing-index'
  | 'network'
  | 'database-config'
  | 'unknown';

export class ClassifiedApiError extends Error {
  readonly code: string;
  readonly stage?: string;
  readonly status?: number;

  constructor(
    message: string,
    options: { code?: string; stage?: string; status?: number } = {},
  ) {
    super(message);
    this.name = 'ClassifiedApiError';
    this.code = options.code ?? 'unknown';
    this.stage = options.stage;
    this.status = options.status;
  }
}

export function extractErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string') {
      return code.trim().toLowerCase();
    }
  }
  return '';
}

export function extractErrorStage(error: unknown): string {
  if (error && typeof error === 'object' && 'stage' in error) {
    const stage = (error as { stage?: unknown }).stage;
    if (typeof stage === 'string') {
      return stage.trim().toLowerCase();
    }
  }
  return '';
}

export function classifyFirebaseError(error: unknown): FirestoreErrorCategory {
  const code = extractErrorCode(error);
  const stage = extractErrorStage(error);
  const msg = (
    error instanceof Error ? error.message : String(error ?? '')
  ).toLowerCase();

  if (
    code === 'email-not-verified' ||
    code === 'auth/email-not-verified' ||
    stage === 'email_verification' ||
    msg.includes('does not reflect email verification') ||
    msg.includes('verify your email')
  ) {
    return 'email-not-verified';
  }

  if (
    code === 'config-mismatch' ||
    stage === 'database_config' ||
    msg.includes('database configuration mismatch') ||
    msg.includes('database `(default)`') ||
    msg.includes('database "(default)"') ||
    msg.includes('could not be accessed on project') ||
    msg.includes('database was not found on project') ||
    ((code === 'not-found' || code === 'firestore/not-found') &&
      (msg.includes('database') || msg.includes('firestore') || msg.includes('(default)')))
  ) {
    return 'database-config';
  }

  if (
    code === 'permission-denied' ||
    code === 'firestore/permission-denied' ||
    stage === 'firestore_rules' ||
    stage === 'student_role' ||
    msg.includes('missing or insufficient permissions') ||
    msg.includes('permission denied')
  ) {
    return 'permission-denied';
  }

  if (
    code === 'unauthenticated' ||
    code === 'firestore/unauthenticated' ||
    code === 'auth/id-token-expired' ||
    code === 'auth/user-token-expired' ||
    code === 'auth/invalid-user-token' ||
    code === 'auth/user-disabled' ||
    stage === 'firebase_auth' ||
    msg.includes('session token could not be verified') ||
    msg.includes('authentication required')
  ) {
    return 'unauthenticated';
  }

  if (
    code === 'failed-precondition' ||
    code === 'firestore/failed-precondition' ||
    stage === 'firestore_index' ||
    msg.includes('requires an index') ||
    msg.includes('composite index')
  ) {
    return 'missing-index';
  }

  if (
    code === 'unavailable' ||
    code === 'firestore/unavailable' ||
    code === 'auth/network-request-failed' ||
    code === 'network-error' ||
    stage === 'network' ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed') ||
    msg.includes('client is offline') ||
    msg.includes('network error')
  ) {
    return 'network';
  }

  return 'unknown';
}

export function getFirebaseErrorLabel(category: FirestoreErrorCategory): string {
  switch (category) {
    case 'permission-denied':
      return 'Firestore Security Rules';
    case 'unauthenticated':
      return 'Authentication Session';
    case 'email-not-verified':
      return 'Email Verification';
    case 'missing-index':
      return 'Firestore Index';
    case 'network':
      return 'Network / Connectivity';
    case 'database-config':
      return 'Database Configuration';
    default:
      return 'Query Error';
  }
}
