import { Timestamp } from 'firebase/firestore';
import { PlatformUser } from '../../src/types';

export const TEST_PROJECT_ID = 'talentiq-ai-9837e';

export const SYNTHETIC_STUDENT_UID = 'syntheticStudentUid001';
export const SYNTHETIC_SECOND_STUDENT_UID = 'syntheticStudentUid002';
export const SYNTHETIC_RECRUITER_UID = 'syntheticRecruiterUid001';
export const SYNTHETIC_UNVERIFIED_UID = 'syntheticUnverifiedUid001';

export const SYNTHETIC_STUDENT_PROFILE: PlatformUser = {
  uid: SYNTHETIC_STUDENT_UID,
  fullName: 'Jordan Synthetic Student',
  email: 'jordan.student@example.edu',
  role: 'student',
  institution: 'Synthetic Institute of Technology',
  companyName: '',
  createdAt: Timestamp.fromMillis(1735689600000),
  updatedAt: Timestamp.fromMillis(1735689600000),
};

export const SYNTHETIC_RECRUITER_PROFILE: PlatformUser = {
  uid: SYNTHETIC_RECRUITER_UID,
  fullName: 'Taylor Synthetic Recruiter',
  email: 'taylor.recruiter@example-corp.com',
  role: 'recruiter',
  institution: '',
  companyName: 'Northstar Synthetic Corp',
  createdAt: Timestamp.fromMillis(1735689600000),
  updatedAt: Timestamp.fromMillis(1735689600000),
};

export function createMockFirebaseUser(overrides?: {
  uid?: string;
  email?: string;
  displayName?: string;
  emailVerified?: boolean;
  token?: string;
}) {
  const uid = overrides?.uid ?? SYNTHETIC_STUDENT_UID;
  const email = overrides?.email ?? 'jordan.student@example.edu';
  const emailVerified = overrides?.emailVerified ?? true;
  const token = overrides?.token ?? 'synthetic-verified-id-token';

  return {
    uid,
    email,
    displayName: overrides?.displayName ?? 'Jordan Synthetic Student',
    emailVerified,
    getIdToken: async () => token,
    getIdTokenResult: async () => ({
      token,
      claims: {
        email_verified: emailVerified,
      },
    }),
  };
}
