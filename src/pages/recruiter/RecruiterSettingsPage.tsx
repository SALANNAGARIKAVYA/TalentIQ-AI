import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Bell,
  CalendarClock,
  CheckCircle2,
  Lock,
  Save,
} from 'lucide-react';
import { AccountDeletionSection } from '../../components/AccountDeletionSection';
import { Button } from '../../components/Button';
import { mapFirebaseError } from '../../firebase';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { authService } from '../../services/authService';
import {
  INTERVIEW_MODE_OPTIONS,
  buildDefaultRecruiterSettings,
  recruiterSettingsService,
  type RecruiterInterviewMode,
} from '../../services/recruiterSettingsService';
import { ROUTES } from '../../utils/routes';

export function RecruiterSettingsPage() {
  useDocumentTitle('Workspace Settings — TalentIQ AI');
  const {
    userProfile,
    firebaseUser,
    isLoading: isAuthLoading,
    isProfileLoading,
  } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';

  const [newApplicationAlerts, setNewApplicationAlerts] = useState(true);
  const [interviewReminderAlerts, setInterviewReminderAlerts] = useState(true);
  const [weeklyPipelineDigest, setWeeklyPipelineDigest] = useState(false);
  const [defaultInterviewMode, setDefaultInterviewMode] =
    useState<RecruiterInterviewMode>('Video');
  const [defaultInterviewDurationMinutes, setDefaultInterviewDurationMinutes] =
    useState(45);
  const [autoIncludeCompanyOverview, setAutoIncludeCompanyOverview] =
    useState(true);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  const [isSendingReset, setIsSendingReset] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    if (isAuthLoading || isProfileLoading) return;
    if (!uid) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);
    try {
      const settings = await recruiterSettingsService.getSettings(uid);
      setNewApplicationAlerts(settings.newApplicationAlerts);
      setInterviewReminderAlerts(settings.interviewReminderAlerts);
      setWeeklyPipelineDigest(settings.weeklyPipelineDigest);
      setDefaultInterviewMode(settings.defaultInterviewMode);
      setDefaultInterviewDurationMinutes(settings.defaultInterviewDurationMinutes);
      setAutoIncludeCompanyOverview(settings.autoIncludeCompanyOverview);
    } catch (error) {
      const defaults = buildDefaultRecruiterSettings(uid);
      setNewApplicationAlerts(defaults.newApplicationAlerts);
      setInterviewReminderAlerts(defaults.interviewReminderAlerts);
      setWeeklyPipelineDigest(defaults.weeklyPipelineDigest);
      setDefaultInterviewMode(defaults.defaultInterviewMode);
      setDefaultInterviewDurationMinutes(defaults.defaultInterviewDurationMinutes);
      setAutoIncludeCompanyOverview(defaults.autoIncludeCompanyOverview);
      setLoadError(mapFirebaseError(error));
    } finally {
      setIsLoading(false);
    }
  }, [uid, isAuthLoading, isProfileLoading]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSaveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!uid) return;

    setIsSaving(true);
    setSaveError(null);
    setSaveSuccess(null);

    try {
      const duration = Math.min(
        240,
        Math.max(15, Math.round(Number(defaultInterviewDurationMinutes) || 45)),
      );
      const saved = await recruiterSettingsService.saveSettings(uid, {
        newApplicationAlerts,
        interviewReminderAlerts,
        weeklyPipelineDigest,
        defaultInterviewMode,
        defaultInterviewDurationMinutes: duration,
        autoIncludeCompanyOverview,
      });
      setDefaultInterviewDurationMinutes(saved.defaultInterviewDurationMinutes);
      setSaveSuccess('Recruiter workspace settings saved in Cloud Firestore.');
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : 'Unable to save workspace settings.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handlePasswordReset = async () => {
    const email = userProfile?.email || firebaseUser?.email;
    if (!email) return;

    setResetMessage(null);
    setIsSendingReset(true);
    try {
      const res = await authService.sendPasswordReset(email);
      setResetMessage(res.message);
    } finally {
      setIsSendingReset(false);
    }
  };

  return (
    <DashboardLayout
      pageTitle="Workspace Settings"
      breadcrumb="Recruiter Workspace / Settings"
    >
      <div className="max-w-3xl space-y-6">
        {loadError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 p-4 text-sm text-red-900 dark:text-red-200"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <p>{loadError}</p>
          </div>
        )}

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-7 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Notification &amp; Hiring Defaults
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                Configure inbound alert preferences and default interview parameters persisted in `users/{uid || 'uid'}/recruiterSettings/default`.
              </p>
            </div>
            <Link
              to={ROUTES.RECRUITER_PROFILE}
              className="text-xs font-medium text-indigo-700 dark:text-indigo-400 hover:underline underline-offset-4 shrink-0"
            >
              Open Company Profile
            </Link>
          </div>

          {isLoading ? (
            <div className="space-y-3">
              <div className="h-12 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
              <div className="h-12 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
            </div>
          ) : (
            <form onSubmit={(e) => void handleSaveSettings(e)} className="space-y-6">
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Bell className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                  <span>Hiring Pipeline Alerts</span>
                </h3>

                <label className="flex items-start gap-3 rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newApplicationAlerts}
                    onChange={(e) => setNewApplicationAlerts(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                  />
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      New candidate application alerts
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Receive workspace notifications when eligible candidates apply to your published jobs.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-3 rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={interviewReminderAlerts}
                    onChange={(e) => setInterviewReminderAlerts(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                  />
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      Interview stage reminders
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Highlight shortlisted candidates advancing to Interview or Assessment stages.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-3 rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={weeklyPipelineDigest}
                    onChange={(e) => setWeeklyPipelineDigest(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                  />
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      Weekly pipeline summary digest
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Opt in to periodic hiring conversion and job expiry summaries.
                    </p>
                  </div>
                </label>
              </div>

              <div className="space-y-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                  <span>Interview &amp; Requisition Defaults</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="recruiter-interview-mode"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Default Interview Mode
                    </label>
                    <select
                      id="recruiter-interview-mode"
                      value={defaultInterviewMode}
                      onChange={(e) =>
                        setDefaultInterviewMode(e.target.value as RecruiterInterviewMode)
                      }
                      className="w-full min-h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    >
                      {INTERVIEW_MODE_OPTIONS.map((mode) => (
                        <option key={mode} value={mode}>
                          {mode}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="recruiter-interview-duration"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Default Duration (15–240 mins)
                    </label>
                    <input
                      id="recruiter-interview-duration"
                      type="number"
                      min={15}
                      max={240}
                      value={defaultInterviewDurationMinutes}
                      onChange={(e) =>
                        setDefaultInterviewDurationMinutes(Number(e.target.value))
                      }
                      className="w-full min-h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                    />
                  </div>
                </div>

                <label className="flex items-start gap-3 rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoIncludeCompanyOverview}
                    onChange={(e) =>
                      setAutoIncludeCompanyOverview(e.target.checked)
                    }
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                  />
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      Auto-include organization overview in new job postings
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Pre-fills company details from your Company Profile when creating job requisitions.
                    </p>
                  </div>
                </label>
              </div>

              {saveError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 p-3.5 text-sm text-red-900 dark:text-red-200"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <p>{saveError}</p>
                </div>
              )}

              {saveSuccess && (
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 p-3.5 text-sm text-emerald-900 dark:text-emerald-200"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <p>{saveSuccess}</p>
                </div>
              )}

              <div>
                <Button type="submit" variant="primary" size="md" disabled={isSaving}>
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>{isSaving ? 'Saving Settings...' : 'Save Workspace Settings'}</span>
                </Button>
              </div>
            </form>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-7 space-y-4">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Password &amp; Access Security
            </h2>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Send a Firebase password reset link to <span className="font-medium">{userProfile?.email}</span>. Role (`recruiter`) is locked for security.
          </p>
          {resetMessage && (
            <div
              role="status"
              className="rounded-lg border border-indigo-200 dark:border-indigo-900 bg-indigo-50 dark:bg-indigo-950/50 p-3.5 text-sm text-indigo-950 dark:text-indigo-200"
            >
              {resetMessage}
            </div>
          )}
          <div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isSendingReset}
              onClick={() => void handlePasswordReset()}
            >
              {isSendingReset ? 'Sending Reset Email...' : 'Send Password Reset Email'}
            </Button>
          </div>
        </section>

        <AccountDeletionSection />
      </div>
    </DashboardLayout>
  );
}
