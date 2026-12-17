import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import { db, firebaseConfigError } from '../firebase';
import { PlatformUser, ProfileUpdatePayload, UserProfileInput, UserRole } from '../types';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';

const USERS_COLLECTION = 'users';

const STUDENT_LISTABLE_UID_SUBCOLLECTIONS = [
  'resumeAnalyses',
  'skillGapAnalyses',
  'learningRoadmaps',
  'learningRoadmapProgress',
  'savedJobs',
  'jobMatchAnalyses',
  'savedExternalJobs',
  'externalApplications',
  'mockInterviews',
  'assessmentReports',
  'bookmarkedQuestions',
  'assessmentStudyPlans',
  'placementReadinessSnapshots',
  'careerAssistantThreads',
  'careerStudyPlans',
  'codingSubmissions',
  'codingDrafts',
  'codingProgress',
  'codingAssessments',
  'codingReports',
  'codingStudyPlans',
] as const;

export interface AccountRecordCleanupSummary {
  deletedDocsCount: number;
  closedPublishedJobsCount: number;
}

function ensureDb() {
  if (!db) {
    throw new Error(
      firebaseConfigError ?? 'Cloud Firestore is not initialized. Check Firebase configuration.',
    );
  }
  return db;
}

function normalizeRole(value: unknown): UserRole {
  return value === 'recruiter' ? 'recruiter' : 'student';
}

async function deleteReferencesInBatches(refs: DocumentReference[]): Promise<number> {
  const firestore = ensureDb();
  let deleted = 0;
  for (let i = 0; i < refs.length; i += 400) {
    const chunk = refs.slice(i, i + 400);
    const batch = writeBatch(firestore);
    for (const ref of chunk) {
      batch.delete(ref);
    }
    await batch.commit();
    deleted += chunk.length;
  }
  return deleted;
}

async function deleteQueryDocs(
  subcollectionPath: string,
  filterField: 'uid' | 'recipientUid',
  uid: string,
): Promise<number> {
  const firestore = ensureDb();
  try {
    const colRef = collection(firestore, subcollectionPath);
    const q = query(colRef, where(filterField, '==', uid));
    const snapshot = await getDocs(q);
    if (snapshot.empty) {
      return 0;
    }
    return await deleteReferencesInBatches(snapshot.docs.map((d) => d.ref));
  } catch (err) {
    // Skip non-existent or non-applicable subcollections without blocking account removal,
    // while surfacing unexpected fatal errors if user deletion itself fails later.
    if (
      err instanceof Error &&
      /permission-denied/i.test(err.message)
    ) {
      return 0;
    }
    throw err;
  }
}

async function deleteDocIfExists(ref: DocumentReference): Promise<number> {
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return 0;
    }
    await deleteDoc(ref);
    return 1;
  } catch (err) {
    if (err instanceof Error && /permission-denied/i.test(err.message)) {
      return 0;
    }
    throw err;
  }
}

export const userService = {
  async createUserProfile(user: User, input: UserProfileInput): Promise<PlatformUser> {
    const firestore = ensureDb();
    const path = `${USERS_COLLECTION}/${user.uid}`;
    const userRef = doc(firestore, USERS_COLLECTION, user.uid);

    const payload = {
      uid: user.uid,
      fullName: input.fullName.trim(),
      email: (user.email ?? '').trim().toLowerCase(),
      role: input.role,
      institution: input.role === 'student' ? input.institution.trim() : '',
      companyName: input.role === 'recruiter' ? input.companyName.trim() : '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(userRef, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    return {
      uid: payload.uid,
      fullName: payload.fullName,
      email: payload.email,
      role: payload.role,
      institution: payload.institution,
      companyName: payload.companyName,
      createdAt: null,
      updatedAt: null,
    };
  },

  async getUserProfile(uid: string): Promise<PlatformUser | null> {
    const firestore = ensureDb();
    const path = `${USERS_COLLECTION}/${uid}`;
    const userRef = doc(firestore, USERS_COLLECTION, uid);

    try {
      const snapshot = await getDoc(userRef);
      if (!snapshot.exists()) {
        return null;
      }

      const data = snapshot.data();
      return {
        uid: typeof data.uid === 'string' ? data.uid : uid,
        fullName: typeof data.fullName === 'string' ? data.fullName : '',
        email: typeof data.email === 'string' ? data.email : '',
        role: normalizeRole(data.role),
        institution: typeof data.institution === 'string' ? data.institution : '',
        companyName: typeof data.companyName === 'string' ? data.companyName : '',
        createdAt: data.createdAt instanceof Timestamp ? data.createdAt : null,
        updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt : null,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  },

  async updateUserProfile(
    uid: string,
    role: UserRole,
    updates: ProfileUpdatePayload,
  ): Promise<void> {
    const firestore = ensureDb();
    const path = `${USERS_COLLECTION}/${uid}`;
    const userRef = doc(firestore, USERS_COLLECTION, uid);

    // Strictly restrict updates to mutable profile fields; role, uid, email, and createdAt remain immutable.
    const updateData: Record<string, unknown> = {
      fullName: updates.fullName.trim(),
      updatedAt: serverTimestamp(),
    };

    if (role === 'student' && updates.institution !== undefined) {
      updateData.institution = updates.institution.trim();
    }

    if (role === 'recruiter' && updates.companyName !== undefined) {
      updateData.companyName = updates.companyName.trim();
    }

    try {
      await updateDoc(userRef, updateData);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async deleteAllUserOwnedRecords(
    uid: string,
    role: UserRole,
  ): Promise<AccountRecordCleanupSummary> {
    const firestore = ensureDb();
    let deletedDocsCount = 0;
    let closedPublishedJobsCount = 0;

    // 1. Delete subcollection records BEFORE deleting users/{uid}, because rules check
    //    isStudentAccount(uid) / isRecruiterAccount(uid) via users/{uid}.
    deletedDocsCount += await deleteQueryDocs(
      `${USERS_COLLECTION}/${uid}/notifications`,
      'recipientUid',
      uid,
    );

    if (role === 'student') {
      // Delete nested assessment responses before deleting assessmentSessions
      const sessionsSnap = await getDocs(
        query(
          collection(firestore, `${USERS_COLLECTION}/${uid}/assessmentSessions`),
          where('uid', '==', uid),
        ),
      );
      for (const sessionDoc of sessionsSnap.docs) {
        deletedDocsCount += await deleteQueryDocs(
          `${USERS_COLLECTION}/${uid}/assessmentSessions/${sessionDoc.id}/responses`,
          'uid',
          uid,
        );
      }
      if (!sessionsSnap.empty) {
        deletedDocsCount += await deleteReferencesInBatches(
          sessionsSnap.docs.map((d) => d.ref),
        );
      }

      for (const sub of STUDENT_LISTABLE_UID_SUBCOLLECTIONS) {
        deletedDocsCount += await deleteQueryDocs(
          `${USERS_COLLECTION}/${uid}/${sub}`,
          'uid',
          uid,
        );
      }

      // Singletons with allow list: if false
      deletedDocsCount += await deleteDocIfExists(
        doc(firestore, USERS_COLLECTION, uid, 'universalProfile', 'default'),
      );
      deletedDocsCount += await deleteDocIfExists(
        doc(firestore, USERS_COLLECTION, uid, 'jobPreferences', 'default'),
      );
    } else {
      // Recruiter cleanup: delete draft jobs (and their hidden compensation doc),
      // close any active published jobs so applicants do not apply to orphaned postings.
      const jobsSnap = await getDocs(
        query(collection(firestore, 'jobs'), where('recruiterId', '==', uid)),
      );
      for (const jobDoc of jobsSnap.docs) {
        const jobData = jobDoc.data();
        if (jobData.status === 'draft') {
          deletedDocsCount += await deleteDocIfExists(
            doc(firestore, 'jobs', jobDoc.id, 'private', 'compensation'),
          );
          await deleteDoc(jobDoc.ref);
          deletedDocsCount += 1;
        } else if (jobData.status === 'published') {
          await updateDoc(jobDoc.ref, {
            status: 'closed',
            closedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          closedPublishedJobsCount += 1;
        }
      }

      deletedDocsCount += await deleteDocIfExists(
        doc(firestore, USERS_COLLECTION, uid, 'recruiterProfile', 'company'),
      );
      deletedDocsCount += await deleteDocIfExists(
        doc(firestore, USERS_COLLECTION, uid, 'recruiterSettings', 'default'),
      );
    }

    // 2. Delete the canonical users/{uid} document last
    const userRef = doc(firestore, USERS_COLLECTION, uid);
    try {
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        await deleteDoc(userRef);
        deletedDocsCount += 1;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `${USERS_COLLECTION}/${uid}`);
    }

    return {
      deletedDocsCount,
      closedPublishedJobsCount,
    };
  },
};
