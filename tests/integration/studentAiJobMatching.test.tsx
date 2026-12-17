import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Timestamp } from 'firebase/firestore';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SYNTHETIC_STUDENT_PROFILE,
  SYNTHETIC_STUDENT_UID,
  createMockFirebaseUser,
} from '../fixtures/syntheticAuthFixtures';
import { MATCH_ADVISORY_DISCLAIMER } from '../../src/schemas/jobMatchSchema';
import type {
  CampusPlacementDriveRecord,
  JobMatchAnalysisRecord,
  JobPostingRecord,
  PublicExternalJobDto,
  ResumeAnalysisRecord,
  SavedExternalJobRecord,
  SavedJobRecord,
} from '../../src/types';

const mockState = vi.hoisted(() => ({
  resumes: [] as ResumeAnalysisRecord[],
  jobs: [] as JobPostingRecord[],
  externalJobs: [] as PublicExternalJobDto[],
  campusDrives: [] as CampusPlacementDriveRecord[],
  savedJobs: [] as SavedJobRecord[],
  savedExternalJobs: [] as SavedExternalJobRecord[],
  savedMatches: [] as JobMatchAnalysisRecord[],
  explainCallCount: 0,
  shouldFailJobs: false,
  shouldFailAi: false,
}));

const authMocks = vi.hoisted(() => ({
  signOut: vi.fn(async () => {}),
  useAuth: vi.fn(),
}));

const serviceMocks = vi.hoisted(() => ({
  getResumeAnalysisHistory: vi.fn(async () => [...mockState.resumes]),
  getPublishedJobsForStudents: vi.fn(async () => {
    if (mockState.shouldFailJobs) {
      throw new Error('Permission denied by Firestore security rules.');
    }
    return [...mockState.jobs];
  }),
  getSavedJobs: vi.fn(async () => [...mockState.savedJobs]),
  saveJob: vi.fn(async (_uid: string, job: JobPostingRecord) => {
    const bookmark: SavedJobRecord = {
      jobId: job.jobId,
      uid: SYNTHETIC_STUDENT_UID,
      jobTitle: job.title,
      companyName: job.companyName,
      location: job.location,
      employmentType: job.employmentType,
      workplaceType: job.workplaceType,
      applicationDeadline: job.applicationDeadline,
      savedAt: Timestamp.now(),
    };
    mockState.savedJobs = [bookmark, ...mockState.savedJobs];
    return bookmark;
  }),
  removeSavedJob: vi.fn(async (_uid: string, jobId: string) => {
    mockState.savedJobs = mockState.savedJobs.filter((j) => j.jobId !== jobId);
  }),
  getSavedExternalJobs: vi.fn(async () => [...mockState.savedExternalJobs]),
  saveExternalJob: vi.fn(
    async (
      _uid: string,
      job: Pick<
        PublicExternalJobDto,
        | 'jobId'
        | 'title'
        | 'companyName'
        | 'location'
        | 'employmentType'
        | 'workplaceType'
        | 'source'
        | 'sourceLabel'
        | 'applicationUrl'
        | 'applicationDeadlineMs'
      >,
    ) => {
      const saved: SavedExternalJobRecord = {
        jobId: job.jobId,
        uid: SYNTHETIC_STUDENT_UID,
        jobTitle: job.title,
        companyName: job.companyName,
        location: job.location,
        employmentType: job.employmentType,
        workplaceType: job.workplaceType,
        source: job.source,
        sourceLabel: job.sourceLabel,
        applicationUrl: job.applicationUrl,
        applicationDeadlineMs: job.applicationDeadlineMs,
        savedAtMs: Date.now(),
      };
      mockState.savedExternalJobs = [saved, ...mockState.savedExternalJobs];
      return saved;
    },
  ),
  removeSavedExternalJob: vi.fn(async (_uid: string, jobId: string) => {
    mockState.savedExternalJobs = mockState.savedExternalJobs.filter(
      (j) => j.jobId !== jobId,
    );
  }),
  getExternalJobs: vi.fn(async () => ({
    jobs: [...mockState.externalJobs],
    totalCount: mockState.externalJobs.length,
    activeCount: mockState.externalJobs.length,
    newTodayCount: mockState.externalJobs.length,
    lastSuccessfulSyncAtMs: Date.now(),
    isStaleWarning: false,
    initialSyncRequired: mockState.externalJobs.length === 0,
    syncStatusNote: null,
    schedulerMode: 'manual_trigger_only' as const,
    sources: [],
    officialSearchLinks: [],
  })),
  listOpenCampusDrives: vi.fn(async () => ({
    drives: [...mockState.campusDrives],
    isPlacementCoordinator: false,
  })),
  getSavedJobMatchHistory: vi.fn(async () => [...mockState.savedMatches]),
  explainJobMatchWithAI: vi.fn(
    async (
      job: JobPostingRecord,
      _resume: ResumeAnalysisRecord,
      deterministic: {
        matchedRequiredSkills: string[];
        missingRequiredSkills: string[];
        eligibilityConcerns: string[];
      },
    ) => {
      mockState.explainCallCount += 1;
      if (mockState.shouldFailAi) {
        throw new Error('Gemini AI quota temporarily exceeded (503).');
      }
      return {
        overallSummary: `AI summary for ${job.title} at ${job.companyName}.`,
        advisoryDisclaimer: MATCH_ADVISORY_DISCLAIMER,
        recommendationReasons: ['Evidenced React and TypeScript projects.'],
        evidencedMatchingSkills: deterministic.matchedRequiredSkills,
        missingOrUnverifiedSkills: deterministic.missingRequiredSkills,
        eligibilityConcerns: deterministic.eligibilityConcerns,
        relevantProjectExperience: ['Built student analytics web portal.'],
        suggestedResumeImprovements: ['Quantify API latency metrics.'],
        recommendedLearningPriorities: deterministic.missingRequiredSkills,
        practicalPreparationActivities: ['Build a containerized CI workflow.'],
      };
    },
  ),
  saveJobMatchAnalysis: vi.fn(
    async (
      uid: string,
      input: {
        job: JobPostingRecord;
        resume: ResumeAnalysisRecord;
        deterministic: {
          algorithmVersion: string;
          resumeVersion: string;
          jobVersion: string;
          overallScore: number;
          compatibilityBand: JobMatchAnalysisRecord['compatibilityBand'];
          evidenceCoverage: number;
          meetsMandatoryRequirements: boolean;
          eligibilityConcerns: string[];
          matchedRequiredSkills: string[];
          missingRequiredSkills: string[];
          matchedPreferredSkills: string[];
          missingPreferredSkills: string[];
          matchedSoftSkills: string[];
          missingSoftSkills: string[];
          criteria: JobMatchAnalysisRecord['scoreBreakdown']['criteria'];
        };
        aiExplanation: JobMatchAnalysisRecord['aiExplanation'];
      },
    ) => {
      const existing = mockState.savedMatches.find(
        (m) =>
          m.jobId === input.job.jobId &&
          m.sourceResumeAnalysisId === input.resume.analysisId &&
          m.jobVersion === input.deterministic.jobVersion &&
          m.resumeVersion === input.deterministic.resumeVersion,
      );
      if (existing) {
        return { record: existing, reusedExisting: true };
      }
      const created: JobMatchAnalysisRecord = {
        analysisId: `match_${mockState.savedMatches.length + 1}`,
        uid,
        jobId: input.job.jobId,
        jobTitle: input.job.title,
        companyName: input.job.companyName,
        employmentType: input.job.employmentType,
        workplaceType: input.job.workplaceType,
        location: input.job.location,
        jobStatusAtAnalysis: 'published',
        applicationDeadline: input.job.applicationDeadline,
        sourceResumeAnalysisId: input.resume.analysisId,
        sourceResumeFileName: input.resume.fileName,
        targetRole: input.resume.targetRole,
        algorithmVersion: input.deterministic.algorithmVersion,
        resumeVersion: input.deterministic.resumeVersion,
        jobVersion: input.deterministic.jobVersion,
        compatibilityScore: input.deterministic.overallScore,
        compatibilityBand: input.deterministic.compatibilityBand,
        evidenceCoverage: input.deterministic.evidenceCoverage,
        meetsMandatoryRequirements: input.deterministic.meetsMandatoryRequirements,
        scoreBreakdown: {
          overallScore: input.deterministic.overallScore,
          compatibilityBand: input.deterministic.compatibilityBand,
          evidenceCoverage: input.deterministic.evidenceCoverage,
          meetsMandatoryRequirements: input.deterministic.meetsMandatoryRequirements,
          eligibilityConcerns: input.deterministic.eligibilityConcerns,
          matchedRequiredSkills: input.deterministic.matchedRequiredSkills,
          missingRequiredSkills: input.deterministic.missingRequiredSkills,
          matchedPreferredSkills: input.deterministic.matchedPreferredSkills,
          missingPreferredSkills: input.deterministic.missingPreferredSkills,
          matchedSoftSkills: input.deterministic.matchedSoftSkills,
          missingSoftSkills: input.deterministic.missingSoftSkills,
          criteria: input.deterministic.criteria,
        },
        aiExplanation: input.aiExplanation,
        createdAt: Timestamp.now(),
      };
      mockState.savedMatches = [created, ...mockState.savedMatches];
      return { record: created, reusedExisting: false };
    },
  ),
  deleteJobMatchAnalysis: vi.fn(async (_uid: string, analysisId: string) => {
    mockState.savedMatches = mockState.savedMatches.filter(
      (m) => m.analysisId !== analysisId,
    );
  }),
}));

vi.mock('../../src/hooks/useAuth', () => ({
  useAuth: () => authMocks.useAuth(),
}));

vi.mock('../../src/services/resumeService', () => ({
  resumeService: {
    getResumeAnalysisHistory: serviceMocks.getResumeAnalysisHistory,
  },
}));

vi.mock('../../src/services/jobService', () => ({
  jobService: {
    getPublishedJobsForStudents: serviceMocks.getPublishedJobsForStudents,
  },
}));

vi.mock('../../src/services/savedJobService', () => ({
  savedJobService: {
    getSavedJobs: serviceMocks.getSavedJobs,
    saveJob: serviceMocks.saveJob,
    removeSavedJob: serviceMocks.removeSavedJob,
    getSavedExternalJobs: serviceMocks.getSavedExternalJobs,
    saveExternalJob: serviceMocks.saveExternalJob,
    removeSavedExternalJob: serviceMocks.removeSavedExternalJob,
  },
}));

vi.mock('../../src/services/externalJobService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/services/externalJobService')>();
  return {
    ...actual,
    externalJobService: {
      ...actual.externalJobService,
      getExternalJobs: serviceMocks.getExternalJobs,
    },
  };
});

vi.mock('../../src/services/campusDriveService', () => ({
  campusDriveService: {
    listOpenCampusDrives: serviceMocks.listOpenCampusDrives,
  },
}));

vi.mock('../../src/services/applicationService', () => ({
  applicationService: {
    getStudentApplications: vi.fn(async () => []),
    listExternalTrackedApplications: vi.fn(async () => []),
  },
}));

vi.mock('../../src/services/jobMatchService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/services/jobMatchService')>();
  return {
    ...actual,
    jobMatchService: {
      getSavedJobMatchHistory: serviceMocks.getSavedJobMatchHistory,
      explainJobMatchWithAI: serviceMocks.explainJobMatchWithAI,
      saveJobMatchAnalysis: serviceMocks.saveJobMatchAnalysis,
      deleteJobMatchAnalysis: serviceMocks.deleteJobMatchAnalysis,
    },
  };
});

import { StudentAiJobMatchingPage } from '../../src/pages/student/StudentAiJobMatchingPage';

function makeResumeFixture(id: string, fileName: string, skills: string[]): ResumeAnalysisRecord {
  return {
    analysisId: id,
    uid: SYNTHETIC_STUDENT_UID,
    fileName,
    targetRole: 'Full Stack Developer',
    createdAt: Timestamp.now(),
    results: {
      overallScore: 86,
      roleRelevanceScore: 88,
      resumeStructureScore: 84,
      projectExperienceScore: 85,
      technicalSkills: skills,
      softSkills: ['Communication'],
      educationSummary: 'B.Tech Computer Science (2026)',
      projectExperience: ['Student analytics web portal'],
      workExperience: ['Frontend Intern (6 months)'],
      strengths: ['Clean React workflows'],
      weaknesses: ['Cloud orchestration'],
      matchingSkills: skills,
      missingSkills: ['Kubernetes'],
      recommendations: [
        {
          priority: 'Medium',
          title: 'Practice Kubernetes',
          detail: 'Deploy a sample microservice using Kubernetes.',
        },
      ],
      rubricNote: 'Rubric note',
    },
  };
}

function makeJobFixture(overrides: Partial<JobPostingRecord>): JobPostingRecord {
  const future = Timestamp.fromMillis(Date.now() + 14 * 86_400_000);
  const created = Timestamp.now();
  return {
    jobId: 'job_1',
    recruiterId: '',
    companyName: 'Northstar Systems Inc.',
    title: 'React TypeScript Engineer',
    department: 'Engineering',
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
    requiredSkills: ['React', 'TypeScript'],
    preferredSkills: ['Docker'],
    softSkills: ['Communication'],
    certifications: [],
    salaryMin: 900000,
    salaryMax: 1200000,
    stipend: null,
    currency: 'INR',
    salaryFrequency: 'Yearly',
    salaryVisible: true,
    benefits: [],
    description: 'Build reliable React UI workflows.',
    responsibilities: ['Develop features'],
    qualifications: ['React and TypeScript'],
    preferredQualifications: [],
    selectionProcess: 'Technical interview',
    applicationDeadline: future,
    additionalInfo: '',
    status: 'published',
    effectiveStatus: 'published',
    createdAt: created,
    updatedAt: created,
    publishedAt: created,
    closedAt: null,
    ...overrides,
  };
}

describe('Stage 3.4 StudentAiJobMatchingPage Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mockState.explainCallCount = 0;
    mockState.shouldFailJobs = false;
    mockState.shouldFailAi = false;
    mockState.savedJobs = [];
    mockState.savedExternalJobs = [];
    mockState.externalJobs = [];
    mockState.campusDrives = [];
    mockState.savedMatches = [];

    mockState.resumes = [
      makeResumeFixture('resume_react', 'React_Resume.pdf', ['React', 'TypeScript']),
      makeResumeFixture('resume_python', 'Data_Resume.pdf', ['Python', 'SQL', 'Docker']),
    ];
    mockState.jobs = [
      makeJobFixture({
        jobId: 'job_react',
        title: 'Frontend React Engineer',
        requiredSkills: ['React', 'TypeScript'],
      }),
      makeJobFixture({
        jobId: 'job_senior_java',
        title: 'Principal Java Architect',
        requiredSkills: ['Java', 'Spring Boot'],
        experienceMin: 5,
        experienceMax: 8,
      }),
      makeJobFixture({
        jobId: 'job_closed',
        title: 'Closed Legacy Role',
        status: 'closed',
        effectiveStatus: 'closed',
      }),
    ];

    authMocks.useAuth.mockReturnValue({
      firebaseUser: createMockFirebaseUser(),
      userProfile: SYNTHETIC_STUDENT_PROFILE,
      isLoading: false,
      isProfileLoading: false,
      signOut: authMocks.signOut,
    });
  });

  function renderPage() {
    return render(
      <MemoryRouter initialEntries={['/student/ai-job-matching']}>
        <Routes>
          <Route path="/student/ai-job-matching" element={<StudentAiJobMatchingPage />} />
          <Route path="/student/skill-gap" element={<div>Skill Gap Target Page</div>} />
          <Route path="/student/jobs/:jobId" element={<div>Full Job Details View</div>} />
          <Route path="/student/jobs/external/:jobId" element={<div>External Job Details View</div>} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it('ranks active published jobs, hides closed/expired roles, supports resume switching, AI explanation, persistence, bookmarking, and skill-gap link', async () => {
    const user = userEvent.setup();
    renderPage();

    await waitFor(() => {
      const detailRegion = screen.getByLabelText(
        'Detailed match evaluation for Frontend React Engineer',
      );
      expect(
        within(detailRegion).getByRole('heading', { name: 'Frontend React Engineer' }),
      ).toBeInTheDocument();
    });

    // Closed job must never be rendered in recommended active matches
    expect(screen.queryByText('Closed Legacy Role')).not.toBeInTheDocument();

    // Principal Java Architect shows mandatory eligibility concern banner when inspected
    const javaHeading = screen.getByRole('heading', { name: 'Principal Java Architect' });
    const javaCard = javaHeading.closest('article');
    expect(javaCard).not.toBeNull();
    await user.click(within(javaCard!).getByRole('button', { name: /Inspect Match/i }));
    expect(
      screen.getByRole('region', { name: /Mandatory eligibility concerns/i }),
    ).toBeInTheDocument();

    // Switch back to top job, generate AI explanation, and save to Firestore history
    const reactCardHeading = screen
      .getAllByRole('heading', { name: 'Frontend React Engineer' })
      .find((el) => Boolean(el.closest('article')));
    expect(reactCardHeading).toBeDefined();
    await user.click(
      within(reactCardHeading!.closest('article')!).getByRole('button', {
        name: /Inspect Match/i,
      }),
    );
    await user.click(screen.getByRole('button', { name: /Generate AI Match Explanation/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/AI summary for Frontend React Engineer at Northstar Systems Inc/i),
      ).toBeInTheDocument();
    });
    expect(mockState.explainCallCount).toBe(1);

    await user.click(screen.getByRole('button', { name: /Save Match Analysis/i }));
    await waitFor(() => {
      expect(serviceMocks.saveJobMatchAnalysis).toHaveBeenCalledTimes(1);
    });

    // Bookmark job from detail panel
    await user.click(screen.getByRole('button', { name: /^Save Job$/i }));
    await waitFor(() => {
      expect(serviceMocks.saveJob).toHaveBeenCalledTimes(1);
    });

    // Switch resume report cleanly
    await user.selectOptions(
      screen.getByLabelText(/Source Resume Analysis Report/i),
      'resume_python',
    );
    await waitFor(() => {
      expect(
        screen.getByText(/Data_Resume\.pdf \(Full Stack Developer\)/i),
      ).toBeInTheDocument();
    });

    // Open Saved Match History tab and inspect saved entry
    await user.click(screen.getByRole('tab', { name: /Saved Match History/i }));
    expect(screen.getByText('Up to Date')).toBeInTheDocument();

    // Verify "Improve My Skills" link navigates to Skill Gap Analyzer
    await user.click(screen.getByRole('tab', { name: /Recommended Matches/i }));
    await user.click(screen.getByRole('link', { name: /Improve My Skills/i }));
    expect(screen.getByText('Skill Gap Target Page')).toBeInTheDocument();
  });

  it('shows empty resume guidance when student has zero resume analyses', async () => {
    mockState.resumes = [];
    renderPage();

    await waitFor(() => {
      expect(
        screen.getByText(/Analyze a Resume First to Unlock Personalized Matching/i),
      ).toBeInTheDocument();
    });
  });

  it('isolates job retrieval and Gemini AI errors while preserving deterministic scores', async () => {
    const user = userEvent.setup();
    mockState.shouldFailAi = true;
    renderPage();

    await waitFor(() => {
      const detailRegion = screen.getByLabelText(
        'Detailed match evaluation for Frontend React Engineer',
      );
      expect(
        within(detailRegion).getByRole('heading', { name: 'Frontend React Engineer' }),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Generate AI Match Explanation/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/Gemini AI quota temporarily exceeded/i),
      ).toBeInTheDocument();
    });
    // Deterministic score section remains intact despite Gemini error
    expect(screen.getByText(/Deterministic Score Breakdown/i)).toBeInTheDocument();

    mockState.shouldFailJobs = true;
    mockState.jobs = [];
    renderPage();
    await waitFor(() => {
      expect(screen.getAllByRole('alert').length).toBeGreaterThanOrEqual(1);
    });
  });

  it('evaluates external jobs and campus placement drives even when zero internal recruiter jobs exist, and supports external bookmarking and official application links', async () => {
    const user = userEvent.setup();
    const nowMs = Date.now();
    mockState.jobs = [];
    mockState.externalJobs = [
      {
        jobId: 'ext_gh_fullstack_01',
        source: 'greenhouse',
        sourceType: 'ats_feed',
        sourceLabel: 'Greenhouse ATS',
        attributionText: 'Official Greenhouse board for Groww',
        title: 'Full Stack Engineer (React + TypeScript)',
        companyName: 'Groww',
        companyWebsite: 'https://groww.in',
        companyLogoUrl: null,
        description: 'Build full stack React and TypeScript fintech apps in Bengaluru.',
        location: 'Bengaluru, India',
        country: 'India',
        isIndiaOrRemote: true,
        workplaceType: 'Hybrid',
        employmentType: 'Full-time',
        experienceMin: 0,
        experienceMax: 2,
        requiredSkills: ['React', 'TypeScript'],
        preferredSkills: ['Node.js'],
        educationRequirements: "Bachelor's Degree",
        salaryMin: 1200000,
        salaryMax: 1800000,
        currency: 'INR',
        salaryFrequency: 'Yearly',
        salaryVisible: true,
        applicationUrl: 'https://boards.greenhouse.io/groww/jobs/12345',
        sourceUrl: 'https://boards.greenhouse.io/groww/jobs/12345',
        postedAtMs: nowMs - 86_400_000,
        applicationDeadlineMs: nowMs + 10 * 86_400_000,
        fetchedAtMs: nowMs,
        lastVerifiedAtMs: nowMs,
        status: 'active',
      },
    ];
    mockState.campusDrives = [
      {
        driveId: 'drive_campus_01',
        coordinatorUid: 'coord_1',
        coordinatorEmail: 'placement@college.edu',
        companyName: 'Campus Tech India',
        title: 'Software Engineer Trainee',
        driveType: 'On-Campus',
        location: 'Hyderabad, India',
        workplaceType: 'On-site',
        employmentType: 'Full-time',
        eligibleDepartments: ['CSE'],
        graduationBatches: [2026],
        minCgpa: 7.0,
        registrationDeadlineMs: nowMs + 14 * 86_400_000,
        placementStages: ['Coding Test', 'Technical Interview'],
        compensationVisible: true,
        compensationSummary: 'INR 8 LPA',
        requiredSkills: ['React'],
        description: 'Campus placement drive for 2026 graduates.',
        officialRegistrationUrl: 'https://campus.college.edu/drives/01',
        status: 'active',
        createdAtMs: nowMs - 3600_000,
        updatedAtMs: nowMs - 3600_000,
      },
    ];

    renderPage();

    await waitFor(() => {
      expect(
        screen.getAllByRole('heading', {
          name: 'Full Stack Engineer (React + TypeScript)',
        }).length,
      ).toBeGreaterThanOrEqual(1);
    });

    // Active Jobs Evaluated KPI reflects external + campus (2 total, not 0!)
    const activeKpiCard = screen.getByText('Active Jobs Evaluated').closest('div');
    expect(activeKpiCard).not.toBeNull();
    expect(within(activeKpiCard!).getByText('2')).toBeInTheDocument();

    // Filter by Job Source works cleanly
    await user.selectOptions(screen.getByLabelText(/Job Source/i), 'campus');
    expect(screen.getByRole('tab', { name: /Recommended Matches \(1\)/i })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/Job Source/i), 'all');

    const extCard = screen
      .getAllByRole('heading', { name: 'Full Stack Engineer (React + TypeScript)' })
      .find((h) => Boolean(h.closest('article')))!
      .closest('article')!;

    // Inspect Match selects the external job in MatchDetailPanel
    await user.click(within(extCard).getByRole('button', { name: /Inspect Match/i }));
    const detailRegion = screen.getByLabelText(
      'Detailed match evaluation for Full Stack Engineer (React + TypeScript)',
    );
    expect(detailRegion).toBeInTheDocument();

    // External card exposes official Apply Now link and saves bookmark via saveExternalJob
    const applyNowLink = within(extCard).getByRole('link', { name: /Apply Now/i });
    expect(applyNowLink).toHaveAttribute(
      'href',
      'https://boards.greenhouse.io/groww/jobs/12345',
    );

    await user.click(
      within(extCard).getByRole('button', {
        name: /Save Full Stack Engineer \(React \+ TypeScript\)/i,
      }),
    );
    await waitFor(() => {
      expect(serviceMocks.saveExternalJob).toHaveBeenCalledTimes(1);
    });
  });
});
