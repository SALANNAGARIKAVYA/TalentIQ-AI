import { reload } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';
import { auth, db, firebaseConfigError } from '../firebase';
import {
  EmploymentType,
  ExternalJobRecord,
  ExternalJobSourceProvider,
  JobPostingRecord,
  SavedExternalJobRecord,
  SavedJobRecord,
  WorkplaceType,
} from '../types';
import { EMPLOYMENT_TYPES, WORKPLACE_TYPES } from '../schemas/jobSchema';
import { EXTERNAL_SOURCE_PROVIDERS } from '../schemas/externalJobSchema';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';

const USERS_COLLECTION = 'users';
const SAVED_JOBS_SUBCOLLECTION = 'savedJobs';
const SAVED_EXTERNAL_JOBS_SUBCOLLECTION = 'savedExternalJobs';
const MAX_SAVED_JOBS_QUERY = 200;

function ensureDb() {
  if (!db) {
    throw new Error(
      firebaseConfigError ??
        'Cloud Firestore is not initialized. Check Firebase configuration.',
    );
  }
  return db;
}

const TOKEN_REFRESH_BUFFER_MS = 5 * 60_000;

function isTokenFresh(expirationTime: string | undefined): boolean {
  if (!expirationTime) return true;
  const expMs = Date.parse(expirationTime);
  if (!Number.isFinite(expMs)) return true;
  return expMs - Date.now() > TOKEN_REFRESH_BUFFER_MS;
}

async function ensureVerifiedTokenClaim(): Promise<void> {
  const currentUser = auth?.currentUser ?? null;
  if (!currentUser) {
    return;
  }

  if (!currentUser.emailVerified && typeof reload === 'function') {
    try {
      await reload(currentUser);
    } catch {
      // Non-blocking fallback.
    }
  }

  if (!currentUser.emailVerified) {
    return;
  }

  try {
    if (typeof currentUser.getIdTokenResult === 'function') {
      const tokenResult = await currentUser.getIdTokenResult();
      if (
        tokenResult.claims.email_verified === true &&
        isTokenFresh(tokenResult.expirationTime)
      ) {
        return;
      }
    }
    if (typeof currentUser.getIdToken === 'function') {
      await currentUser.getIdToken(true);
    }
  } catch {
    // Non-blocking fallback.
  }
}

function assertVerifiedStudentActor(uid: string): string {
  const cleanUid = uid.trim();
  if (!cleanUid) {
    throw new Error('Student user ID is required.');
  }

  const currentUser = auth?.currentUser ?? null;
  if (currentUser) {
    if (currentUser.uid !== cleanUid) {
      throw new Error('Authenticated user mismatch for saved job operation.');
    }
    if (!currentUser.emailVerified) {
      throw new Error('Verify your email address before saving job postings.');
    }
  }

  return cleanUid;
}

function coerceEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  if (typeof value === 'string' && (allowed as readonly string[]).includes(value)) {
    return value as T;
  }
  return fallback;
}

function coerceTimestamp(value: unknown): Timestamp | null {
  return value instanceof Timestamp ? value : null;
}

function mapSavedJobDoc(
  docId: string,
  uid: string,
  data: Record<string, unknown>,
): SavedJobRecord {
  return {
    jobId: typeof data.jobId === 'string' && data.jobId ? data.jobId : docId,
    uid: typeof data.uid === 'string' && data.uid ? data.uid : uid,
    jobTitle: typeof data.jobTitle === 'string' ? data.jobTitle : '',
    companyName: typeof data.companyName === 'string' ? data.companyName : '',
    location: typeof data.location === 'string' ? data.location : '',
    employmentType: coerceEnum<EmploymentType>(
      data.employmentType,
      EMPLOYMENT_TYPES,
      'Full-time',
    ),
    workplaceType: coerceEnum<WorkplaceType>(
      data.workplaceType,
      WORKPLACE_TYPES,
      'Hybrid',
    ),
    applicationDeadline: coerceTimestamp(data.applicationDeadline),
    savedAt: coerceTimestamp(data.savedAt),
  };
}

export const savedJobService = {
  async getSavedJobs(uid: string): Promise<SavedJobRecord[]> {
    const cleanUid = uid.trim();
    if (!cleanUid) return [];

    const firestore = ensureDb();
    await ensureVerifiedTokenClaim();

    const collectionPath = `${USERS_COLLECTION}/${cleanUid}/${SAVED_JOBS_SUBCOLLECTION}`;
    const savedJobsQuery = query(
      collection(firestore, USERS_COLLECTION, cleanUid, SAVED_JOBS_SUBCOLLECTION),
      where('uid', '==', cleanUid),
      limit(MAX_SAVED_JOBS_QUERY),
    );

    try {
      const snapshot = await getDocs(savedJobsQuery);
      const records = snapshot.docs.map((docSnap) =>
        mapSavedJobDoc(docSnap.id, cleanUid, docSnap.data()),
      );
      return records.sort((a, b) => {
        const aMs = a.savedAt?.toMillis() ?? 0;
        const bMs = b.savedAt?.toMillis() ?? 0;
        return bMs - aMs;
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, collectionPath);
    }
  },

  async isJobSaved(uid: string, jobId: string): Promise<boolean> {
    const cleanUid = uid.trim();
    const cleanJobId = jobId.trim();
    if (!cleanUid || !cleanJobId) return false;

    const firestore = ensureDb();
    await ensureVerifiedTokenClaim();

    const docPath = `${USERS_COLLECTION}/${cleanUid}/${SAVED_JOBS_SUBCOLLECTION}/${cleanJobId}`;
    const savedRef = doc(
      firestore,
      USERS_COLLECTION,
      cleanUid,
      SAVED_JOBS_SUBCOLLECTION,
      cleanJobId,
    );

    try {
      const snap = await getDoc(savedRef);
      return snap.exists();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, docPath);
    }
  },

  async saveJob(uid: string, job: JobPostingRecord): Promise<SavedJobRecord> {
    const cleanUid = assertVerifiedStudentActor(uid);
    const cleanJobId = job.jobId.trim();
    if (!cleanJobId) {
      throw new Error('Job ID is required to save a job.');
    }
    if (job.status !== 'published' || job.effectiveStatus !== 'published') {
      throw new Error('Only published active jobs can be saved.');
    }
    if (!job.applicationDeadline) {
      throw new Error('Published job must include a valid application deadline timestamp.');
    }

    await ensureVerifiedTokenClaim();
    const firestore = ensureDb();
    const docPath = `${USERS_COLLECTION}/${cleanUid}/${SAVED_JOBS_SUBCOLLECTION}/${cleanJobId}`;
    const savedRef = doc(
      firestore,
      USERS_COLLECTION,
      cleanUid,
      SAVED_JOBS_SUBCOLLECTION,
      cleanJobId,
    );

    const payload = {
      jobId: cleanJobId,
      uid: cleanUid,
      jobTitle: job.title,
      companyName: job.companyName,
      location: job.location,
      employmentType: job.employmentType,
      workplaceType: job.workplaceType,
      applicationDeadline: job.applicationDeadline,
      savedAt: serverTimestamp(),
    };

    try {
      const existingSnap = await getDoc(savedRef);
      if (existingSnap.exists()) {
        return mapSavedJobDoc(existingSnap.id, cleanUid, existingSnap.data());
      }
      await setDoc(savedRef, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }

    return {
      jobId: cleanJobId,
      uid: cleanUid,
      jobTitle: job.title,
      companyName: job.companyName,
      location: job.location,
      employmentType: job.employmentType,
      workplaceType: job.workplaceType,
      applicationDeadline: job.applicationDeadline,
      savedAt: Timestamp.now(),
    };
  },

  async removeSavedJob(uid: string, jobId: string): Promise<void> {
    const cleanUid = assertVerifiedStudentActor(uid);
    const cleanJobId = jobId.trim();
    if (!cleanJobId) {
      throw new Error('Job ID is required to remove a saved job.');
    }

    await ensureVerifiedTokenClaim();
    const firestore = ensureDb();
    const docPath = `${USERS_COLLECTION}/${cleanUid}/${SAVED_JOBS_SUBCOLLECTION}/${cleanJobId}`;
    const savedRef = doc(
      firestore,
      USERS_COLLECTION,
      cleanUid,
      SAVED_JOBS_SUBCOLLECTION,
      cleanJobId,
    );

    try {
      await deleteDoc(savedRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, docPath);
    }
  },

  async getSavedExternalJobs(uid: string): Promise<SavedExternalJobRecord[]> {
    const cleanUid = uid.trim();
    if (!cleanUid) return [];

    const firestore = ensureDb();
    await ensureVerifiedTokenClaim();

    const collectionPath = `${USERS_COLLECTION}/${cleanUid}/${SAVED_EXTERNAL_JOBS_SUBCOLLECTION}`;
    const savedQuery = query(
      collection(
        firestore,
        USERS_COLLECTION,
        cleanUid,
        SAVED_EXTERNAL_JOBS_SUBCOLLECTION,
      ),
      where('uid', '==', cleanUid),
      limit(MAX_SAVED_JOBS_QUERY),
    );

    try {
      const snapshot = await getDocs(savedQuery);
      return snapshot.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            jobId: typeof d.jobId === 'string' ? d.jobId : docSnap.id,
            uid: typeof d.uid === 'string' ? d.uid : cleanUid,
            jobTitle: typeof d.jobTitle === 'string' ? d.jobTitle : '',
            companyName: typeof d.companyName === 'string' ? d.companyName : '',
            location: typeof d.location === 'string' ? d.location : '',
            employmentType: coerceEnum<EmploymentType>(
              d.employmentType,
              EMPLOYMENT_TYPES,
              'Full-time',
            ),
            workplaceType: coerceEnum<WorkplaceType>(
              d.workplaceType,
              WORKPLACE_TYPES,
              'Remote',
            ),
            source: coerceEnum<ExternalJobSourceProvider>(
              d.source,
              EXTERNAL_SOURCE_PROVIDERS,
              'remotive',
            ),
            sourceLabel: typeof d.sourceLabel === 'string' ? d.sourceLabel : 'External',
            applicationUrl:
              typeof d.applicationUrl === 'string' ? d.applicationUrl : '',
            applicationDeadlineMs:
              typeof d.applicationDeadlineMs === 'number'
                ? d.applicationDeadlineMs
                : null,
            savedAtMs: typeof d.savedAtMs === 'number' ? d.savedAtMs : 0,
          };
        })
        .sort((a, b) => b.savedAtMs - a.savedAtMs);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, collectionPath);
    }
  },

  async saveExternalJob(
    uid: string,
    job: Pick<
      ExternalJobRecord,
      | 'jobId'
      | 'title'
      | 'companyName'
      | 'location'
      | 'employmentType'
      | 'workplaceType'
      | 'source'
      | 'sourceLabel'
      | 'applicationUrl'
      | 'applicationDeadlineMs'
    >,
  ): Promise<SavedExternalJobRecord> {
    const cleanUid = assertVerifiedStudentActor(uid);
    const cleanJobId = job.jobId.trim();
    if (!cleanJobId) {
      throw new Error('Job ID is required to save an external job.');
    }

    await ensureVerifiedTokenClaim();
    const firestore = ensureDb();
    const docPath = `${USERS_COLLECTION}/${cleanUid}/${SAVED_EXTERNAL_JOBS_SUBCOLLECTION}/${cleanJobId}`;
    const savedRef = doc(
      firestore,
      USERS_COLLECTION,
      cleanUid,
      SAVED_EXTERNAL_JOBS_SUBCOLLECTION,
      cleanJobId,
    );

    const payload: SavedExternalJobRecord = {
      jobId: cleanJobId,
      uid: cleanUid,
      jobTitle: job.title.slice(0, 180),
      companyName: job.companyName.slice(0, 160),
      location: job.location.slice(0, 160),
      employmentType: job.employmentType,
      workplaceType: job.workplaceType,
      source: job.source,
      sourceLabel: job.sourceLabel,
      applicationUrl: job.applicationUrl,
      applicationDeadlineMs: job.applicationDeadlineMs,
      savedAtMs: Date.now(),
    };

    try {
      await setDoc(savedRef, payload);
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
  },

  async removeSavedExternalJob(uid: string, jobId: string): Promise<void> {
    const cleanUid = assertVerifiedStudentActor(uid);
    const cleanJobId = jobId.trim();
    if (!cleanJobId) return;

    await ensureVerifiedTokenClaim();
    const firestore = ensureDb();
    const docPath = `${USERS_COLLECTION}/${cleanUid}/${SAVED_EXTERNAL_JOBS_SUBCOLLECTION}/${cleanJobId}`;
    const savedRef = doc(
      firestore,
      USERS_COLLECTION,
      cleanUid,
      SAVED_EXTERNAL_JOBS_SUBCOLLECTION,
      cleanJobId,
    );

    try {
      await deleteDoc(savedRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, docPath);
    }
  },
};
