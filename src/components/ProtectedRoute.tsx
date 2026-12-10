import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, MailCheck, RefreshCw } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { authService } from '../services/authService';
import { UserRole } from '../types';
import { ROUTES } from '../utils/routes';
import { BrandLogo } from './BrandLogo';
import { Button } from './Button';
import { ProfileRecoveryForm } from './ProfileRecoveryForm';

interface ProtectedRouteProps {
  allowedRole: UserRole;
}

export function ProtectedRoute({ allowedRole }: ProtectedRouteProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    firebaseUser,
    userProfile,
    emailVerified,
    isLoading,
    isProfileLoading,
    configError,
    profileError,
    refreshAuthAndProfile,
    refreshProfile,
    setUserProfile,
    logout,
  } = useAuth();

  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [isResending, setIsResending] = useState(false);

  if (isLoading || isProfileLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 px-4">
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="h-8 w-8 rounded-full border-2 border-indigo-700 border-t-transparent animate-spin" />
          <p className="text-sm font-medium text-slate-600">
            Verifying your TalentIQ AI session...
          </p>
        </div>
      </div>
    );
  }

  if (configError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="max-w-md w-full rounded-xl border border-red-200 bg-white p-8 space-y-4">
          <div className="flex items-center gap-2.5 text-red-700">
            <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <h1 className="font-display text-lg font-semibold text-slate-900">
              Firebase Configuration Error
            </h1>
          </div>
          <p className="text-sm leading-relaxed text-slate-600">{configError}</p>
          <Button to={ROUTES.HOME} variant="secondary" size="sm">
            Return to Home
          </Button>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <Navigate to={ROUTES.LOGIN} state={{ from: location }} replace />;
  }

  if (!emailVerified) {
    const handleCheckVerification = async () => {
      setActionMessage(null);
      setActionError(null);
      setIsChecking(true);
      try {
        const result = await refreshAuthAndProfile();
        if (!result.emailVerified) {
          setActionError(
            'Your email is still unverified. Open the verification email in your inbox and click the link first.',
          );
        }
      } catch {
        setActionError('Unable to check verification status right now.');
      } finally {
        setIsChecking(false);
      }
    };

    const handleResend = async () => {
      setActionMessage(null);
      setActionError(null);
      setIsResending(true);
      try {
        const res = await authService.resendVerification(firebaseUser);
        if (res.status === 'success') {
          setActionMessage(res.message);
        } else {
          setActionError(res.message);
        }
      } finally {
        setIsResending(false);
      }
    };

    const handleLogout = async () => {
      await logout();
      navigate(ROUTES.LOGIN, { replace: true });
    };

    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center px-4 py-12">
        <div className="mx-auto w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 space-y-6">
          <BrandLogo variant="dark" />
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-indigo-700">
              <MailCheck className="h-5 w-5" aria-hidden="true" />
              <span className="text-xs font-medium uppercase tracking-wide">
                Email Verification Required
              </span>
            </div>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              Verify your email to access your dashboard
            </h1>
            <p className="text-sm leading-relaxed text-slate-600">
              Signed in as <span className="font-medium text-slate-900">{firebaseUser.email}</span>. Click the verification link sent to your inbox before continuing.
            </p>
          </div>

          {actionMessage && (
            <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3.5 text-sm text-indigo-950">
              {actionMessage}
            </div>
          )}

          {actionError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-900">
              {actionError}
            </div>
          )}

          <div className="space-y-3">
            <Button
              type="button"
              variant="primary"
              size="md"
              className="w-full"
              disabled={isChecking}
              onClick={handleCheckVerification}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>{isChecking ? 'Checking...' : "I've Verified My Email"}</span>
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="md"
              className="w-full"
              disabled={isResending}
              onClick={handleResend}
            >
              {isResending ? 'Sending Link...' : 'Resend Verification Email'}
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="md"
              className="w-full"
              onClick={handleLogout}
            >
              Sign Out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (profileError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="max-w-md w-full rounded-xl border border-slate-200 bg-white p-8 space-y-5">
          <div className="flex items-center gap-2.5 text-red-700">
            <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <h1 className="font-display text-lg font-semibold text-slate-900">
              Unable to Load User Profile
            </h1>
          </div>
          <p className="text-sm leading-relaxed text-slate-600">{profileError}</p>
          <div className="flex flex-wrap gap-3">
            <Button type="button" variant="primary" size="sm" onClick={() => void refreshProfile()}>
              Retry
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={async () => {
                await logout();
                navigate(ROUTES.LOGIN, { replace: true });
              }}
            >
              Sign Out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!userProfile) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center px-4 py-12">
        <div className="mx-auto w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 space-y-6">
          <BrandLogo variant="dark" />
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              Complete Your Profile
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Your email ({firebaseUser.email}) is verified, but your Firestore profile document is not saved yet. Complete the details below to continue.
            </p>
          </div>

          <ProfileRecoveryForm
            user={firebaseUser}
            defaultRole={allowedRole}
            onRecovered={(profile) => {
              setUserProfile(profile);
              navigate(
                profile.role === 'recruiter'
                  ? ROUTES.RECRUITER_DASHBOARD
                  : ROUTES.STUDENT_DASHBOARD,
                { replace: true },
              );
            }}
            onSignOut={async () => {
              await logout();
              navigate(ROUTES.LOGIN, { replace: true });
            }}
          />
        </div>
      </div>
    );
  }

  if (userProfile.role !== allowedRole) {
    const targetRoute =
      userProfile.role === 'recruiter'
        ? ROUTES.RECRUITER_DASHBOARD
        : ROUTES.STUDENT_DASHBOARD;
    return <Navigate to={targetRoute} replace />;
  }

  return <Outlet />;
}

export function AdminRoute() {
  const location = useLocation();
  const { firebaseUser, emailVerified, isLoading, userProfile } = useAuth();
  const [adminCheck, setAdminCheck] = useState<'loading' | 'allowed' | 'denied'>('loading');

  useEffect(() => {
    let active = true;
    if (isLoading) return;
    if (!firebaseUser || !emailVerified) {
      setAdminCheck('denied');
      return;
    }

    setAdminCheck('loading');
    (async () => {
      try {
        const token = await firebaseUser.getIdToken();
        const res = await fetch('/api/jobs/sources', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!active) return;
        if (!res.ok) {
          setAdminCheck('denied');
          return;
        }
        const data = (await res.json()) as { isAdmin?: boolean };
        if (active) {
          setAdminCheck(data.isAdmin === true ? 'allowed' : 'denied');
        }
      } catch {
        if (active) setAdminCheck('denied');
      }
    })();

    return () => {
      active = false;
    };
  }, [firebaseUser, emailVerified, isLoading]);

  if (isLoading || (firebaseUser && emailVerified && adminCheck === 'loading')) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 px-4">
        <div className="h-8 w-8 rounded-full border-2 border-indigo-700 border-t-transparent animate-spin" />
        <p className="mt-3 text-sm font-medium text-slate-600">
          Verifying administrator access...
        </p>
      </div>
    );
  }

  if (!firebaseUser) {
    return <Navigate to={ROUTES.LOGIN} state={{ from: location }} replace />;
  }

  if (!emailVerified) {
    return <Navigate to={ROUTES.STUDENT_DASHBOARD} replace />;
  }

  if (adminCheck === 'denied') {
    const fallbackRoute =
      userProfile?.role === 'recruiter'
        ? ROUTES.RECRUITER_DASHBOARD
        : ROUTES.STUDENT_DASHBOARD;
    return <Navigate to={fallbackRoute} replace />;
  }

  return <Outlet />;
}

export function CoordinatorRoute() {
  const location = useLocation();
  const { firebaseUser, emailVerified, isLoading, userProfile } = useAuth();
  const [coordinatorCheck, setCoordinatorCheck] = useState<'loading' | 'allowed' | 'denied'>('loading');

  useEffect(() => {
    let active = true;
    if (isLoading) return;
    if (!firebaseUser || !emailVerified) {
      setCoordinatorCheck('denied');
      return;
    }

    setCoordinatorCheck('loading');
    (async () => {
      try {
        const token = await firebaseUser.getIdToken();
        const res = await fetch('/api/jobs/sources', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!active) return;
        if (!res.ok) {
          setCoordinatorCheck('denied');
          return;
        }
        const data = (await res.json()) as {
          isAdmin?: boolean;
          isPlacementCoordinator?: boolean;
        };
        if (active) {
          setCoordinatorCheck(
            data.isAdmin === true || data.isPlacementCoordinator === true
              ? 'allowed'
              : 'denied',
          );
        }
      } catch {
        if (active) setCoordinatorCheck('denied');
      }
    })();

    return () => {
      active = false;
    };
  }, [firebaseUser, emailVerified, isLoading]);

  if (isLoading || (firebaseUser && emailVerified && coordinatorCheck === 'loading')) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 px-4">
        <div className="h-8 w-8 rounded-full border-2 border-indigo-700 border-t-transparent animate-spin" />
        <p className="mt-3 text-sm font-medium text-slate-600">
          Verifying placement coordinator access...
        </p>
      </div>
    );
  }

  if (!firebaseUser) {
    return <Navigate to={ROUTES.LOGIN} state={{ from: location }} replace />;
  }

  if (!emailVerified) {
    return <Navigate to={ROUTES.STUDENT_DASHBOARD} replace />;
  }

  if (coordinatorCheck === 'denied') {
    const fallbackRoute =
      userProfile?.role === 'recruiter'
        ? ROUTES.RECRUITER_DASHBOARD
        : ROUTES.STUDENT_DASHBOARD;
    return <Navigate to={fallbackRoute} replace />;
  }

  return <Outlet />;
}
