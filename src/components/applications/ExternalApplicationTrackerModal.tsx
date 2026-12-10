import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ClipboardCopy,
  ExternalLink,
  Info,
  Sparkles,
  X,
} from 'lucide-react';
import { Button } from '../Button';
import { AiApplicationAssistantModal } from './AiApplicationAssistantModal';
import { EXTERNAL_APPLICATION_STATUSES } from '../../schemas/applicationSchema';
import { buildProfileQuickSummaryText } from '../../schemas/marketplaceSchema';
import { applicationService } from '../../services/applicationService';
import { universalProfileService } from '../../services/universalProfileService';
import type {
  ExternalApplicationStatus,
  ExternalTrackedApplicationRecord,
  PublicExternalJobDto,
  UniversalStudentProfileRecord,
} from '../../types';
import { useAuth } from '../../hooks/useAuth';

interface ExternalApplicationTrackerModalProps {
  job: PublicExternalJobDto;
  existingRecord?: ExternalTrackedApplicationRecord | null;
  universalProfile?: UniversalStudentProfileRecord | null;
  onClose: () => void;
  onSaved: (record: ExternalTrackedApplicationRecord) => void;
}

export function ExternalApplicationTrackerModal({
  job,
  existingRecord,
  universalProfile: propProfile,
  onClose,
  onSaved,
}: ExternalApplicationTrackerModalProps) {
  const { userProfile, firebaseUser } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';

  const [loadedProfile, setLoadedProfile] =
    useState<UniversalStudentProfileRecord | null>(propProfile ?? null);
  const [showAiAssistant, setShowAiAssistant] = useState(false);
  const [copiedProfile, setCopiedProfile] = useState(false);

  const [status, setStatus] = useState<ExternalApplicationStatus>(
    existingRecord?.status ?? 'Redirected to Official Site',
  );
  const [notes, setNotes] = useState(existingRecord?.notes ?? '');
  const [appliedDate, setAppliedDate] = useState(() => {
    const ms = existingRecord?.appliedAtMs;
    if (!ms) return '';
    return new Date(ms).toISOString().slice(0, 10);
  });
  const [redirectConfirmed, setRedirectConfirmed] = useState(
    Boolean(existingRecord?.redirectedAtMs),
  );
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!uid || propProfile !== undefined) return;
    universalProfileService
      .getUniversalProfile(uid)
      .then((prof) => {
        if (active && prof) setLoadedProfile(prof);
      })
      .catch(() => {
        // Non-blocking fallback
      });
    return () => {
      active = false;
    };
  }, [uid, propProfile]);

  const quickSummaryText = useMemo(() => {
    const name = loadedProfile?.fullName || userProfile?.fullName || '';
    const email = loadedProfile?.email || userProfile?.email || '';
    if (!name && !email) return '';
    return buildProfileQuickSummaryText({
      fullName: name,
      email,
      university: loadedProfile?.university || userProfile?.institution || '',
      degreeSpecialization: loadedProfile?.degreeSpecialization || '',
      graduationYear: loadedProfile?.graduationYear ?? null,
      cgpa: loadedProfile?.cgpa ?? null,
      cgpaScale: loadedProfile?.cgpaScale ?? '10',
      technicalSkills: loadedProfile?.technicalSkills ?? [],
      portfolioUrl: loadedProfile?.portfolioUrl ?? '',
      githubUrl: loadedProfile?.githubUrl ?? '',
      linkedInUrl: loadedProfile?.linkedInUrl ?? '',
    });
  }, [loadedProfile, userProfile]);

  const handleCopyQuickProfile = async () => {
    if (!quickSummaryText) return;
    try {
      await navigator.clipboard.writeText(quickSummaryText);
      setCopiedProfile(true);
      setTimeout(() => setCopiedProfile(false), 2500);
    } catch {
      setError('Clipboard copy was blocked by your browser.');
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!uid) return;
    setIsSaving(true);
    setError(null);

    try {
      const appliedAtMs = appliedDate ? Date.parse(`${appliedDate}T12:00:00Z`) : null;
      const saved = await applicationService.upsertExternalTrackedApplication(uid, {
        jobId: job.jobId,
        source: job.source,
        sourceLabel: job.sourceLabel,
        jobTitle: job.title,
        companyName: job.companyName,
        location: job.location,
        employmentType: job.employmentType,
        workplaceType: job.workplaceType,
        applicationUrl: job.applicationUrl,
        status,
        notes,
        redirectedAtMs: redirectConfirmed
          ? existingRecord?.redirectedAtMs ?? Date.now()
          : existingRecord?.redirectedAtMs ?? null,
        appliedAtMs: Number.isFinite(appliedAtMs) ? appliedAtMs : null,
      });
      onSaved(saved);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to save external application tracker entry.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Apply on Official Site: ${job.title}`}
    >
      <div className="my-8 w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-indigo-700">
              Official External Website &middot; {job.sourceLabel}
            </p>
            <h2 className="font-display text-lg font-bold text-slate-900 truncate">
              {job.title} — {job.companyName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close external application dialog"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSave(e)} className="p-6 space-y-5">
          <div className="rounded-lg border border-sky-200 bg-sky-50 p-4 text-xs text-sky-950 flex items-start gap-2.5">
            <Info className="h-4 w-4 text-sky-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1.5">
              <p className="font-semibold">
                External Application Disclosure (No Automatic Submission)
              </p>
              <p className="leading-relaxed">
                This opening is hosted on <strong>{job.sourceLabel}</strong>. Clicking below opens the employer&apos;s official external website in a new tab. TalentIQ AI never submits external applications automatically and does not fabricate employer responses—updates below remain labeled <strong>Student-Reported</strong>.
              </p>
            </div>
          </div>

          {quickSummaryText && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-900">
                  Quick-Copy Application Profile
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleCopyQuickProfile()}
                  >
                    <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{copiedProfile ? 'Copied!' : 'Copy Details'}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowAiAssistant(true)}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                    <span>AI Prep</span>
                  </Button>
                </div>
              </div>
              <pre className="text-[11px] text-slate-700 whitespace-pre-wrap font-sans leading-relaxed">
                {quickSummaryText}
              </pre>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900">
                Step 1: Apply on Employer&apos;s Official Website
              </p>
              <p className="text-xs text-slate-600 truncate max-w-sm">
                {job.applicationUrl}
              </p>
            </div>
            <a
              href={job.applicationUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setRedirectConfirmed(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-800 transition-colors whitespace-nowrap"
            >
              <span>Apply on Official Website</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900 flex items-start gap-2"
            >
              <AlertCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-3 border-t border-slate-200 pt-4">
            <p className="text-xs font-semibold text-slate-900">
              Step 2: Optional Personal Tracker (Student-Reported)
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="ext-status" className="block text-xs font-medium text-slate-700 mb-1">
                  Self-Reported Status
                </label>
                <select
                  id="ext-status"
                  value={status}
                  onChange={(e) =>
                    setStatus(e.target.value as ExternalApplicationStatus)
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                >
                  {EXTERNAL_APPLICATION_STATUSES.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="ext-applied-date" className="block text-xs font-medium text-slate-700 mb-1">
                  Applied Date (Optional)
                </label>
                <input
                  id="ext-applied-date"
                  type="date"
                  value={appliedDate}
                  onChange={(e) => setAppliedDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                />
              </div>
            </div>

            <div>
              <label htmlFor="ext-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Personal Follow-Up Notes
              </label>
              <textarea
                id="ext-notes"
                rows={3}
                maxLength={1000}
                placeholder="Record confirmation number, recruiter contact, or next follow-up date..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={isSaving}>
              {isSaving ? 'Saving Tracker...' : 'Save to My Applications'}
            </Button>
          </div>
        </form>
      </div>

      {showAiAssistant && (
        <AiApplicationAssistantModal
          targetType="external"
          jobId={job.jobId}
          universalProfile={loadedProfile}
          jobSnapshot={{
            title: job.title,
            companyName: job.companyName,
            location: job.location,
            workplaceType: job.workplaceType,
            employmentType: job.employmentType,
            requiredSkills: job.requiredSkills,
            description: job.description,
          }}
          onClose={() => setShowAiAssistant(false)}
          onInsertCoverLetter={(draft) =>
            setNotes((prev) => (prev ? `${prev}\n\nCover Note:\n${draft}` : draft))
          }
        />
      )}
    </div>
  );
}
