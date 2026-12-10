import { FormEvent, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff, MailCheck, RefreshCw } from 'lucide-react';
import { AuthLayout } from '../layouts/AuthLayout';
import { Button } from '../components/Button';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useAuth } from '../hooks/useAuth';
import { authService } from '../services/authService';
import { UserRole } from '../types';
import { cn } from '../utils/cn';
import { ROUTES } from '../utils/routes';
import {
  validateCompanyName,
  validateConfirmPassword,
  validateEmail,
  validateFullName,
  validateInstitution,
  validatePassword,
} from '../utils/validation';

interface RegisterErrors {
  fullName?: string;
  email?: string;
  institution?: string;
  companyName?: string;
  password?: string;
  confirmPassword?: string;
}

export function RegisterPage() {
  useDocumentTitle('Create Account — TalentIQ AI');

  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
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

  const initialRoleParam = searchParams.get('role');
  const [role, setRole] = useState<UserRole>(
    initialRoleParam === 'recruiter' ? 'recruiter' : 'student',
  );

  useEffect(() => {
    if (initialRoleParam === 'recruiter' || initialRoleParam === 'student') {
      setRole(initialRoleParam);
    }
  }, [initialRoleParam]);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [institution, setInstitution] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [errors, setErrors] = useState<RegisterErrors>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [pendingStep, setPendingStep] = useState<'none' | 'verify_email' | 'profile_recovery'>(
    'none',
  );
  const [isResending, setIsResending] = useState(false);
  const [isCheckingVerification, setIsCheckingVerification] = useState(false);
  const [isRetryingProfile, setIsRetryingProfile] = useState(false);

  if (!isAuthLoading && firebaseUser && emailVerified && userProfile && pendingStep === 'none') {
    const target =
      userProfile.role === 'recruiter'
        ? ROUTES.RECRUITER_DASHBOARD
        : ROUTES.STUDENT_DASHBOARD;
    return <Navigate to={target} replace />;
  }

  const hasActiveUnverifiedSession =
    !isAuthLoading &&
    !isSubmitting &&
    pendingStep === 'none' &&
    Boolean(firebaseUser) &&
    !emailVerified;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    if (configError) {
      setErrorMessage(configError);
      return;
    }

    const fullNameError = validateFullName(fullName);
    const emailError = validateEmail(email);
    const institutionError = role === 'student' ? validateInstitution(institution) : null;
    const companyError = role === 'recruiter' ? validateCompanyName(companyName) : null;
    const passwordError = validatePassword(password, true);
    const confirmError = validateConfirmPassword(password, confirmPassword);

    if (
      fullNameError ||
      emailError ||
      institutionError ||
      companyError ||
      passwordError ||
      confirmError
    ) {
      setErrors({
        fullName: fullNameError ?? undefined,
        email: emailError ?? undefined,
        institution: institutionError ?? undefined,
        companyName: companyError ?? undefined,
        password: passwordError ?? undefined,
        confirmPassword: confirmError ?? undefined,
      });
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      const result = await authService.registerUser({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        confirmPassword,
        role,
        institution: role === 'student' ? institution.trim() : '',
        companyName: role === 'recruiter' ? companyName.trim() : '',
      });

      if (result.status === 'error') {
        setErrorMessage(result.message);
        return;
      }

      if (result.status === 'profile_pending') {
        setStatusMessage(result.message);
        setPendingStep('profile_recovery');
        return;
      }

      if (result.data?.profile) {
        setUserProfile(result.data.profile);
      }
      setStatusMessage(result.message);
      setPendingStep('verify_email');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRetryProfileSave = async () => {
    if (!firebaseUser) {
      setErrorMessage('No active authentication session found. Please sign in to finish setup.');
      return;
    }

    setErrorMessage(null);
    setStatusMessage(null);
    setIsRetryingProfile(true);

    try {
      const result = await authService.completePendingProfile(
        firebaseUser,
        {
          fullName: fullName.trim() || firebaseUser.displayName || 'TalentIQ User',
          role,
          institution: role === 'student' ? institution.trim() : '',
          companyName: role === 'recruiter' ? companyName.trim() : '',
        },
        true,
      );

      if (result.status === 'success' && result.data) {
        setUserProfile(result.data);
        if (firebaseUser.emailVerified) {
          navigate(
            result.data.role === 'recruiter'
              ? ROUTES.RECRUITER_DASHBOARD
              : ROUTES.STUDENT_DASHBOARD,
            { replace: true },
          );
        } else {
          setStatusMessage(
            'Your Firestore profile has been saved. Please verify your email address before accessing your dashboard.',
          );
          setPendingStep('verify_email');
        }
      } else {
        setErrorMessage(result.message);
      }
    } finally {
      setIsRetryingProfile(false);
    }
  };

  const handleResendVerification = async () => {
    if (!firebaseUser) {
      setErrorMessage('Sign in first to resend the verification email.');
      return;
    }

    setErrorMessage(null);
    setIsResending(true);
    try {
      const res = await authService.resendVerification(firebaseUser);
      if (res.status === 'success') {
        setStatusMessage(res.message);
      } else {
        setErrorMessage(res.message);
      }
    } finally {
      setIsResending(false);
    }
  };

  const handleCheckVerification = async () => {
    setErrorMessage(null);
    setIsCheckingVerification(true);
    try {
      const result = await refreshAuthAndProfile();
      if (!result.emailVerified) {
        setErrorMessage(
          'Your email is not verified yet. Please click the verification link in your inbox and try again.',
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
        setPendingStep('profile_recovery');
      }
    } catch {
      setErrorMessage('Unable to verify status right now. Please try again.');
    } finally {
      setIsCheckingVerification(false);
    }
  };

  if (
    pendingStep === 'verify_email' ||
    pendingStep === 'profile_recovery' ||
    hasActiveUnverifiedSession
  ) {
    const isRecovery = pendingStep === 'profile_recovery';
    const effectiveStatusMessage =
      statusMessage ??
      (hasActiveUnverifiedSession
        ? 'You are currently signed in with an unverified email address. Verify your inbox link or resend the verification email below before accessing your dashboard.'
        : null);

    return (
      <AuthLayout
        title={isRecovery ? 'Complete your profile setup' : 'Verify your email address'}
        subtitle={
          isRecovery
            ? 'Your account was created, and you can retry saving your Firestore profile safely without creating a duplicate account.'
            : 'Click the verification link sent to your email before signing in to your TalentIQ AI dashboard.'
        }
      >
        <div className="space-y-5">
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-5 space-y-2">
            <div className="flex items-center gap-2 text-indigo-800">
              <MailCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="font-display text-sm font-semibold">
                {firebaseUser?.email ?? email}
              </span>
            </div>
            {effectiveStatusMessage && (
              <p className="text-sm leading-relaxed text-slate-700">
                {effectiveStatusMessage}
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

          <div className="space-y-3">
            {isRecovery ? (
              <Button
                type="button"
                variant="primary"
                size="md"
                disabled={isRetryingProfile}
                onClick={handleRetryProfileSave}
                className="w-full"
              >
                {isRetryingProfile ? 'Saving Profile...' : 'Retry Saving Firestore Profile'}
              </Button>
            ) : (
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
                  {isCheckingVerification ? 'Checking Status...' : "I've Verified My Email"}
                </span>
              </Button>
            )}

            <Button
              type="button"
              variant="secondary"
              size="md"
              disabled={isResending}
              onClick={handleResendVerification}
              className="w-full"
            >
              {isResending ? 'Sending Verification Email...' : 'Resend Verification Email'}
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="md"
              onClick={async () => {
                await logout();
                navigate(ROUTES.LOGIN);
              }}
              className="w-full"
            >
              Continue to Sign In
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="md"
              onClick={async () => {
                await logout();
                setPendingStep('none');
                setStatusMessage(null);
                setErrorMessage(null);
              }}
              className="w-full text-slate-600"
            >
              Sign Out &amp; Register Another Account
            </Button>
          </div>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Create your TalentIQ AI account"
      subtitle="Select your workspace role to register with Firebase Authentication and Cloud Firestore."
    >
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
          <span className="block text-sm font-medium text-slate-800 mb-2">
            Account Role
          </span>
          <div
            role="group"
            aria-label="Account Role"
            className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-1.5 rounded-lg bg-slate-100 p-1 border border-slate-200"
          >
            <button
              type="button"
              onClick={() => {
                setRole('student');
                setErrors((prev) => ({ ...prev, companyName: undefined }));
              }}
              className={cn(
                'min-h-10 rounded-md px-3 py-2 text-sm font-medium text-center transition-colors duration-150 cursor-pointer sm:whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600',
                role === 'student'
                  ? 'bg-white text-indigo-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900',
              )}
              aria-pressed={role === 'student'}
            >
              Student / Candidate
            </button>
            <button
              type="button"
              onClick={() => {
                setRole('recruiter');
                setErrors((prev) => ({ ...prev, institution: undefined }));
              }}
              className={cn(
                'min-h-10 rounded-md px-3 py-2 text-sm font-medium text-center transition-colors duration-150 cursor-pointer sm:whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600',
                role === 'recruiter'
                  ? 'bg-white text-indigo-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900',
              )}
              aria-pressed={role === 'recruiter'}
            >
              Recruiter / Team
            </button>
          </div>
        </div>

        <div>
          <label
            htmlFor="register-name"
            className="block text-sm font-medium text-slate-800 mb-1.5"
          >
            Full Name
          </label>
          <input
            id="register-name"
            name="fullName"
            type="text"
            autoComplete="name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Alex Rivera"
            aria-invalid={Boolean(errors.fullName)}
            aria-describedby={errors.fullName ? 'register-name-error' : undefined}
            className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
          {errors.fullName && (
            <p id="register-name-error" className="mt-1.5 text-xs text-red-700">
              {errors.fullName}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="register-email"
            className="block text-sm font-medium text-slate-800 mb-1.5"
          >
            {role === 'recruiter' ? 'Work Email Address' : 'Email Address'}
          </label>
          <input
            id="register-email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={role === 'recruiter' ? 'alex@company.com' : 'alex@university.edu'}
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'register-email-error' : undefined}
            className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
          {errors.email && (
            <p id="register-email-error" className="mt-1.5 text-xs text-red-700">
              {errors.email}
            </p>
          )}
        </div>

        {role === 'student' ? (
          <div>
            <label
              htmlFor="register-institution"
              className="block text-sm font-medium text-slate-800 mb-1.5"
            >
              University or Institution
            </label>
            <input
              id="register-institution"
              name="institution"
              type="text"
              autoComplete="organization"
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
              placeholder="State University of Technology"
              aria-invalid={Boolean(errors.institution)}
              aria-describedby={
                errors.institution ? 'register-institution-error' : undefined
              }
              className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            />
            {errors.institution && (
              <p id="register-institution-error" className="mt-1.5 text-xs text-red-700">
                {errors.institution}
              </p>
            )}
          </div>
        ) : (
          <div>
            <label
              htmlFor="register-company"
              className="block text-sm font-medium text-slate-800 mb-1.5"
            >
              Company Name
            </label>
            <input
              id="register-company"
              name="companyName"
              type="text"
              autoComplete="organization"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Northstar Systems Inc."
              aria-invalid={Boolean(errors.companyName)}
              aria-describedby={errors.companyName ? 'register-company-error' : undefined}
              className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            />
            {errors.companyName && (
              <p id="register-company-error" className="mt-1.5 text-xs text-red-700">
                {errors.companyName}
              </p>
            )}
          </div>
        )}

        <div>
          <label
            htmlFor="register-password"
            className="block text-sm font-medium text-slate-800 mb-1.5"
          >
            Password
          </label>
          <div className="relative">
            <input
              id="register-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters with letters & numbers"
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? 'register-password-error' : undefined}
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
            <p id="register-password-error" className="mt-1.5 text-xs text-red-700">
              {errors.password}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="register-confirm-password"
            className="block text-sm font-medium text-slate-800 mb-1.5"
          >
            Confirm Password
          </label>
          <input
            id="register-confirm-password"
            name="confirmPassword"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Re-enter your password"
            aria-invalid={Boolean(errors.confirmPassword)}
            aria-describedby={
              errors.confirmPassword ? 'register-confirm-password-error' : undefined
            }
            className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
          {errors.confirmPassword && (
            <p
              id="register-confirm-password-error"
              className="mt-1.5 text-xs text-red-700"
            >
              {errors.confirmPassword}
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
          {isSubmitting ? 'Creating Account...' : 'Create Account'}
        </Button>

        <p className="text-center text-sm text-slate-600 pt-2">
          Already have an account?{' '}
          <Link
            to={ROUTES.LOGIN}
            className="font-medium text-indigo-700 hover:text-indigo-900 underline underline-offset-4"
          >
            Sign in
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
