import { FirebaseApp, FirebaseError, getApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  browserLocalPersistence,
  getAuth,
  setPersistence,
} from 'firebase/auth';
import {
  Firestore,
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import appletFirebaseConfig from '../firebase-applet-config.json';
import {
  classifyFirebaseError,
  getFirebaseErrorLabel,
  type FirestoreErrorCategory,
} from './utils/firebaseErrorClassifier';

interface FirebaseConfigValues {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

const resolvedConfig: FirebaseConfigValues = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || appletFirebaseConfig.apiKey || '',
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ||
    appletFirebaseConfig.authDomain ||
    'talentiq-ai-9837e.firebaseapp.com',
  projectId:
    import.meta.env.VITE_FIREBASE_PROJECT_ID ||
    appletFirebaseConfig.projectId ||
    'talentiq-ai-9837e',
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ||
    appletFirebaseConfig.storageBucket ||
    'talentiq-ai-9837e.firebasestorage.app',
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
    appletFirebaseConfig.messagingSenderId ||
    '488099481412',
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID ||
    appletFirebaseConfig.appId ||
    '1:488099481412:web:87adeef13b71ee0c367911',
};

export const firebaseDatabaseId: string =
  import.meta.env.VITE_FIREBASE_DATABASE_ID ||
  appletFirebaseConfig.firestoreDatabaseId ||
  '(default)';

function isPlaceholderValue(value: string): boolean {
  const normalized = value.trim();
  return (
    !normalized ||
    normalized.includes('PASTE') ||
    normalized.startsWith('MY_') ||
    normalized === 'undefined'
  );
}

export function validateFirebaseConfig(config: FirebaseConfigValues): string | null {
  const missingFields: string[] = [];

  if (isPlaceholderValue(config.apiKey)) missingFields.push('apiKey');
  if (isPlaceholderValue(config.authDomain)) missingFields.push('authDomain');
  if (isPlaceholderValue(config.projectId)) missingFields.push('projectId');
  if (isPlaceholderValue(config.appId)) missingFields.push('appId');

  if (missingFields.length > 0) {
    return `Firebase configuration is incomplete (${missingFields.join(', ')}). Verify firebase-applet-config.json or VITE_FIREBASE_* environment variables.`;
  }

  return null;
}

export const firebaseConfigError: string | null = validateFirebaseConfig(resolvedConfig);
export const isFirebaseConfigured: boolean = firebaseConfigError === null;

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;

if (isFirebaseConfigured) {
  appInstance = getApps().length > 0 ? getApp() : initializeApp(resolvedConfig);
  authInstance = getAuth(appInstance);
  dbInstance =
    firebaseDatabaseId && firebaseDatabaseId !== '(default)'
      ? getFirestore(appInstance, firebaseDatabaseId)
      : getFirestore(appInstance);

  setPersistence(authInstance, browserLocalPersistence).catch((err) => {
    console.warn('Unable to set browserLocalPersistence:', err);
  });
}

export const firebaseApp = appInstance;
export const auth = authInstance;
export const db = dbInstance;

export async function testFirestoreConnection(): Promise<void> {
  if (!dbInstance) {
    return;
  }

  try {
    await getDocFromServer(doc(dbInstance, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: the Firestore client is offline.');
    }
  }
}

export { classifyFirebaseError, getFirebaseErrorLabel, type FirestoreErrorCategory };

const EMAIL_PATTERN = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

export function mapFirebaseError(error: unknown): string {
  if (firebaseConfigError) {
    return firebaseConfigError;
  }

  if (error instanceof FirebaseError) {
    const hostname =
      typeof window !== 'undefined' ? window.location.hostname : 'this domain';

    switch (error.code) {
      case 'auth/email-already-in-use':
        return 'An account with this email address already exists. Sign in or reset your password instead.';
      case 'auth/invalid-email':
        return 'Enter a valid email address.';
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Incorrect email address or password. Please verify your credentials and try again.';
      case 'auth/weak-password':
        return 'Password is too weak. Use at least 8 characters with a mix of letters and numbers.';
      case 'auth/too-many-requests':
        return 'Too many attempts detected. Please wait a few minutes before trying again.';
      case 'auth/user-disabled':
        return 'This account has been disabled. Contact support for assistance.';
      case 'auth/operation-not-allowed':
        return 'Email/Password sign-in is not enabled in Firebase Authentication for this project.';
      case 'auth/unauthorized-domain':
        return `This domain (${hostname}) is not authorized for Firebase Authentication. Add "${hostname}" under Firebase Console > Authentication > Settings > Authorized domains.`;
      case 'auth/network-request-failed':
        return 'Network error while connecting to Firebase. Check your internet connection and retry.';
      default:
        break;
    }
  }

  const category = classifyFirebaseError(error);
  switch (category) {
    case 'database-config':
      return `Database configuration mismatch. Verify Firebase project ${resolvedConfig.projectId} and Firestore database (${firebaseDatabaseId}) settings.`;
    case 'email-not-verified':
      return 'Your Firebase session token does not reflect email verification yet. Refresh your verification status or sign out and sign back in.';
    case 'unauthenticated':
      return 'Authentication session is missing or expired. Sign in again and retry.';
    case 'permission-denied':
      return 'Permission denied by Firestore security rules. Ensure your account is authenticated, email-verified, and updated firestore.rules are published to talentiq-ai-9837e.';
    case 'missing-index':
      return 'A required Cloud Firestore composite index is missing or building. Deploy firestore.indexes.json to talentiq-ai-9837e.';
    case 'network':
      return 'Network or Cloud Firestore connectivity error. Check your internet connection and retry.';
    default:
      break;
  }

  if (error instanceof Error && error.message) {
    return error.message.replace(EMAIL_PATTERN, '[EMAIL_REDACTED]');
  }

  return 'An unexpected error occurred. Please try again.';
}
