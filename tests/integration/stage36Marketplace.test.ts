import type { GoogleGenAI } from '@google/genai';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp, type ServerApiDependencies } from '../../server';
import {
  CampusPlacementDriveInputSchema,
  UniversalStudentProfileSchema,
  computeMarketplaceProfileCompleteness,
} from '../../src/schemas/marketplaceSchema';
import type {
  CampusPlacementDriveRecord,
  PlacementCoordinatorRecord,
  UniversalStudentProfileRecord,
} from '../../src/types';
import {
  SYNTHETIC_RECRUITER_UID,
  SYNTHETIC_STUDENT_UID,
  TEST_PROJECT_ID,
} from '../fixtures/syntheticAuthFixtures';

function buildMarketplaceApp(options?: {
  uid?: string;
  email?: string;
  admin?: boolean;
  roleAuthorized?: boolean;
  isCoordinator?: boolean;
  drives?: CampusPlacementDriveRecord[];
  universalProfile?: UniversalStudentProfileRecord | null;
}) {
  const uid = options?.uid ?? SYNTHETIC_STUDENT_UID;
  const email = options?.email ?? 'student@example.edu';
  const storedDrives = [...(options?.drives ?? [])];

  const coordinatorRecord: PlacementCoordinatorRecord | null = options?.isCoordinator
    ? {
        uid,
        email,
        fullName: 'Placement Coordinator',
        institution: 'TalentIQ Institute',
        grantedByUid: 'admin-owner-01',
        grantedAtMs: Date.now() - 10_000,
      }
    : null;

  const marketplaceStore: ServerApiDependencies['marketplaceStore'] = {
    getUniversalStudentProfile: vi.fn().mockResolvedValue(options?.universalProfile ?? null),
    getPlacementCoordinatorRecord: vi.fn().mockResolvedValue(coordinatorRecord),
    listPlacementCoordinators: vi
      .fn()
      .mockResolvedValue(coordinatorRecord ? [coordinatorRecord] : []),
    upsertPlacementCoordinator: vi.fn().mockResolvedValue(undefined),
    deletePlacementCoordinator: vi.fn().mockResolvedValue(undefined),
    listCampusDrives: vi.fn().mockImplementation(async (_token, opts) => {
      if (opts?.coordinatorUid) {
        return storedDrives.filter((d) => d.coordinatorUid === opts.coordinatorUid);
      }
      if (opts?.activeOnly) {
        return storedDrives.filter((d) => d.status === 'active');
      }
      return storedDrives;
    }),
    getCampusDriveById: vi.fn().mockImplementation(async (_token, driveId) => {
      return storedDrives.find((d) => d.driveId === driveId) ?? null;
    }),
    upsertCampusDrive: vi.fn().mockImplementation(async (_token, drive) => {
      const idx = storedDrives.findIndex((d) => d.driveId === drive.driveId);
      if (idx >= 0) {
        storedDrives[idx] = drive;
      } else {
        storedDrives.push(drive);
      }
      return drive;
    }),
  };

  const externalJobStore: ServerApiDependencies['externalJobStore'] = {
    listActiveExternalJobs: vi.fn().mockResolvedValue([]),
    listAllExternalJobsForAdmin: vi.fn().mockResolvedValue([]),
    getExternalJobById: vi.fn().mockResolvedValue(null),
    upsertExternalJobsBatch: vi.fn().mockResolvedValue(0),
    listJobSources: vi.fn().mockResolvedValue([]),
    upsertJobSource: vi.fn().mockResolvedValue(undefined),
    listRecentSyncLogs: vi.fn().mockResolvedValue([]),
    createSyncLog: vi.fn().mockResolvedValue(undefined),
    getStudentJobPreferences: vi.fn().mockResolvedValue(null),
    getLatestResumeAnalysis: vi.fn().mockResolvedValue(null),
    listPublishedRecruiterJobs: vi.fn().mockResolvedValue([]),
    tryGetCronServiceAccessToken: vi
      .fn()
      .mockResolvedValue({ token: null, reason: 'No ADC' }),
  };

  const applicationStore: ServerApiDependencies['applicationStore'] = {
    getJobRawById: vi.fn().mockResolvedValue({
      jobId: 'job_internal_01',
      recruiterId: SYNTHETIC_RECRUITER_UID,
      companyName: 'CloudScale India',
      title: 'Associate Software Engineer',
      department: 'Platform',
      category: 'Software Engineering',
      employmentType: 'Full-time',
      workplaceType: 'Hybrid',
      location: 'Bengaluru, India',
      vacancies: 3,
      education: "Bachelor's Degree",
      eligibleDegrees: ['B.Tech'],
      graduationYears: [2026],
      experienceMin: 0,
      experienceMax: 1,
      requiredSkills: ['TypeScript', 'React', 'Node.js'],
      preferredSkills: ['PostgreSQL'],
      softSkills: ['Communication'],
      certifications: [],
      salaryMin: 900000,
      salaryMax: 1200000,
      stipend: null,
      currency: 'INR',
      salaryFrequency: 'Yearly',
      salaryVisible: true,
      benefits: [],
      description: 'Build reliable TypeScript & React full-stack web services.',
      responsibilities: ['Build frontend and API endpoints'],
      qualifications: ['TypeScript fundamentals'],
      preferredQualifications: [],
      selectionProcess: 'Online test -> Technical round',
      applicationDeadline: null,
      additionalInfo: '',
      status: 'published',
      effectiveStatus: 'published',
    }),
    getResumeAnalysisById: vi.fn().mockResolvedValue(null),
    getLatestResumeAnalysis: vi.fn().mockResolvedValue(null),
    getApplicationById: vi.fn().mockResolvedValue(null),
    createInternalApplication: vi.fn().mockResolvedValue(undefined),
    listStudentApplications: vi.fn().mockResolvedValue([]),
    listRecruiterApplications: vi.fn().mockResolvedValue([]),
    updateApplicationStatus: vi.fn().mockResolvedValue(undefined),
    getPrivateApplicationResume: vi.fn().mockResolvedValue(null),
    listUserNotifications: vi.fn().mockResolvedValue([]),
    markUserNotificationRead: vi.fn().mockResolvedValue(undefined),
  };

  const app = createApiApp({
    verifyIdToken: async () => ({
      uid,
      aud: TEST_PROJECT_ID,
      email,
      email_verified: true,
      admin: options?.admin,
    }),
    verifyStudentRole: async () => {
      if (options?.roleAuthorized === false) {
        return {
          authorized: false,
          status: 403,
          stage: 'student_role',
          message: 'Student role required.',
        };
      }
      return { authorized: true, status: 200, serverTimeMs: Date.now() };
    },
    marketplaceStore,
    externalJobStore,
    applicationStore,
    getGeminiClient: () =>
      ({
        models: {
          generateContent: vi.fn().mockResolvedValue({
            text: JSON.stringify({
              summaryHeadline:
                'Strong TypeScript & React alignment for Associate Software Engineer at CloudScale India.',
              tailoredResumeHighlights: [
                'Highlight your TypeScript & React campus project work directly aligned with CloudScale India.',
                'Emphasize Node.js REST API integration experience.',
              ],
              coverLetterDraft:
                'Dear Hiring Team at CloudScale India,\n\nI am excited to apply for the Associate Software Engineer role. With hands-on TypeScript, React, and Node.js project experience, I look forward to contributing to your platform team.',
              likelyApplicationQuestions: [
                {
                  question: 'Why are you interested in CloudScale India?',
                  guidance:
                    'Connect your full-stack TypeScript projects to their platform engineering work.',
                  sampleAnswer:
                    'I enjoy building reliable TypeScript and React systems and want to grow on a collaborative platform team.',
                },
                {
                  question: 'Describe a technical challenge you solved recently.',
                  guidance: 'Explain problem, root cause, fix, and measurable outcome.',
                  sampleAnswer:
                    'In my capstone project, I resolved API race conditions by adding schema validation and deterministic state updates.',
                },
              ],
              interviewPrepRecommendations: [
                'Review TypeScript type narrowing and React hook lifecycle patterns.',
                'Prepare concise walkthroughs of your Node.js projects.',
              ],
            }),
          }),
        },
      }) as unknown as Pick<GoogleGenAI, 'models'>,
    waitMs: async () => {},
  });

  return { app, storedDrives };
}

describe('Stage 3.6 Universal Profile, Campus Placements & AI Application Assistant', () => {
  it('validates CGPA scale bounds and computes marketplace completeness accurately', () => {
    const validProfile = UniversalStudentProfileSchema.parse({
      uid: SYNTHETIC_STUDENT_UID,
      fullName: 'Jordan Student',
      email: 'jordan@example.edu',
      university: 'NIT Bengaluru',
      degreeSpecialization: 'B.Tech Computer Science',
      graduationYear: 2026,
      cgpa: 8.65,
      cgpaScale: '10',
      technicalSkills: ['TypeScript', 'React', 'Node.js'],
      academicProjects: [
        {
          title: 'Campus Placement Tracker',
          description: 'Built an accessible full-stack React and TypeScript job portal.',
          techStack: ['React', 'TypeScript'],
          link: 'https://github.com/example/tracker',
        },
      ],
      preferredResumeAnalysisId: 'res_01',
      githubUrl: 'https://github.com/jordanstudent',
      updatedAtMs: Date.now(),
    });
    expect(validProfile.cgpa).toBe(8.65);

    const completeness = computeMarketplaceProfileCompleteness(validProfile);
    expect(completeness.percentage).toBe(100);
    expect(completeness.missingFields).toEqual([]);

    const invalidScale = UniversalStudentProfileSchema.safeParse({
      ...validProfile,
      cgpa: 5.2,
      cgpaScale: '4',
    });
    expect(invalidScale.success).toBe(false);
  });

  it('enforces coordinator-only campus drive publishing and active-only student listing', async () => {
    const futureDeadlineMs = Date.now() + 10 * 86_400_000;
    const validDrivePayload = CampusPlacementDriveInputSchema.parse({
      companyName: 'FinStack Technologies',
      title: 'Graduate Software Engineer',
      driveType: 'On-Campus',
      location: 'Bengaluru, India',
      workplaceType: 'Hybrid',
      employmentType: 'Full-time',
      eligibleDepartments: ['CSE', 'IT'],
      graduationBatches: [2026],
      minCgpa: 7.5,
      registrationDeadlineMs: futureDeadlineMs,
      placementStages: ['Resume Shortlist', 'Online Test', 'Technical Interview'],
      compensationVisible: true,
      compensationSummary: '10-12 LPA',
      requiredSkills: ['Java', 'SQL'],
      description:
        'Campus placement recruitment drive for 2026 graduating students in CSE and IT.',
      officialRegistrationUrl: 'https://careers.finstack.example.com/campus-2026',
      status: 'active',
    });

    // 1. Standard student cannot create a campus placement drive
    const { app: studentApp } = buildMarketplaceApp({
      isCoordinator: false,
      admin: false,
    });
    const deniedPost = await request(studentApp)
      .post('/api/campus/drives')
      .set('Authorization', 'Bearer student-token')
      .send(validDrivePayload);
    expect(deniedPost.status).toBe(403);
    expect(deniedPost.body.code).toBe('permission-denied');

    // 2. Authorized coordinator can publish & update a drive
    const { app: coordApp, storedDrives } = buildMarketplaceApp({
      uid: 'coord_uid_01',
      email: 'placement@nitb.edu',
      isCoordinator: true,
    });
    const createdRes = await request(coordApp)
      .post('/api/campus/drives')
      .set('Authorization', 'Bearer coord-token')
      .send(validDrivePayload);
    expect(createdRes.status).toBe(201);
    expect(createdRes.body.drive.companyName).toBe('FinStack Technologies');
    expect(storedDrives).toHaveLength(1);

    const driveId = createdRes.body.drive.driveId as string;
    const patchRes = await request(coordApp)
      .patch(`/api/campus/drives/${driveId}`)
      .set('Authorization', 'Bearer coord-token')
      .send({ location: 'Hyderabad, India' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.drive.location).toBe('Hyderabad, India');

    // 3. Verified student can list active campus drives (excluding closed/expired)
    const { app: studentListApp } = buildMarketplaceApp({
      drives: [
        ...storedDrives,
        {
          ...storedDrives[0],
          driveId: 'drive_closed_02',
          status: 'closed',
        },
      ],
    });
    const listRes = await request(studentListApp)
      .get('/api/campus/drives')
      .set('Authorization', 'Bearer student-token');
    expect(listRes.status).toBe(200);
    expect(listRes.body.drives).toHaveLength(1);
    expect(listRes.body.drives[0].driveId).toBe(driveId);
  });

  it('generates grounded AI Application Assistant preparation guidance for verified students', async () => {
    const { app } = buildMarketplaceApp({
      universalProfile: {
        uid: SYNTHETIC_STUDENT_UID,
        fullName: 'Jordan Student',
        email: 'jordan@example.edu',
        contactNumber: '+91 98765 43210',
        location: 'Bengaluru, India',
        university: 'NIT Bengaluru',
        degreeSpecialization: 'B.Tech CSE',
        graduationYear: 2026,
        cgpa: 8.7,
        cgpaScale: '10',
        technicalSkills: ['TypeScript', 'React'],
        softSkills: ['Teamwork'],
        academicProjects: [],
        certifications: [],
        internshipExperience: [],
        preferredResumeAnalysisId: null,
        portfolioUrl: '',
        githubUrl: '',
        linkedInUrl: '',
        preferredRoles: ['Software Engineer'],
        preferredLocations: ['Bengaluru'],
        availability: 'Immediately',
        updatedAtMs: Date.now(),
      },
    });

    const res = await request(app)
      .post('/api/ai/application-assistant')
      .set('Authorization', 'Bearer valid-student-token')
      .send({
        targetType: 'internal',
        jobId: 'job_internal_01',
        focusAreas: ['resume_tailoring', 'cover_letter'],
      });

    expect(res.status).toBe(200);
    expect(res.body.jobTitle).toBe('Associate Software Engineer');
    expect(res.body.companyName).toBe('CloudScale India');
    expect(res.body.deterministicSummary.matchedSkills).toEqual([
      'TypeScript',
      'React',
    ]);
    expect(res.body.deterministicSummary.missingSkills).toEqual(['Node.js']);
    expect(res.body.groundedNotice).toContain('official job requirements');
  });
});
