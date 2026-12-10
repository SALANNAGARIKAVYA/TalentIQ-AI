import {
  doc,
  getDoc,
  serverTimestamp,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, firebaseConfigError } from '../firebase';
import {
  calculateCompanyProfileCompletion,
  COMPANY_SIZE_OPTIONS,
  RecruiterCompanyProfileFormSchema,
} from '../schemas/recruiterProfileSchema';
import {
  CompanySizeOption,
  PlatformUser,
  RecruiterActivityItem,
  RecruiterCompanyProfileInput,
  RecruiterCompanyProfileRecord,
  RecruiterDashboardMetrics,
} from '../types';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';

const USERS_COLLECTION = 'users';
const RECRUITER_PROFILE_SUBCOLLECTION = 'recruiterProfile';
const COMPANY_PROFILE_DOC_ID = 'company';

function ensureDb() {
  if (!db) {
    throw new Error(
      firebaseConfigError ??
        'Cloud Firestore is not initialized. Check Firebase configuration.',
    );
  }
  return db;
}

async function ensureVerifiedTokenClaim(): Promise<void> {
  const currentUser = auth?.currentUser ?? null;
  if (!currentUser || !currentUser.emailVerified) {
    return;
  }

  try {
    if (typeof currentUser.getIdTokenResult === 'function') {
      const tokenResult = await currentUser.getIdTokenResult();
      if (tokenResult.claims.email_verified === true) {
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

function normalizeCompanySize(value: unknown): CompanySizeOption {
  if (
    typeof value === 'string' &&
    (COMPANY_SIZE_OPTIONS as readonly string[]).includes(value)
  ) {
    return value as CompanySizeOption;
  }
  return '1-10';
}

function formatActivityDate(ts?: Timestamp | null): string {
  if (!ts) {
    return 'Saved in Firestore';
  }
  try {
    return ts.toDate().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return 'Saved in Firestore';
  }
}

export const recruiterService = {
  getCompanyProfilePath(uid: string): string {
    return `${USERS_COLLECTION}/${uid}/${RECRUITER_PROFILE_SUBCOLLECTION}/${COMPANY_PROFILE_DOC_ID}`;
  },

  async getCompanyProfile(
    uid: string,
  ): Promise<RecruiterCompanyProfileRecord | null> {
    const cleanUid = uid.trim();
    if (!cleanUid) {
      return null;
    }

    const firestore = ensureDb();
    const path = this.getCompanyProfilePath(cleanUid);
    const companyRef = doc(
      firestore,
      USERS_COLLECTION,
      cleanUid,
      RECRUITER_PROFILE_SUBCOLLECTION,
      COMPANY_PROFILE_DOC_ID,
    );

    try {
      await ensureVerifiedTokenClaim();
      const snapshot = await getDoc(companyRef);
      if (!snapshot.exists()) {
        return null;
      }

      const data = snapshot.data();
      return {
        uid: typeof data.uid === 'string' ? data.uid : cleanUid,
        companyName: typeof data.companyName === 'string' ? data.companyName : '',
        industry: typeof data.industry === 'string' ? data.industry : '',
        companySize: normalizeCompanySize(data.companySize),
        website: typeof data.website === 'string' ? data.website : '',
        location: typeof data.location === 'string' ? data.location : '',
        description: typeof data.description === 'string' ? data.description : '',
        designation: typeof data.designation === 'string' ? data.designation : '',
        department: typeof data.department === 'string' ? data.department : '',
        workEmail: typeof data.workEmail === 'string' ? data.workEmail : '',
        linkedInUrl: typeof data.linkedInUrl === 'string' ? data.linkedInUrl : '',
        createdAt: data.createdAt instanceof Timestamp ? data.createdAt : null,
        updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt : null,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  },

  async saveCompanyProfile(
    uid: string,
    input: RecruiterCompanyProfileInput,
  ): Promise<RecruiterCompanyProfileRecord> {
    const cleanUid = uid.trim();
    const currentUser = auth?.currentUser ?? null;

    if (!cleanUid) {
      throw new Error('Recruiter user ID is required.');
    }

    if (currentUser) {
      if (currentUser.uid !== cleanUid) {
        throw new Error('Authenticated user mismatch for company profile update.');
      }
      if (!currentUser.emailVerified) {
        throw new Error(
          'Verify your email address before saving your company profile.',
        );
      }
      await ensureVerifiedTokenClaim();
    }

    const parsed = RecruiterCompanyProfileFormSchema.safeParse(input);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      throw new Error(
        firstIssue?.message ?? 'Invalid company profile details provided.',
      );
    }

    const firestore = ensureDb();
    const userPath = `${USERS_COLLECTION}/${cleanUid}`;
    const companyPath = this.getCompanyProfilePath(cleanUid);
    const userRef = doc(firestore, USERS_COLLECTION, cleanUid);
    const companyRef = doc(
      firestore,
      USERS_COLLECTION,
      cleanUid,
      RECRUITER_PROFILE_SUBCOLLECTION,
      COMPANY_PROFILE_DOC_ID,
    );

    let existsAlready = false;
    let existingCreatedAt: Timestamp | null = null;
    try {
      const existingSnap = await getDoc(companyRef);
      existsAlready = existingSnap.exists();
      if (existsAlready) {
        const existingData = existingSnap.data();
        if (existingData && existingData.createdAt instanceof Timestamp) {
          existingCreatedAt = existingData.createdAt;
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, companyPath);
    }

    const valid = parsed.data;
    const batch = writeBatch(firestore);

    // Sync recruiter fullName & companyName to users/{uid} without touching role, uid, email, or createdAt.
    batch.update(userRef, {
      fullName: valid.fullName,
      companyName: valid.companyName,
      updatedAt: serverTimestamp(),
    });

    if (existsAlready) {
      batch.update(companyRef, {
        companyName: valid.companyName,
        industry: valid.industry,
        companySize: valid.companySize,
        website: valid.website,
        location: valid.location,
        description: valid.description,
        designation: valid.designation,
        department: valid.department,
        workEmail: valid.workEmail,
        linkedInUrl: valid.linkedInUrl,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(companyRef, {
        uid: cleanUid,
        companyName: valid.companyName,
        industry: valid.industry,
        companySize: valid.companySize,
        website: valid.website,
        location: valid.location,
        description: valid.description,
        designation: valid.designation,
        department: valid.department,
        workEmail: valid.workEmail,
        linkedInUrl: valid.linkedInUrl,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(
        error,
        existsAlready ? OperationType.UPDATE : OperationType.CREATE,
        `${userPath} + ${companyPath}`,
      );
    }

    const nowTs = Timestamp.now();
    return {
      uid: cleanUid,
      companyName: valid.companyName,
      industry: valid.industry,
      companySize: valid.companySize,
      website: valid.website,
      location: valid.location,
      description: valid.description,
      designation: valid.designation,
      department: valid.department,
      workEmail: valid.workEmail,
      linkedInUrl: valid.linkedInUrl,
      createdAt: existingCreatedAt ?? nowTs,
      updatedAt: nowTs,
    };
  },

  buildDashboardMetrics(
    userProfile: PlatformUser | null,
    companyProfile: RecruiterCompanyProfileRecord | null,
  ): RecruiterDashboardMetrics {
    const completion = calculateCompanyProfileCompletion({
      fullName: userProfile?.fullName ?? '',
      companyName:
        companyProfile?.companyName ?? userProfile?.companyName ?? '',
      industry: companyProfile?.industry ?? '',
      companySize: companyProfile?.companySize ?? '',
      website: companyProfile?.website ?? '',
      location: companyProfile?.location ?? '',
      description: companyProfile?.description ?? '',
      designation: companyProfile?.designation ?? '',
      department: companyProfile?.department ?? '',
      workEmail: companyProfile?.workEmail ?? '',
      linkedInUrl: companyProfile?.linkedInUrl ?? '',
      hasSavedCompanyProfile: Boolean(companyProfile),
    });

    // Stage 3.1 displays truthful zero counts until Stage 3.2+ Job & Application collections launch.
    return {
      companyProfileCompletion: completion,
      activeJobsCount: 0,
      totalApplicationsCount: 0,
      shortlistedCandidatesCount: 0,
      openPositionsCount: 0,
      interviewCount: 0,
      selectedCandidatesCount: 0,
    };
  },

  buildRecentRecruitmentActivity(
    userProfile: PlatformUser | null,
    companyProfile: RecruiterCompanyProfileRecord | null,
  ): RecruiterActivityItem[] {
    const items: RecruiterActivityItem[] = [];

    if (companyProfile) {
      items.push({
        id: 'company-profile-saved',
        title: `Company profile saved for ${companyProfile.companyName}`,
        detail: `${companyProfile.industry} · ${companyProfile.location} · ${companyProfile.companySize} employees`,
        timestampLabel: formatActivityDate(
          companyProfile.updatedAt ?? companyProfile.createdAt,
        ),
        category: 'company_profile',
      });
    }

    if (userProfile) {
      items.push({
        id: 'recruiter-account-active',
        title: 'Recruiter workspace account initialized',
        detail: `Registered under ${userProfile.companyName || 'organization pending company profile'} (email verified)`,
        timestampLabel: formatActivityDate(userProfile.createdAt),
        category: 'account',
      });
    }

    return items;
  },
};
