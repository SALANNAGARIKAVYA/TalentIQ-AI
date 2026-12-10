import { auth } from '../firebase';
import {
  classifyFirebaseError,
  extractErrorCode,
  type FirestoreErrorCategory,
} from './firebaseErrorClassifier';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  code: string | null;
  category: FirestoreErrorCategory;
  operationType: OperationType;
  path: string | null;
  isAuthenticated: boolean;
  emailVerified: boolean;
}

const EMAIL_PATTERN = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const BEARER_PATTERN = /Bearer\s+[A-Za-z0-9._-]+/gi;

export function sanitizeDiagnosticMessage(rawMessage: string): string {
  return rawMessage
    .replace(EMAIL_PATTERN, '[EMAIL_REDACTED]')
    .replace(BEARER_PATTERN, 'Bearer [TOKEN_REDACTED]');
}

function redactFirestorePath(path: string | null): string | null {
  if (!path) return null;
  return path.replace(/^users\/[^/]+/, 'users/[UID]');
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const currentUser = auth?.currentUser ?? null;
  const rawMessage = error instanceof Error ? error.message : String(error);
  const code = extractErrorCode(error) || null;
  const category = classifyFirebaseError(error);

  const errInfo: FirestoreErrorInfo = {
    error: sanitizeDiagnosticMessage(rawMessage),
    code,
    category,
    operationType,
    path: redactFirestorePath(path),
    isAuthenticated: Boolean(currentUser),
    emailVerified: Boolean(currentUser?.emailVerified),
  };

  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw error instanceof Error
    ? error
    : new Error(JSON.stringify(errInfo));
}
