import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db, firebaseConfigError } from '../firebase';
import { UniversalStudentProfileSchema } from '../schemas/marketplaceSchema';
import type {
  PlatformUser,
  ResumeAnalysisRecord,
  UniversalStudentProfileRecord,
} from '../types';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';

const USERS_COLLECTION = 'users';
const UNIVERSAL_PROFILE_SUBCOLLECTION = 'universalProfile';
const UNIVERSAL_PROFILE_DOC_ID = 'default';

function ensureDb() {
  if (!db) {
    throw new Error(
      firebaseConfigError ??
        'Cloud Firestore is not initialized. Check Firebase configuration.',
    );
  }
  return db;
}

export function buildDefaultUniversalProfile(
  uid: string,
  userProfile?: PlatformUser | null,
  latestResume?: ResumeAnalysisRecord | null,
): UniversalStudentProfileRecord {
  return {
    uid,
    fullName: userProfile?.fullName?.trim() || 'Student Candidate',
    email: userProfile?.email?.trim() || '',
    contactNumber: '',
    location: '',
    university: userProfile?.institution?.trim() || '',
    degreeSpecialization: '',
    graduationYear: null,
    cgpa: null,
    cgpaScale: '10',
    technicalSkills: latestResume?.results.technicalSkills.slice(0, 25) ?? [],
    softSkills: latestResume?.results.softSkills.slice(0, 15) ?? [],
    academicProjects: [],
    certifications: [],
    internshipExperience: [],
    preferredResumeAnalysisId: latestResume?.analysisId ?? null,
    portfolioUrl: '',
    githubUrl: '',
    linkedInUrl: '',
    preferredRoles: latestResume?.targetRole ? [latestResume.targetRole] : [],
    preferredLocations: [],
    availability: 'Immediately',
    updatedAtMs: Date.now(),
  };
}

export const universalProfileService = {
  async getUniversalProfile(uid: string): Promise<UniversalStudentProfileRecord | null> {
    if (!uid) return null;
    const firestore = ensureDb();
    const path = `${USERS_COLLECTION}/${uid}/${UNIVERSAL_PROFILE_SUBCOLLECTION}/${UNIVERSAL_PROFILE_DOC_ID}`;
    const ref = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      UNIVERSAL_PROFILE_SUBCOLLECTION,
      UNIVERSAL_PROFILE_DOC_ID,
    );

    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) return null;
      const parsed = UniversalStudentProfileSchema.safeParse(snap.data());
      return parsed.success ? (parsed.data as UniversalStudentProfileRecord) : null;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  },

  async saveUniversalProfile(
    uid: string,
    payload: Omit<UniversalStudentProfileRecord, 'uid' | 'updatedAtMs'>,
  ): Promise<UniversalStudentProfileRecord> {
    const firestore = ensureDb();
    const candidate: UniversalStudentProfileRecord = {
      ...payload,
      uid,
      updatedAtMs: Date.now(),
    };
    const parsed = UniversalStudentProfileSchema.safeParse(candidate);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      throw new Error(
        first?.message ?? 'Invalid Universal Student Profile fields.',
      );
    }

    const path = `${USERS_COLLECTION}/${uid}/${UNIVERSAL_PROFILE_SUBCOLLECTION}/${UNIVERSAL_PROFILE_DOC_ID}`;
    const ref = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      UNIVERSAL_PROFILE_SUBCOLLECTION,
      UNIVERSAL_PROFILE_DOC_ID,
    );

    try {
      await setDoc(ref, parsed.data);
      return parsed.data as UniversalStudentProfileRecord;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },
};
