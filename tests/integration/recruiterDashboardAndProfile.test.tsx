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

const recruiterMocks = vi.hoisted(() => {
  const batchUpdate = vi.fn();
  const batchSet = vi.fn();
  const batchCommit = vi.fn().mockResolvedValue(undefined);

  return {
    createUserWithEmailAndPassword: vi.fn(),
    signInWithEmailAndPassword: vi.fn(),
    sendEmailVerification: vi.fn(),
    sendPasswordResetEmail: vi.fn(),
    signOut: vi.fn(),
    reload: vi.fn(),
    updateProfile: vi.fn(),
    onAuthStateChanged: vi.fn(),
    browserLocalPersistence: { type: 'LOCAL' },
    setPersistence: vi.fn().mockResolvedValue(undefined),
    getDoc: vi.fn(),
    getDocs: vi.fn().mockResolvedValue({ docs: [] }),
    setDoc: vi.fn(),
    updateDoc: vi.fn(),
    collection: vi.fn((_db: unknown, name: string) => ({ path: name })),
    query: vi.fn((ref: unknown) => ref),
    where: vi.fn(() => ({})),
    limit: vi.fn(() => ({})),
    writeBatch: vi.fn(() => ({
      update: batchUpdate,
      set: batchSet,
      commit: batchCommit,
    })),
    batchUpdate,
    batchSet,
    batchCommit,
    doc: vi.fn((_db: unknown, ...segments: string[]) => ({
      path: segments.join('/'),
      id: segments[segments.length - 1],
    })),
    serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
    auth: { currentUser: null as unknown },
    db: { __mockDb: true },
  };
});

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => recruiterMocks.auth),
  browserLocalPersistence: recruiterMocks.browserLocalPersistence,
  setPersistence: recruiterMocks.setPersistence,
  createUserWithEmailAndPassword: recruiterMocks.createUserWithEmailAndPassword,
  signInWithEmailAndPassword: recruiterMocks.signInWithEmailAndPassword,
  sendEmailVerification: recruiterMocks.sendEmailVerification,
  sendPasswordResetEmail: recruiterMocks.sendPasswordResetEmail,
  signOut: recruiterMocks.signOut,
  reload: recruiterMocks.reload,
  updateProfile: recruiterMocks.updateProfile,
  onAuthStateChanged: recruiterMocks.onAuthStateChanged,
}));

vi.mock('firebase/firestore', async () => {
  const actual = await vi.importActual<typeof import('firebase/firestore')>('firebase/firestore');
  return {
    ...actual,
    getFirestore: vi.fn(() => recruiterMocks.db),
    doc: recruiterMocks.doc,
    getDoc: recruiterMocks.getDoc,
    getDocs: recruiterMocks.getDocs,
    setDoc: recruiterMocks.setDoc,
    updateDoc: recruiterMocks.updateDoc,
    collection: recruiterMocks.collection,
    query: recruiterMocks.query,
    where: recruiterMocks.where,
    limit: recruiterMocks.limit,
    writeBatch: recruiterMocks.writeBatch,
    serverTimestamp: recruiterMocks.serverTimestamp,
  };
});

vi.mock('../../src/firebase', async () => {
  const actual = await vi.importActual<typeof import('../../src/firebase')>('../../src/firebase');
  return {
    ...actual,
    auth: recruiterMocks.auth,
    db: recruiterMocks.db,
    firebaseConfigError: null,
    testFirestoreConnection: vi.fn().mockResolvedValue(true),
  };
});

import { AuthProvider } from '../../src/context/AuthContext';
import { ProtectedRoute } from '../../src/components/ProtectedRoute';
import { LoginPage } from '../../src/pages/LoginPage';
import { RegisterPage } from '../../src/pages/RegisterPage';
import { RecruiterOverviewPage } from '../../src/pages/dashboard/RecruiterOverviewPage';
import { RecruiterCompanyProfilePage } from '../../src/pages/recruiter/RecruiterCompanyProfilePage';
import { ModulePlaceholderPage } from '../../src/pages/dashboard/ModulePlaceholderPage';
import { recruiterService } from '../../src/services/recruiterService';
import {
  RecruiterCompanyProfileFormSchema,
  calculateCompanyProfileCompletion,
  normalizeWebUrlOrigin,
} from '../../src/schemas/recruiterProfileSchema';

const SAMPLE_COMPANY_DOC = {
  uid: SYNTHETIC_RECRUITER_UID,
  companyName: 'Northstar Systems Inc.',
  industry: 'Enterprise Software',
  companySize: '51-200' as const,
  website: 'https://northstar.example.com',
  location: 'Bengaluru, India',
  description:
    'Building cloud developer workflows, observability platforms, and resilient enterprise systems.',
  designation: 'Technical Recruiting Lead',
  department: 'Engineering Talent',
  workEmail: 'taylor.recruiter@northstar.example.com',
  linkedInUrl: 'https://linkedin.com/company/northstar-systems',
  createdAt: Timestamp.fromMillis(1736200000000),
  updatedAt: Timestamp.fromMillis(1736286400000),
};

describe('Module 3 Stage 3.1 — Recruiter Dashboard, Company Profile & RBAC Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.scrollTo = vi.fn();
    recruiterMocks.auth.currentUser = null;
    recruiterMocks.getDocs.mockResolvedValue({ docs: [] });
    recruiterMocks.batchCommit.mockResolvedValue(undefined);
    recruiterMocks.onAuthStateChanged.mockImplementation((_auth, cb: (user: unknown) => void) => {
      cb(null);
      return () => {};
    });
  });

  it('redirects verified recruiter login to /recruiter/dashboard and blocks students from recruiter routes', async () => {
    const user = userEvent.setup();
    const verifiedRecruiter = createMockFirebaseUser({
      uid: SYNTHETIC_RECRUITER_UID,
      email: SYNTHETIC_RECRUITER_PROFILE.email,
      emailVerified: true,
    });
    recruiterMocks.signInWithEmailAndPassword.mockResolvedValue({ user: verifiedRecruiter });
    recruiterMocks.reload.mockResolvedValue(undefined);
    recruiterMocks.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => SYNTHETIC_RECRUITER_PROFILE,
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/recruiter/dashboard" element={<div>Recruiter Dashboard Active</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/Work or Academic Email/i), SYNTHETIC_RECRUITER_PROFILE.email);
    await user.type(screen.getByLabelText(/^Password$/i), 'Password123');
    await user.click(screen.getByRole('button', { name: /^Sign In$/i }));

    expect(await screen.findByText('Recruiter Dashboard Active')).toBeInTheDocument();
    unmount();

    // Now verify student user trying to enter /recruiter/profile gets redirected to /student/dashboard
    const verifiedStudent = createMockFirebaseUser({
      uid: SYNTHETIC_STUDENT_UID,
      email: SYNTHETIC_STUDENT_PROFILE.email,
      emailVerified: true,
    });
    recruiterMocks.auth.currentUser = verifiedStudent;
    recruiterMocks.onAuthStateChanged.mockImplementation((_auth, cb: (user: unknown) => void) => {
      cb(verifiedStudent);
      return () => {};
    });
    recruiterMocks.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => SYNTHETIC_STUDENT_PROFILE,
    });

    render(
      <MemoryRouter initialEntries={['/recruiter/profile']}>
        <AuthProvider>
          <Routes>
            <Route path="/student/dashboard" element={<div>Student Workspace Redirected</div>} />
            <Route element={<ProtectedRoute allowedRole="recruiter" />}>
              <Route path="/recruiter/profile" element={<div>Forbidden Recruiter Profile</div>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Student Workspace Redirected')).toBeInTheDocument();
    expect(screen.queryByText('Forbidden Recruiter Profile')).not.toBeInTheDocument();
  });

  it('renders empty Recruiter Dashboard with real zero KPIs, profile completion %, and zero fake applicants/jobs', async () => {
    const consoleErrSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const verifiedRecruiter = createMockFirebaseUser({
      uid: SYNTHETIC_RECRUITER_UID,
      email: SYNTHETIC_RECRUITER_PROFILE.email,
      emailVerified: true,
    });
    recruiterMocks.auth.currentUser = verifiedRecruiter;
    recruiterMocks.onAuthStateChanged.mockImplementation((_auth, cb: (user: unknown) => void) => {
      cb(verifiedRecruiter);
      return () => {};
    });
    recruiterMocks.getDoc.mockImplementation(async (ref: { path: string }) => {
      if (ref.path === `users/${SYNTHETIC_RECRUITER_UID}`) {
        return { exists: () => true, data: () => SYNTHETIC_RECRUITER_PROFILE };
      }
      return { exists: () => false };
    });

    render(
      <MemoryRouter initialEntries={['/recruiter/dashboard']}>
        <AuthProvider>
          <Routes>
            <Route element={<ProtectedRoute allowedRole="recruiter" />}>
              <Route path="/recruiter/dashboard" element={<RecruiterOverviewPage />} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { name: new RegExp(`Welcome, ${SYNTHETIC_RECRUITER_PROFILE.fullName}`, 'i') }),
    ).toBeInTheDocument();
    expect(await screen.findByText('18%')).toBeInTheDocument(); // 2 of 11 fields from userProfile
    expect(screen.getByText('Active Jobs')).toBeInTheDocument();
    expect(screen.getByText('Open Positions')).toBeInTheDocument();
    expect(screen.getByText('Total Applications')).toBeInTheDocument();
    expect(screen.getByText('Shortlisted Candidates')).toBeInTheDocument();
    expect(screen.getByText('Interviews')).toBeInTheDocument();
    expect(screen.getByText('Selected Candidates')).toBeInTheDocument();
    expect(screen.getByText(/No job postings created yet/i)).toBeInTheDocument();
    expect(screen.getByText(/Your recruitment funnel is currently empty/i)).toBeInTheDocument();
    expect(screen.getByText(/does not represent employer or company verification/i)).toBeInTheDocument();

    // All 7 sidebar navigation links present
    expect(screen.getByRole('link', { name: 'Analytics' })).toHaveAttribute('href', '/recruiter/analytics');
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/recruiter/settings');
    expect(screen.getByRole('link', { name: 'Jobs' })).toHaveAttribute('href', '/recruiter/jobs');

    expect(consoleErrSpy).not.toHaveBeenCalled();
    consoleErrSpy.mockRestore();
  });

  it('validates, creates, persists, and edits company profile in users/{uid}/recruiterProfile/company atomically', async () => {
    const user = userEvent.setup();
    const verifiedRecruiter = createMockFirebaseUser({
      uid: SYNTHETIC_RECRUITER_UID,
      email: SYNTHETIC_RECRUITER_PROFILE.email,
      emailVerified: true,
    });
    recruiterMocks.auth.currentUser = verifiedRecruiter;
    recruiterMocks.onAuthStateChanged.mockImplementation((_auth, cb: (user: unknown) => void) => {
      cb(verifiedRecruiter);
      return () => {};
    });

    let storedCompanyProfile: Record<string, unknown> | null = null;
    recruiterMocks.getDoc.mockImplementation(async (ref: { path: string }) => {
      if (ref.path === `users/${SYNTHETIC_RECRUITER_UID}`) {
        return { exists: () => true, data: () => SYNTHETIC_RECRUITER_PROFILE };
      }
      if (ref.path === `users/${SYNTHETIC_RECRUITER_UID}/recruiterProfile/company`) {
        return storedCompanyProfile
          ? { exists: () => true, data: () => storedCompanyProfile }
          : { exists: () => false };
      }
      return { exists: () => false };
    });

    recruiterMocks.batchSet.mockImplementation((_ref, payload: Record<string, unknown>) => {
      storedCompanyProfile = {
        ...payload,
        createdAt: Timestamp.fromMillis(1736200000000),
        updatedAt: Timestamp.fromMillis(1736200000000),
      };
    });
    recruiterMocks.batchUpdate.mockImplementation((ref: { path: string }, payload: Record<string, unknown>) => {
      if (ref.path.endsWith('/company') && storedCompanyProfile) {
        storedCompanyProfile = {
          ...storedCompanyProfile,
          ...payload,
          updatedAt: Timestamp.fromMillis(1736286400000),
        };
      }
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/recruiter/profile']}>
        <AuthProvider>
          <Routes>
            <Route element={<ProtectedRoute allowedRole="recruiter" />}>
              <Route path="/recruiter/profile" element={<RecruiterCompanyProfilePage />} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    // Invalid empty submit triggers validation messages without writing to Firestore
    const saveBtn = await screen.findByRole('button', { name: /Save Company Profile/i });
    await user.click(saveBtn);
    expect(await screen.findByText(/Industry must be at least 2 characters/i)).toBeInTheDocument();
    expect(screen.getByText(/Select a valid company size range/i)).toBeInTheDocument();
    expect(recruiterMocks.writeBatch).not.toHaveBeenCalled();

    // Fill complete company profile cleanly
    await user.type(screen.getByLabelText(/^Industry$/i), 'Enterprise Software');
    await user.selectOptions(screen.getByLabelText(/Company Size/i), '51-200');
    await user.type(screen.getByLabelText(/Company Location/i), 'Bengaluru, India');
    await user.type(screen.getByLabelText(/Company Website/i), 'https://northstar.example.com');
    await user.type(screen.getByLabelText(/LinkedIn Company URL/i), 'https://linkedin.com/company/northstar-systems');
    await user.type(
      screen.getByLabelText(/Company Description/i),
      'Building cloud software platforms, API tooling, and collaborative hiring tools.',
    );
    await user.type(screen.getByLabelText(/Recruiter Designation/i), 'Technical Recruiting Lead');
    await user.type(screen.getByLabelText(/Hiring Department/i), 'Engineering Talent');

    await user.click(screen.getByRole('button', { name: /Save Company Profile/i }));

    expect(await screen.findByRole('status')).toHaveTextContent(/Company profile saved in Cloud Firestore/i);
    expect(recruiterMocks.batchUpdate).toHaveBeenCalledTimes(1); // users/{uid}
    expect(recruiterMocks.batchSet).toHaveBeenCalledTimes(1); // users/{uid}/recruiterProfile/company
    expect(await screen.findByText(/100% \(11\/11 fields\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Employer Status: Unverified \(Self-Reported\)/i)).toBeInTheDocument();

    // Unmount and remount to verify Firestore persistence restoration + Edit flow
    unmount();
    render(
      <MemoryRouter initialEntries={['/recruiter/profile']}>
        <AuthProvider>
          <Routes>
            <Route element={<ProtectedRoute allowedRole="recruiter" />}>
              <Route path="/recruiter/profile" element={<RecruiterCompanyProfilePage />} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    const editBtn = await screen.findByRole('button', { name: /Edit Company Profile/i });
    await user.click(editBtn);

    const locationInput = screen.getByLabelText(/Company Location/i);
    await user.clear(locationInput);
    await user.type(locationInput, 'Hyderabad, India');
    await user.click(screen.getByRole('button', { name: /Save Profile Changes/i }));

    expect(await screen.findByText('Hyderabad, India')).toBeInTheDocument();
    expect(recruiterMocks.batchUpdate).toHaveBeenCalledTimes(3); // 1 from create + 2 from update (user + company)
  });

  it('rejects cross-user UID spoofing in recruiterService.saveCompanyProfile and verifies completion math', async () => {
    recruiterMocks.auth.currentUser = createMockFirebaseUser({
      uid: SYNTHETIC_RECRUITER_UID,
      emailVerified: true,
    });

    await expect(
      recruiterService.saveCompanyProfile('otherRecruiter999', {
        fullName: 'Spoofed User',
        companyName: 'Northstar Systems',
        industry: 'Software',
        companySize: '11-50',
        website: '',
        location: 'Remote',
        description: 'Building developer productivity systems and distributed platforms.',
        designation: 'Recruiter',
        department: 'Engineering',
        workEmail: 'recruiter@northstar.example.com',
        linkedInUrl: '',
      }),
    ).rejects.toThrow(/Authenticated user mismatch/i);

    const partial = calculateCompanyProfileCompletion({
      fullName: 'Taylor',
      companyName: 'Northstar',
      industry: 'SaaS',
      companySize: '51-200',
      location: 'Remote',
      description: 'Cloud infrastructure software organization.',
      designation: 'Recruiter',
      department: 'Engineering',
      workEmail: 'taylor@northstar.example.com',
      website: '',
      linkedInUrl: '',
      hasSavedCompanyProfile: true,
    });
    expect(partial.completedCount).toBe(9);
    expect(partial.percentage).toBe(82);
    expect(partial.missingFields).toEqual(['Company website', 'LinkedIn company URL']);

    const fullMetrics = recruiterService.buildDashboardMetrics(
      SYNTHETIC_RECRUITER_PROFILE,
      SAMPLE_COMPANY_DOC,
    );
    expect(fullMetrics.companyProfileCompletion.percentage).toBe(100);
    expect(fullMetrics.activeJobsCount).toBe(0);
    expect(fullMetrics.selectedCandidatesCount).toBe(0);
  });

  it('supports mobile navigation drawer and logout on recruiter placeholder routes', async () => {
    const user = userEvent.setup();
    const verifiedRecruiter = createMockFirebaseUser({
      uid: SYNTHETIC_RECRUITER_UID,
      email: SYNTHETIC_RECRUITER_PROFILE.email,
      emailVerified: true,
    });
    recruiterMocks.auth.currentUser = verifiedRecruiter;
    recruiterMocks.signOut.mockResolvedValue(undefined);
    recruiterMocks.onAuthStateChanged.mockImplementation((_auth, cb: (user: unknown) => void) => {
      cb(verifiedRecruiter);
      return () => {};
    });
    recruiterMocks.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => SYNTHETIC_RECRUITER_PROFILE,
    });

    render(
      <MemoryRouter initialEntries={['/recruiter/analytics']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<div>Signed Out Cleanly</div>} />
            <Route element={<ProtectedRoute allowedRole="recruiter" />}>
              <Route
                path="/recruiter/analytics"
                element={
                  <ModulePlaceholderPage
                    title="Analytics"
                    moduleNumber="03 · Stage 3.4"
                    description="Recruitment analytics placeholder."
                    plannedCapabilities={['Conversion metrics']}
                  />
                }
              />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { name: 'Analytics', level: 2 }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Open dashboard navigation/i }));
    expect(screen.getByRole('button', { name: /Close dashboard navigation/i })).toBeInTheDocument();

    const logoutBtns = screen.getAllByRole('button', { name: /^Logout$/i });
    await user.click(logoutBtns[0]);
    await waitFor(() => {
      expect(screen.getByText('Signed Out Cleanly')).toBeInTheDocument();
    });
  });

  it('supports recruiter registration via ?role=recruiter, validates company name, and persists verification state', async () => {
    const user = userEvent.setup();
    const unverifiedRecruiter = createMockFirebaseUser({
      uid: SYNTHETIC_RECRUITER_UID,
      email: 'taylor.new@northstar.example.com',
      emailVerified: false,
    });
    recruiterMocks.createUserWithEmailAndPassword.mockResolvedValue({ user: unverifiedRecruiter });
    recruiterMocks.updateProfile.mockResolvedValue(undefined);
    recruiterMocks.setDoc.mockResolvedValue(undefined);
    recruiterMocks.sendEmailVerification.mockResolvedValue(undefined);

    render(
      <MemoryRouter initialEntries={['/register?role=recruiter']}>
        <AuthProvider>
          <Routes>
            <Route path="/register" element={<RegisterPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    const companyInput = await screen.findByLabelText(/Company Name/i);
    expect(companyInput).toBeInTheDocument();
    expect(screen.getByLabelText(/Work Email Address/i)).toBeInTheDocument();

    // Submit without company name triggers validation
    await user.type(screen.getByLabelText(/Full Name/i), 'Taylor Recruiter');
    await user.type(screen.getByLabelText(/Work Email Address/i), 'taylor.new@northstar.example.com');
    await user.type(screen.getByLabelText(/^Password$/i), 'Password123');
    await user.type(screen.getByLabelText(/Confirm Password/i), 'Password123');
    await user.click(screen.getByRole('button', { name: /Create Account/i }));

    expect(
      await screen.findByText(/Company name is required\./i),
    ).toBeInTheDocument();
    expect(recruiterMocks.createUserWithEmailAndPassword).not.toHaveBeenCalled();

    // Fill company name and submit cleanly
    await user.type(companyInput, 'Northstar Systems Inc.');
    await user.click(screen.getByRole('button', { name: /Create Account/i }));

    expect(
      await screen.findByRole('heading', { name: /Verify your email address/i }),
    ).toBeInTheDocument();
    expect(recruiterMocks.setDoc).toHaveBeenCalledTimes(1);
    const savedDoc = recruiterMocks.setDoc.mock.calls[0][1] as Record<string, unknown>;
    expect(savedDoc.role).toBe('recruiter');
    expect(savedDoc.companyName).toBe('Northstar Systems Inc.');
    expect(recruiterMocks.sendEmailVerification).toHaveBeenCalledWith(unverifiedRecruiter);
  });

  it('shows email verification recovery screen on /register when signed in with an unverified account', async () => {
    const user = userEvent.setup();
    const unverifiedRecruiter = createMockFirebaseUser({
      uid: SYNTHETIC_RECRUITER_UID,
      email: 'pending@northstar.example.com',
      emailVerified: false,
    });
    recruiterMocks.auth.currentUser = unverifiedRecruiter;
    recruiterMocks.signOut.mockImplementation(async () => {
      recruiterMocks.auth.currentUser = null;
    });
    recruiterMocks.onAuthStateChanged.mockImplementation((_auth, cb: (user: unknown) => void) => {
      cb(unverifiedRecruiter);
      return () => {};
    });

    render(
      <MemoryRouter initialEntries={['/register']}>
        <AuthProvider>
          <Routes>
            <Route path="/register" element={<RegisterPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { name: /Verify your email address/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('pending@northstar.example.com')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Sign Out & Register Another Account/i }));
    expect(recruiterMocks.signOut).toHaveBeenCalledTimes(1);
  });

  it('normalizes URL scheme/hostname casing and accepts regional LinkedIn subdomains in Zod schema', () => {
    expect(normalizeWebUrlOrigin('HTTPS://Northstar.Example.COM/Careers')).toBe(
      'https://northstar.example.com/Careers',
    );

    const parsed = RecruiterCompanyProfileFormSchema.safeParse({
      fullName: 'Taylor Recruiter',
      companyName: 'Northstar Systems Inc.',
      industry: 'Enterprise Software',
      companySize: '51-200',
      website: 'HTTPS://Northstar.Example.COM/About',
      location: 'Bengaluru, India',
      description:
        'Building developer workflow infrastructure and structured hiring pipelines.',
      designation: 'Talent Lead',
      department: 'Engineering Hiring',
      workEmail: 'Taylor@Northstar.Example.com',
      linkedInUrl: 'HTTPS://in.LinkedIn.com/company/northstar-systems',
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.website).toBe('https://northstar.example.com/About');
      expect(parsed.data.linkedInUrl).toBe('https://in.linkedin.com/company/northstar-systems');
      expect(parsed.data.workEmail).toBe('taylor@northstar.example.com');
    }
  });
});
