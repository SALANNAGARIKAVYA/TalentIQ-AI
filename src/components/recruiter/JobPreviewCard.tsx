import {
  Briefcase,
  Building2,
  Calendar,
  EyeOff,
  GraduationCap,
  IndianRupee,
  Lock,
  MapPin,
  Users,
} from 'lucide-react';
import {
  JobFormValues,
  JobStatus,
  SalaryCurrency,
  SalaryFrequency,
} from '../../types';
import { JobStatusBadge } from './JobStatusBadge';

interface JobPreviewCardProps {
  values: JobFormValues;
  status: JobStatus;
  ownerView?: boolean;
  onEditStep?: (stepIndex: number) => void;
}

const CURRENCY_LOCALES: Record<SalaryCurrency, string> = {
  INR: 'en-IN',
  USD: 'en-US',
  EUR: 'en-IE',
  GBP: 'en-GB',
  SGD: 'en-SG',
};

export function formatMoneyAmount(
  amount: number,
  currency: SalaryCurrency,
): string {
  try {
    return new Intl.NumberFormat(CURRENCY_LOCALES[currency] ?? 'en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString()}`;
  }
}

export function formatCompensationSummary(input: {
  salaryMin: number | null;
  salaryMax: number | null;
  stipend: number | null;
  currency: SalaryCurrency;
  salaryFrequency: SalaryFrequency;
}): string {
  const parts: string[] = [];
  const freqLabel =
    input.salaryFrequency === 'Yearly'
      ? 'per year'
      : input.salaryFrequency === 'Monthly'
        ? 'per month'
        : 'per hour';

  if (input.salaryMin !== null && input.salaryMax !== null) {
    parts.push(
      `${formatMoneyAmount(input.salaryMin, input.currency)} – ${formatMoneyAmount(input.salaryMax, input.currency)} ${freqLabel}`,
    );
  } else if (input.salaryMin !== null) {
    parts.push(
      `From ${formatMoneyAmount(input.salaryMin, input.currency)} ${freqLabel}`,
    );
  } else if (input.salaryMax !== null) {
    parts.push(
      `Up to ${formatMoneyAmount(input.salaryMax, input.currency)} ${freqLabel}`,
    );
  }

  if (input.stipend !== null) {
    parts.push(
      `Stipend: ${formatMoneyAmount(input.stipend, input.currency)} per month`,
    );
  }

  return parts.length > 0 ? parts.join(' · ') : 'Compensation not specified';
}

export function JobPreviewCard({
  values,
  status,
  ownerView = true,
  onEditStep,
}: JobPreviewCardProps) {
  const compensationSummary = formatCompensationSummary({
    salaryMin: values.salaryMin,
    salaryMax: values.salaryMax,
    stipend: values.stipend,
    currency: values.currency,
    salaryFrequency: values.salaryFrequency,
  });

  const experienceRange =
    values.experienceMin === 0 && values.experienceMax === 0
      ? 'Fresher / Entry-level (0 yrs)'
      : `${values.experienceMin} – ${values.experienceMax} yrs`;

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      {/* Header Summary */}
      <div className="border-b border-slate-200 bg-slate-50/70 p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <JobStatusBadge status={status} />
              <span className="text-xs font-medium text-indigo-700">
                {values.category}
              </span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 break-words">
              {values.title || 'Untitled Job Requisition'}
            </h2>
            <p className="text-sm text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                <Building2 className="h-4 w-4 text-slate-500" aria-hidden="true" />
                {values.companyName || 'Company Name Pending'}
              </span>
              {values.department && (
                <span className="text-slate-500">· {values.department}</span>
              )}
            </p>
          </div>

          {onEditStep && (
            <button
              type="button"
              onClick={() => onEditStep(0)}
              className="text-xs font-medium text-indigo-700 hover:text-indigo-900 underline underline-offset-4 cursor-pointer"
            >
              Edit Basic Info
            </button>
          )}
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-slate-200 text-xs">
          <div className="flex items-start gap-2">
            <MapPin className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <dt className="text-slate-500">Location &amp; Mode</dt>
              <dd className="mt-0.5 font-medium text-slate-900">
                {values.location || 'Not set'} · {values.workplaceType}
              </dd>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <Briefcase className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <dt className="text-slate-500">Type &amp; Experience</dt>
              <dd className="mt-0.5 font-medium text-slate-900 tabular-nums">
                {values.employmentType} · {experienceRange}
              </dd>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <Users className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <dt className="text-slate-500">Open Vacancies</dt>
              <dd className="mt-0.5 font-medium text-slate-900 tabular-nums">
                {values.vacancies} {values.vacancies === 1 ? 'opening' : 'openings'}
              </dd>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <Calendar className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <dt className="text-slate-500">Application Deadline</dt>
              <dd className="mt-0.5 font-medium text-slate-900 font-mono tabular-nums">
                {values.applicationDeadline || 'Not set'}
              </dd>
            </div>
          </div>
        </dl>
      </div>

      <div className="p-6 space-y-6">
        {/* Compensation Section */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-2">
              <IndianRupee className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <span>Compensation &amp; Benefits</span>
            </h3>
            {onEditStep && (
              <button
                type="button"
                onClick={() => onEditStep(2)}
                className="text-xs font-medium text-indigo-700 hover:text-indigo-900 underline underline-offset-4 cursor-pointer"
              >
                Edit Compensation
              </button>
            )}
          </div>

          {values.salaryVisible ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm font-medium text-slate-900 tabular-nums">
              {compensationSummary}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
                <EyeOff className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Student-visible listing: Compensation details are hidden from applicants and set to <code className="font-mono">null</code> on the public job document.
                </span>
              </div>
              {ownerView && (
                <div className="flex items-start gap-2.5 rounded-lg border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs text-indigo-950">
                  <Lock className="h-4 w-4 text-indigo-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">
                      Recruiter-Only Private Compensation Record
                    </p>
                    <p className="mt-0.5 tabular-nums">{compensationSummary}</p>
                  </div>
                </div>
              )}
            </div>
          )}

          {values.benefits.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {values.benefits.map((benefit) => (
                <span
                  key={benefit}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700"
                >
                  {benefit}
                </span>
              ))}
            </div>
          )}
        </section>

        {/* Qualifications & Normalized Skill Structure */}
        <section className="space-y-3 border-t border-slate-200 pt-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-2">
              <GraduationCap className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <span>Qualifications &amp; Skill Requirements</span>
            </h3>
            {onEditStep && (
              <button
                type="button"
                onClick={() => onEditStep(1)}
                className="text-xs font-medium text-indigo-700 hover:text-indigo-900 underline underline-offset-4 cursor-pointer"
              >
                Edit Qualifications
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
              <p className="text-slate-500">Minimum Education</p>
              <p className="font-medium text-slate-900">{values.education}</p>
              {values.eligibleDegrees.length > 0 && (
                <p className="text-slate-600">
                  Degrees: {values.eligibleDegrees.join(', ')}
                </p>
              )}
              {values.graduationYears.length > 0 && (
                <p className="text-slate-600 tabular-nums">
                  Graduation Years: {values.graduationYears.join(', ')}
                </p>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
              <p className="text-slate-500">Certifications</p>
              <p className="font-medium text-slate-900">
                {values.certifications.length > 0
                  ? values.certifications.join(', ')
                  : 'No specific certification required'}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <p className="text-xs font-medium text-slate-700 mb-1.5">
                Mandatory Technical Skills ({values.requiredSkills.length})
              </p>
              {values.requiredSkills.length === 0 ? (
                <p className="text-xs text-slate-500">None added yet.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {values.requiredSkills.map((skill) => (
                    <span
                      key={skill}
                      className="rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-900"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {values.preferredSkills.length > 0 && (
              <div>
                <p className="text-xs font-medium text-slate-700 mb-1.5">
                  Preferred Technical Skills ({values.preferredSkills.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {values.preferredSkills.map((skill) => (
                    <span
                      key={skill}
                      className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-800"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {values.softSkills.length > 0 && (
              <div>
                <p className="text-xs font-medium text-slate-700 mb-1.5">
                  Required Soft Skills ({values.softSkills.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {values.softSkills.map((skill) => (
                    <span
                      key={skill}
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Description, Responsibilities, Qualifications, Selection Process */}
        <section className="space-y-4 border-t border-slate-200 pt-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Role Description &amp; Hiring Process
            </h3>
            {onEditStep && (
              <button
                type="button"
                onClick={() => onEditStep(3)}
                className="text-xs font-medium text-indigo-700 hover:text-indigo-900 underline underline-offset-4 cursor-pointer"
              >
                Edit Description
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Job Overview
            </h4>
            <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-line">
              {values.description || 'No overview added yet.'}
            </p>
          </div>

          {values.responsibilities.length > 0 && (
            <div className="space-y-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Key Responsibilities
              </h4>
              <ul className="list-disc pl-5 space-y-1 text-sm text-slate-700">
                {values.responsibilities.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {values.qualifications.length > 0 && (
            <div className="space-y-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Required Qualifications
              </h4>
              <ul className="list-disc pl-5 space-y-1 text-sm text-slate-700">
                {values.qualifications.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {values.preferredQualifications.length > 0 && (
            <div className="space-y-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Preferred Qualifications
              </h4>
              <ul className="list-disc pl-5 space-y-1 text-sm text-slate-700">
                {values.preferredQualifications.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {values.selectionProcess && (
            <div className="space-y-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Selection Process
              </h4>
              <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-line">
                {values.selectionProcess}
              </p>
            </div>
          )}

          {values.additionalInfo && (
            <div className="space-y-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Additional Information
              </h4>
              <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-line">
                {values.additionalInfo}
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
