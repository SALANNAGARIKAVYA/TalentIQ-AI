import {
  EmailAuthProvider,
  User,
  createUserWithEmailAndPassword,
  deleteUser,
  reauthenticateWithCredential,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { auth, firebaseConfigError, mapFirebaseError } from '../firebase';
import {
  AuthCredentials,
  PlatformUser,
  RegisterPayload,
  ServiceResult,
  UserProfileInput,
  UserRole,
} from '../types';
import {
  type AccountRecordCleanupSummary,
  userService,
} from './userService';

export interface LoginResultData {
  user: User;
  profile: PlatformUser | null;
  emailVerified: boolean;
}

export interface RegisterResultData {
  user: User;
  profile: PlatformUser | null;
  verificationSent: boolean;
}

function ensureAuth() {
  if (!auth) {
    throw new Error(
      firebaseConfigError ?? 'Firebase Authentication is not configured.',
    );
  }
  return auth;
}

async function ensureVerifiedTokenClaim(user: User): Promise<void> {
  if (!user.emailVerified) {
    return;
  }

  try {
    if (typeof user.getIdTokenResult === 'function') {
      const tokenResult = await user.getIdTokenResult();
      if (tokenResult.claims.email_verified === true) {
        return;
      }
    }
    if (typeof user.getIdToken === 'function') {
      await user.getIdToken(true);
    }
  } catch {
    // Non-blocking fallback; Firestore/AuthContext will retry if needed.
  }
}

export const authService = {
  async registerUser(
    payload: RegisterPayload,
  ): Promise<ServiceResult<RegisterResultData>> {
    try {
      const firebaseAuth = ensureAuth();
      const credential = await createUserWithEmailAndPassword(
        firebaseAuth,
        payload.email.trim(),
        payload.password,
      );

      const user = credential.user;

      try {
        await updateProfile(user, {
          displayName: payload.fullName.trim(),
        });
      } catch {
        // Non-blocking: Firestore profile stores fullName as the source of truth.
      }

      const profileInput: UserProfileInput = {
        fullName: payload.fullName.trim(),
        role: payload.role,
        institution: payload.role === 'student' ? (payload.institution ?? '').trim() : '',
        companyName: payload.role === 'recruiter' ? (payload.companyName ?? '').trim() : '',
      };

      let profile: PlatformUser | null = null;
      let profileError: unknown = null;

      try {
        profile = await userService.createUserProfile(user, profileInput);
      } catch (err) {
        profileError = err;
      }

      let verificationSent = false;
      try {
        await sendEmailVerification(user);
        verificationSent = true;
      } catch {
        verificationSent = false;
      }

      if (profileError) {
        return {
          status: 'profile_pending',
          message: verificationSent
            ? 'Your authentication account was created and a verification email was sent, but saving your Firestore profile failed. Verify your email or retry saving your profile below without creating a duplicate account.'
            : 'Your authentication account was created, but saving your Firestore profile failed. Retry saving your profile below without creating a duplicate account.',
          data: {
            user,
            profile: null,
            verificationSent,
          },
        };
      }

      return {
        status: 'verification_required',
        message: verificationSent
          ? `Account created for ${payload.email.trim()}. A verification link has been sent to your inbox. Verify your email before signing in to your dashboard.`
          : `Account created for ${payload.email.trim()}. Please verify your email address using the resend button below before accessing your dashboard.`,
        data: {
          user,
          profile,
          verificationSent,
        },
      };
    } catch (error) {
      return {
        status: 'error',
        message: mapFirebaseError(error),
      };
    }
  },

  async completePendingProfile(
    user: User,
    profileInput: UserProfileInput,
    sendVerificationIfNeeded = false,
  ): Promise<ServiceResult<PlatformUser>> {
    try {
      const existing = await userService.getUserProfile(user.uid);
      if (existing) {
        return {
          status: 'success',
          message: 'Your profile is already saved.',
          data: existing,
        };
      }

      const profile = await userService.createUserProfile(user, profileInput);

      if (sendVerificationIfNeeded && !user.emailVerified) {
        try {
          await sendEmailVerification(user);
        } catch {
          // Non-blocking: user can still trigger resend manually.
        }
      }

      return {
        status: 'success',
        message: 'Your user profile has been saved.',
        data: profile,
      };
    } catch (error) {
      return {
        status: 'error',
        message: mapFirebaseError(error),
      };
    }
  },

  async loginUser(
    credentials: AuthCredentials,
  ): Promise<ServiceResult<LoginResultData>> {
    try {
      const firebaseAuth = ensureAuth();
      const credential = await signInWithEmailAndPassword(
        firebaseAuth,
        credentials.email.trim(),
        credentials.password,
      );

      const user = credential.user;
      await reload(user);

      if (!user.emailVerified) {
        return {
          status: 'verification_required',
          message:
            'Your email address has not been verified yet. Check your inbox for the verification link or resend it below.',
          data: {
            user,
            profile: null,
            emailVerified: false,
          },
        };
      }

      await ensureVerifiedTokenClaim(user);

      const profile = await userService.getUserProfile(user.uid);
      if (!profile) {
        return {
          status: 'profile_pending',
          message:
            'Your email is verified, but your Firestore profile is not set up yet. Complete your profile below to access your dashboard.',
          data: {
            user,
            profile: null,
            emailVerified: true,
          },
        };
      }

      return {
        status: 'success',
        message: 'Signed in successfully.',
        data: {
          user,
          profile,
          emailVerified: true,
        },
      };
    } catch (error) {
      return {
        status: 'error',
        message: mapFirebaseError(error),
      };
    }
  },

  async resendVerification(user: User): Promise<ServiceResult<void>> {
    try {
      await sendEmailVerification(user);
      return {
        status: 'success',
        message: `Verification email sent to ${user.email ?? 'your email address'}. Check your inbox and spam folder.`,
      };
    } catch (error) {
      return {
        status: 'error',
        message: mapFirebaseError(error),
      };
    }
  },

  async checkEmailVerification(user: User): Promise<ServiceResult<boolean>> {
    try {
      await reload(user);
      if (user.emailVerified) {
        await ensureVerifiedTokenClaim(user);
      }
      return {
        status: user.emailVerified ? 'success' : 'verification_required',
        message: user.emailVerified
          ? 'Email verified successfully.'
          : 'Email is not verified yet. Please click the verification link in your inbox and try again.',
        data: user.emailVerified,
      };
    } catch (error) {
      return {
        status: 'error',
        message: mapFirebaseError(error),
      };
    }
  },

  async sendPasswordReset(email: string): Promise<ServiceResult<void>> {
    try {
      const firebaseAuth = ensureAuth();
      await sendPasswordResetEmail(firebaseAuth, email.trim());
      return {
        status: 'success',
        message: `If an account exists for ${email.trim()}, a password reset link has been sent to that email address.`,
      };
    } catch (error) {
      return {
        status: 'error',
        message: mapFirebaseError(error),
      };
    }
  },

  async logoutUser(): Promise<ServiceResult<void>> {
    try {
      const firebaseAuth = ensureAuth();
      await signOut(firebaseAuth);
      return {
        status: 'success',
        message: 'Signed out successfully.',
      };
    } catch (error) {
      return {
        status: 'error',
        message: mapFirebaseError(error),
      };
    }
  },

  async reauthenticateAndDeleteAccount(
    user: User,
    currentPassword: string,
    role: UserRole,
  ): Promise<ServiceResult<AccountRecordCleanupSummary>> {
    try {
      if (!user.email) {
        return {
          status: 'error',
          message: 'Account email is unavailable for password verification.',
        };
      }

      if (!currentPassword.trim()) {
        return {
          status: 'error',
          message: 'Enter your current password to confirm account deletion.',
        };
      }

      const credential = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, credential);
      await ensureVerifiedTokenClaim(user);

      const cleanupSummary = await userService.deleteAllUserOwnedRecords(
        user.uid,
        role,
      );

      await deleteUser(user);

      return {
        status: 'success',
        message: 'Your TalentIQ AI account and personal workspace records have been permanently deleted.',
        data: cleanupSummary,
      };
    } catch (error) {
      return {
        status: 'error',
        message: mapFirebaseError(error),
      };
    }
  },
};
