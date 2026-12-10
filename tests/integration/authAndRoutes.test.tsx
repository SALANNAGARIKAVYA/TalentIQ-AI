import { FirebaseError } from 'firebase/app';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const firebaseMocks = vi.hoisted(() => ({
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
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  doc: vi.fn((_db: unknown, col: string, id: string) => ({ path: `${col}/${id}`, id })),
  serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
  auth: { currentUser: null as unknown },
  db: { __mockDb: true },
}));

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => firebaseMocks.auth),
  browserLocalPersistence: firebaseMocks.browserLocalPersistence,
  setPersistence: firebaseMocks.setPersistence,
  createUserWithEmailAndPassword: firebaseMocks.createUserWithEmailAndPassword,
  signInWithEmailAndPassword: firebaseMocks.signInWithEmailAndPassword,
  sendEmailVerification: firebaseMocks.sendEmailVerification,
  sendPasswordResetEmail: firebaseMocks.sendPasswordResetEmail,
  signOut: firebaseMocks.signOut,
  reload: firebaseMocks.reload,
  updateProfile: firebaseMocks.updateProfile,
  onAuthStateChanged: firebaseMocks.onAuthStateChanged,
}));

vi.mock('firebase/firestore', async () => {
  const actual = await vi.importActual<typeof import('firebase/firestore')>('firebase/firestore');
  return {
    ...actual,
    getFirestore: vi.fn(() => firebaseMocks.db),
    doc: firebaseMocks.doc,
    getDoc: firebaseMocks.getDoc,
    setDoc: firebaseMocks.setDoc,
    updateDoc: firebaseMocks.updateDoc,
    serverTimestamp: firebaseMocks.serverTimestamp,
  };
});

vi.mock('../../src/firebase', async () => {
  const actual = await vi.importActual<typeof import('../../src/firebase')>('../../src/firebase');
  return {
    ...actual,
    auth: firebaseMocks.auth,
    db: firebaseMocks.db,
    firebaseConfigError: null,
    testFirestoreConnection: vi.fn().mockResolvedValue(true),
  };
});

import { AuthProvider } from '../../src/context/AuthContext';
import { ProtectedRoute } from '../../src/components/ProtectedRoute';
import { LoginPage } from '../../src/pages/LoginPage';
import { RegisterPage } from '../../src/pages/RegisterPage';
import { authService } from '../../src/services/authService';
import { userService } from '../../src/services/userService';
import {
  SYNTHETIC_RECRUITER_PROFILE,
  SYNTHETIC_RECRUITER_UID,
  SYNTHETIC_STUDENT_PROFILE,
  SYNTHETIC_STUDENT_UID,
  createMockFirebaseUser,
} from '../fixtures/syntheticAuthFixtures';

describe('Authentication, Verification & Role-Based Route Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    firebaseMocks.auth.currentUser = null;
    firebaseMocks.onAuthStateChanged.mockImplementation((_auth, cb: (user: unknown) => void) => {
      cb(null);
      return () => {};
    });
  });

  it('1. Registers a new student user, saves student Firestore profile, and sends verification email', async () => {
    const mockUser = createMockFirebaseUser({ emailVerified: false });
    firebaseMocks.createUserWithEmailAndPassword.mockResolvedValue({ user: mockUser });
    firebaseMocks.updateProfile.mockResolvedValue(undefined);
    firebaseMocks.setDoc.mockResolvedValue(undefined);
    firebaseMocks.sendEmailVerification.mockResolvedValue(undefined);

    const res = await authService.registerUser({
      fullName: 'Jordan Synthetic Student',
      email: 'jordan.student@example.edu',
      password: 'Password123',
      confirmPassword: 'Password123',
      role: 'student',
      institution: 'Synthetic Institute of Technology',
      companyName: '',
    });

    expect(res.status).toBe('verification_required');
    expect(res.data?.verificationSent).toBe(true);
    expect(res.data?.profile?.role).toBe('student');
    expect(res.data?.profile?.institution).toBe('Synthetic Institute of Technology');
    expect(firebaseMocks.setDoc).toHaveBeenCalledTimes(1);
    expect(firebaseMocks.sendEmailVerification).toHaveBeenCalledWith(mockUser);
  });

  it('2. Registers a new recruiter user with companyName and recruiter role', async () => {
    const mockUser = createMockFirebaseUser({
      uid: SYNTHETIC_RECRUITER_UID,
      email: 'taylor.recruiter@example-corp.com',
      emailVerified: false,
    });
    firebaseMocks.createUserWithEmailAndPassword.mockResolvedValue({ user: mockUser });
    firebaseMocks.setDoc.mockResolvedValue(undefined);
    firebaseMocks.sendEmailVerification.mockResolvedValue(undefined);

    const res = await authService.registerUser({
      fullName: 'Taylor Synthetic Recruiter',
      email: 'taylor.recruiter@example-corp.com',
      password: 'Password123',
      confirmPassword: 'Password123',
      role: 'recruiter',
      institution: '',
      companyName: 'Northstar Synthetic Corp',
    });

    expect(res.status).toBe('verification_required');
    expect(res.data?.profile?.role).toBe('recruiter');
    expect(res.data?.profile?.companyName).toBe('Northstar Synthetic Corp');
  });

  it('3. Rejects duplicate email registration gracefully in RegisterPage UI', async () => {
    const user = userEvent.setup();
    firebaseMocks.createUserWithEmailAndPassword.mockRejectedValue(
      new FirebaseError('auth/email-already-in-use', 'Firebase: Error (auth/email-already-in-use).'),
    );

    render(
      <MemoryRouter initialEntries={['/register']}>
        <AuthProvider>
          <Routes>
            <Route path="/register" element={<RegisterPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/Full Name/i), 'Jordan Student');
    await user.type(screen.getByLabelText(/Email Address/i), 'existing@example.edu');
    await user.type(screen.getByLabelText(/University or Institution/i), 'Synthetic Tech');
    await user.type(screen.getByLabelText(/^Password$/i), 'Password123');
    await user.type(screen.getByLabelText(/Confirm Password/i), 'Password123');
    await user.click(screen.getByRole('button', { name: /Create Account/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/already exists/i);
  });

  it('4 & 5. Rejects invalid emails and weak passwords client-side on RegisterPage', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/register']}>
        <AuthProvider>
          <Routes>
            <Route path="/register" element={<RegisterPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/Full Name/i), 'Jordan Student');
    await user.type(screen.getByLabelText(/Email Address/i), 'bad-email');
    await user.type(screen.getByLabelText(/University or Institution/i), 'Synthetic Tech');
    await user.type(screen.getByLabelText(/^Password$/i), 'weak');
    await user.type(screen.getByLabelText(/Confirm Password/i), 'weak');
    await user.click(screen.getByRole('button', { name: /Create Account/i }));

    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Password must be at least 8 characters.')).toBeInTheDocument();
    expect(firebaseMocks.createUserWithEmailAndPassword).not.toHaveBeenCalled();
  });

  it('6. Authenticates verified student login and navigates to student dashboard', async () => {
    const user = userEvent.setup();
    const verifiedUser = createMockFirebaseUser({ emailVerified: true });
    firebaseMocks.signInWithEmailAndPassword.mockResolvedValue({ user: verifiedUser });
    firebaseMocks.reload.mockResolvedValue(undefined);
    firebaseMocks.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => SYNTHETIC_STUDENT_PROFILE,
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/student/dashboard" element={<div>Student Dashboard Loaded</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/Work or Academic Email/i), 'jordan.student@example.edu');
    await user.type(screen.getByLabelText(/^Password$/i), 'Password123');
    await user.click(screen.getByRole('button', { name: /^Sign In$/i }));

    expect(await screen.findByText('Student Dashboard Loaded')).toBeInTheDocument();
  });

  it('7. Rejects incorrect password credentials cleanly on LoginPage', async () => {
    const user = userEvent.setup();
    firebaseMocks.signInWithEmailAndPassword.mockRejectedValue(
      new FirebaseError('auth/invalid-credential', 'Firebase: Error (auth/invalid-credential).'),
    );

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/Work or Academic Email/i), 'jordan.student@example.edu');
    await user.type(screen.getByLabelText(/^Password$/i), 'WrongPassword99');
    await user.click(screen.getByRole('button', { name: /^Sign In$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/Incorrect email address or password/i);
  });

  it('8. Blocks unverified user from protected dashboard routes', async () => {
    const unverifiedUser = createMockFirebaseUser({ emailVerified: false });
    firebaseMocks.auth.currentUser = unverifiedUser;
    firebaseMocks.onAuthStateChanged.mockImplementation((_auth, cb: (user: unknown) => void) => {
      cb(unverifiedUser);
      return () => {};
    });

    render(
      <MemoryRouter initialEntries={['/student/dashboard']}>
        <AuthProvider>
          <Routes>
            <Route element={<ProtectedRoute allowedRole="student" />}>
              <Route path="/student/dashboard" element={<div>Secret Student Workspace</div>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/Verify your email to access your dashboard/i),
    ).toBeInTheDocument();
    expect(screen.queryByText('Secret Student Workspace')).not.toBeInTheDocument();
  });

  it('9. Refreshes verification state and unlocks protected route once email becomes verified', async () => {
    const user = userEvent.setup();
    const mutableUser = createMockFirebaseUser({ emailVerified: false });
    firebaseMocks.auth.currentUser = mutableUser;
    firebaseMocks.onAuthStateChanged.mockImplementation((_auth, cb: (user: unknown) => void) => {
      cb(mutableUser);
      return () => {};
    });
    firebaseMocks.reload
      .mockImplementationOnce(async () => {})
      .mockImplementationOnce(async () => {
        mutableUser.emailVerified = true;
      });
    firebaseMocks.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => SYNTHETIC_STUDENT_PROFILE,
    });

    render(
      <MemoryRouter initialEntries={['/student/dashboard']}>
        <AuthProvider>
          <Routes>
            <Route element={<ProtectedRoute allowedRole="student" />}>
              <Route path="/student/dashboard" element={<div>Unlocked Student Workspace</div>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    const checkBtn = await screen.findByRole('button', { name: /I've Verified My Email/i });
    await user.click(checkBtn);

    expect(await screen.findByText('Unlocked Student Workspace')).toBeInTheDocument();
  });

  it('10. Sends Firebase password reset email through Forgot Password workflow', async () => {
    const user = userEvent.setup();
    firebaseMocks.sendPasswordResetEmail.mockResolvedValue(undefined);

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: /Forgot password\?/i }));
    await user.type(screen.getByLabelText(/Registered Email Address/i), 'jordan.student@example.edu');
    await user.click(screen.getByRole('button', { name: /Send Password Reset Email/i }));

    expect(await screen.findByRole('status')).toHaveTextContent(/password reset link has been sent/i);
    expect(firebaseMocks.sendPasswordResetEmail).toHaveBeenCalledTimes(1);
  });

  it('11. Logs out cleanly via authService and ProtectedRoute sign out action', async () => {
    const user = userEvent.setup();
    const unverifiedUser = createMockFirebaseUser({ emailVerified: false });
    firebaseMocks.auth.currentUser = unverifiedUser;
    firebaseMocks.signOut.mockImplementation(async () => {
      firebaseMocks.auth.currentUser = null;
    });
    firebaseMocks.onAuthStateChanged.mockImplementation((_auth, cb: (user: unknown) => void) => {
      cb(unverifiedUser);
      return () => {};
    });

    render(
      <MemoryRouter initialEntries={['/student/dashboard']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<div>Login Route Active</div>} />
            <Route element={<ProtectedRoute allowedRole="student" />}>
              <Route path="/student/dashboard" element={<div>Student Workspace</div>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole('button', { name: /Sign Out/i }));
    expect(await screen.findByText('Login Route Active')).toBeInTheDocument();
    expect(firebaseMocks.signOut).toHaveBeenCalledTimes(1);
  });

  it('12. Restores authenticated verified session and profile automatically from auth state listener', async () => {
    const verifiedUser = createMockFirebaseUser({ emailVerified: true });
    firebaseMocks.auth.currentUser = verifiedUser;
    firebaseMocks.onAuthStateChanged.mockImplementation((_auth, cb: (user: unknown) => void) => {
      cb(verifiedUser);
      return () => {};
    });
    firebaseMocks.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => SYNTHETIC_STUDENT_PROFILE,
    });

    render(
      <MemoryRouter initialEntries={['/student/resume-analyzer']}>
        <AuthProvider>
          <Routes>
            <Route element={<ProtectedRoute allowedRole="student" />}>
              <Route path="/student/resume-analyzer" element={<div>Persisted Session Analyzer</div>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Persisted Session Analyzer')).toBeInTheDocument();
    expect(firebaseMocks.getDoc).toHaveBeenCalledTimes(1);
  });

  it('13. Redirects unauthenticated visitors from protected routes to /login', async () => {
    render(
      <MemoryRouter initialEntries={['/student/dashboard']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<div>Redirected to Sign In</div>} />
            <Route element={<ProtectedRoute allowedRole="student" />}>
              <Route path="/student/dashboard" element={<div>Protected Student Page</div>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Redirected to Sign In')).toBeInTheDocument();
    expect(screen.queryByText('Protected Student Page')).not.toBeInTheDocument();
  });

  it('14. Enforces strict student and recruiter role separation on protected routes', async () => {
    const recruiterUser = createMockFirebaseUser({
      uid: SYNTHETIC_RECRUITER_UID,
      email: 'taylor.recruiter@example-corp.com',
      emailVerified: true,
    });
    firebaseMocks.auth.currentUser = recruiterUser;
    firebaseMocks.onAuthStateChanged.mockImplementation((_auth, cb: (user: unknown) => void) => {
      cb(recruiterUser);
      return () => {};
    });
    firebaseMocks.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => SYNTHETIC_RECRUITER_PROFILE,
    });

    render(
      <MemoryRouter initialEntries={['/student/dashboard']}>
        <AuthProvider>
          <Routes>
            <Route path="/recruiter/dashboard" element={<div>Recruiter Workspace Redirect</div>} />
            <Route element={<ProtectedRoute allowedRole="student" />}>
              <Route path="/student/dashboard" element={<div>Student Only Page</div>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Recruiter Workspace Redirect')).toBeInTheDocument();
    expect(screen.queryByText('Student Only Page')).not.toBeInTheDocument();
  });

  it('15. Prevents profile update helper from mutating immutable role, uid, email, or createdAt', async () => {
    firebaseMocks.updateDoc.mockResolvedValue(undefined);

    await userService.updateUserProfile(SYNTHETIC_STUDENT_UID, 'student', {
      fullName: 'Jordan Updated Name',
      institution: 'Updated Synthetic University',
    });

    await waitFor(() => {
      expect(firebaseMocks.updateDoc).toHaveBeenCalledTimes(1);
    });
    const payload = firebaseMocks.updateDoc.mock.calls[0][1] as Record<string, unknown>;
    expect(payload.fullName).toBe('Jordan Updated Name');
    expect(payload.institution).toBe('Updated Synthetic University');
    expect(payload).not.toHaveProperty('role');
    expect(payload).not.toHaveProperty('uid');
    expect(payload).not.toHaveProperty('email');
    expect(payload).not.toHaveProperty('createdAt');
  });
});
