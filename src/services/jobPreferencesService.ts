import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db, firebaseConfigError } from '../firebase';
import { StudentJobPreferencesSchema } from '../schemas/externalJobSchema';
import type { StudentJobPreferencesRecord } from '../types';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';

const USERS_COLLECTION = 'users';
const PREFERENCES_SUBCOLLECTION = 'jobPreferences';
const DEFAULT_PREF_DOC_ID = 'default';

export const DEFAULT_STUDENT_JOB_PREFERENCES: Omit<
  StudentJobPreferencesRecord,
  'uid' | 'updatedAtMs'
> = {
  preferredRoles: [],
  preferredLocations: ['India', 'Remote'],
  preferredWorkplaceTypes: [],
  preferredEmploymentTypes: [],
  preferredSkills: [],
  experienceLevel: 'all',
  minimumSalary: null,
  currency: 'INR',
  inAppAlertsEnabled: true,
  emailAlertsOptIn: false,
  digestFrequency: 'daily',
};

function ensureDb() {
  if (!db) {
    throw new Error(
      firebaseConfigError ??
        'Cloud Firestore is not initialized. Check Firebase configuration.',
    );
  }
  return db;
}

export const jobPreferencesService = {
  async getPreferences(uid: string): Promise<StudentJobPreferencesRecord> {
    const cleanUid = uid.trim();
    if (!cleanUid) {
      return {
        uid: '',
        ...DEFAULT_STUDENT_JOB_PREFERENCES,
        updatedAtMs: Date.now(),
      };
    }

    const firestore = ensureDb();
    const docPath = `${USERS_COLLECTION}/${cleanUid}/${PREFERENCES_SUBCOLLECTION}/${DEFAULT_PREF_DOC_ID}`;
    const ref = doc(
      firestore,
      USERS_COLLECTION,
      cleanUid,
      PREFERENCES_SUBCOLLECTION,
      DEFAULT_PREF_DOC_ID,
    );

    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        return {
          uid: cleanUid,
          ...DEFAULT_STUDENT_JOB_PREFERENCES,
          updatedAtMs: 0,
        };
      }
      const data = snap.data() as Partial<StudentJobPreferencesRecord>;
      return {
        uid: cleanUid,
        preferredRoles: Array.isArray(data.preferredRoles) ? data.preferredRoles : [],
        preferredLocations: Array.isArray(data.preferredLocations)
          ? data.preferredLocations
          : [],
        preferredWorkplaceTypes: Array.isArray(data.preferredWorkplaceTypes)
          ? data.preferredWorkplaceTypes
          : [],
        preferredEmploymentTypes: Array.isArray(data.preferredEmploymentTypes)
          ? data.preferredEmploymentTypes
          : [],
        preferredSkills: Array.isArray(data.preferredSkills)
          ? data.preferredSkills
          : [],
        experienceLevel: data.experienceLevel ?? 'all',
        minimumSalary:
          typeof data.minimumSalary === 'number' ? data.minimumSalary : null,
        currency: data.currency ?? 'INR',
        inAppAlertsEnabled: data.inAppAlertsEnabled ?? true,
        emailAlertsOptIn: data.emailAlertsOptIn ?? false,
        digestFrequency: data.digestFrequency ?? 'daily',
        updatedAtMs: typeof data.updatedAtMs === 'number' ? data.updatedAtMs : Date.now(),
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, docPath);
    }
  },

  async savePreferences(
    uid: string,
    input: Omit<StudentJobPreferencesRecord, 'uid' | 'updatedAtMs'>,
  ): Promise<StudentJobPreferencesRecord> {
    const cleanUid = uid.trim();
    if (!cleanUid) {
      throw new Error('User ID is required to save job preferences.');
    }
    const currentUser = auth?.currentUser;
    if (currentUser && !currentUser.emailVerified) {
      throw new Error('Verify your email address before saving job preferences.');
    }

    const validated = StudentJobPreferencesSchema.parse(input);
    const firestore = ensureDb();
    const docPath = `${USERS_COLLECTION}/${cleanUid}/${PREFERENCES_SUBCOLLECTION}/${DEFAULT_PREF_DOC_ID}`;
    const ref = doc(
      firestore,
      USERS_COLLECTION,
      cleanUid,
      PREFERENCES_SUBCOLLECTION,
      DEFAULT_PREF_DOC_ID,
    );

    const payload: StudentJobPreferencesRecord = {
      uid: cleanUid,
      ...validated,
      updatedAtMs: Date.now(),
    };

    try {
      await setDoc(ref, payload);
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  },
};
