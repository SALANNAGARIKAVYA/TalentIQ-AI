import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Plus,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import {
  CAMPUS_DRIVE_STATUSES,
  CAMPUS_DRIVE_TYPES,
  CampusPlacementDriveInputSchema,
  normalizeCommaSeparatedList,
} from '../../schemas/marketplaceSchema';
import {
  CampusDriveApiError,
  campusDriveService,
} from '../../services/campusDriveService';
import {
  EMPLOYMENT_TYPES,
  WORKPLACE_TYPES,
  type CampusDriveStatus,
  type CampusDriveType,
  type CampusPlacementDriveRecord,
  type EmploymentType,
  type WorkplaceType,
} from '../../types';

function formatDeadlineInputDefault(): string {
  const dt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  return dt.toISOString().slice(0, 10);
}

export function CampusPlacementsPage() {
  useDocumentTitle('Campus Placements — TalentIQ AI');

  const [drives, setDrives] = useState<CampusPlacementDriveRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [authDeniedError, setAuthDeniedError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [editingDriveId, setEditingDriveId] = useState<string | null>(null);
  const [companyName, setCompanyName] = useState('');
  const [title, setTitle] = useState('');
  const [driveType, setDriveType] = useState<CampusDriveType>('On-Campus');
  const [location, setLocation] = useState('');
  const [workplaceType, setWorkplaceType] = useState<WorkplaceType>('On-site');
  const [employmentType, setEmploymentType] = useState<EmploymentType>('Full-time');
  const [departmentsInput, setDepartmentsInput] = useState('CSE, ECE, IT');
  const [batchesInput, setBatchesInput] = useState('2026');
  const [minCgpaInput, setMinCgpaInput] = useState('');
  const [deadlineDate, setDeadlineDate] = useState(formatDeadlineInputDefault);
  const [stagesInput, setStagesInput] = useState(
    'Online Assessment, Technical Interview, HR Interview',
  );
  const [compensationVisible, setCompensationVisible] = useState(true);
  const [compensationSummary, setCompensationSummary] = useState('');
  const [skillsInput, setSkillsInput] = useState('');
  const [officialRegistrationUrl, setOfficialRegistrationUrl] = useState('');
  const [status, setStatus] = useState<CampusDriveStatus>('active');
  const [description, setDescription] = useState('');

  const loadManagedDrives = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    setAuthDeniedError(null);
    try {
      const list = await campusDriveService.listManagedCampusDrives();
      setDrives(list);
    } catch (err) {
      if (err instanceof CampusDriveApiError && err.status === 403) {
        setAuthDeniedError(err.message);
      } else {
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Unable to load campus placement drives.',
        );
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadManagedDrives();
  }, [loadManagedDrives]);

  const resetForm = () => {
    setEditingDriveId(null);
    setCompanyName('');
    setTitle('');
    setDriveType('On-Campus');
    setLocation('');
    setWorkplaceType('On-site');
    setEmploymentType('Full-time');
    setDepartmentsInput('CSE, ECE, IT');
    setBatchesInput('2026');
    setMinCgpaInput('');
    setDeadlineDate(formatDeadlineInputDefault());
    setStagesInput('Online Assessment, Technical Interview, HR Interview');
    setCompensationVisible(true);
    setCompensationSummary('');
    setSkillsInput('');
    setOfficialRegistrationUrl('');
    setStatus('active');
    setDescription('');
    setFormError(null);
  };

  const populateForEdit = (drive: CampusPlacementDriveRecord) => {
    setEditingDriveId(drive.driveId);
    setCompanyName(drive.companyName);
    setTitle(drive.title);
    setDriveType(drive.driveType);
    setLocation(drive.location);
    setWorkplaceType(drive.workplaceType);
    setEmploymentType(drive.employmentType);
    setDepartmentsInput(drive.eligibleDepartments.join(', '));
    setBatchesInput(drive.graduationBatches.join(', '));
    setMinCgpaInput(drive.minCgpa !== null ? String(drive.minCgpa) : '');
    setDeadlineDate(
      new Date(drive.registrationDeadlineMs).toISOString().slice(0, 10),
    );
    setStagesInput(drive.placementStages.join(', '));
    setCompensationVisible(drive.compensationVisible);
    setCompensationSummary(drive.compensationSummary);
    setSkillsInput(drive.requiredSkills.join(', '));
    setOfficialRegistrationUrl(drive.officialRegistrationUrl);
    setStatus(drive.status);
    setDescription(drive.description);
    setFormError(null);
    setActionNotice(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setActionNotice(null);

    const batches = batchesInput
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= 2020 && n <= 2035);

    const deadlineMs = deadlineDate
      ? Date.parse(`${deadlineDate}T23:59:59Z`)
      : 0;

    const minCgpa = minCgpaInput.trim() ? Number(minCgpaInput.trim()) : null;

    const candidatePayload = {
      companyName,
      title,
      driveType,
      location,
      workplaceType,
      employmentType,
      eligibleDepartments: normalizeCommaSeparatedList(departmentsInput, 15),
      graduationBatches: Array.from(new Set(batches)),
      minCgpa: minCgpa !== null && Number.isFinite(minCgpa) ? minCgpa : null,
      registrationDeadlineMs: Number.isFinite(deadlineMs) ? deadlineMs : 0,
      placementStages: normalizeCommaSeparatedList(stagesInput, 10),
      compensationVisible,
      compensationSummary: compensationVisible ? compensationSummary.trim() : '',
      requiredSkills: normalizeCommaSeparatedList(skillsInput, 20),
      description,
      officialRegistrationUrl: officialRegistrationUrl.trim(),
      status,
    };

    const parsed = CampusPlacementDriveInputSchema.safeParse(candidatePayload);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid campus drive details.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (editingDriveId) {
        const updated = await campusDriveService.updateCampusDrive(
          editingDriveId,
          parsed.data,
        );
        setDrives((prev) =>
          prev.map((d) => (d.driveId === updated.driveId ? updated : d)),
        );
        setActionNotice(
          `Updated campus placement drive "${updated.title}" for ${updated.companyName}.`,
        );
      } else {
        const created = await campusDriveService.createCampusDrive(parsed.data);
        setDrives((prev) => [created, ...prev]);
        setActionNotice(
          `Published campus placement drive "${created.title}" for ${created.companyName}.`,
        );
      }
      resetForm();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save campus drive.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleDriveStatus = async (drive: CampusPlacementDriveRecord) => {
    setFormError(null);
    setActionNotice(null);
    const nextStatus: CampusDriveStatus =
      drive.status === 'active' ? 'closed' : 'active';
    try {
      const updated = await campusDriveService.updateCampusDrive(drive.driveId, {
        status: nextStatus,
      });
      setDrives((prev) =>
        prev.map((d) => (d.driveId === updated.driveId ? updated : d)),
      );
      setActionNotice(
        `Campus drive "${updated.title}" marked ${nextStatus === 'active' ? 'active' : 'closed'}.`,
      );
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to update drive status.',
      );
    }
  };

  return (
    <DashboardLayout
      pageTitle="Campus Placements"
      breadcrumb="Campus Placement Cell / Coordinator Drives"
    >
      <div className="space-y-6">
        <section className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-indigo-700">
              Verified Placement Coordinator Console
            </p>
            <h2 className="font-display text-2xl font-bold text-slate-900">
              Campus Placement Drive Management
            </h2>
            <p className="text-sm text-slate-600 max-w-2xl">
              Publish verified On-Campus, Pool-Campus, and Virtual Campus recruitment drives for eligible student batches. Ordinary student accounts cannot create or modify campus drives.
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void loadManagedDrives()}
            disabled={isLoading}
          >
            <RefreshCw
              className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh Drives</span>
          </Button>
        </section>

        {authDeniedError ? (
          <section
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 p-6 flex items-start gap-3"
          >
            <ShieldAlert className="h-5 w-5 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <h3 className="font-display text-base font-semibold text-rose-950">
                Coordinator Authorization Required (403)
              </h3>
              <p className="text-sm text-rose-900">{authDeniedError}</p>
            </div>
          </section>
        ) : (
          <>
            {actionNotice && (
              <div
                role="status"
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center gap-2"
              >
                <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <span>{actionNotice}</span>
              </div>
            )}

            {loadError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 flex items-center gap-2"
              >
                <AlertCircle className="h-4 w-4 text-rose-700 shrink-0" aria-hidden="true" />
                <span>{loadError}</span>
              </div>
            )}

            {/* Create / Edit Drive Form */}
            <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
              <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <h3 className="font-display text-lg font-semibold text-slate-900 flex items-center gap-2">
                  <Plus className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                  <span>
                    {editingDriveId
                      ? 'Edit Campus Placement Drive'
                      : 'Publish New Campus Placement Drive'}
                  </span>
                </h3>
                {editingDriveId && (
                  <Button type="button" variant="secondary" size="sm" onClick={resetForm}>
                    Cancel Edit
                  </Button>
                )}
              </div>

              {formError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm text-rose-900 flex items-start gap-2"
                >
                  <AlertCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="drive-company" className="block text-xs font-medium text-slate-700 mb-1">
                      Recruiting Company *
                    </label>
                    <input
                      id="drive-company"
                      type="text"
                      required
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="e.g. Infosys, Zoho, Atlassian"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="drive-title" className="block text-xs font-medium text-slate-700 mb-1">
                      Role Title *
                    </label>
                    <input
                      id="drive-title"
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Graduate Software Engineer"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="drive-type" className="block text-xs font-medium text-slate-700 mb-1">
                      Drive Type *
                    </label>
                    <select
                      id="drive-type"
                      value={driveType}
                      onChange={(e) => setDriveType(e.target.value as CampusDriveType)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    >
                      {CAMPUS_DRIVE_TYPES.map((dt) => (
                        <option key={dt} value={dt}>
                          {dt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="drive-location" className="block text-xs font-medium text-slate-700 mb-1">
                      Job / Drive Location *
                    </label>
                    <input
                      id="drive-location"
                      type="text"
                      required
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="e.g. Bengaluru / Main Auditorium"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="drive-workplace" className="block text-xs font-medium text-slate-700 mb-1">
                      Workplace Mode
                    </label>
                    <select
                      id="drive-workplace"
                      value={workplaceType}
                      onChange={(e) => setWorkplaceType(e.target.value as WorkplaceType)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    >
                      {WORKPLACE_TYPES.map((w) => (
                        <option key={w} value={w}>
                          {w}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="drive-employment" className="block text-xs font-medium text-slate-700 mb-1">
                      Employment Type
                    </label>
                    <select
                      id="drive-employment"
                      value={employmentType}
                      onChange={(e) =>
                        setEmploymentType(e.target.value as EmploymentType)
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    >
                      {EMPLOYMENT_TYPES.map((emp) => (
                        <option key={emp} value={emp}>
                          {emp}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="drive-departments" className="block text-xs font-medium text-slate-700 mb-1">
                      Eligible Departments (comma-separated) *
                    </label>
                    <input
                      id="drive-departments"
                      type="text"
                      required
                      value={departmentsInput}
                      onChange={(e) => setDepartmentsInput(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="drive-batches" className="block text-xs font-medium text-slate-700 mb-1">
                      Graduation Batches (comma-separated) *
                    </label>
                    <input
                      id="drive-batches"
                      type="text"
                      required
                      value={batchesInput}
                      onChange={(e) => setBatchesInput(e.target.value)}
                      placeholder="2025, 2026"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="drive-min-cgpa" className="block text-xs font-medium text-slate-700 mb-1">
                        Min CGPA (0–10)
                      </label>
                      <input
                        id="drive-min-cgpa"
                        type="number"
                        step="0.1"
                        min={0}
                        max={10}
                        value={minCgpaInput}
                        onChange={(e) => setMinCgpaInput(e.target.value)}
                        placeholder="Optional"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="drive-deadline" className="block text-xs font-medium text-slate-700 mb-1">
                        Deadline *
                      </label>
                      <input
                        id="drive-deadline"
                        type="date"
                        required
                        value={deadlineDate}
                        onChange={(e) => setDeadlineDate(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-600 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="drive-stages" className="block text-xs font-medium text-slate-700 mb-1">
                      Selection Stages (comma-separated) *
                    </label>
                    <input
                      id="drive-stages"
                      type="text"
                      required
                      value={stagesInput}
                      onChange={(e) => setStagesInput(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="drive-skills" className="block text-xs font-medium text-slate-700 mb-1">
                      Required Skills (comma-separated)
                    </label>
                    <input
                      id="drive-skills"
                      type="text"
                      value={skillsInput}
                      onChange={(e) => setSkillsInput(e.target.value)}
                      placeholder="Java, Python, SQL, Data Structures"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                  <div>
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer mb-2">
                      <input
                        type="checkbox"
                        checked={compensationVisible}
                        onChange={(e) => setCompensationVisible(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-700"
                      />
                      <span>Disclose Compensation Package</span>
                    </label>
                    <input
                      type="text"
                      disabled={!compensationVisible}
                      value={compensationSummary}
                      onChange={(e) => setCompensationSummary(e.target.value)}
                      placeholder="e.g. 8–10 LPA CTC"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="drive-url" className="block text-xs font-medium text-slate-700 mb-1">
                      Official Registration Link (Optional https://)
                    </label>
                    <input
                      id="drive-url"
                      type="url"
                      value={officialRegistrationUrl}
                      onChange={(e) => setOfficialRegistrationUrl(e.target.value)}
                      placeholder="https://campus.company.com/drive"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="drive-status" className="block text-xs font-medium text-slate-700 mb-1">
                      Drive Status
                    </label>
                    <select
                      id="drive-status"
                      value={status}
                      onChange={(e) => setStatus(e.target.value as CampusDriveStatus)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    >
                      {CAMPUS_DRIVE_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s === 'active' ? 'Active (Visible to Students)' : 'Closed'}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="drive-description" className="block text-xs font-medium text-slate-700 mb-1">
                    Drive Guidelines &amp; Role Description *
                  </label>
                  <textarea
                    id="drive-description"
                    rows={3}
                    required
                    minLength={20}
                    maxLength={4000}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Provide eligibility criteria, test schedule, reporting instructions, and role responsibilities..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                  />
                </div>

                <div className="flex justify-end">
                  <Button type="submit" variant="primary" size="sm" disabled={isSubmitting}>
                    {isSubmitting
                      ? 'Saving Drive...'
                      : editingDriveId
                        ? 'Save Drive Changes'
                        : 'Publish Campus Drive'}
                  </Button>
                </div>
              </form>
            </section>

            {/* Managed Drives List */}
            <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h3 className="font-display text-lg font-semibold text-slate-900">
                Managed Campus Drives ({drives.length})
              </h3>

              {drives.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">
                  No campus placement drives published yet.
                </p>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {drives.map((drive) => (
                    <article
                      key={drive.driveId}
                      className="rounded-xl border border-slate-200 bg-slate-50/50 p-5 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <p className="text-xs font-medium text-indigo-700">
                            {drive.driveType} &middot; {drive.employmentType} &middot;{' '}
                            {drive.status === 'active' ? 'Active' : 'Closed'}
                          </p>
                          <h4 className="font-display text-base font-bold text-slate-900">
                            {drive.title}
                          </h4>
                          <p className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                            <Building2 className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                            <span>
                              {drive.companyName} &middot; {drive.location}
                            </span>
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => populateForEdit(drive)}
                          >
                            Edit
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => void handleToggleDriveStatus(drive)}
                          >
                            {drive.status === 'active' ? 'Close' : 'Reopen'}
                          </Button>
                        </div>
                      </div>

                      <div className="text-xs text-slate-600 space-y-1">
                        <p>
                          <strong>Batches:</strong> {drive.graduationBatches.join(', ')} &middot;{' '}
                          <strong>Depts:</strong> {drive.eligibleDepartments.join(', ')}
                          {drive.minCgpa !== null ? ` · Min CGPA ${drive.minCgpa}` : ''}
                        </p>
                        <p className="flex items-center gap-1.5 tabular-nums">
                          <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                          <span>
                            Deadline:{' '}
                            {new Date(drive.registrationDeadlineMs).toLocaleDateString('en-IN', {
                              dateStyle: 'medium',
                            })}
                          </span>
                        </p>
                      </div>

                      {drive.officialRegistrationUrl && (
                        <a
                          href={drive.officialRegistrationUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:underline"
                        >
                          <span>Registration Portal</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
