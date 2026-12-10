import {
  ReactNode,
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { User, onAuthStateChanged, reload } from 'firebase/auth';
import {
  auth,
  firebaseConfigError,
  mapFirebaseError,
  testFirestoreConnection,
} from '../firebase';
import { authService } from '../services/authService';
import { userService } from '../services/userService';
import { PlatformUser } from '../types';

export interface AuthContextValue {
  firebaseUser: User | null;
  userProfile: PlatformUser | null;
  emailVerified: boolean;
  isLoading: boolean;
  isProfileLoading: boolean;
  configError: string | null;
  profileError: string | null;
  refreshAuthAndProfile: () => Promise<{
    user: User | null;
    emailVerified: boolean;
    profile: PlatformUser | null;
  }>;
  refreshProfile: () => Promise<PlatformUser | null>;
  setUserProfile: (profile: PlatformUser | null) => void;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

interface AuthProviderProps {
  children: ReactNode;
}

const TOKEN_REFRESH_BUFFER_MS = 5 * 60_000;

function isTokenFresh(expirationTime: string | undefined): boolean {
  if (!expirationTime) return true;
  const expMs = Date.parse(expirationTime);
  if (!Number.isFinite(expMs)) return true;
  return expMs - Date.now() > TOKEN_REFRESH_BUFFER_MS;
}

async function ensureFreshVerifiedTokenClaim(user: User): Promise<void> {
  if (!user.emailVerified) {
    return;
  }

  try {
    const tokenResult = await user.getIdTokenResult();
    if (
      tokenResult.claims.email_verified !== true ||
      !isTokenFresh(tokenResult.expirationTime)
    ) {
      await user.getIdToken(true);
    }
  } catch {
    // Attempt a force refresh as a fallback.
    try {
      await user.getIdToken(true);
    } catch {
      // Ignore transient token refresh failures; API calls also force-refresh.
    }
  }
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<PlatformUser | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isProfileLoading, setIsProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => {
    void testFirestoreConnection();

    if (!auth) {
      setIsLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setProfileError(null);

      if (!user) {
        setFirebaseUser(null);
        setUserProfile(null);
        setEmailVerified(false);
        setIsProfileLoading(false);
        setIsLoading(false);
        return;
      }

      if (!user.emailVerified && typeof reload === 'function') {
        try {
          await reload(user);
        } catch {
          // Non-blocking fallback when offline or in synthetic test mocks.
        }
      }

      setFirebaseUser(user);
      setEmailVerified(user.emailVerified);

      if (!user.emailVerified) {
        setUserProfile(null);
        setIsProfileLoading(false);
        setIsLoading(false);
        return;
      }

      setIsProfileLoading(true);
      await ensureFreshVerifiedTokenClaim(user);

      try {
        const profile = await userService.getUserProfile(user.uid);
        setUserProfile(profile);
      } catch (error) {
        setUserProfile(null);
        setProfileError(mapFirebaseError(error));
      } finally {
        setIsProfileLoading(false);
        setIsLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  const refreshProfile = useCallback(async (): Promise<PlatformUser | null> => {
    const current = auth?.currentUser ?? null;
    if (!current) {
      setUserProfile(null);
      return null;
    }

    setIsProfileLoading(true);
    setProfileError(null);
    try {
      const profile = await userService.getUserProfile(current.uid);
      setUserProfile(profile);
      return profile;
    } catch (error) {
      setProfileError(mapFirebaseError(error));
      return null;
    } finally {
      setIsProfileLoading(false);
    }
  }, []);

  const refreshAuthAndProfile = useCallback(async () => {
    const current = auth?.currentUser ?? null;
    if (!current) {
      setFirebaseUser(null);
      setEmailVerified(false);
      setUserProfile(null);
      return { user: null, emailVerified: false, profile: null };
    }

    await reload(current);
    const refreshedUser = auth?.currentUser ?? current;
    setFirebaseUser(refreshedUser);
    setEmailVerified(refreshedUser.emailVerified);

    if (!refreshedUser.emailVerified) {
      setUserProfile(null);
      return {
        user: refreshedUser,
        emailVerified: false,
        profile: null,
      };
    }

    // Force-refresh Firebase ID token so email_verified claim updates immediately for Firestore & API routes.
    await refreshedUser.getIdToken(true);

    const profile = await refreshProfile();
    return {
      user: refreshedUser,
      emailVerified: true,
      profile,
    };
  }, [refreshProfile]);

  const logout = useCallback(async () => {
    await authService.logoutUser();
    setFirebaseUser(null);
    setUserProfile(null);
    setEmailVerified(false);
    setProfileError(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      firebaseUser,
      userProfile,
      emailVerified,
      isLoading,
      isProfileLoading,
      configError: firebaseConfigError,
      profileError,
      refreshAuthAndProfile,
      refreshProfile,
      setUserProfile,
      logout,
    }),
    [
      firebaseUser,
      userProfile,
      emailVerified,
      isLoading,
      isProfileLoading,
      profileError,
      refreshAuthAndProfile,
      refreshProfile,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
