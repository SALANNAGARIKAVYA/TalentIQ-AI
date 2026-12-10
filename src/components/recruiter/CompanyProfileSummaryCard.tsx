import {
  Building2,
  ExternalLink,
  Globe,
  Lock,
  MapPin,
  Pencil,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { Button } from '../Button';
import {
  CompanyProfileCompletionSummary,
  PlatformUser,
  RecruiterCompanyProfileRecord,
} from '../../types';

interface CompanyProfileSummaryCardProps {
  userProfile: PlatformUser | null;
  companyProfile: RecruiterCompanyProfileRecord;
  completion: CompanyProfileCompletionSummary;
  onEdit: () => void;
}

function formatFirestoreDate(
  ts: RecruiterCompanyProfileRecord['updatedAt'],
  fallback: string,
): string {
  if (!ts) return fallback;
  try {
    return ts.toDate().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return fallback;
  }
}

export function CompanyProfileSummaryCard({
  userProfile,
  companyProfile,
  completion,
  onEdit,
}: CompanyProfileSummaryCardProps) {
  const createdLabel = formatFirestoreDate(companyProfile.createdAt, 'Saved');
  const updatedLabel = formatFirestoreDate(companyProfile.updatedAt, 'Just now');

  return (
    <div className="space-y-6">
      {/* Header & Completion Bar */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-medium text-indigo-700">Company Profile</span>
              <span aria-hidden="true">&middot;</span>
              <span>Employer Status: Unverified (Self-Reported)</span>
              <span aria-hidden="true">&middot;</span>
              <span className="tabular-nums">Updated {updatedLabel}</span>
            </div>
            <h2 className="font-display text-2xl font-bold text-slate-900 break-words">
              {companyProfile.companyName}
            </h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                <span>{companyProfile.industry}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                <span className="tabular-nums">{companyProfile.companySize} employees</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                <span>{companyProfile.location}</span>
              </span>
            </div>
          </div>

          <Button type="button" variant="primary" size="md" onClick={onEdit}>
            <Pencil className="h-4 w-4" aria-hidden="true" />
            <span>Edit Company Profile</span>
          </Button>
        </div>

        {/* Profile Completion Meter */}
        <div className="pt-5 border-t border-slate-100 space-y-2.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-medium text-slate-800">
              Company Profile Completion
            </p>
            <p className="font-mono tabular-nums text-sm font-semibold text-indigo-700">
              {completion.percentage}% ({completion.completedCount}/{completion.totalCount} fields)
            </p>
          </div>
          <div
            className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden"
            role="progressbar"
            aria-label="Company profile completion"
            aria-valuenow={completion.percentage}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full bg-indigo-700 transition-all duration-300"
              style={{ width: `${completion.percentage}%` }}
            />
          </div>
          {completion.missingFields.length > 0 && (
            <p className="text-xs text-slate-600">
              Optional items remaining: {completion.missingFields.join(', ')}.
            </p>
          )}
        </div>

        <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-700">
          <ShieldAlert className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            Email verification confirms inbox ownership for your login account only and does not mark your company as an independently verified employer.
          </p>
        </div>
      </section>

      {/* Public Listing Details vs Private Recruiter Contact Details */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-5">
          <div className="border-b border-slate-100 pb-4">
            <p className="text-xs font-medium text-indigo-700">
              Future Public Job Listing Details
            </p>
            <h3 className="mt-1 font-display text-lg font-semibold text-slate-900">
              Organization Overview
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              These organization details are structured separately for future public job postings when Stage 3.2 launches.
            </p>
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-medium text-slate-500">Company Description</h4>
            <p className="text-sm leading-relaxed text-slate-800 whitespace-pre-line">
              {companyProfile.description}
            </p>
          </div>

          <dl className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="min-w-0">
              <dt className="text-xs text-slate-500">Company Website</dt>
              <dd className="mt-1 text-sm font-medium text-slate-900 break-all">
                {companyProfile.website ? (
                  <a
                    href={companyProfile.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-indigo-700 hover:text-indigo-900 underline underline-offset-4"
                  >
                    <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{companyProfile.website}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </a>
                ) : (
                  <span className="text-slate-500 font-normal">Not provided</span>
                )}
              </dd>
            </div>

            <div className="min-w-0">
              <dt className="text-xs text-slate-500">LinkedIn Company Page</dt>
              <dd className="mt-1 text-sm font-medium text-slate-900 break-all">
                {companyProfile.linkedInUrl ? (
                  <a
                    href={companyProfile.linkedInUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-indigo-700 hover:text-indigo-900 underline underline-offset-4"
                  >
                    <span>{companyProfile.linkedInUrl}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </a>
                ) : (
                  <span className="text-slate-500 font-normal">Not provided</span>
                )}
              </dd>
            </div>
          </dl>
        </section>

        <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-5">
          <div className="border-b border-slate-100 pb-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <Lock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              <span>Private Recruiter Contact Details</span>
            </div>
            <h3 className="mt-1 font-display text-lg font-semibold text-slate-900">
              Recruiter Representative
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Restricted to your authenticated recruiter account. Never exposed publicly.
            </p>
          </div>

          <dl className="space-y-4">
            <div>
              <dt className="text-xs text-slate-500">Recruiter Full Name</dt>
              <dd className="mt-0.5 text-sm font-medium text-slate-900">
                {userProfile?.fullName || 'Not specified'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Designation &amp; Department</dt>
              <dd className="mt-0.5 text-sm font-medium text-slate-900">
                {companyProfile.designation} &middot;{' '}
                <span className="font-normal text-slate-700">{companyProfile.department}</span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Private Work Email</dt>
              <dd className="mt-0.5 text-sm font-medium text-slate-900 break-all">
                {companyProfile.workEmail}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Account Login Email (Locked)</dt>
              <dd className="mt-0.5 text-sm text-slate-700 break-all">
                {userProfile?.email}
              </dd>
            </div>
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span>Profile Created</span>
              <span className="tabular-nums font-mono text-slate-700">{createdLabel}</span>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
}
