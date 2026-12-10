import { User } from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { db, firebaseConfigError } from '../firebase';
import { PlatformUser, ProfileUpdatePayload, UserProfileInput, UserRole } from '../types';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';

const USERS_COLLECTION = 'users';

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
};
