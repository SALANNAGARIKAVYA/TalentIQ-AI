import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Timestamp } from 'firebase/firestore';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SYNTHETIC_RECRUITER_PROFILE,
  SYNTHETIC_RECRUITER_UID,
  SYNTHETIC_STUDENT_PROFILE,
  SYNTHETIC_STUDENT_UID,
  createMockFirebaseUser,
} from '../fixtures/syntheticAuthFixtures';
import { SYNTHETIC_GEMINI_ANALYSIS_RESULT } from '../fixtures/syntheticResumeFixtures';

const appMocks = vi.hoisted(() => ({
  authState: {
    userProfile: null as unknown,
    firebaseUser: null as unknown,
    emailVerified: true,
    isLoading: false,
    isProfileLoading: false,
    logout: vi.fn(),
  },
  getResumeAnalysisHistory: vi.fn(),
  submitInternalApplication: vi.fn(),
  getStudentApplications: vi.fn(),
  getRecruiterApplications: vi.fn(),
  updateApplicationStatus: vi.fn(),
  fetchPrivateResumeBlob: vi.fn(),
  listExternalTrackedApplications: vi.fn(),
  upsertExternalTrackedApplication: vi.fn(),
  deleteExternalTrackedApplication: vi.fn(),
  getRecruiterJobs: vi.fn(),
  getNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
}));

vi.mock('../../src/hooks/useAuth', () => ({
  useAuth: () => appMocks.authState,
}));

vi.mock('../../src/services/resumeService', () => ({
  resumeService: {
    getResumeAnalysisHistory: appMocks.getResumeAnalysisHistory,
  },
}));

vi.mock('../../src/services/applicationService', () => ({
  applicationService: {
    readAndValidatePdfFile: vi.fn(),
    submitInternalApplication: appMocks.submitInternalApplication,
    getStudentApplications: appMocks.getStudentApplications,
    getRecruiterApplications: appMocks.getRecruiterApplications,
    updateApplicationStatus: appMocks.updateApplicationStatus,
    fetchPrivateResumeBlob: appMocks.fetchPrivateResumeBlob,
    listExternalTrackedApplications: appMocks.listExternalTrackedApplications,
    upsertExternalTrackedApplication: appMocks.upsertExternalTrackedApplication,
    deleteExternalTrackedApplication: appMocks.deleteExternalTrackedApplication,
  },
}));

vi.mock('../../src/services/jobService', () => ({
  jobService: {
    getRecruiterJobs: appMocks.getRecruiterJobs,
  },
}));

vi.mock('../../src/services/notificationService', () => ({
  notificationService: {
    getNotifications: appMocks.getNotifications,
    markNotificationRead: appMocks.markNotificationRead,
    markAllNotificationsRead: appMocks.markAllNotificationsRead,
  },
}));

vi.mock('../../src/services/universalProfileService', () => ({
  universalProfileService: {
    getUniversalProfile: vi.fn().mockResolvedValue(null),
    saveUniversalProfile: vi.fn().mockResolvedValue(undefined),
  },
}));

import { InternalApplicationModal } from '../../src/components/applications/InternalApplicationModal';
import { ExternalApplicationTrackerModal } from '../../src/components/applications/ExternalApplicationTrackerModal';
import { StudentMyApplicationsPage } from '../../src/pages/student/StudentMyApplicationsPage';
import { RecruiterApplicationsPage } from '../../src/pages/recruiter/RecruiterApplicationsPage';
import type {
  ExternalJobRecord,
  ExternalTrackedApplicationRecord,
  JobApplicationRecord,
  JobPostingRecord,
} from '../../src/types';

function makeJob(): JobPostingRecord {
  return {
    jobId: 'jobStage35_01',
    recruiterId: SYNTHETIC_RECRUITER_UID,
    companyName: 'Northstar Systems Inc.',
    title: 'Frontend TypeScript Engineer',
    department: 'Product Engineering',
    category: 'Software Engineering',
    employmentType: 'Full-time',
    workplaceType: 'Remote',
    location: 'Bengaluru, India',
    vacancies: 2,
    education: "Bachelor's Degree",
    eligibleDegrees: ['B.Tech'],
    graduationYears: [2026],
    experienceMin: 0,
    experienceMax: 2,
    requiredSkills: ['TypeScript', 'React'],
    preferredSkills: [],
    softSkills: ['Communication'],
    certifications: [],
    salaryMin: 900000,
    salaryMax: 1300000,
    stipend: null,
    currency: 'INR',
    salaryFrequency: 'Yearly',
    salaryVisible: true,
    benefits: ['Remote Stipend'],
    description: 'Build scalable web apps.',
    responsibilities: ['React components'],
    qualifications: ['TypeScript'],
    preferredQualifications: [],
    selectionProcess: 'Test -> Interview',
    applicationDeadline: Timestamp.fromMillis(Date.now() + 14 * 86_400_000),
    additionalInfo: '',
    status: 'published',
    effectiveStatus: 'published',
  };
}

function makeApplication(overrides?: Partial<JobApplicationRecord>): JobApplicationRecord {
  const now = Date.now();
  return {
    applicationId: `${SYNTHETIC_STUDENT_UID}__jobStage35_01`,
    jobId: 'jobStage35_01',
    recruiterId: SYNTHETIC_RECRUITER_UID,
    studentId: SYNTHETIC_STUDENT_UID,
    jobTitle: 'Frontend TypeScript Engineer',
    companyName: 'Northstar Systems Inc.',
    location: 'Bengaluru, India',
    employmentType: 'Full-time',
    workplaceType: 'Remote',
    applicationDeadlineMs: now + 14 * 86_400_000,
    applicantDetails: {
      fullName: 'Jordan Synthetic Student',
      email: 'jordan.student@example.edu',
      contactNumber: '+91 98765 43210',
      university: 'Synthetic Tech University',
      degreeSpecialization: 'B.Tech Computer Science',
      graduationYear: 2026,
      relevantSkills: ['TypeScript', 'React'],
      portfolioUrl: 'https://jordan.example.dev',
      githubUrl: 'https://github.com/jordan',
      linkedInUrl: 'https://linkedin.com/in/jordan',
      availability: 'Immediately',
      consentSharedWithRecruiter: true,
    },
    resumeReference: {
      mode: 'uploaded_pdf',
      fileName: 'Jordan_Resume.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 42000,
      resumeAnalysisId: null,
      resumeScore: 86,
      targetRole: 'Frontend Engineer',
      hasPrivateFile: true,
    },
    coverLetter:
      'I built multiple accessible React and TypeScript applications and would love to join Northstar.',
    compatibilityScore: 86,
    eligibilitySummary: {
      passedMandatoryChecks: true,
      advisoryNotes: [],
    },
    status: 'Submitted',
    recruiterNotes: '',
    statusHistory: [
      {
        status: 'Submitted',
        changedByUid: SYNTHETIC_STUDENT_UID,
        changedByRole: 'student',
        changedAtMs: now - 3600_000,
        note: 'Application submitted via TalentIQ AI.',
      },
    ],
    submittedAtMs: now - 3600_000,
    updatedAtMs: now - 3600_000,
    ...overrides,
  };
}

function makeExternalJob(): ExternalJobRecord {
  const now = Date.now();
  return {
    jobId: 'remotive_991',
    externalJobId: '991',
    dedupKey: 'remotive_991',
    source: 'remotive',
    sourceType: 'aggregator_api',
    sourceLabel: 'Remotive',
    attributionText: 'Listed via Remotive',
    title: 'React Frontend Developer',
    companyName: 'RemoteWorks Studio',
    companyWebsite: 'https://remoteworks.example.com',
    companyLogoUrl: null,
    description: 'Remote frontend opportunity.',
    location: 'Worldwide / Remote',
    country: 'Worldwide',
    isIndiaOrRemote: true,
    workplaceType: 'Remote',
    employmentType: 'Full-time',
    experienceMin: 0,
    experienceMax: 3,
    requiredSkills: ['React', 'TypeScript'],
    preferredSkills: [],
    educationRequirements: null,
    salaryMin: null,
    salaryMax: null,
    currency: null,
    salaryFrequency: null,
    salaryVisible: false,
    applicationUrl: 'https://remoteworks.example.com/careers/react-dev',
    sourceUrl: 'https://remotive.com/remote-jobs/react-dev',
    postedAtMs: now - 86_400_000,
    applicationDeadlineMs: null,
    fetchedAtMs: now,
    lastSeenAtMs: now,
    lastVerifiedAtMs: now,
    status: 'active',
  };
}

describe('Stage 3.5 Job Application Frontend Workflows (RTL)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    appMocks.authState.userProfile = SYNTHETIC_STUDENT_PROFILE;
    appMocks.authState.firebaseUser = createMockFirebaseUser({
      uid: SYNTHETIC_STUDENT_UID,
      email: SYNTHETIC_STUDENT_PROFILE.email,
      emailVerified: true,
    });
    appMocks.getNotifications.mockResolvedValue({ notifications: [], unreadCount: 0 });
    appMocks.markNotificationRead.mockResolvedValue(undefined);
    appMocks.markAllNotificationsRead.mockResolvedValue(undefined);
    appMocks.fetchPrivateResumeBlob.mockResolvedValue(
      new Blob(['%PDF-1.7\n'], { type: 'application/pdf' }),
    );
  });

  it('pre-populates InternalApplicationModal from profile & resume, validates consent, reviews, and submits', async () => {
    const user = userEvent.setup();
    const job = makeJob();
    const createdApp = makeApplication();
    appMocks.getResumeAnalysisHistory.mockResolvedValue([
      {
        analysisId: 'res001',
        uid: SYNTHETIC_STUDENT_UID,
        fileName: 'Jordan_Resume.pdf',
        targetRole: 'Frontend Engineer',
        results: {
          ...SYNTHETIC_GEMINI_ANALYSIS_RESULT,
          educationSummary: 'B.Tech Computer Science',
          technicalSkills: ['TypeScript', 'React'],
        },
        createdAt: Timestamp.now(),
      },
    ]);
    appMocks.submitInternalApplication.mockResolvedValue(createdApp);
    const onSubmitted = vi.fn();

    render(
      <InternalApplicationModal
        job={job}
        onClose={vi.fn()}
        onSubmitted={onSubmitted}
      />,
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue('Jordan Synthetic Student')).toBeInTheDocument();
    });
    expect(await screen.findByDisplayValue('B.Tech Computer Science')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Contact Number/i), '+91 98765 43210');
    await user.type(
      screen.getByRole('textbox', { name: /Cover Letter/i }),
      'I have built TypeScript and React systems with automated tests and strong accessibility.',
    );

    // Missing consent fails validation before review
    await user.click(screen.getByRole('button', { name: /Review Application/i }));
    expect(
      screen.getByText(/You must consent to share your application information/i),
    ).toBeInTheDocument();

    // Grant consent and advance to Review Step 2
    await user.click(
      screen.getByRole('checkbox', {
        name: /I consent to share my application profile details/i,
      }),
    );
    await user.click(screen.getByRole('button', { name: /Review Application/i }));

    expect(
      screen.getByText(/Step 2 of 2: Confirm application summary/i),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /Confirm & Submit Application/i }),
    );

    await waitFor(() => {
      expect(appMocks.submitInternalApplication).toHaveBeenCalledTimes(1);
    });
    expect(onSubmitted).toHaveBeenCalledWith(createdApp);
  });

  it('displays explicit no-auto-submit disclaimer and Student-Reported tracker in ExternalApplicationTrackerModal', async () => {
    const user = userEvent.setup();
    const extJob = makeExternalJob();
    const savedExt: ExternalTrackedApplicationRecord = {
      applicationId: 'ext__remotive_991',
      uid: SYNTHETIC_STUDENT_UID,
      jobId: 'remotive_991',
      source: 'remotive',
      sourceLabel: 'Remotive',
      jobTitle: extJob.title,
      companyName: extJob.companyName,
      location: extJob.location,
      employmentType: extJob.employmentType,
      workplaceType: extJob.workplaceType,
      applicationUrl: extJob.applicationUrl,
      status: 'Applied Externally (Self-Reported)',
      notes: 'Submitted via company career page',
      redirectedAtMs: Date.now(),
      appliedAtMs: null,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
    appMocks.upsertExternalTrackedApplication.mockResolvedValue(savedExt);
    const onSaved = vi.fn();

    render(
      <ExternalApplicationTrackerModal
        job={extJob}
        onClose={vi.fn()}
        onSaved={onSaved}
      />,
    );

    expect(
      screen.getByText(/never submits external applications automatically/i),
    ).toBeInTheDocument();

    const officialLink = screen.getByRole('link', {
      name: /Apply on Official Website/i,
    });
    expect(officialLink).toHaveAttribute('href', extJob.applicationUrl);
    expect(officialLink).toHaveAttribute('target', '_blank');
    expect(officialLink).toHaveAttribute('rel', 'noopener noreferrer');

    await user.selectOptions(
      screen.getByLabelText(/Self-Reported Status/i),
      'Applied Externally (Self-Reported)',
    );
    await user.click(
      screen.getByRole('button', { name: /Save to My Applications/i }),
    );

    await waitFor(() => {
      expect(appMocks.upsertExternalTrackedApplication).toHaveBeenCalledTimes(1);
    });
    expect(onSaved).toHaveBeenCalledWith(savedExt);
  });

  it('renders StudentMyApplicationsPage with real KPIs, private PDF viewer, inline Withdraw, and External tab', async () => {
    const user = userEvent.setup();
    const initialApp = makeApplication();
    const withdrawnApp = makeApplication({ status: 'Withdrawn' });
    appMocks.getStudentApplications.mockResolvedValue([initialApp]);
    appMocks.listExternalTrackedApplications.mockResolvedValue([
      {
        applicationId: 'ext__remotive_991',
        uid: SYNTHETIC_STUDENT_UID,
        jobId: 'remotive_991',
        source: 'remotive',
        sourceLabel: 'Remotive',
        jobTitle: 'React Frontend Developer',
        companyName: 'RemoteWorks Studio',
        location: 'Worldwide / Remote',
        employmentType: 'Full-time',
        workplaceType: 'Remote',
        applicationUrl: 'https://remoteworks.example.com/careers/react-dev',
        status: 'Redirected to Official Site',
        notes: 'Followed official apply link',
        redirectedAtMs: Date.now(),
        appliedAtMs: null,
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
      },
    ]);
    appMocks.updateApplicationStatus.mockResolvedValue(withdrawnApp);

    render(
      <MemoryRouter initialEntries={['/student/my-applications']}>
        <Routes>
          <Route
            path="/student/my-applications"
            element={<StudentMyApplicationsPage />}
          />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /Frontend TypeScript Engineer/i }),
      ).toBeInTheDocument();
    });

    expect(screen.getAllByText(/Recruiter-Confirmed/i).length).toBeGreaterThan(0);

    // Inline Withdraw confirmation (no window.confirm)
    await user.click(screen.getByRole('button', { name: /Withdraw Application/i }));
    await user.click(screen.getByRole('button', { name: /Confirm Withdrawal/i }));

    await waitFor(() => {
      expect(appMocks.updateApplicationStatus).toHaveBeenCalledWith(
        initialApp.applicationId,
        expect.objectContaining({ nextStatus: 'Withdrawn' }),
      );
    });

    // Switch to External Applications tab
    await user.click(
      screen.getByRole('tab', { name: /External Applications \(1\)/i }),
    );
    expect(screen.getByText('React Frontend Developer')).toBeInTheDocument();
    expect(screen.getAllByText(/Student-Reported/i).length).toBeGreaterThan(0);
  });

  it('renders RecruiterApplicationsPage candidate queue, private resume button, and stage progression controls', async () => {
    const user = userEvent.setup();
    appMocks.authState.userProfile = SYNTHETIC_RECRUITER_PROFILE;
    appMocks.authState.firebaseUser = createMockFirebaseUser({
      uid: SYNTHETIC_RECRUITER_UID,
      email: SYNTHETIC_RECRUITER_PROFILE.email,
      emailVerified: true,
    });

    const initialApp = makeApplication();
    const updatedApp = makeApplication({
      status: 'Shortlisted',
      recruiterNotes: 'Strong UI architecture experience',
    });

    appMocks.getRecruiterApplications.mockResolvedValue([initialApp]);
    appMocks.getRecruiterJobs.mockResolvedValue([makeJob()]);
    appMocks.updateApplicationStatus.mockResolvedValue(updatedApp);

    render(
      <MemoryRouter initialEntries={['/recruiter/applications']}>
        <Routes>
          <Route
            path="/recruiter/applications"
            element={<RecruiterApplicationsPage />}
          />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /Jordan Synthetic Student/i }),
      ).toBeInTheDocument();
    });

    expect(
      screen.getByRole('button', { name: /View Private PDF/i }),
    ).toBeInTheDocument();

    await user.type(
      screen.getByLabelText(/Recruiter Internal Notes/i),
      'Strong UI architecture experience',
    );
    await user.click(
      screen.getByRole('button', { name: /Move to Shortlisted/i }),
    );

    await waitFor(() => {
      expect(appMocks.updateApplicationStatus).toHaveBeenCalledWith(
        initialApp.applicationId,
        expect.objectContaining({
          nextStatus: 'Shortlisted',
          recruiterNotes: 'Strong UI architecture experience',
        }),
      );
    });
  });
});
