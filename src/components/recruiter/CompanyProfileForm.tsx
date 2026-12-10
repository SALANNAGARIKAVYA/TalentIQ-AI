import { FormEvent, useMemo, useState } from 'react';
import { AlertCircle, Lock } from 'lucide-react';
import { Button } from '../Button';
import {
  calculateCompanyProfileCompletion,
  COMPANY_SIZE_OPTIONS,
  RecruiterCompanyProfileFormSchema,
} from '../../schemas/recruiterProfileSchema';
import {
  CompanySizeOption,
  PlatformUser,
  RecruiterCompanyProfileInput,
  RecruiterCompanyProfileRecord,
} from '../../types';

interface CompanyProfileFormProps {
  userProfile: PlatformUser | null;
  existingProfile: RecruiterCompanyProfileRecord | null;
  isSaving: boolean;
  saveError: string | null;
  onSubmit: (values: RecruiterCompanyProfileInput) => Promise<void>;
  onCancel?: () => void;
}

type FormErrors = Partial<Record<keyof RecruiterCompanyProfileInput, string>>;

export function CompanyProfileForm({
  userProfile,
  existingProfile,
  isSaving,
  saveError,
  onSubmit,
  onCancel,
}: CompanyProfileFormProps) {
  const [fullName, setFullName] = useState(userProfile?.fullName ?? '');
  const [companyName, setCompanyName] = useState(
    existingProfile?.companyName ?? userProfile?.companyName ?? '',
  );
  const [industry, setIndustry] = useState(existingProfile?.industry ?? '');
  const [companySize, setCompanySize] = useState<CompanySizeOption | ''>(
    existingProfile?.companySize ?? '',
  );
  const [website, setWebsite] = useState(existingProfile?.website ?? '');
  const [location, setLocation] = useState(existingProfile?.location ?? '');
  const [description, setDescription] = useState(existingProfile?.description ?? '');
  const [designation, setDesignation] = useState(existingProfile?.designation ?? '');
  const [department, setDepartment] = useState(existingProfile?.department ?? '');
  const [workEmail, setWorkEmail] = useState(
    existingProfile?.workEmail ?? userProfile?.email ?? '',
  );
  const [linkedInUrl, setLinkedInUrl] = useState(existingProfile?.linkedInUrl ?? '');
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});

  const liveCompletion = useMemo(
    () =>
      calculateCompanyProfileCompletion({
        fullName,
        companyName,
        industry,
        companySize,
        website,
        location,
        description,
        designation,
        department,
        workEmail,
        linkedInUrl,
        hasSavedCompanyProfile: Boolean(existingProfile),
      }),
    [
      fullName,
      companyName,
      industry,
      companySize,
      website,
      location,
      description,
      designation,
      department,
      workEmail,
      linkedInUrl,
      existingProfile,
    ],
  );

  const handleFormSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const parsed = RecruiterCompanyProfileFormSchema.safeParse({
      fullName,
      companyName,
      industry,
      companySize,
      website,
      location,
      description,
      designation,
      department,
      workEmail,
      linkedInUrl,
    });

    if (!parsed.success) {
      const nextErrors: FormErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof RecruiterCompanyProfileInput | undefined;
        if (key && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    await onSubmit(parsed.data);
  };

  const inputClass =
    'w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20';

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-5">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">
            {existingProfile ? 'Edit Company Profile' : 'Create Company Profile'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Manage organization details and private recruiter contact information.
          </p>
        </div>
        <div className="text-left sm:text-right shrink-0">
          <p className="text-xs text-slate-500">Live Completion</p>
          <p className="font-mono tabular-nums text-base font-semibold text-indigo-700">
            {liveCompletion.percentage}% ({liveCompletion.completedCount}/{liveCompletion.totalCount})
          </p>
        </div>
      </div>

      <form onSubmit={handleFormSubmit} noValidate className="space-y-8">
        {/* Section 1: Company Profile Details (Future Public Listings) */}
        <div className="space-y-5">
          <div>
            <p className="text-xs font-medium text-indigo-700">
              Section 01 &middot; Company Information (Future Public Listings)
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Organization details displayed on future job requisitions. Self-reported profiles are not marked as verified employers.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="company-name"
                className="block text-sm font-medium text-slate-800 mb-1.5"
              >
                Company Name
              </label>
              <input
                id="company-name"
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="e.g., Northstar Systems Inc."
                aria-invalid={Boolean(fieldErrors.companyName)}
                aria-describedby={fieldErrors.companyName ? 'company-name-error' : undefined}
                className={inputClass}
              />
              {fieldErrors.companyName && (
                <p id="company-name-error" className="mt-1.5 text-xs text-red-700">
                  {fieldErrors.companyName}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="company-industry"
                className="block text-sm font-medium text-slate-800 mb-1.5"
              >
                Industry
              </label>
              <input
                id="company-industry"
                type="text"
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                placeholder="e.g., Enterprise Software, FinTech"
                aria-invalid={Boolean(fieldErrors.industry)}
                aria-describedby={fieldErrors.industry ? 'company-industry-error' : undefined}
                className={inputClass}
              />
              {fieldErrors.industry && (
                <p id="company-industry-error" className="mt-1.5 text-xs text-red-700">
                  {fieldErrors.industry}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="company-size"
                className="block text-sm font-medium text-slate-800 mb-1.5"
              >
                Company Size
              </label>
              <select
                id="company-size"
                value={companySize}
                onChange={(e) => setCompanySize(e.target.value as CompanySizeOption | '')}
                aria-invalid={Boolean(fieldErrors.companySize)}
                aria-describedby={fieldErrors.companySize ? 'company-size-error' : undefined}
                className={inputClass}
              >
                <option value="">Select employee range</option>
                {COMPANY_SIZE_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option} employees
                  </option>
                ))}
              </select>
              {fieldErrors.companySize && (
                <p id="company-size-error" className="mt-1.5 text-xs text-red-700">
                  {fieldErrors.companySize}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="company-location"
                className="block text-sm font-medium text-slate-800 mb-1.5"
              >
                Company Location
              </label>
              <input
                id="company-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g., Bengaluru, India / Remote"
                aria-invalid={Boolean(fieldErrors.location)}
                aria-describedby={fieldErrors.location ? 'company-location-error' : undefined}
                className={inputClass}
              />
              {fieldErrors.location && (
                <p id="company-location-error" className="mt-1.5 text-xs text-red-700">
                  {fieldErrors.location}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="company-website"
                className="block text-sm font-medium text-slate-800 mb-1.5"
              >
                Company Website <span className="text-slate-500 font-normal">(Optional)</span>
              </label>
              <input
                id="company-website"
                type="url"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://company.example.com"
                aria-invalid={Boolean(fieldErrors.website)}
                aria-describedby={fieldErrors.website ? 'company-website-error' : undefined}
                className={inputClass}
              />
              {fieldErrors.website && (
                <p id="company-website-error" className="mt-1.5 text-xs text-red-700">
                  {fieldErrors.website}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="company-linkedin"
                className="block text-sm font-medium text-slate-800 mb-1.5"
              >
                LinkedIn Company URL <span className="text-slate-500 font-normal">(Optional)</span>
              </label>
              <input
                id="company-linkedin"
                type="url"
                value={linkedInUrl}
                onChange={(e) => setLinkedInUrl(e.target.value)}
                placeholder="https://linkedin.com/company/your-company"
                aria-invalid={Boolean(fieldErrors.linkedInUrl)}
                aria-describedby={fieldErrors.linkedInUrl ? 'company-linkedin-error' : undefined}
                className={inputClass}
              />
              {fieldErrors.linkedInUrl && (
                <p id="company-linkedin-error" className="mt-1.5 text-xs text-red-700">
                  {fieldErrors.linkedInUrl}
                </p>
              )}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="company-description"
                className="block text-sm font-medium text-slate-800"
              >
                Company Description
              </label>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {description.trim().length}/1200
              </span>
            </div>
            <textarea
              id="company-description"
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe your company's mission, products, engineering culture, and hiring focus (at least 20 characters)."
              aria-invalid={Boolean(fieldErrors.description)}
              aria-describedby={fieldErrors.description ? 'company-description-error' : undefined}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            />
            {fieldErrors.description && (
              <p id="company-description-error" className="mt-1.5 text-xs text-red-700">
                {fieldErrors.description}
              </p>
            )}
          </div>
        </div>

        {/* Section 2: Private Recruiter Contact Details */}
        <div className="pt-6 border-t border-slate-200 space-y-5">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <Lock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              <span>Section 02 &middot; Private Recruiter Contact Details</span>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Kept private to your authenticated recruiter profile and excluded from future public job listings.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="recruiter-fullname"
                className="block text-sm font-medium text-slate-800 mb-1.5"
              >
                Recruiter Full Name
              </label>
              <input
                id="recruiter-fullname"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
                aria-invalid={Boolean(fieldErrors.fullName)}
                aria-describedby={fieldErrors.fullName ? 'recruiter-fullname-error' : undefined}
                className={inputClass}
              />
              {fieldErrors.fullName && (
                <p id="recruiter-fullname-error" className="mt-1.5 text-xs text-red-700">
                  {fieldErrors.fullName}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="recruiter-work-email"
                className="block text-sm font-medium text-slate-800 mb-1.5"
              >
                Private Work Email
              </label>
              <input
                id="recruiter-work-email"
                type="email"
                value={workEmail}
                onChange={(e) => setWorkEmail(e.target.value)}
                placeholder="recruiter@company.com"
                aria-invalid={Boolean(fieldErrors.workEmail)}
                aria-describedby={fieldErrors.workEmail ? 'recruiter-work-email-error' : undefined}
                className={inputClass}
              />
              {fieldErrors.workEmail && (
                <p id="recruiter-work-email-error" className="mt-1.5 text-xs text-red-700">
                  {fieldErrors.workEmail}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="recruiter-designation"
                className="block text-sm font-medium text-slate-800 mb-1.5"
              >
                Recruiter Designation
              </label>
              <input
                id="recruiter-designation"
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="e.g., Technical Recruiter, Talent Lead"
                aria-invalid={Boolean(fieldErrors.designation)}
                aria-describedby={fieldErrors.designation ? 'recruiter-designation-error' : undefined}
                className={inputClass}
              />
              {fieldErrors.designation && (
                <p id="recruiter-designation-error" className="mt-1.5 text-xs text-red-700">
                  {fieldErrors.designation}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="recruiter-department"
                className="block text-sm font-medium text-slate-800 mb-1.5"
              >
                Hiring Department
              </label>
              <input
                id="recruiter-department"
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="e.g., Engineering Talent Acquisition"
                aria-invalid={Boolean(fieldErrors.department)}
                aria-describedby={fieldErrors.department ? 'recruiter-department-error' : undefined}
                className={inputClass}
              />
              {fieldErrors.department && (
                <p id="recruiter-department-error" className="mt-1.5 text-xs text-red-700">
                  {fieldErrors.department}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 pt-2 border-t border-slate-100">
            <div>
              <label
                htmlFor="recruiter-account-email"
                className="flex items-center gap-1.5 text-sm font-medium text-slate-700 mb-1.5"
              >
                <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>Account Login Email</span>
              </label>
              <input
                id="recruiter-account-email"
                type="email"
                value={userProfile?.email ?? ''}
                disabled
                readOnly
                className="w-full min-h-11 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-600 cursor-not-allowed"
              />
            </div>

            <div>
              <label
                htmlFor="recruiter-account-role"
                className="flex items-center gap-1.5 text-sm font-medium text-slate-700 mb-1.5"
              >
                <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>Account Role</span>
              </label>
              <input
                id="recruiter-account-role"
                type="text"
                value="Recruiter (Locked)"
                disabled
                readOnly
                className="w-full min-h-11 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-600 cursor-not-allowed"
              />
            </div>
          </div>
        </div>

        {saveError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-900"
          >
            <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">{saveError}</p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Button type="submit" variant="primary" size="md" disabled={isSaving}>
            {isSaving
              ? 'Saving Company Profile...'
              : existingProfile
                ? 'Save Profile Changes'
                : 'Save Company Profile'}
          </Button>
          {onCancel && (
            <Button
              type="button"
              variant="secondary"
              size="md"
              disabled={isSaving}
              onClick={onCancel}
            >
              Cancel
            </Button>
          )}
        </div>
      </form>
    </section>
  );
}
