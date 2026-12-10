import { ShieldCheck, Sparkles } from 'lucide-react';
import { Button } from '../Button';
import { TARGET_JOB_ROLES, TargetJobRole } from '../../types';
import { cn } from '../../utils/cn';

interface TargetRoleSelectorProps {
  targetRole: TargetJobRole;
  customRoleTitle: string;
  jobDescription: string;
  consentConfirmed: boolean;
  canAnalyze: boolean;
  isAnalyzing: boolean;
  onTargetRoleChange: (role: TargetJobRole) => void;
  onCustomRoleChange: (value: string) => void;
  onJobDescriptionChange: (value: string) => void;
  onConsentChange: (checked: boolean) => void;
  onAnalyze: () => void;
}

export function TargetRoleSelector({
  targetRole,
  customRoleTitle,
  jobDescription,
  consentConfirmed,
  canAnalyze,
  isAnalyzing,
  onTargetRoleChange,
  onCustomRoleChange,
  onJobDescriptionChange,
  onConsentChange,
  onAnalyze,
}: TargetRoleSelectorProps) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-6">
      <div>
        <h2 className="font-display text-lg font-semibold text-slate-900">
          02. Target Job Role &amp; Privacy Confirmation
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Select the role you want your resume evaluated against, and optionally paste a job description for tighter alignment checks.
        </p>
      </div>

      <div>
        <span className="block text-sm font-medium text-slate-800 mb-2.5">
          Target Job Role
        </span>
        <div
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2"
          role="radiogroup"
          aria-label="Target Job Role"
        >
          {TARGET_JOB_ROLES.map((roleOption) => {
            const isSelected = targetRole === roleOption;
            return (
              <button
                key={roleOption}
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={isAnalyzing}
                onClick={() => onTargetRoleChange(roleOption)}
                className={cn(
                  'min-h-11 rounded-lg border px-3.5 py-2.5 text-left text-sm font-medium transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600',
                  isSelected
                    ? 'border-indigo-700 bg-indigo-50 text-indigo-950'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50',
                  isAnalyzing && 'opacity-60 cursor-not-allowed',
                )}
              >
                {roleOption}
              </button>
            );
          })}
        </div>
      </div>

      {targetRole === 'Custom Job Role' && (
        <div>
          <label
            htmlFor="custom-role-title"
            className="block text-sm font-medium text-slate-800 mb-1.5"
          >
            Custom Job Role Title
          </label>
          <input
            id="custom-role-title"
            type="text"
            maxLength={100}
            disabled={isAnalyzing}
            value={customRoleTitle}
            onChange={(e) => onCustomRoleChange(e.target.value)}
            placeholder="e.g., Cloud Security Engineer or Product Analyst"
            className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
        </div>
      )}

      <div>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <label
            htmlFor="optional-job-description"
            className="block text-sm font-medium text-slate-800"
          >
            Optional Job Description
          </label>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {jobDescription.length.toLocaleString()} / 8,000
          </span>
        </div>
        <textarea
          id="optional-job-description"
          rows={4}
          maxLength={8000}
          disabled={isAnalyzing}
          value={jobDescription}
          onChange={(e) => onJobDescriptionChange(e.target.value)}
          placeholder="Paste key responsibilities or required skills from a target job posting to improve role-specific feedback..."
          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
        />
      </div>

      <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
        <div className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-700">
          <ShieldCheck className="h-4 w-4 text-indigo-700 shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            <strong>Privacy Notice:</strong> Personal contact identifiers (email addresses, phone numbers, and contact/address lines) are automatically removed before sending extracted resume text to Google Gemini. TalentIQ AI does not store the original PDF file or raw resume text in Cloud Firestore.
          </p>
        </div>

        <label className="flex items-start gap-3 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={consentConfirmed}
            disabled={isAnalyzing}
            onChange={(e) => onConsentChange(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
          />
          <span className="text-sm text-slate-800">
            I confirm that my extracted resume text may be processed by Gemini AI for this advisory analysis.
          </span>
        </label>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
        <p className="text-xs text-slate-500">
          Evaluated using TalentIQ AI weighted rubric: Role Relevance (40%), Structure (30%), Projects &amp; Experience (30%).
        </p>
        <Button
          type="button"
          variant="primary"
          size="lg"
          disabled={!canAnalyze || isAnalyzing}
          onClick={onAnalyze}
          className="sm:min-w-[200px]"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>{isAnalyzing ? 'Analyzing Resume...' : 'Analyze Resume'}</span>
        </Button>
      </div>
    </section>
  );
}
