import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { AccountDeletionSection } from '../../components/AccountDeletionSection';
import { Button } from '../../components/Button';
import { CompanyProfileForm } from '../../components/recruiter/CompanyProfileForm';
import { CompanyProfileSummaryCard } from '../../components/recruiter/CompanyProfileSummaryCard';
import { mapFirebaseError } from '../../firebase';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { authService } from '../../services/authService';
import { recruiterService } from '../../services/recruiterService';
import {
  RecruiterCompanyProfileInput,
  RecruiterCompanyProfileRecord,
} from '../../types';

export function RecruiterCompanyProfilePage() {
  useDocumentTitle('Company Profile — TalentIQ AI');
  const {
    userProfile,
    firebaseUser,
    refreshProfile,
    isLoading: isAuthLoading,
    isProfileLoading,
  } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';

  const [companyProfile, setCompanyProfile] =
    useState<RecruiterCompanyProfileRecord | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  const [isSendingReset, setIsSendingReset] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  const loadCompanyProfile = useCallback(async () => {
    if (isAuthLoading || isProfileLoading) {
      return;
    }

    if (!uid) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);
    try {
      const record = await recruiterService.getCompanyProfile(uid);
      setCompanyProfile(record);
      setIsEditing(!record);
    } catch (error) {
      setLoadError(mapFirebaseError(error));
    } finally {
      setIsLoading(false);
    }
  }, [uid, isAuthLoading, isProfileLoading]);

  useEffect(() => {
    void loadCompanyProfile();
  }, [loadCompanyProfile]);

  const handleSaveCompanyProfile = async (
    values: RecruiterCompanyProfileInput,
  ) => {
    if (!uid) return;

    setIsSaving(true);
    setSaveError(null);
    setSaveSuccess(null);

    try {
      const saved = await recruiterService.saveCompanyProfile(uid, values);
      setCompanyProfile(saved);
      setIsEditing(false);
      await refreshProfile();
      setSaveSuccess(
        'Company profile saved in Cloud Firestore.',
      );
    } catch (error) {
      setSaveError(mapFirebaseError(error));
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

  const metrics = recruiterService.buildDashboardMetrics(
    userProfile,
    companyProfile,
  );

  return (
    <DashboardLayout
      pageTitle="Company Profile"
      breadcrumb="Recruiter Workspace / Company Profile"
    >
      <div className="space-y-6">
        {saveSuccess && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
          >
            <CheckCircle2
              className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <p className="leading-relaxed">{saveSuccess}</p>
          </div>
        )}

        {isLoading ? (
          <div
            className="space-y-5"
            aria-label="Loading recruiter company profile"
          >
            <div className="h-44 rounded-xl border border-slate-200 bg-white animate-pulse" />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="h-56 rounded-xl border border-slate-200 bg-white animate-pulse" />
              <div className="h-56 rounded-xl border border-slate-200 bg-white animate-pulse" />
            </div>
          </div>
        ) : loadError ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-5 space-y-3"
          >
            <div className="flex items-start gap-2.5 text-sm text-red-900">
              <AlertCircle
                className="h-4 w-4 text-red-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold">Unable to load company profile</p>
                <p className="mt-1 leading-relaxed">{loadError}</p>
              </div>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void loadCompanyProfile()}
            >
              Retry Loading Profile
            </Button>
          </div>
        ) : (
          <>
            {!companyProfile && (
              <div className="flex items-start gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 text-sm text-indigo-950">
                <Info
                  className="h-4 w-4 text-indigo-700 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <p className="leading-relaxed">
                  Complete your company profile below to reach 100% workspace readiness. Only one canonical company profile document is created per recruiter account.
                </p>
              </div>
            )}

            {isEditing || !companyProfile ? (
              <CompanyProfileForm
                userProfile={userProfile}
                existingProfile={companyProfile}
                isSaving={isSaving}
                saveError={saveError}
                onSubmit={handleSaveCompanyProfile}
                onCancel={
                  companyProfile
                    ? () => {
                        setSaveError(null);
                        setIsEditing(false);
                      }
                    : undefined
                }
              />
            ) : (
              <CompanyProfileSummaryCard
                userProfile={userProfile}
                companyProfile={companyProfile}
                completion={metrics.companyProfileCompletion}
                onEdit={() => {
                  setSaveSuccess(null);
                  setSaveError(null);
                  setIsEditing(true);
                }}
              />
            )}
          </>
        )}

        {/* Security & Password Section */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-4">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Account Security &amp; Password
          </h2>
          <p className="text-sm text-slate-600">
            Send a Firebase password reset link to your verified account email. Role assignment (`recruiter`) is locked at account creation.
          </p>

          {resetMessage && (
            <div
              role="status"
              className="rounded-lg border border-indigo-200 bg-indigo-50 p-3.5 text-sm text-indigo-950"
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
