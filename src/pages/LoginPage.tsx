import { FormEvent, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, MailCheck, RefreshCw } from 'lucide-react';
import { AuthLayout } from '../layouts/AuthLayout';
import { Button } from '../components/Button';
import { ProfileRecoveryForm } from '../components/ProfileRecoveryForm';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useAuth } from '../hooks/useAuth';
import { authService } from '../services/authService';
import { ROUTES } from '../utils/routes';
import { validateEmail, validatePassword } from '../utils/validation';

interface LoginErrors {
  email?: string;
  password?: string;
}

export function LoginPage() {
  useDocumentTitle('Sign In — TalentIQ AI');

  const navigate = useNavigate();
  const {
    firebaseUser,
    userProfile,
    emailVerified,
    isLoading: isAuthLoading,
    configError,
    refreshAuthAndProfile,
    setUserProfile,
    logout,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<LoginErrors>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetSuccess, setResetSuccess] = useState<string | null>(null);

  const [isResendingVerification, setIsResendingVerification] = useState(false);
  const [isCheckingVerification, setIsCheckingVerification] = useState(false);
  const [needsProfileRecovery, setNeedsProfileRecovery] = useState(false);

  if (!isAuthLoading && firebaseUser && emailVerified && userProfile) {
    const targetRoute =
      userProfile.role === 'recruiter'
        ? ROUTES.RECRUITER_DASHBOARD
        : ROUTES.STUDENT_DASHBOARD;
    return <Navigate to={targetRoute} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    if (configError) {
      setErrorMessage(configError);
      return;
    }

    const emailError = validateEmail(email);
    const passwordError = validatePassword(password, false);

    if (emailError || passwordError) {
      setErrors({
        email: emailError ?? undefined,
        password: passwordError ?? undefined,
      });
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      const result = await authService.loginUser({
        email: email.trim(),
        password,
      });

      if (result.status === 'error') {
        setErrorMessage(result.message);
        return;
      }

      if (result.status === 'verification_required') {
        setInfoMessage(result.message);
        return;
      }

      if (result.status === 'profile_pending') {
        setInfoMessage(result.message);
        setNeedsProfileRecovery(true);
        return;
      }

      if (result.status === 'success' && result.data?.profile) {
        setUserProfile(result.data.profile);
        navigate(
          result.data.profile.role === 'recruiter'
            ? ROUTES.RECRUITER_DASHBOARD
            : ROUTES.STUDENT_DASHBOARD,
          { replace: true },
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePasswordReset = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setResetError(null);
    setResetSuccess(null);

    const emailValidation = validateEmail(resetEmail);
    if (emailValidation) {
      setResetError(emailValidation);
      return;
    }

    setIsSendingReset(true);
    try {
      const res = await authService.sendPasswordReset(resetEmail);
      if (res.status === 'success') {
        setResetSuccess(res.message);
      } else {
        setResetError(res.message);
      }
    } finally {
      setIsSendingReset(false);
    }
  };

  const handleResendVerification = async () => {
    if (!firebaseUser) return;
    setErrorMessage(null);
    setInfoMessage(null);
    setIsResendingVerification(true);
    try {
      const res = await authService.resendVerification(firebaseUser);
      if (res.status === 'success') {
        setInfoMessage(res.message);
      } else {
        setErrorMessage(res.message);
      }
    } finally {
      setIsResendingVerification(false);
    }
  };

  const handleCheckVerification = async () => {
    setErrorMessage(null);
    setInfoMessage(null);
    setIsCheckingVerification(true);
    try {
      const result = await refreshAuthAndProfile();
      if (!result.emailVerified) {
        setErrorMessage(
          'Your email is not verified yet. Open the verification link in your inbox and try again.',
        );
        return;
      }

      if (result.profile) {
        navigate(
          result.profile.role === 'recruiter'
            ? ROUTES.RECRUITER_DASHBOARD
            : ROUTES.STUDENT_DASHBOARD,
          { replace: true },
        );
      } else {
        setNeedsProfileRecovery(true);
      }
    } catch {
      setErrorMessage('Unable to refresh verification status right now.');
    } finally {
      setIsCheckingVerification(false);
    }
  };

  if (!isAuthLoading && firebaseUser && emailVerified && !userProfile && needsProfileRecovery) {
    return (
      <AuthLayout
        title="Complete your profile"
        subtitle="Your email is verified. Finish saving your profile to access your dashboard."
      >
        <ProfileRecoveryForm
          user={firebaseUser}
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
            setNeedsProfileRecovery(false);
            await logout();
          }}
        />
      </AuthLayout>
    );
  }

  if (!isAuthLoading && firebaseUser && !emailVerified) {
    return (
      <AuthLayout
        title="Email verification required"
        subtitle="Verify your email address before accessing your student or recruiter dashboard."
      >
        <div className="space-y-5">
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-5 space-y-2">
            <div className="flex items-center gap-2 text-indigo-800">
              <MailCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="font-display text-sm font-semibold">
                {firebaseUser.email}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-slate-700">
              {infoMessage ??
                'Your account is signed in, but your email has not been verified yet. Click the verification link sent to your inbox.'}
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-900"
            >
              <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="leading-relaxed">{errorMessage}</p>
            </div>
          )}

          <div className="space-y-3">
            <Button
              type="button"
              variant="primary"
              size="md"
              disabled={isCheckingVerification}
              onClick={handleCheckVerification}
              className="w-full"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>
                {isCheckingVerification ? 'Checking Verification...' : "I've Verified My Email"}
              </span>
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="md"
              disabled={isResendingVerification}
              onClick={handleResendVerification}
              className="w-full"
            >
              {isResendingVerification
                ? 'Sending Link...'
                : 'Resend Verification Email'}
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="md"
              onClick={async () => {
                setInfoMessage(null);
                setErrorMessage(null);
                await logout();
              }}
              className="w-full"
            >
              Use a Different Account
            </Button>
          </div>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Sign in to TalentIQ AI"
      subtitle="Access your student career profile or recruiter hiring workspace."
    >
      {showForgotPassword ? (
        <form onSubmit={handlePasswordReset} noValidate className="space-y-5">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
            Enter your registered email address and we will send a Firebase password reset link.
          </div>

          <div>
            <label
              htmlFor="reset-email"
              className="block text-sm font-medium text-slate-800 mb-1.5"
            >
              Registered Email Address
            </label>
            <input
              id="reset-email"
              type="email"
              autoComplete="email"
              value={resetEmail}
              onChange={(e) => setResetEmail(e.target.value)}
              placeholder="name@university.edu"
              className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            />
          </div>

          {resetError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-900"
            >
              <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="leading-relaxed">{resetError}</p>
            </div>
          )}

          {resetSuccess && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900"
            >
              <CheckCircle2
                className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <p className="leading-relaxed">{resetSuccess}</p>
            </div>
          )}

          <div className="space-y-3">
            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={isSendingReset}
              className="w-full"
            >
              {isSendingReset ? 'Sending Reset Link...' : 'Send Password Reset Email'}
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => {
                setShowForgotPassword(false);
                setResetError(null);
                setResetSuccess(null);
              }}
              className="w-full"
            >
              Back to Sign In
            </Button>
          </div>
        </form>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          {configError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-900"
            >
              <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="leading-relaxed">{configError}</p>
            </div>
          )}

          <div>
            <label
              htmlFor="login-email"
              className="block text-sm font-medium text-slate-800 mb-1.5"
            >
              Work or Academic Email
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@university.edu"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'login-email-error' : undefined}
              className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            />
            {errors.email && (
              <p id="login-email-error" className="mt-1.5 text-xs text-red-700">
                {errors.email}
              </p>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="login-password"
                className="block text-sm font-medium text-slate-800"
              >
                Password
              </label>
              <button
                type="button"
                onClick={() => {
                  setResetEmail(email.trim());
                  setShowForgotPassword(true);
                }}
                className="text-xs font-medium text-indigo-700 hover:text-indigo-900 underline underline-offset-4 cursor-pointer"
              >
                Forgot password?
              </button>
            </div>
            <div className="relative">
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? 'login-password-error' : undefined}
                className="w-full min-h-11 rounded-lg border border-slate-300 bg-white pl-3.5 pr-11 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {errors.password && (
              <p id="login-password-error" className="mt-1.5 text-xs text-red-700">
                {errors.password}
              </p>
            )}
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-900"
            >
              <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="leading-relaxed">{errorMessage}</p>
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            size="md"
            disabled={isSubmitting}
            className="w-full"
          >
            {isSubmitting ? 'Signing In...' : 'Sign In'}
          </Button>

          <p className="text-center text-sm text-slate-600 pt-2">
            New to TalentIQ AI?{' '}
            <Link
              to={ROUTES.REGISTER}
              className="font-medium text-indigo-700 hover:text-indigo-900 underline underline-offset-4"
            >
              Create an account
            </Link>
          </p>
        </form>
      )}
    </AuthLayout>
  );
}
