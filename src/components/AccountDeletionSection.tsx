import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { Button } from './Button';
import { useAuth } from '../hooks/useAuth';
import { authService } from '../services/authService';
import { ROUTES } from '../utils/routes';

export function AccountDeletionSection() {
  const { firebaseUser, userProfile } = useAuth();
  const navigate = useNavigate();

  const [isExpanded, setIsExpanded] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!firebaseUser || !userProfile) {
    return null;
  }

  const handleDeleteAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (!confirmChecked) {
      setError('Please check the confirmation box before deleting your account.');
      return;
    }

    if (!password) {
      setError('Please enter your current password to verify your identity.');
      return;
    }

    setIsDeleting(true);
    try {
      const result = await authService.reauthenticateAndDeleteAccount(
        firebaseUser,
        password,
        userProfile.role,
      );

      if (result.status !== 'success') {
        setError(result.message);
        return;
      }

      navigate(ROUTES.HOME, { replace: true });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <section
      aria-labelledby="delete-account-heading"
      className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <h2
              id="delete-account-heading"
              className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              Delete Account
            </h2>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
            {userProfile.role === 'recruiter'
              ? 'Permanently delete your recruiter account, company profile, workspace settings, notifications, and draft job postings. Published jobs are closed automatically to protect active applicants.'
              : 'Permanently delete your student account, universal profile, saved jobs, resume analyses, roadmaps, mock interviews, coding progress, and career assistant history.'}
          </p>
        </div>

        {!isExpanded && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              setError(null);
              setIsExpanded(true);
            }}
            className="shrink-0 border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/50"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Delete Account</span>
          </Button>
        )}
      </div>

      {isExpanded && (
        <form
          onSubmit={(e) => void handleDeleteAccount(e)}
          noValidate
          className="rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50/60 dark:bg-rose-950/30 p-4 sm:p-5 space-y-4"
        >
          <p className="text-xs font-medium text-rose-900 dark:text-rose-200">
            This action cannot be undone. Re-enter your password to remove your Firebase authentication login and workspace records.
          </p>

          <div>
            <label
              htmlFor="delete-account-password"
              className="block text-xs font-medium text-slate-800 dark:text-slate-200 mb-1"
            >
              Current Password ({userProfile.email})
            </label>
            <input
              id="delete-account-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter current password"
              disabled={isDeleting}
              className="w-full max-w-md min-h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-rose-600 focus:outline-none focus:ring-2 focus:ring-rose-600/20"
            />
          </div>

          <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmChecked}
              onChange={(e) => setConfirmChecked(e.target.checked)}
              disabled={isDeleting}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-600"
            />
            <span>
              I understand this permanently deletes my TalentIQ AI account and removes my personal workspace data.
            </span>
          </label>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 px-3 py-2.5 text-xs text-red-900 dark:text-red-200"
            >
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={isDeleting}
              className="bg-rose-700 hover:bg-rose-800 focus-visible:ring-rose-700"
            >
              {isDeleting ? 'Deleting Account...' : 'Permanently Delete My Account'}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isDeleting}
              onClick={() => {
                setIsExpanded(false);
                setPassword('');
                setConfirmChecked(false);
                setError(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
