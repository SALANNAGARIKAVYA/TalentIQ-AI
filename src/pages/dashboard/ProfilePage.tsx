import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Lock,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { AccountDeletionSection } from '../../components/AccountDeletionSection';
import { Button } from '../../components/Button';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { mapFirebaseError } from '../../firebase';
import {
  APPLICATION_AVAILABILITY_OPTIONS,
  type ApplicationAvailability,
} from '../../schemas/applicationSchema';
import {
  CGPA_SCALES,
  computeMarketplaceProfileCompleteness,
  normalizeCommaSeparatedList,
  type AcademicProjectItem,
  type CgpaScale,
  type InternshipExperienceItem,
} from '../../schemas/marketplaceSchema';
import { authService } from '../../services/authService';
import {
  DEFAULT_STUDENT_JOB_PREFERENCES,
  jobPreferencesService,
} from '../../services/jobPreferencesService';
import { resumeService } from '../../services/resumeService';
import {
  buildDefaultUniversalProfile,
  universalProfileService,
} from '../../services/universalProfileService';
import { userService } from '../../services/userService';
import type {
  ResumeAnalysisRecord,
  StudentJobPreferencesRecord,
} from '../../types';
import {
  validateCompanyName,
  validateFullName,
  validateInstitution,
} from '../../utils/validation';

export function ProfilePage() {
  const { userProfile, firebaseUser, refreshProfile } = useAuth();
  const isRecruiter = userProfile?.role === 'recruiter';
  const pageTitle = isRecruiter ? 'Company Profile' : 'My Profile';

  useDocumentTitle(`${pageTitle} — TalentIQ AI`);

  const [fullName, setFullName] = useState(userProfile?.fullName ?? '');
  const [institution, setInstitution] = useState(userProfile?.institution ?? '');
  const [companyName, setCompanyName] = useState(userProfile?.companyName ?? '');

  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  const [isSendingReset, setIsSendingReset] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  // Student Universal Profile state
  const [savedResumes, setSavedResumes] = useState<ResumeAnalysisRecord[]>([]);
  const [isLoadingUniversal, setIsLoadingUniversal] = useState(!isRecruiter);
  const [contactNumber, setContactNumber] = useState('');
  const [location, setLocation] = useState('');
  const [degreeSpecialization, setDegreeSpecialization] = useState('');
  const [graduationYearInput, setGraduationYearInput] = useState('');
  const [cgpaInput, setCgpaInput] = useState('');
  const [cgpaScale, setCgpaScale] = useState<CgpaScale>('10');
  const [technicalSkillsInput, setTechnicalSkillsInput] = useState('');
  const [softSkillsInput, setSoftSkillsInput] = useState('');
  const [certificationsInput, setCertificationsInput] = useState('');
  const [preferredRolesInput, setPreferredRolesInput] = useState('');
  const [preferredLocationsInput, setPreferredLocationsInput] = useState('');
  const [preferredResumeAnalysisId, setPreferredResumeAnalysisId] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [linkedInUrl, setLinkedInUrl] = useState('');
  const [availability, setAvailability] =
    useState<ApplicationAvailability>('Immediately');
  const [academicProjects, setAcademicProjects] = useState<AcademicProjectItem[]>(
    [],
  );
  const [internshipExperience, setInternshipExperience] = useState<
    InternshipExperienceItem[]
  >([]);
  const [isSavingUniversal, setIsSavingUniversal] = useState(false);
  const [universalError, setUniversalError] = useState<string | null>(null);
  const [universalSuccess, setUniversalSuccess] = useState<string | null>(null);

  // Student notification & alert preferences state
  const [studentPrefs, setStudentPrefs] = useState<
    Omit<StudentJobPreferencesRecord, 'uid' | 'updatedAtMs'>
  >(DEFAULT_STUDENT_JOB_PREFERENCES);
  const [isSavingAlertPrefs, setIsSavingAlertPrefs] = useState(false);
  const [alertPrefsMessage, setAlertPrefsMessage] = useState<string | null>(null);
  const [alertPrefsError, setAlertPrefsError] = useState<string | null>(null);

  useEffect(() => {
    if (userProfile) {
      setFullName(userProfile.fullName);
      setInstitution(userProfile.institution);
      setCompanyName(userProfile.companyName);
    }
  }, [userProfile]);

  useEffect(() => {
    let active = true;
    const uid = userProfile?.uid;
    if (!uid || isRecruiter) {
      setIsLoadingUniversal(false);
      return;
    }

    setIsLoadingUniversal(true);
    Promise.allSettled([
      universalProfileService.getUniversalProfile(uid),
      resumeService.getResumeAnalysisHistory(uid).catch(() => []),
      jobPreferencesService.getPreferences(uid).catch(() => null),
    ])
      .then(([profRes, resumeRes, prefRes]) => {
        if (!active) return;
        const reports = resumeRes.status === 'fulfilled' ? resumeRes.value : [];
        setSavedResumes(reports);
        const existing =
          profRes.status === 'fulfilled' ? profRes.value : null;
        const seeded =
          existing ??
          buildDefaultUniversalProfile(uid, userProfile, reports[0] ?? null);

        if (prefRes.status === 'fulfilled' && prefRes.value) {
          const p = prefRes.value;
          setStudentPrefs({
            preferredRoles: p.preferredRoles,
            preferredLocations: p.preferredLocations,
            preferredWorkplaceTypes: p.preferredWorkplaceTypes,
            preferredEmploymentTypes: p.preferredEmploymentTypes,
            preferredSkills: p.preferredSkills,
            experienceLevel: p.experienceLevel,
            minimumSalary: p.minimumSalary,
            currency: p.currency,
            inAppAlertsEnabled: p.inAppAlertsEnabled,
            emailAlertsOptIn: p.emailAlertsOptIn,
            digestFrequency: p.digestFrequency,
          });
        }

        setContactNumber(seeded.contactNumber);
        setLocation(seeded.location);
        if (seeded.university) setInstitution(seeded.university);
        setDegreeSpecialization(seeded.degreeSpecialization);
        setGraduationYearInput(
          seeded.graduationYear ? String(seeded.graduationYear) : '',
        );
        setCgpaInput(seeded.cgpa !== null ? String(seeded.cgpa) : '');
        setCgpaScale(seeded.cgpaScale);
        setTechnicalSkillsInput(seeded.technicalSkills.join(', '));
        setSoftSkillsInput(seeded.softSkills.join(', '));
        setCertificationsInput(seeded.certifications.join(', '));
        setPreferredRolesInput(seeded.preferredRoles.join(', '));
        setPreferredLocationsInput(seeded.preferredLocations.join(', '));
        setPreferredResumeAnalysisId(seeded.preferredResumeAnalysisId ?? '');
        setPortfolioUrl(seeded.portfolioUrl);
        setGithubUrl(seeded.githubUrl);
        setLinkedInUrl(seeded.linkedInUrl);
        setAvailability(seeded.availability);
        setAcademicProjects(seeded.academicProjects);
        setInternshipExperience(seeded.internshipExperience);
      })
      .finally(() => {
        if (active) setIsLoadingUniversal(false);
      });

    return () => {
      active = false;
    };
  }, [userProfile, isRecruiter]);

  const parsedTechSkills = useMemo(
    () => normalizeCommaSeparatedList(technicalSkillsInput, 30),
    [technicalSkillsInput],
  );
  const parsedSoftSkills = useMemo(
    () => normalizeCommaSeparatedList(softSkillsInput, 20),
    [softSkillsInput],
  );

  const completeness = useMemo(() => {
    const gradYearNum = graduationYearInput.trim()
      ? Number(graduationYearInput.trim())
      : null;
    return computeMarketplaceProfileCompleteness({
      fullName,
      university: institution,
      degreeSpecialization,
      graduationYear:
        gradYearNum !== null && Number.isInteger(gradYearNum)
          ? gradYearNum
          : null,
      technicalSkills: parsedTechSkills,
      academicProjects,
      preferredResumeAnalysisId: preferredResumeAnalysisId || null,
      linkedInUrl,
      githubUrl,
    });
  }, [
    fullName,
    institution,
    degreeSpecialization,
    graduationYearInput,
    parsedTechSkills,
    academicProjects,
    preferredResumeAnalysisId,
    linkedInUrl,
    githubUrl,
  ]);

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!userProfile) return;

    setSaveError(null);
    setSaveSuccess(null);

    const nameError = validateFullName(fullName);
    if (nameError) {
      setSaveError(nameError);
      return;
    }

    if (userProfile.role === 'student') {
      const instError = validateInstitution(institution);
      if (instError) {
        setSaveError(instError);
        return;
      }
    } else {
      const compError = validateCompanyName(companyName);
      if (compError) {
        setSaveError(compError);
        return;
      }
    }

    setIsSaving(true);
    try {
      await userService.updateUserProfile(userProfile.uid, userProfile.role, {
        fullName: fullName.trim(),
        institution: userProfile.role === 'student' ? institution.trim() : undefined,
        companyName: userProfile.role === 'recruiter' ? companyName.trim() : undefined,
      });
      await refreshProfile();
      setSaveSuccess('Profile updated in Cloud Firestore.');
    } catch (error) {
      setSaveError(mapFirebaseError(error));
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveUniversalProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!userProfile || userProfile.role !== 'student') return;

    setUniversalError(null);
    setUniversalSuccess(null);

    const nameError = validateFullName(fullName);
    if (nameError) {
      setUniversalError(nameError);
      return;
    }

    const gradYearNum = graduationYearInput.trim()
      ? Number(graduationYearInput.trim())
      : null;
    const cgpaNum = cgpaInput.trim() ? Number(cgpaInput.trim()) : null;

    setIsSavingUniversal(true);
    try {
      await universalProfileService.saveUniversalProfile(userProfile.uid, {
        fullName: fullName.trim(),
        email: userProfile.email,
        contactNumber: contactNumber.trim(),
        location: location.trim(),
        university: institution.trim(),
        degreeSpecialization: degreeSpecialization.trim(),
        graduationYear:
          gradYearNum !== null && Number.isInteger(gradYearNum)
            ? gradYearNum
            : null,
        cgpa: cgpaNum !== null && Number.isFinite(cgpaNum) ? cgpaNum : null,
        cgpaScale,
        technicalSkills: parsedTechSkills,
        softSkills: parsedSoftSkills,
        academicProjects,
        certifications: normalizeCommaSeparatedList(certificationsInput, 15),
        internshipExperience,
        preferredResumeAnalysisId: preferredResumeAnalysisId.trim() || null,
        portfolioUrl: portfolioUrl.trim(),
        githubUrl: githubUrl.trim(),
        linkedInUrl: linkedInUrl.trim(),
        preferredRoles: normalizeCommaSeparatedList(preferredRolesInput, 10),
        preferredLocations: normalizeCommaSeparatedList(preferredLocationsInput, 10),
        availability,
      });

      if (
        fullName.trim() !== userProfile.fullName ||
        (institution.trim() && institution.trim() !== userProfile.institution)
      ) {
        await userService.updateUserProfile(userProfile.uid, 'student', {
          fullName: fullName.trim(),
          institution: institution.trim() || userProfile.institution,
        });
        await refreshProfile();
      }

      setUniversalSuccess(
        'Universal Student Profile saved. Future Easy Apply forms will auto-fill from these details.',
      );
    } catch (error) {
      setUniversalError(
        error instanceof Error
          ? error.message
          : 'Unable to save Universal Student Profile.',
      );
    } finally {
      setIsSavingUniversal(false);
    }
  };

  const handleAddProject = () => {
    if (academicProjects.length >= 8) return;
    setAcademicProjects((prev) => [
      ...prev,
      { title: '', description: '', techStack: [], link: '' },
    ]);
  };

  const handleAddInternship = () => {
    if (internshipExperience.length >= 8) return;
    setInternshipExperience((prev) => [
      ...prev,
      { company: '', role: '', duration: '', summary: '' },
    ]);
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

  const handleSaveAlertPreferences = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!userProfile || userProfile.role !== 'student') return;

    setAlertPrefsError(null);
    setAlertPrefsMessage(null);
    setIsSavingAlertPrefs(true);
    try {
      await jobPreferencesService.savePreferences(userProfile.uid, studentPrefs);
      setAlertPrefsMessage('Notification and job alert preferences saved in Cloud Firestore.');
    } catch (error) {
      setAlertPrefsError(
        error instanceof Error
          ? error.message
          : 'Unable to save notification preferences.',
      );
    } finally {
      setIsSavingAlertPrefs(false);
    }
  };

  return (
    <DashboardLayout
      pageTitle={pageTitle}
      breadcrumb={`${isRecruiter ? 'Recruiter' : 'Student'} Workspace / ${pageTitle}`}
    >
      <div className={isRecruiter ? 'max-w-2xl space-y-6' : 'max-w-4xl space-y-6'}>
        <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Account &amp; Profile Details
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Stored in Cloud Firestore (`users/{userProfile?.uid}`). Your registered role and email address are locked for security.
          </p>

          <form onSubmit={handleSave} noValidate className="mt-6 space-y-5">
            <div>
              <label
                htmlFor="profile-fullname"
                className="block text-sm font-medium text-slate-800 mb-1.5"
              >
                Full Name
              </label>
              <input
                id="profile-fullname"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              />
            </div>

            {isRecruiter ? (
              <div>
                <label
                  htmlFor="profile-company"
                  className="block text-sm font-medium text-slate-800 mb-1.5"
                >
                  Company Name
                </label>
                <input
                  id="profile-company"
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                />
              </div>
            ) : (
              <div>
                <label
                  htmlFor="profile-institution"
                  className="block text-sm font-medium text-slate-800 mb-1.5"
                >
                  University or Institution
                </label>
                <input
                  id="profile-institution"
                  type="text"
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                />
              </div>
            )}

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 pt-2 border-t border-slate-100">
              <div>
                <label
                  htmlFor="profile-email"
                  className="flex items-center gap-1.5 text-sm font-medium text-slate-700 mb-1.5"
                >
                  <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  <span>Email Address</span>
                </label>
                <input
                  id="profile-email"
                  type="email"
                  value={userProfile?.email ?? ''}
                  disabled
                  readOnly
                  className="w-full min-h-11 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-600 cursor-not-allowed"
                />
              </div>

              <div>
                <label
                  htmlFor="profile-role"
                  className="flex items-center gap-1.5 text-sm font-medium text-slate-700 mb-1.5"
                >
                  <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  <span>Registered Role</span>
                </label>
                <input
                  id="profile-role"
                  type="text"
                  value={isRecruiter ? 'Recruiter (Self-Registered)' : 'Student / Candidate'}
                  disabled
                  readOnly
                  className="w-full min-h-11 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-600 cursor-not-allowed"
                />
              </div>
            </div>

            {saveError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-900"
              >
                <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
                <p>{saveError}</p>
              </div>
            )}

            {saveSuccess && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900"
              >
                <CheckCircle2
                  className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <p>{saveSuccess}</p>
              </div>
            )}

            <div className="pt-2">
              <Button type="submit" variant="primary" size="md" disabled={isSaving}>
                {isSaving ? 'Saving Changes...' : 'Save Profile Changes'}
              </Button>
            </div>
          </form>
        </section>

        {!isRecruiter && (
          <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-5">
              <div className="space-y-1">
                <p className="text-xs font-medium text-indigo-700 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reusable Easy Apply Profile</span>
                </p>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Universal Student Application Profile
                </h2>
                <p className="text-sm text-slate-600">
                  Update your education, CGPA, projects, internships, and links once to auto-fill future applications and power tailored AI preparation.
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 shrink-0 min-w-[180px]">
                <p className="text-xs text-slate-500">Profile Completeness</p>
                <p className="font-display text-2xl font-bold text-indigo-700 tabular-nums">
                  {completeness.percentage}%
                </p>
                {completeness.missingFields.length > 0 && (
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Add: {completeness.missingFields.slice(0, 2).join(', ')}
                  </p>
                )}
              </div>
            </div>

            {isLoadingUniversal ? (
              <p className="text-sm text-slate-500">Loading your Universal Student Profile...</p>
            ) : (
              <form onSubmit={(e) => void handleSaveUniversalProfile(e)} className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="up-contact" className="block text-xs font-medium text-slate-700 mb-1">
                      Contact Number
                    </label>
                    <input
                      id="up-contact"
                      type="tel"
                      value={contactNumber}
                      onChange={(e) => setContactNumber(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="up-location" className="block text-xs font-medium text-slate-700 mb-1">
                      Current City / Region
                    </label>
                    <input
                      id="up-location"
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="Bengaluru, India"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="up-availability" className="block text-xs font-medium text-slate-700 mb-1">
                      Availability
                    </label>
                    <select
                      id="up-availability"
                      value={availability}
                      onChange={(e) =>
                        setAvailability(e.target.value as ApplicationAvailability)
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    >
                      {APPLICATION_AVAILABILITY_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="up-degree" className="block text-xs font-medium text-slate-700 mb-1">
                      Degree &amp; Specialization
                    </label>
                    <input
                      id="up-degree"
                      type="text"
                      value={degreeSpecialization}
                      onChange={(e) => setDegreeSpecialization(e.target.value)}
                      placeholder="B.Tech Computer Science"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="up-grad-year" className="block text-xs font-medium text-slate-700 mb-1">
                      Graduation Year
                    </label>
                    <input
                      id="up-grad-year"
                      type="number"
                      min={2015}
                      max={2035}
                      value={graduationYearInput}
                      onChange={(e) => setGraduationYearInput(e.target.value)}
                      placeholder="2026"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="up-cgpa" className="block text-xs font-medium text-slate-700 mb-1">
                        CGPA / Score
                      </label>
                      <input
                        id="up-cgpa"
                        type="number"
                        step="0.01"
                        min={0}
                        max={cgpaScale === '4' ? 4 : cgpaScale === '10' ? 10 : 100}
                        value={cgpaInput}
                        onChange={(e) => setCgpaInput(e.target.value)}
                        placeholder="8.5"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="up-cgpa-scale" className="block text-xs font-medium text-slate-700 mb-1">
                        Scale
                      </label>
                      <select
                        id="up-cgpa-scale"
                        value={cgpaScale}
                        onChange={(e) => setCgpaScale(e.target.value as CgpaScale)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                      >
                        {CGPA_SCALES.map((scale) => (
                          <option key={scale} value={scale}>
                            / {scale}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="up-tech-skills" className="block text-xs font-medium text-slate-700 mb-1">
                      Technical Skills (comma-separated)
                    </label>
                    <input
                      id="up-tech-skills"
                      type="text"
                      value={technicalSkillsInput}
                      onChange={(e) => setTechnicalSkillsInput(e.target.value)}
                      placeholder="TypeScript, React, Node.js, Python, SQL"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="up-soft-skills" className="block text-xs font-medium text-slate-700 mb-1">
                      Soft Skills (comma-separated)
                    </label>
                    <input
                      id="up-soft-skills"
                      type="text"
                      value={softSkillsInput}
                      onChange={(e) => setSoftSkillsInput(e.target.value)}
                      placeholder="Technical Writing, Cross-team Collaboration"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="up-certs" className="block text-xs font-medium text-slate-700 mb-1">
                      Certifications (comma-separated)
                    </label>
                    <input
                      id="up-certs"
                      type="text"
                      value={certificationsInput}
                      onChange={(e) => setCertificationsInput(e.target.value)}
                      placeholder="AWS Certified Cloud Practitioner"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="up-resume" className="block text-xs font-medium text-slate-700 mb-1">
                      Preferred Default Resume Analysis
                    </label>
                    <select
                      id="up-resume"
                      value={preferredResumeAnalysisId}
                      onChange={(e) => setPreferredResumeAnalysisId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    >
                      <option value="">None selected</option>
                      {savedResumes.map((r) => (
                        <option key={r.analysisId} value={r.analysisId}>
                          {r.fileName} — {r.targetRole} (Score {r.results.overallScore})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="up-portfolio" className="block text-xs font-medium text-slate-700 mb-1">
                      Portfolio URL
                    </label>
                    <input
                      id="up-portfolio"
                      type="url"
                      value={portfolioUrl}
                      onChange={(e) => setPortfolioUrl(e.target.value)}
                      placeholder="https://portfolio.example.com"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="up-github" className="block text-xs font-medium text-slate-700 mb-1">
                      GitHub URL
                    </label>
                    <input
                      id="up-github"
                      type="url"
                      value={githubUrl}
                      onChange={(e) => setGithubUrl(e.target.value)}
                      placeholder="https://github.com/username"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="up-linkedin" className="block text-xs font-medium text-slate-700 mb-1">
                      LinkedIn URL
                    </label>
                    <input
                      id="up-linkedin"
                      type="url"
                      value={linkedInUrl}
                      onChange={(e) => setLinkedInUrl(e.target.value)}
                      placeholder="https://linkedin.com/in/username"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="up-pref-roles" className="block text-xs font-medium text-slate-700 mb-1">
                      Preferred Roles (comma-separated)
                    </label>
                    <input
                      id="up-pref-roles"
                      type="text"
                      value={preferredRolesInput}
                      onChange={(e) => setPreferredRolesInput(e.target.value)}
                      placeholder="Software Engineer, Frontend Developer"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="up-pref-locations" className="block text-xs font-medium text-slate-700 mb-1">
                      Preferred Locations (comma-separated)
                    </label>
                    <input
                      id="up-pref-locations"
                      type="text"
                      value={preferredLocationsInput}
                      onChange={(e) => setPreferredLocationsInput(e.target.value)}
                      placeholder="Bengaluru, Hyderabad, Remote"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Academic Projects */}
                <div className="space-y-3 border-t border-slate-200 pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Academic Projects ({academicProjects.length}/8)
                      </h3>
                      <p className="text-xs text-slate-500">
                        Used to tailor AI cover letters and resume bullet highlights.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={academicProjects.length >= 8}
                      onClick={handleAddProject}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Add Project</span>
                    </Button>
                  </div>

                  {academicProjects.map((proj, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-700">
                          Project #{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setAcademicProjects((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs text-rose-700 hover:underline cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Remove</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          required
                          placeholder="Project Title *"
                          value={proj.title}
                          onChange={(e) =>
                            setAcademicProjects((prev) =>
                              prev.map((p, i) =>
                                i === idx ? { ...p, title: e.target.value } : p,
                              ),
                            )
                          }
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                        />
                        <input
                          type="text"
                          placeholder="Tech stack (comma-separated)"
                          value={proj.techStack.join(', ')}
                          onChange={(e) =>
                            setAcademicProjects((prev) =>
                              prev.map((p, i) =>
                                i === idx
                                  ? {
                                      ...p,
                                      techStack: normalizeCommaSeparatedList(
                                        e.target.value,
                                        10,
                                      ),
                                    }
                                  : p,
                              ),
                            )
                          }
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                        />
                        <input
                          type="url"
                          placeholder="https://github.com/... (optional)"
                          value={proj.link}
                          onChange={(e) =>
                            setAcademicProjects((prev) =>
                              prev.map((p, i) =>
                                i === idx ? { ...p, link: e.target.value } : p,
                              ),
                            )
                          }
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                        />
                      </div>
                      <textarea
                        rows={2}
                        required
                        minLength={10}
                        placeholder="Describe your contribution, architecture, and measured outcomes (min 10 chars)..."
                        value={proj.description}
                        onChange={(e) =>
                          setAcademicProjects((prev) =>
                            prev.map((p, i) =>
                              i === idx ? { ...p, description: e.target.value } : p,
                            ),
                          )
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                      />
                    </div>
                  ))}
                </div>

                {/* Internship Experience */}
                <div className="space-y-3 border-t border-slate-200 pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Internship Experience ({internshipExperience.length}/8)
                      </h3>
                      <p className="text-xs text-slate-500">
                        Add verified internships so Easy Apply and AI prep highlight real experience.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={internshipExperience.length >= 8}
                      onClick={handleAddInternship}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Add Internship</span>
                    </Button>
                  </div>

                  {internshipExperience.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-700">
                          Internship #{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setInternshipExperience((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs text-rose-700 hover:underline cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Remove</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          required
                          placeholder="Company Name *"
                          value={item.company}
                          onChange={(e) =>
                            setInternshipExperience((prev) =>
                              prev.map((exp, i) =>
                                i === idx ? { ...exp, company: e.target.value } : exp,
                              ),
                            )
                          }
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                        />
                        <input
                          type="text"
                          required
                          placeholder="Role Title *"
                          value={item.role}
                          onChange={(e) =>
                            setInternshipExperience((prev) =>
                              prev.map((exp, i) =>
                                i === idx ? { ...exp, role: e.target.value } : exp,
                              ),
                            )
                          }
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                        />
                        <input
                          type="text"
                          required
                          placeholder="Duration (e.g. May 2025 – Jul 2025) *"
                          value={item.duration}
                          onChange={(e) =>
                            setInternshipExperience((prev) =>
                              prev.map((exp, i) =>
                                i === idx ? { ...exp, duration: e.target.value } : exp,
                              ),
                            )
                          }
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                        />
                      </div>
                      <textarea
                        rows={2}
                        required
                        minLength={10}
                        placeholder="Key responsibilities, deliverables, and stack used (min 10 chars)..."
                        value={item.summary}
                        onChange={(e) =>
                          setInternshipExperience((prev) =>
                            prev.map((exp, i) =>
                              i === idx ? { ...exp, summary: e.target.value } : exp,
                            ),
                          )
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                      />
                    </div>
                  ))}
                </div>

                {universalError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-900"
                  >
                    <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <p>{universalError}</p>
                  </div>
                )}

                {universalSuccess && (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900"
                  >
                    <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <p>{universalSuccess}</p>
                  </div>
                )}

                <div className="pt-2">
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    disabled={isSavingUniversal}
                  >
                    {isSavingUniversal
                      ? 'Saving Universal Profile...'
                      : 'Save Universal Student Profile'}
                  </Button>
                </div>
              </form>
            )}
          </section>
        )}

        {!isRecruiter && (
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-indigo-600" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Notification &amp; Job Alert Preferences
              </h2>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Control in-app placement alerts, application status notifications, and digest cadence stored in `users/{userProfile?.uid}/jobPreferences/default`.
            </p>

            <form
              onSubmit={(e) => void handleSaveAlertPreferences(e)}
              className="space-y-4"
            >
              <label className="flex items-start gap-3 rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={studentPrefs.inAppAlertsEnabled}
                  onChange={(e) =>
                    setStudentPrefs((prev) => ({
                      ...prev,
                      inAppAlertsEnabled: e.target.checked,
                    }))
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                />
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    In-app placement &amp; application notifications
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Display matching jobs, campus drive announcements, and recruiter application stage updates in the top notification bell.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-3 rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={studentPrefs.emailAlertsOptIn}
                  onChange={(e) =>
                    setStudentPrefs((prev) => ({
                      ...prev,
                      emailAlertsOptIn: e.target.checked,
                    }))
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                />
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Opt in to job &amp; deadline digest summaries
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Record consent for periodic matched opportunity and deadline digests.
                  </p>
                </div>
              </label>

              <div className="max-w-xs">
                <label
                  htmlFor="student-digest-frequency"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Alert Digest Cadence
                </label>
                <select
                  id="student-digest-frequency"
                  value={studentPrefs.digestFrequency}
                  onChange={(e) =>
                    setStudentPrefs((prev) => ({
                      ...prev,
                      digestFrequency: e.target.value as 'daily' | 'weekly' | 'off',
                    }))
                  }
                  className="w-full min-h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="off">Off</option>
                </select>
              </div>

              {alertPrefsError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 p-3 text-xs text-red-900 dark:text-red-200"
                >
                  {alertPrefsError}
                </div>
              )}

              {alertPrefsMessage && (
                <div
                  role="status"
                  className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 p-3 text-xs text-emerald-900 dark:text-emerald-200"
                >
                  {alertPrefsMessage}
                </div>
              )}

              <div>
                <Button
                  type="submit"
                  variant="secondary"
                  size="sm"
                  disabled={isSavingAlertPrefs}
                >
                  {isSavingAlertPrefs
                    ? 'Saving Alert Preferences...'
                    : 'Save Notification Preferences'}
                </Button>
              </div>
            </form>
          </section>
        )}

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-4">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Security &amp; Password
          </h2>
          <p className="text-sm text-slate-600">
            Request a Firebase password reset link to update your sign-in password securely.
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
