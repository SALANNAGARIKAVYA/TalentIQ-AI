import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FirebaseError } from 'firebase/app';
import { Timestamp } from 'firebase/firestore';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SYNTHETIC_RECRUITER_PROFILE,
  SYNTHETIC_RECRUITER_UID,
  SYNTHETIC_STUDENT_PROFILE,
  SYNTHETIC_STUDENT_UID,
  createMockFirebaseUser,
} from '../fixtures/syntheticAuthFixtures';

type StoredRecord = Record<string, unknown>;

const portalMocks = vi.hoisted(() => {
  const store = new Map<string, StoredRecord>();
  let generatedCounter = 1;

  const doc = vi.fn((_db: unknown, ...segments: string[]) => {
    if (segments.length === 1 && segments[0] === 'jobs') {
      const id = `jobPortal_${generatedCounter++}`;
      return { path: `jobs/${id}`, id };
    }
    const path = segments.join('/');
    return { path, id: segments[segments.length - 1] };
  });

  const collection = vi.fn((_db: unknown, ...segments: string[]) => ({
    path: segments.join('/'),
  }));
  const where = vi.fn((field: string, op: string, value: unknown) => ({
    field,
    op,
    value,
  }));
  const orderBy = vi.fn((field: string, direction: 'asc' | 'desc' = 'asc') => ({
    orderByField: field,
    direction,
  }));
  const limit = vi.fn((n: number) => ({ limit: n }));
  const query = vi.fn((colRef: { path: string }, ...constraints: unknown[]) => ({
    colPath: colRef.path,
    constraints,
  }));

  const resolveTimestamp = (val: unknown, fallbackMs: number): unknown =>
    val === 'SERVER_TIMESTAMP' ? Timestamp.fromMillis(fallbackMs) : val;

  const normalizeStoredDoc = (
    payload: StoredRecord,
    existing?: StoredRecord,
  ): StoredRecord => {
    const nowMs = Date.now();
    const next: StoredRecord = { ...(existing ?? {}), ...payload };
    next.createdAt = resolveTimestamp(
      next.createdAt ?? existing?.createdAt ?? 'SERVER_TIMESTAMP',
      nowMs - 5000,
    );
    next.updatedAt = resolveTimestamp(next.updatedAt, nowMs);
    next.publishedAt = resolveTimestamp(next.publishedAt, nowMs);
    next.closedAt = resolveTimestamp(next.closedAt, nowMs);
    next.savedAt = resolveTimestamp(next.savedAt, nowMs);
    return next;
  };

  const getDoc = vi.fn(async (ref: { path: string }) => {
    const found = store.get(ref.path);
    return {
      id: ref.path.split('/').pop() ?? '',
      exists: () => Boolean(found),
      data: () => found,
    };
  });

  const getDocs = vi.fn(
    async (q: {
      colPath: string;
      constraints: Array<{
        field?: string;
        op?: string;
        value?: unknown;
        orderByField?: string;
        direction?: 'asc' | 'desc';
      }>;
    }) => {
      const targetDepth = q.colPath.split('/').length + 1;
      const whereClauses = q.constraints.filter((c) => Boolean(c.field));
      const docs: Array<{
        id: string;
        exists: () => boolean;
        data: () => StoredRecord;
      }> = [];

      for (const [docPath, data] of store.entries()) {
        if (!docPath.startsWith(`${q.colPath}/`)) continue;
        if (docPath.split('/').length !== targetDepth) continue;

        let matches = true;
        for (const clause of whereClauses) {
          const val = data[clause.field!];
          if (clause.op === '==') {
            if (val !== clause.value) {
              matches = false;
              break;
            }
          } else if (clause.op === '>') {
            const valMs =
              val instanceof Timestamp ? val.toMillis() : Number(val ?? 0);
            const targetMs =
              clause.value instanceof Timestamp
                ? clause.value.toMillis()
                : Number(clause.value ?? 0);
            if (!(valMs > targetMs)) {
              matches = false;
              break;
            }
          }
        }
        if (!matches) continue;

        docs.push({
          id: docPath.split('/').pop() ?? '',
          exists: () => true,
          data: () => data,
        });
      }

      const orderClause = q.constraints.find((c) => Boolean(c.orderByField));
      if (orderClause?.orderByField) {
        const field = orderClause.orderByField;
        const dir = orderClause.direction === 'desc' ? -1 : 1;
        docs.sort((a, b) => {
          const aVal = a.data()[field];
          const bVal = b.data()[field];
          const aMs = aVal instanceof Timestamp ? aVal.toMillis() : Number(aVal ?? 0);
          const bMs = bVal instanceof Timestamp ? bVal.toMillis() : Number(bVal ?? 0);
          return (aMs - bMs) * dir;
        });
      }

      return { docs };
    },
  );

  const setDoc = vi.fn(async (ref: { path: string }, payload: StoredRecord) => {
    store.set(ref.path, normalizeStoredDoc(payload));
  });

  const updateDoc = vi.fn(
    async (ref: { path: string }, payload: StoredRecord) => {
      const existing = store.get(ref.path);
      if (!existing) {
        throw new Error(`Missing doc at ${ref.path}`);
      }
      store.set(ref.path, normalizeStoredDoc(payload, existing));
    },
  );

  const deleteDoc = vi.fn(async (ref: { path: string }) => {
    store.delete(ref.path);
  });

  const writeBatch = vi.fn(() => {
    const ops: Array<() => void> = [];
    return {
      set: (ref: { path: string }, payload: StoredRecord) => {
        ops.push(() => {
          store.set(ref.path, normalizeStoredDoc(payload));
        });
      },
      update: (ref: { path: string }, payload: StoredRecord) => {
        ops.push(() => {
          const existing = store.get(ref.path) ?? {};
          store.set(ref.path, normalizeStoredDoc(payload, existing));
        });
      },
      delete: (ref: { path: string }) => {
        ops.push(() => {
          store.delete(ref.path);
        });
      },
      commit: vi.fn(async () => {
        for (const op of ops) op();
      }),
    };
  });

  return {
    store,
    resetStore: () => {
      store.clear();
      generatedCounter = 1;
    },
    onAuthStateChanged: vi.fn(),
    signOut: vi.fn().mockResolvedValue(undefined),
    browserLocalPersistence: { type: 'LOCAL' },
    setPersistence: vi.fn().mockResolvedValue(undefined),
    doc,
    collection,
    where,
    orderBy,
    limit,
    query,
    getDoc,
    getDocs,
    setDoc,
    updateDoc,
    deleteDoc,
    writeBatch,
    serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
    auth: { currentUser: null as unknown },
    db: { __mockDb: true },
  };
});

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => portalMocks.auth),
  browserLocalPersistence: portalMocks.browserLocalPersistence,
  setPersistence: portalMocks.setPersistence,
  onAuthStateChanged: portalMocks.onAuthStateChanged,
  signOut: portalMocks.signOut,
  reload: vi.fn(),
  createUserWithEmailAndPassword: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  sendEmailVerification: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  updateProfile: vi.fn(),
}));

vi.mock('firebase/firestore', async () => {
  const actual = await vi.importActual<typeof import('firebase/firestore')>(
    'firebase/firestore',
  );
  return {
    ...actual,
    getFirestore: vi.fn(() => portalMocks.db),
    doc: portalMocks.doc,
    collection: portalMocks.collection,
    where: portalMocks.where,
    orderBy: portalMocks.orderBy,
    limit: portalMocks.limit,
    query: portalMocks.query,
    getDoc: portalMocks.getDoc,
    getDocs: portalMocks.getDocs,
    setDoc: portalMocks.setDoc,
    updateDoc: portalMocks.updateDoc,
    deleteDoc: portalMocks.deleteDoc,
    writeBatch: portalMocks.writeBatch,
    serverTimestamp: portalMocks.serverTimestamp,
  };
});

vi.mock('../../src/firebase', async () => {
  const actual = await vi.importActual<typeof import('../../src/firebase')>(
    '../../src/firebase',
  );
  return {
    ...actual,
    auth: portalMocks.auth,
    db: portalMocks.db,
    firebaseConfigError: null,
    testFirestoreConnection: vi.fn().mockResolvedValue(true),
  };
});

import { AuthProvider } from '../../src/context/AuthContext';
import { ProtectedRoute } from '../../src/components/ProtectedRoute';
import { StudentOverviewPage } from '../../src/pages/dashboard/StudentOverviewPage';
import { StudentJobMatchingPage } from '../../src/pages/student/StudentJobMatchingPage';
import { StudentJobDetailPage } from '../../src/pages/student/StudentJobDetailPage';
import { jobService } from '../../src/services/jobService';
import { JobFormValues } from '../../src/types';

function makeFormValues(overrides?: Partial<JobFormValues>): JobFormValues {
  const nextYear = new Date().getUTCFullYear() + 1;
  return {
    companyName: 'Northstar Systems Inc.',
    title: 'Full Stack Software Engineer',
    department: 'Product Engineering',
    category: 'Software Engineering',
    employmentType: 'Full-time',
    workplaceType: 'Remote',
    location: 'Bengaluru, India',
    vacancies: 3,
    education: "Bachelor's Degree",
    eligibleDegrees: ['B.Tech', 'B.E.'],
    graduationYears: [2025, 2026],
    experienceMin: 0,
    experienceMax: 2,
    requiredSkills: ['TypeScript', 'React', 'Node.js'],
    preferredSkills: ['PostgreSQL'],
    softSkills: ['Communication'],
    certifications: [],
    salaryMin: 900000,
    salaryMax: 1400000,
    stipend: null,
    currency: 'INR',
    salaryFrequency: 'Yearly',
    benefits: ['Health Insurance', 'Remote Stipend'],
    salaryVisible: true,
    description:
      'Build scalable full-stack web workflows with strict data validation and accessibility.',
    responsibilities: [
      'Architect modular TypeScript interfaces and responsive React views',
    ],
    qualifications: ['Strong knowledge of React, TypeScript, and REST APIs'],
    preferredQualifications: ['Familiarity with Firebase Security Rules'],
    selectionProcess: 'Online assessment -> Technical panel -> Hiring manager chat',
    applicationDeadline: `${nextYear}-09-15`,
    additionalInfo: 'Flexible hybrid working policy.',
    ...overrides,
  };
}

function setSignedInSession(role: 'recruiter' | 'student') {
  const uid =
    role === 'recruiter' ? SYNTHETIC_RECRUITER_UID : SYNTHETIC_STUDENT_UID;
  const email =
    role === 'recruiter'
      ? SYNTHETIC_RECRUITER_PROFILE.email
      : SYNTHETIC_STUDENT_PROFILE.email;
  const mockUser = createMockFirebaseUser({ uid, email, emailVerified: true });
  portalMocks.auth.currentUser = mockUser;
  portalMocks.onAuthStateChanged.mockImplementation(
    (_auth: unknown, callback: (u: unknown) => void) => {
      callback(mockUser);
      return () => {};
    },
  );
}

function renderStudentApp(initialEntries: string[]) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={initialEntries}>
        <Routes>
          <Route element={<ProtectedRoute allowedRole="student" />}>
            <Route path="/student/dashboard" element={<StudentOverviewPage />} />
            <Route
              path="/student/job-matching"
              element={<StudentJobMatchingPage />}
            />
            <Route
              path="/student/job-matching/:jobId"
              element={<StudentJobDetailPage />}
            />
          </Route>
          <Route
            path="/recruiter/dashboard"
            element={<div>Recruiter Dashboard Fallback</div>}
          />
          <Route path="/login" element={<div>Login Page</div>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe('Student Job Portal & End-to-End Recruiter -> Student Persistence Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    portalMocks.resetStore();

    portalMocks.store.set(`users/${SYNTHETIC_RECRUITER_UID}`, {
      ...SYNTHETIC_RECRUITER_PROFILE,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
    portalMocks.store.set(`users/${SYNTHETIC_STUDENT_UID}`, {
      ...SYNTHETIC_STUDENT_PROFILE,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
  });

  it('displays exact empty state "No job opportunities available yet." and marks Dashboard Job Matching card Available Now', async () => {
    setSignedInSession('student');
    const firstView = renderStudentApp(['/student/dashboard']);

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /Welcome back, Jordan/i }),
      ).toBeInTheDocument();
    });

    const mainRegion = screen.getByRole('main');
    const jobMatchingLink = within(mainRegion).getByRole('link', {
      name: /Job Matching/i,
    });
    expect(within(jobMatchingLink).getByText('Open Workspace')).toBeInTheDocument();
    expect(
      within(jobMatchingLink).queryByText(/Coming Soon/i),
    ).not.toBeInTheDocument();

    firstView.unmount();
    renderStudentApp(['/student/job-matching']);

    await waitFor(() => {
      expect(
        screen.getByText('No job opportunities available yet.'),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText(/email-verified recruiter accounts/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/verified recruiting teams/i),
    ).not.toBeInTheDocument();
  });

  it('completes full flow: Recruiter Publishes Jobs -> Student Searches & Filters -> Views Details -> Saves & Refreshes -> Removes Bookmark', async () => {
    const user = userEvent.setup();

    // 1. Recruiter Login & Job Creation / Publishing
    setSignedInSession('recruiter');

    const visiblePublishedJob = await jobService.publishJob(
      SYNTHETIC_RECRUITER_UID,
      makeFormValues({
        title: 'Frontend TypeScript Developer',
        location: 'Bengaluru, India',
        workplaceType: 'Remote',
        employmentType: 'Full-time',
        requiredSkills: ['TypeScript', 'React'],
        experienceMin: 0,
        experienceMax: 2,
        salaryVisible: true,
        salaryMin: 900000,
        salaryMax: 1400000,
      }),
    );

    const hiddenSalaryPublishedJob = await jobService.publishJob(
      SYNTHETIC_RECRUITER_UID,
      makeFormValues({
        title: 'Data Platform Intern',
        companyName: 'Northstar Analytics',
        location: 'Hyderabad, India',
        workplaceType: 'On-site',
        employmentType: 'Internship',
        requiredSkills: ['Python', 'SQL'],
        experienceMin: 0,
        experienceMax: 1,
        salaryVisible: false,
        salaryMin: null,
        salaryMax: null,
        stipend: 55000,
      }),
    );

    const draftJob = await jobService.saveDraftJob(
      SYNTHETIC_RECRUITER_UID,
      makeFormValues({ title: 'Draft Stealth Architect' }),
    );

    const closedJob = await jobService.publishJob(
      SYNTHETIC_RECRUITER_UID,
      makeFormValues({ title: 'Closed QA Lead' }),
    );
    await jobService.closeJob(SYNTHETIC_RECRUITER_UID, closedJob);

    // Inject an expired published job directly into mock store
    portalMocks.store.set('jobs/expiredJob001', {
      ...portalMocks.store.get(`jobs/${visiblePublishedJob.jobId}`),
      jobId: 'expiredJob001',
      title: 'Expired Legacy Role',
      applicationDeadline: Timestamp.fromMillis(Date.now() - 86_400_000),
      status: 'published',
    });

    // 2. Student Login & Open Job Matching Portal
    setSignedInSession('student');
    const studentPortalMount = renderStudentApp(['/student/job-matching']);

    await waitFor(() => {
      expect(
        screen.getByText('Frontend TypeScript Developer'),
      ).toBeInTheDocument();
    });

    // Draft, closed, and expired jobs must NOT appear
    expect(screen.getByText('Data Platform Intern')).toBeInTheDocument();
    expect(screen.queryByText(draftJob.title)).not.toBeInTheDocument();
    expect(screen.queryByText('Closed QA Lead')).not.toBeInTheDocument();
    expect(screen.queryByText('Expired Legacy Role')).not.toBeInTheDocument();

    // Hidden salary job never reveals compensation figures
    expect(
      screen.getByText('Compensation undisclosed by employer'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/55,000/)).not.toBeInTheDocument();

    // 3. Test Search & Filters (including visible-salary-only filtering)
    await user.type(
      screen.getByLabelText(/Search Jobs, Company, or Skills/i),
      'TypeScript',
    );
    expect(
      screen.getByText('Frontend TypeScript Developer'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Data Platform Intern')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Reset Filters/i }));
    expect(screen.getByText('Data Platform Intern')).toBeInTheDocument();

    // Filter by minimum visible salary: hidden-salary job (55,000 private) must be excluded even if threshold is low
    await user.type(screen.getByLabelText(/Min Disclosed Amount/i), '10000');
    expect(
      screen.getByText('Frontend TypeScript Developer'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Data Platform Intern')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Reset Filters/i }));

    // 4. Open Job Details Page & Save Job
    const firstDetailLink = screen.getByRole('link', {
      name: 'Frontend TypeScript Developer',
    });
    await user.click(firstDetailLink);

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Frontend TypeScript Developer' }),
      ).toBeInTheDocument();
    });

    expect(
      screen.getByRole('heading', { name: /Company Information/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('Required Technical Skills (2)')).toBeInTheDocument();
    expect(
      screen.getByText(/AI Job Matching \(Live — Stage 3\.4\)/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Check My AI Match Score/i }),
    ).toHaveAttribute('href', '/student/ai-job-matching');
    expect(
      screen.getByText(/Direct TalentIQ Application \(Live — Stage 3\.5\)/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Apply Directly Now/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^Save Job$/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Remove Saved Job/i }),
      ).toBeInTheDocument();
    });

    expect(
      portalMocks.store.has(
        `users/${SYNTHETIC_STUDENT_UID}/savedJobs/${visiblePublishedJob.jobId}`,
      ),
    ).toBe(true);

    // 5. Simulate Full Page Refresh & Verify Persistence on Portal + Detail Page
    studentPortalMount.unmount();

    const refreshedPortalMount = renderStudentApp(['/student/job-matching']);

    await waitFor(() => {
      expect(
        screen.getByRole('tab', { name: /Saved Jobs \(1\)/i }),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole('tab', { name: /Saved Jobs \(1\)/i }));
    expect(
      screen.getByText('Frontend TypeScript Developer'),
    ).toBeInTheDocument();

    // Remove Saved Job from Saved Jobs tab and verify Firestore deletion persists
    await user.click(screen.getByRole('button', { name: /Remove Saved/i }));

    await waitFor(() => {
      expect(screen.getByText('No saved jobs yet')).toBeInTheDocument();
    });
    expect(
      portalMocks.store.has(
        `users/${SYNTHETIC_STUDENT_UID}/savedJobs/${visiblePublishedJob.jobId}`,
      ),
    ).toBe(false);

    // Attempting to view hidden-salary job directly still hides salary
    refreshedPortalMount.unmount();
    renderStudentApp([
      `/student/job-matching/${hiddenSalaryPublishedJob.jobId}`,
    ]);
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Data Platform Intern' }),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText(/Compensation undisclosed by employer/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/55,000/)).not.toBeInTheDocument();
  });

  it('prevents students from viewing draft/closed jobs directly by URL and enforces student role guard against recruiters', async () => {
    setSignedInSession('recruiter');
    const draft = await jobService.saveDraftJob(
      SYNTHETIC_RECRUITER_UID,
      makeFormValues({ title: 'Internal Draft Role' }),
    );

    // Student cannot open draft job URL
    setSignedInSession('student');
    const studentView = renderStudentApp([`/student/job-matching/${draft.jobId}`]);
    await waitFor(() => {
      expect(screen.getByText('Job Posting Unavailable')).toBeInTheDocument();
    });
    studentView.unmount();

    // Recruiter cannot enter /student/job-matching protected route
    setSignedInSession('recruiter');
    renderStudentApp(['/student/job-matching']);
    await waitFor(() => {
      expect(
        screen.getByText('Recruiter Dashboard Fallback'),
      ).toBeInTheDocument();
    });
  });

  it('never displays empty state when published jobs query fails and isolates savedJobs failures with distinct error classes', async () => {
    const user = userEvent.setup();
    setSignedInSession('recruiter');
    await jobService.publishJob(
      SYNTHETIC_RECRUITER_UID,
      makeFormValues({ title: 'Backend Cloud Engineer' }),
    );

    // Case 1: Published jobs query fails with failed-precondition (missing index) while savedJobs succeeds
    setSignedInSession('student');
    const originalGetDocs = portalMocks.getDocs.getMockImplementation();
    portalMocks.getDocs.mockImplementation(async (q: { colPath: string }) => {
      if (q.colPath === 'jobs') {
        throw new FirebaseError(
          'failed-precondition',
          'The query requires an index.',
        );
      }
      return { docs: [] };
    });

    const firstMount = renderStudentApp(['/student/job-matching']);
    await waitFor(() => {
      expect(screen.getByText(/Available Jobs · Firestore Index/i)).toBeInTheDocument();
    });
    expect(
      screen.getByText(/Unable to load published job opportunities/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('No job opportunities available yet.'),
    ).not.toBeInTheDocument();

    // Case 2: Published jobs succeeds, savedJobs fails with permission-denied -> jobs still render!
    portalMocks.getDocs.mockImplementation(async (q) => {
      if (q.colPath.endsWith('/savedJobs')) {
        throw new FirebaseError(
          'permission-denied',
          'Missing or insufficient permissions.',
        );
      }
      return originalGetDocs!(q);
    });

    await user.click(screen.getByRole('button', { name: /Retry Loading Jobs/i }));

    await waitFor(() => {
      expect(screen.getByText('Backend Cloud Engineer')).toBeInTheDocument();
    });
    expect(
      screen.getByText(/Saved Jobs · Firestore Security Rules/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /Saved Jobs/i }));
    expect(screen.getByText(/Unable to load saved jobs/i)).toBeInTheDocument();
    expect(screen.queryByText('No saved jobs yet')).not.toBeInTheDocument();

    firstMount.unmount();
  });

  it('distinguishes 403 PERMISSION_DENIED on GET /api/jobs/external from a successful 200 empty response', async () => {
    const user = userEvent.setup();
    setSignedInSession('student');

    const originalFetch = globalThis.fetch;
    try {
      // 1. Mock 403 PERMISSION_DENIED from /api/jobs/external
      globalThis.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/jobs/external')) {
          return new Response(
            JSON.stringify({
              stage: 'firestore_rules',
              code: 'permission-denied',
              error:
                'Permission denied by Firestore security rules on externalJobs in talentiq-ai-9837e.',
            }),
            { status: 403, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }) as unknown as typeof fetch;

      const view = renderStudentApp(['/student/job-matching']);

      await waitFor(() => {
        expect(
          screen.getByText(/External Jobs · Firestore Security Rules/i),
        ).toBeInTheDocument();
      });
      expect(
        screen.getByText(/Permission denied by Firestore security rules on externalJobs/i),
      ).toBeInTheDocument();
      expect(
        screen.queryByText(/0 active external opportunities/i),
      ).not.toBeInTheDocument();

      // 2. Retry when endpoint returns 200 empty response -> error disappears and synced empty notice renders
      globalThis.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/jobs/external')) {
          return new Response(
            JSON.stringify({
              jobs: [],
              totalCount: 0,
              activeCount: 0,
              newTodayCount: 0,
              lastSuccessfulSyncAtMs: null,
              isStaleWarning: false,
              sources: [],
              officialSearchLinks: [],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }) as unknown as typeof fetch;

      await user.click(screen.getByRole('button', { name: /Retry External Jobs/i }));

      await waitFor(() => {
        expect(
          screen.getByText(/0 active external opportunities are currently available/i),
        ).toBeInTheDocument();
      });
      expect(
        screen.queryByText(/External Jobs · Firestore Security Rules/i),
      ).not.toBeInTheDocument();

      view.unmount();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('distinguishes provider sync errors from empty states and renders live external opportunities', async () => {
    setSignedInSession('student');

    const originalFetch = globalThis.fetch;
    try {
      globalThis.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/jobs/external')) {
          return new Response(
            JSON.stringify({
              jobs: [],
              totalCount: 0,
              activeCount: 0,
              newTodayCount: 0,
              lastSuccessfulSyncAtMs: null,
              isStaleWarning: false,
              sources: [
                {
                  sourceId: 'remotive',
                  name: 'Remotive',
                  sourceType: 'aggregator_api',
                  enabled: true,
                  configured: true,
                  connectionStatus: 'error',
                  statusMessage: 'Remotive HTTP 503',
                  attributionRequired: true,
                  attributionText: 'Remotive API',
                  rateLimitNote: 'Public',
                  lastSyncAtMs: Date.now(),
                  lastSuccessAtMs: null,
                  lastRetrievedCount: 0,
                  lastNewCount: 0,
                  lastUpdatedCount: 0,
                  lastDuplicateCount: 0,
                  lastFailedCount: 1,
                  consecutiveFailures: 1,
                  cooldownUntilMs: null,
                  lastHttpStatus: 503,
                  lastErrorMessage: 'Remotive returned HTTP 503',
                },
              ],
              officialSearchLinks: [],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }) as unknown as typeof fetch;

      const failedView = renderStudentApp(['/student/job-matching']);
      await waitFor(() => {
        expect(
          screen.getByText(/External Aggregated Roles · Provider Sync Failed/i),
        ).toBeInTheDocument();
      });
      expect(
        screen.queryByText(/Synced Empty State/i),
      ).not.toBeInTheDocument();
      failedView.unmount();

      globalThis.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/jobs/external')) {
          return new Response(
            JSON.stringify({
              jobs: [
                {
                  jobId: 'ext_greenhouse_101',
                  source: 'greenhouse',
                  sourceType: 'ats_feed',
                  sourceLabel: 'Greenhouse ATS',
                  attributionText: 'Official Greenhouse Job Board API (groww).',
                  title: 'Software Engineer Intern',
                  companyName: 'Groww',
                  companyWebsite: null,
                  companyLogoUrl: null,
                  description: 'Build financial frontend systems.',
                  location: 'Bengaluru, India',
                  country: 'India',
                  isIndiaOrRemote: true,
                  workplaceType: 'Hybrid',
                  employmentType: 'Internship',
                  experienceMin: 0,
                  experienceMax: 1,
                  requiredSkills: ['React', 'TypeScript'],
                  preferredSkills: [],
                  educationRequirements: null,
                  salaryMin: null,
                  salaryMax: null,
                  currency: null,
                  salaryFrequency: null,
                  salaryVisible: false,
                  applicationUrl: 'https://boards.greenhouse.io/groww/jobs/101',
                  sourceUrl: 'https://boards.greenhouse.io/groww/jobs/101',
                  postedAtMs: Date.now(),
                  applicationDeadlineMs: null,
                  fetchedAtMs: Date.now(),
                  lastVerifiedAtMs: Date.now(),
                  status: 'active',
                },
              ],
              totalCount: 1,
              activeCount: 1,
              newTodayCount: 1,
              lastSuccessfulSyncAtMs: Date.now(),
              isStaleWarning: false,
              sources: [],
              officialSearchLinks: [],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }) as unknown as typeof fetch;

      const liveView = renderStudentApp(['/student/job-matching']);
      await waitFor(() => {
        expect(screen.getByText('Software Engineer Intern')).toBeInTheDocument();
      });
      expect(screen.getByText(/Groww · Bengaluru, India/i)).toBeInTheDocument();
      expect(
        screen.getByRole('link', { name: /Official Application Site/i }),
      ).toHaveAttribute('href', 'https://boards.greenhouse.io/groww/jobs/101');
      liveView.unmount();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});


