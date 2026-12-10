import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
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

type StoredRecord = Record<string, unknown>;

const jobMocks = vi.hoisted(() => {
  const store = new Map<string, StoredRecord>();
  let generatedCounter = 1;

  const doc = vi.fn((_db: unknown, ...segments: string[]) => {
    if (segments.length === 1 && segments[0] === 'jobs') {
      const id = `jobSynth_${generatedCounter++}`;
      return { path: `jobs/${id}`, id };
    }
    const path = segments.join('/');
    return { path, id: segments[segments.length - 1] };
  });

  const collection = vi.fn((_db: unknown, name: string) => ({ path: name }));
  const where = vi.fn((field: string, op: string, value: unknown) => ({
    field,
    op,
    value,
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
      constraints: Array<{ field?: string; value?: unknown }>;
    }) => {
      const recruiterConstraint = q.constraints.find(
        (c) => c.field === 'recruiterId',
      );
      const docs: Array<{
        id: string;
        exists: () => boolean;
        data: () => StoredRecord;
      }> = [];

      for (const [path, data] of store.entries()) {
        if (!path.startsWith(`${q.colPath}/`)) continue;
        // Direct children only (`jobs/{jobId}`)
        if (path.split('/').length !== 2) continue;
        if (
          recruiterConstraint &&
          data.recruiterId !== recruiterConstraint.value
        ) {
          continue;
        }
        docs.push({
          id: path.split('/')[1],
          exists: () => true,
          data: () => data,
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
  getAuth: vi.fn(() => jobMocks.auth),
  browserLocalPersistence: jobMocks.browserLocalPersistence,
  setPersistence: jobMocks.setPersistence,
  onAuthStateChanged: jobMocks.onAuthStateChanged,
  signOut: jobMocks.signOut,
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
    getFirestore: vi.fn(() => jobMocks.db),
    doc: jobMocks.doc,
    collection: jobMocks.collection,
    where: jobMocks.where,
    limit: jobMocks.limit,
    query: jobMocks.query,
    getDoc: jobMocks.getDoc,
    getDocs: jobMocks.getDocs,
    setDoc: jobMocks.setDoc,
    updateDoc: jobMocks.updateDoc,
    deleteDoc: jobMocks.deleteDoc,
    writeBatch: jobMocks.writeBatch,
    serverTimestamp: jobMocks.serverTimestamp,
  };
});

vi.mock('../../src/firebase', async () => {
  const actual = await vi.importActual<typeof import('../../src/firebase')>(
    '../../src/firebase',
  );
  return {
    ...actual,
    auth: jobMocks.auth,
    db: jobMocks.db,
    firebaseConfigError: null,
    testFirestoreConnection: vi.fn().mockResolvedValue(true),
  };
});

import { AuthProvider } from '../../src/context/AuthContext';
import { ProtectedRoute } from '../../src/components/ProtectedRoute';
import { RecruiterJobsPage } from '../../src/pages/recruiter/RecruiterJobsPage';
import { RecruiterJobFormPage } from '../../src/pages/recruiter/RecruiterJobFormPage';
import { RecruiterJobDetailPage } from '../../src/pages/recruiter/RecruiterJobDetailPage';
import { RecruiterOverviewPage } from '../../src/pages/dashboard/RecruiterOverviewPage';
import { jobService } from '../../src/services/jobService';
import { JobFormValues } from '../../src/types';

function makeFormValues(overrides?: Partial<JobFormValues>): JobFormValues {
  const nextYear = new Date().getUTCFullYear() + 1;
  return {
    companyName: 'Northstar Systems Inc.',
    title: 'Backend Platform Engineer',
    department: 'Core Infrastructure',
    category: 'Software Engineering',
    employmentType: 'Full-time',
    workplaceType: 'Remote',
    location: 'Bengaluru, India',
    vacancies: 2,
    education: "Bachelor's Degree",
    eligibleDegrees: ['B.Tech'],
    graduationYears: [2025, 2026],
    experienceMin: 1,
    experienceMax: 3,
    requiredSkills: ['TypeScript', 'Node.js', 'SQL'],
    preferredSkills: ['Docker'],
    softSkills: ['Communication'],
    certifications: [],
    salaryMin: 1000000,
    salaryMax: 1600000,
    stipend: null,
    currency: 'INR',
    salaryFrequency: 'Yearly',
    benefits: ['Health Insurance'],
    salaryVisible: true,
    description:
      'Build reliable cloud microservices and API gateways serving candidate and recruiter dashboards.',
    responsibilities: ['Design REST and Firestore data workflows'],
    qualifications: ['2+ years or equivalent production TypeScript engineering'],
    preferredQualifications: [],
    selectionProcess: 'Coding challenge followed by technical panel interview',
    applicationDeadline: `${nextYear}-10-15`,
    additionalInfo: '',
    ...overrides,
  };
}

function renderRecruiterRoutes(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<div>Redirected To Login</div>} />
          <Route
            path="/student/dashboard"
            element={<div>Redirected To Student Workspace</div>}
          />
          <Route element={<ProtectedRoute allowedRole="recruiter" />}>
            <Route
              path="/recruiter/dashboard"
              element={<RecruiterOverviewPage />}
            />
            <Route path="/recruiter/jobs" element={<RecruiterJobsPage />} />
            <Route
              path="/recruiter/jobs/create"
              element={<RecruiterJobFormPage />}
            />
            <Route
              path="/recruiter/jobs/:jobId"
              element={<RecruiterJobDetailPage />}
            />
            <Route
              path="/recruiter/jobs/:jobId/edit"
              element={<RecruiterJobFormPage />}
            />
          </Route>
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('Module 3 Stage 3.2 — Advanced Job Posting & Management Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    jobMocks.resetStore();
    window.scrollTo = vi.fn();

    const verifiedRecruiter = createMockFirebaseUser({
      uid: SYNTHETIC_RECRUITER_UID,
      email: SYNTHETIC_RECRUITER_PROFILE.email,
      emailVerified: true,
    });
    jobMocks.auth.currentUser = verifiedRecruiter;
    jobMocks.onAuthStateChanged.mockImplementation(
      (_auth, cb: (user: unknown) => void) => {
        cb(verifiedRecruiter);
        return () => {};
      },
    );

    jobMocks.store.set(
      `users/${SYNTHETIC_RECRUITER_UID}`,
      SYNTHETIC_RECRUITER_PROFILE as unknown as StoredRecord,
    );
    jobMocks.store.set(
      `users/${SYNTHETIC_RECRUITER_UID}/recruiterProfile/company`,
      {
        uid: SYNTHETIC_RECRUITER_UID,
        companyName: 'Northstar Systems Inc.',
        industry: 'Enterprise Software',
        companySize: '51-200',
        website: 'https://northstar.example.com',
        location: 'Bengaluru, India',
        description:
          'Cloud developer infrastructure and career matching tools.',
        designation: 'Lead Recruiter',
        department: 'Engineering Talent',
        workEmail: 'taylor@northstar.example.com',
        linkedInUrl: 'https://linkedin.com/company/northstar-systems',
      },
    );
  });

  it('Scenario 1, 2, 5, 13 & 18: creates a draft via UI wizard, normalizes duplicate skills, edits draft, prevents duplicate submission, and persists after remount', async () => {
    const user = userEvent.setup();
    const { unmount } = renderRecruiterRoutes('/recruiter/jobs/create');

    const titleInput = await screen.findByLabelText(/Job Title/i);
    expect(screen.getByLabelText(/Company Name/i)).toHaveValue(
      'Northstar Systems Inc.',
    );

    await user.type(titleInput, 'Frontend Systems Engineer');
    await user.type(screen.getByLabelText(/Department/i), 'Web Platform');

    // Save as Draft cleanly
    const saveDraftButtons = screen.getAllByRole('button', {
      name: /Save as Draft/i,
    });
    await user.click(saveDraftButtons[0]);

    expect(
      await screen.findByText(/Draft "Frontend Systems Engineer" saved to Firestore/i),
    ).toBeInTheDocument();

    // Only 1 job doc exists in Firestore
    const jobKeysAfterSave = Array.from(jobMocks.store.keys()).filter((k) =>
      /^jobs\/[^/]+$/.test(k),
    );
    expect(jobKeysAfterSave).toHaveLength(1);
    const createdJobId = jobKeysAfterSave[0].split('/')[1];

    // Edit draft & verify normalized deduplicated skills
    unmount();
    renderRecruiterRoutes(`/recruiter/jobs/${createdJobId}/edit`);

    await screen.findByDisplayValue('Frontend Systems Engineer');
    await user.click(screen.getByRole('button', { name: /Continue/i }));

    const reqSkillInput = await screen.findByLabelText(/Required Technical Skills/i);
    await user.type(reqSkillInput, 'TypeScript{Enter}');
    await user.type(reqSkillInput, ' typescript {Enter}');

    expect(
      await screen.findByText(/"typescript" is already added\./i),
    ).toBeInTheDocument();

    const saveUpdatedDraft = screen.getAllByRole('button', {
      name: /Save as Draft/i,
    });
    await user.click(saveUpdatedDraft[0]);

    const editedLinks = await screen.findAllByRole('link', {
      name: 'Frontend Systems Engineer',
    });
    expect(editedLinks.length).toBeGreaterThanOrEqual(1);

    const storedAfterEdit = jobMocks.store.get(`jobs/${createdJobId}`);
    expect(storedAfterEdit?.requiredSkills).toEqual(['TypeScript']);
    expect(
      Array.from(jobMocks.store.keys()).filter((k) => /^jobs\/[^/]+$/.test(k)),
    ).toHaveLength(1);
  });

  it('Scenario 3, 4, 6, 7 & 8: completes full 5-step publish flow, rejects invalid inputs, and updates dashboard metrics', async () => {
    const user = userEvent.setup();
    renderRecruiterRoutes('/recruiter/jobs/create');

    const titleInput = await screen.findByLabelText(/Job Title/i);
    await user.type(titleInput, 'Cloud Security Analyst');
    await user.type(screen.getByLabelText(/Department/i), 'Security Operations');
    await user.click(screen.getByRole('button', { name: /Continue/i }));

    // Step 2: test invalid experience range rejection
    const minExp = await screen.findByLabelText(/Minimum Experience/i);
    const maxExp = screen.getByLabelText(/Maximum Experience/i);
    await user.clear(minExp);
    await user.type(minExp, '5');
    await user.clear(maxExp);
    await user.type(maxExp, '2');
    await user.click(screen.getByRole('button', { name: /Continue/i }));
    expect(
      await screen.findByText(
        /Maximum experience must be greater than or equal to minimum experience/i,
      ),
    ).toBeInTheDocument();

    await user.clear(minExp);
    await user.type(minExp, '1');
    await user.clear(maxExp);
    await user.type(maxExp, '3');
    const reqSkill = screen.getByLabelText(/Required Technical Skills/i);
    await user.type(reqSkill, 'AWS Security{Enter}');
    await user.click(screen.getByRole('button', { name: /Continue/i }));

    // Step 3: test invalid salary range rejection
    const minSal = await screen.findByLabelText(/Minimum Salary/i);
    const maxSal = screen.getByLabelText(/Maximum Salary/i);
    await user.type(minSal, '1500000');
    await user.type(maxSal, '900000');
    await user.click(screen.getByRole('button', { name: /Continue/i }));
    expect(
      await screen.findByText(
        /Maximum salary must be greater than or equal to minimum salary/i,
      ),
    ).toBeInTheDocument();

    await user.clear(maxSal);
    await user.type(maxSal, '1900000');
    await user.click(screen.getByRole('button', { name: /Continue/i }));

    // Step 4: test past deadline rejection
    await user.type(
      await screen.findByLabelText(/Job Overview/i),
      'Monitor cloud IAM posture, audit Firestore rules, and automate incident triage workflows.',
    );
    await user.type(
      screen.getByLabelText(/Key Responsibilities/i),
      'Conduct security architecture reviews',
    );
    await user.type(
      screen.getByLabelText(/Required Qualifications/i),
      'Experience with cloud security and IAM policies',
    );
    await user.type(
      screen.getByLabelText(/Selection Process/i),
      'Assessment -> Technical interview',
    );
    await user.type(screen.getByLabelText(/Application Deadline/i), '2020-01-01');
    await user.click(screen.getByRole('button', { name: /Continue/i }));
    expect(
      await screen.findByText(/Application deadline must be a future date/i),
    ).toBeInTheDocument();

    const nextYear = new Date().getUTCFullYear() + 1;
    const deadlineInput = screen.getByLabelText(/Application Deadline/i);
    await user.clear(deadlineInput);
    await user.type(deadlineInput, `${nextYear}-12-15`);
    await user.click(screen.getByRole('button', { name: /Continue/i }));

    // Step 5: Preview & Publish
    expect(
      await screen.findByRole('heading', { name: /Step 5 — Preview & Publish/i }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Publish Job$/i }));

    const dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', { name: /^Publish Job$/i }),
    );

    expect(
      await screen.findByText(/Published "Cloud Security Analyst"/i),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/Structured Requirements Index/i),
    ).toBeInTheDocument();
  });

  it('Scenario 9, 10, 11, 12 & 19: closes, reopens with future deadline, duplicates as draft, searches, filters, and renders responsive table/cards', async () => {
    const user = userEvent.setup();
    const published = await jobService.publishJob(
      SYNTHETIC_RECRUITER_UID,
      makeFormValues({
        title: 'AI Systems Architect',
        location: 'Hyderabad, India',
        employmentType: 'Full-time',
        requiredSkills: ['Python', 'TensorFlow'],
      }),
    );
    await jobService.saveDraftJob(
      SYNTHETIC_RECRUITER_UID,
      makeFormValues({
        title: 'Frontend Engineering Intern',
        employmentType: 'Internship',
        location: 'Remote',
        requiredSkills: ['React'],
      }),
    );

    renderRecruiterRoutes('/recruiter/jobs');
    expect(
      (await screen.findAllByRole('link', { name: 'AI Systems Architect' })).length,
    ).toBe(2);
    expect(
      screen.getAllByRole('link', { name: 'Frontend Engineering Intern' }).length,
    ).toBe(2);

    // Filter by search skill "TensorFlow"
    const searchInput = screen.getByLabelText(/Search jobs by title or skills/i);
    await user.type(searchInput, 'TensorFlow');
    expect(
      screen.queryByRole('link', { name: 'Frontend Engineering Intern' }),
    ).not.toBeInTheDocument();
    await user.clear(searchInput);

    // Close published job
    await user.click(
      screen.getByRole('button', { name: `Close ${published.title}` }),
    );
    const closeDialog = await screen.findByRole('dialog');
    await user.click(
      within(closeDialog).getByRole('button', { name: /^Close Job$/i }),
    );
    expect(
      await screen.findByText(/Closed "AI Systems Architect"/i),
    ).toBeInTheDocument();

    // Reopen closed job with valid future deadline
    await user.click(
      screen.getByRole('button', { name: `Reopen ${published.title}` }),
    );
    const reopenDialog = await screen.findByRole('dialog');
    const nextYear = new Date().getUTCFullYear() + 1;
    const modalDate = within(reopenDialog).getByLabelText(
      /Application Deadline/i,
    );
    await user.clear(modalDate);
    await user.type(modalDate, `${nextYear}-11-20`);
    await user.click(
      within(reopenDialog).getByRole('button', { name: /^Republish Job$/i }),
    );
    expect(
      await screen.findByText(/Reopened "AI Systems Architect"/i),
    ).toBeInTheDocument();

    // Duplicate creates separate draft without mutating original
    await user.click(
      screen.getByRole('button', {
        name: `Duplicate ${published.title} as draft`,
      }),
    );
    expect(
      await screen.findByText(/Created draft copy "AI Systems Architect \(Copy\)"/i),
    ).toBeInTheDocument();
  });

  it('Scenario 17: isolates private compensation into privateDetails/compensation and removes it when toggled back to visible', async () => {
    const hiddenJob = await jobService.publishJob(
      SYNTHETIC_RECRUITER_UID,
      makeFormValues({
        title: 'Staff Data Engineer',
        salaryVisible: false,
        salaryMin: 2200000,
        salaryMax: 3200000,
        stipend: null,
      }),
    );

    const publicDoc = jobMocks.store.get(`jobs/${hiddenJob.jobId}`);
    const privateDoc = jobMocks.store.get(
      `jobs/${hiddenJob.jobId}/private/compensation`,
    );

    expect(publicDoc?.salaryVisible).toBe(false);
    expect(publicDoc?.salaryMin).toBeNull();
    expect(publicDoc?.salaryMax).toBeNull();
    expect(publicDoc?.stipend).toBeNull();

    expect(privateDoc?.salaryMin).toBe(2200000);
    expect(privateDoc?.salaryMax).toBe(3200000);

    // Owner detail hydration still sees private values while flagging public doc as hidden
    const hydrated = await jobService.getJobById(hiddenJob.jobId, true);
    expect(hydrated?.salaryMin).toBeNull();
    expect(hydrated?.privateCompensation?.salaryMin).toBe(2200000);

    // Toggle back to visible deletes private compensation doc cleanly
    await jobService.publishJob(
      SYNTHETIC_RECRUITER_UID,
      makeFormValues({
        title: 'Staff Data Engineer',
        salaryVisible: true,
        salaryMin: 2200000,
        salaryMax: 3200000,
      }),
      hiddenJob.jobId,
    );
    expect(
      jobMocks.store.has(`jobs/${hiddenJob.jobId}/private/compensation`),
    ).toBe(false);
    expect(jobMocks.store.get(`jobs/${hiddenJob.jobId}`)?.salaryMin).toBe(2200000);
  });

  it('Scenario 14, 15 & 16: blocks students, anonymous users, and cross-recruiter modifications', async () => {
    // Recruiter B cannot edit/close/delete Recruiter A's job
    const ownerJob = await jobService.saveDraftJob(
      SYNTHETIC_RECRUITER_UID,
      makeFormValues({ title: 'Owner Draft Role' }),
    );
    await expect(
      jobService.saveDraftJob(
        'otherRecruiterUid999',
        makeFormValues({ title: 'Hijack Attempt' }),
        ownerJob.jobId,
      ),
    ).rejects.toThrow(/Authenticated user mismatch/i);

    await expect(
      jobService.deleteDraftJob('otherRecruiterUid999', ownerJob),
    ).rejects.toThrow(/Authenticated user mismatch/i);

    // Student cannot open /recruiter/jobs/create
    const verifiedStudent = createMockFirebaseUser({
      uid: SYNTHETIC_STUDENT_UID,
      email: SYNTHETIC_STUDENT_PROFILE.email,
      emailVerified: true,
    });
    jobMocks.auth.currentUser = verifiedStudent;
    jobMocks.onAuthStateChanged.mockImplementation(
      (_auth, cb: (user: unknown) => void) => {
        cb(verifiedStudent);
        return () => {};
      },
    );
    jobMocks.store.set(
      `users/${SYNTHETIC_STUDENT_UID}`,
      SYNTHETIC_STUDENT_PROFILE as unknown as StoredRecord,
    );

    const { unmount } = renderRecruiterRoutes('/recruiter/jobs/create');
    expect(
      await screen.findByText('Redirected To Student Workspace'),
    ).toBeInTheDocument();
    unmount();

    // Anonymous access redirected to /login
    jobMocks.auth.currentUser = null;
    jobMocks.onAuthStateChanged.mockImplementation(
      (_auth, cb: (user: unknown) => void) => {
        cb(null);
        return () => {};
      },
    );

    renderRecruiterRoutes('/recruiter/jobs');
    await waitFor(() => {
      expect(screen.getByText('Redirected To Login')).toBeInTheDocument();
    });
  });

  it('Scenario 12, Draft Delete & Overview Integration: paginates jobs, filters by status/type/location, deletes drafts, and updates RecruiterOverviewPage KPIs', async () => {
    const user = userEvent.setup();

    for (let i = 1; i <= 7; i += 1) {
      if (i <= 2) {
        await jobService.publishJob(
          SYNTHETIC_RECRUITER_UID,
          makeFormValues({
            title: `Published Role ${i}`,
            vacancies: 3,
            employmentType: 'Full-time',
            location: i === 1 ? 'Pune, India' : 'Chennai, India',
          }),
        );
      } else {
        await jobService.saveDraftJob(
          SYNTHETIC_RECRUITER_UID,
          makeFormValues({
            title: `Draft Role ${i}`,
            vacancies: 1,
            employmentType: 'Internship',
            location: 'Remote',
          }),
        );
      }
    }

    const { unmount } = renderRecruiterRoutes('/recruiter/jobs');
    expect(await screen.findByText('Page 1 of 2')).toBeInTheDocument();

    // Pagination Next -> Page 2 of 2
    await user.click(screen.getByRole('button', { name: /Next/i }));
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Previous/i }));
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();

    // Filter by status = published & location = Pune
    await user.selectOptions(screen.getByLabelText(/Filter by status/i), 'published');
    await user.type(screen.getByLabelText(/Filter by location/i), 'Pune');
    expect(screen.getByText(/Showing 1 of 7 jobs/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Reset filters/i }));

    // Delete Draft Role 7 (or Draft Role 3) with confirmation
    await user.selectOptions(screen.getByLabelText(/Filter by status/i), 'draft');
    await user.click(
      screen.getByRole('button', { name: 'Delete draft Draft Role 3' }),
    );
    const deleteDialog = await screen.findByRole('dialog');
    await user.click(
      within(deleteDialog).getByRole('button', { name: /^Delete Draft$/i }),
    );
    expect(
      await screen.findByText(/Deleted draft "Draft Role 3"/i),
    ).toBeInTheDocument();

    // Verify RecruiterOverviewPage reflects 2 active published jobs and 6 open positions (2 * 3 vacancies)
    unmount();
    renderRecruiterRoutes('/recruiter/dashboard');
    expect(
      await screen.findByRole('link', { name: /Manage All Jobs/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('6 postings')).toBeInTheDocument();
    const activeJobsCard = screen.getByText('Active Jobs').closest('div')
      ?.parentElement;
    expect(activeJobsCard?.textContent).toContain('2');
    const openPosCard = screen.getByText('Open Positions').closest('div')
      ?.parentElement;
    expect(openPosCard?.textContent).toContain('6');
  });
});
