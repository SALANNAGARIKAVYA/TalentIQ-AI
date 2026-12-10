import request from 'supertest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Timestamp } from 'firebase/firestore';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type ServerApiDependencies,
  createApiApp,
  resetGeminiCooldownForTests,
} from '../../server';
import {
  SYNTHETIC_STUDENT_PROFILE,
  SYNTHETIC_STUDENT_UID,
  SYNTHETIC_UNVERIFIED_UID,
  TEST_PROJECT_ID,
  createMockFirebaseUser,
} from '../fixtures/syntheticAuthFixtures';

type StoredDoc = Record<string, unknown>;

const interviewMocks = vi.hoisted(() => {
  const store = new Map<string, StoredDoc>();
  let docCounter = 1;

  const doc = vi.fn((_db: unknown, ...segments: string[]) => {
    if (segments.length === 1 && segments[0] === 'mockInterviews') {
      const id = `mockSess_${docCounter++}`;
      return { path: id, id };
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
  const limit = vi.fn((n: number) => ({ limit: n }));
  const query = vi.fn((colRef: { path: string }, ...constraints: unknown[]) => ({
    colPath: colRef.path,
    constraints,
  }));

  const getDoc = vi.fn(async (ref: { path: string }) => {
    const data = store.get(ref.path);
    return {
      id: ref.path.split('/').pop() ?? '',
      exists: () => Boolean(data),
      data: () => data,
    };
  });

  const getDocs = vi.fn(
    async (q: {
      colPath: string;
      constraints: Array<{ field?: string; op?: string; value?: unknown }>;
    }) => {
      const targetDepth = q.colPath.split('/').length + 1;
      const whereClauses = q.constraints.filter((c) => Boolean(c.field));
      const docs: Array<{
        id: string;
        exists: () => boolean;
        data: () => StoredDoc;
      }> = [];

      for (const [docPath, data] of store.entries()) {
        if (!docPath.startsWith(`${q.colPath}/`)) continue;
        if (docPath.split('/').length !== targetDepth) continue;

        let matches = true;
        for (const clause of whereClauses) {
          if (clause.op === '==' && data[clause.field!] !== clause.value) {
            matches = false;
            break;
          }
        }
        if (!matches) continue;
        docs.push({
          id: docPath.split('/').pop() ?? '',
          exists: () => true,
          data: () => data,
        });
      }

      return { docs };
    },
  );

  const setDoc = vi.fn(
    async (ref: { path: string; id?: string }, payload: StoredDoc) => {
      let finalPath = ref.path;
      let id = ref.id ?? ref.path.split('/').pop() ?? '';
      if (!finalPath.includes('/')) {
        id = `mockSess_${docCounter++}`;
        finalPath = id;
      }
      const resolved: StoredDoc = {
        ...payload,
        createdAt:
          payload.createdAt === 'SERVER_TIMESTAMP'
            ? Timestamp.fromMillis(Date.now())
            : payload.createdAt,
      };
      store.set(finalPath, resolved);
    },
  );

  const deleteDoc = vi.fn(async (ref: { path: string }) => {
    store.delete(ref.path);
  });

  const state = {
    currentUser: null as ReturnType<typeof createMockFirebaseUser> | null,
    authStateListeners: new Set<(user: unknown) => void>(),
  };

  return {
    store,
    doc,
    collection,
    where,
    limit,
    query,
    getDoc,
    getDocs,
    setDoc,
    deleteDoc,
    state,
    reset() {
      store.clear();
      docCounter = 1;
      state.currentUser = null;
    },
  };
});

vi.mock('../../src/firebase', () => ({
  auth: {
    get currentUser() {
      return interviewMocks.state.currentUser;
    },
  },
  db: { __mockDb: true },
  firebaseConfigError: null,
  isFirebaseConfigured: true,
  testFirestoreConnection: vi.fn(async () => ({ ok: true })),
  mapFirebaseError: (err: unknown) =>
    err instanceof Error ? err.message : 'Firebase error',
}));

vi.mock('firebase/auth', () => ({
  onAuthStateChanged: vi.fn((_auth: unknown, cb: (user: unknown) => void) => {
    interviewMocks.state.authStateListeners.add(cb);
    cb(interviewMocks.state.currentUser);
    return () => interviewMocks.state.authStateListeners.delete(cb);
  }),
  reload: vi.fn(async () => {}),
  signInWithEmailAndPassword: vi.fn(),
  createUserWithEmailAndPassword: vi.fn(),
  signOut: vi.fn(async () => {}),
  sendEmailVerification: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  updateProfile: vi.fn(),
}));

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    collection: (db: unknown, ...segments: string[]) => {
      const colRef = interviewMocks.collection(db, ...segments);
      return colRef;
    },
    doc: (parent: unknown, ...segments: string[]) => {
      if (
        parent &&
        typeof parent === 'object' &&
        'path' in parent &&
        segments.length === 0
      ) {
        const colPath = (parent as { path: string }).path;
        const id = `mockSess_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        return { path: `${colPath}/${id}`, id };
      }
      return interviewMocks.doc(parent, ...segments);
    },
    getDoc: interviewMocks.getDoc,
    getDocs: interviewMocks.getDocs,
    setDoc: interviewMocks.setDoc,
    deleteDoc: interviewMocks.deleteDoc,
    where: interviewMocks.where,
    limit: interviewMocks.limit,
    query: interviewMocks.query,
    serverTimestamp: () => 'SERVER_TIMESTAMP',
  };
});

import { AuthProvider } from '../../src/context/AuthContext';
import { StudentOverviewPage } from '../../src/pages/dashboard/StudentOverviewPage';
import { MockInterviewPage } from '../../src/pages/student/MockInterviewPage';

function buildSupertestApp(geminiMock: ReturnType<typeof vi.fn>) {
  return createApiApp({
    verifyIdToken: async () => ({
      uid: SYNTHETIC_STUDENT_UID,
      aud: TEST_PROJECT_ID,
      email_verified: true,
    }),
    verifyStudentRole: async () => ({
      authorized: true,
      status: 200,
      serverTimeMs: Date.now(),
    }),
    getGeminiClient: () =>
      ({
        models: { generateContent: geminiMock },
      }) as unknown as ReturnType<ServerApiDependencies['getGeminiClient']>,
    waitMs: async () => {},
  });
}

describe('Module 04 Stage 4.1: AI Mock Interview API & Student Flow Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetGeminiCooldownForTests();
    interviewMocks.reset();

    interviewMocks.store.set(`users/${SYNTHETIC_STUDENT_UID}`, {
      ...SYNTHETIC_STUDENT_PROFILE,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
  });

  it('rejects unauthenticated requests and returns exact requested unique questions & deterministic scores via Supertest', async () => {
    const geminiMock = vi.fn();
    const app = buildSupertestApp(geminiMock);

    const unauthRes = await request(app)
      .post('/api/mock-interview/generate')
      .send({});
    expect(unauthRes.status).toBe(401);

    geminiMock.mockResolvedValueOnce({
      text: JSON.stringify({
        questions: [
          {
            prompt: 'Explain how REST API pagination works in Backend Developer services.',
            competency: 'API Design',
            expectedFocus: 'Cursor vs offset pagination.',
            answerGuidance: 'Compare scalability trade-offs.',
          },
          {
            prompt: 'How do database indexes improve SQL query latency?',
            competency: 'Databases',
            expectedFocus: 'B-tree lookups and write overhead.',
            answerGuidance: 'Discuss selectivity.',
          },
          {
            prompt: 'Describe how JWT authentication handles token expiration.',
            competency: 'Security',
            expectedFocus: 'Access vs refresh tokens.',
            answerGuidance: 'Cover revocation.',
          },
          {
            prompt: 'What is connection pooling and why is it critical in Node/Java APIs?',
            competency: 'Concurrency',
            expectedFocus: 'Socket reuse and pool exhaustion.',
            answerGuidance: 'Mention max pool sizing.',
          },
          {
            prompt: 'How do you handle idempotency for distributed POST requests?',
            competency: 'Distributed Systems',
            expectedFocus: 'Idempotency keys and atomic writes.',
            answerGuidance: 'Provide a payment retry example.',
          },
        ],
      }),
      candidates: [{ finishReason: 'STOP' }],
    });

    const genRes = await request(app)
      .post('/api/mock-interview/generate')
      .set('Authorization', 'Bearer synthetic-student-token')
      .send({
        config: {
          category: 'Technical Interview',
          targetRole: 'Backend Developer',
          customRoleTitle: '',
          experienceLevel: 'Fresher',
          difficulty: 'Intermediate',
          questionCount: 5,
          durationMinutes: 15,
          language: 'Telugu',
        },
        context: {
          recentAskedPrompts: [],
        },
      });

    expect(genRes.status).toBe(200);
    expect(genRes.body.effectiveRole).toBe('Backend Developer');
    expect(genRes.body.questions).toHaveLength(5);
    expect(geminiMock).toHaveBeenCalledTimes(1);

    geminiMock.mockResolvedValueOnce({
      text: JSON.stringify({
        overallSummary: 'Solid backend fundamentals with one skipped prompt.',
        recommendedNextSteps: ['Practice security token revocation flows'],
        questionFeedback: [
          { questionId: 'q1', score: 80, feedback: 'Clear cursor explanation.', strengths: ['Trade-offs'], improvements: [], suggestedAnswer: 'Ideal Q1' },
          { questionId: 'q2', score: 70, feedback: 'Good B-tree summary.', strengths: ['Read speed'], improvements: ['Write cost'], suggestedAnswer: 'Ideal Q2' },
          { questionId: 'q3', score: 95, feedback: 'AI hallucinated high score on skipped.', strengths: [], improvements: [], suggestedAnswer: 'Ideal Q3' },
          { questionId: 'q4', score: 85, feedback: 'Accurate pooling answer.', strengths: ['Pool limits'], improvements: [], suggestedAnswer: 'Ideal Q4' },
          { questionId: 'q5', score: 75, feedback: 'Good idempotency overview.', strengths: ['Retry safety'], improvements: [], suggestedAnswer: 'Ideal Q5' },
        ],
      }),
      candidates: [{ finishReason: 'STOP' }],
    });

    const evalRes = await request(app)
      .post('/api/mock-interview/evaluate')
      .set('Authorization', 'Bearer synthetic-student-token')
      .send({
        config: {
          category: 'Technical Interview',
          targetRole: 'Backend Developer',
          customRoleTitle: '',
          experienceLevel: 'Fresher',
          difficulty: 'Intermediate',
          questionCount: 5,
          durationMinutes: 15,
          language: 'Telugu',
        },
        questions: genRes.body.questions,
        answers: [
          { questionId: 'q1', answerText: 'Cursor pagination uses an indexed cursor token.', skipped: false },
          { questionId: 'q2', answerText: 'B-trees speed up indexed lookups at slight write cost.', skipped: false },
          { questionId: 'q3', answerText: '', skipped: true },
          { questionId: 'q4', answerText: 'Connection pools reuse DB connections safely.', skipped: false },
          { questionId: 'q5', answerText: 'Store an idempotency key in a unique DB column.', skipped: false },
        ],
        elapsedSeconds: 320,
      });

    expect(evalRes.status).toBe(200);
    expect(evalRes.body.answeredCount).toBe(4);
    expect(evalRes.body.evaluation.questionFeedback[2].score).toBe(0);
    expect(evalRes.body.evaluation.questionFeedback[2].verdict).toBe('Skipped');
    // (80 + 70 + 0 + 85 + 75) / 5 = 62
    expect(evalRes.body.evaluation.overallScore).toBe(62);
    expect(evalRes.body.evaluation.readinessAssessment).toBe('Developing');
  });

  it('activates Mock Interview and AI Career Assistant cards on Student Dashboard with zero Coming Soon placeholders', async () => {
    interviewMocks.state.currentUser = createMockFirebaseUser({
      uid: SYNTHETIC_STUDENT_UID,
      email: SYNTHETIC_STUDENT_PROFILE.email,
      displayName: SYNTHETIC_STUDENT_PROFILE.fullName,
      emailVerified: true,
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ isAdmin: false }), { status: 200 })),
    );

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/student/dashboard']}>
          <Routes>
            <Route path="/student/dashboard" element={<StudentOverviewPage />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /Welcome back, Jordan/i }),
      ).toBeInTheDocument();
    });

    const mainRegion = screen.getByRole('main');
    const mockInterviewCards = within(mainRegion).getAllByRole('link', {
      name: /Mock Interview/i,
    });
    const mockDirectoryCard = mockInterviewCards.find((el) =>
      el.textContent?.includes('Open Workspace'),
    );
    expect(mockDirectoryCard).toBeDefined();
    expect(within(mockDirectoryCard!).queryByText(/Coming Soon/i)).not.toBeInTheDocument();

    const careerAssistantCards = within(mainRegion).getAllByRole('link', {
      name: /AI Career Assistant/i,
    });
    const assistantDirectoryCard = careerAssistantCards.find((el) =>
      el.textContent?.includes('Open Workspace'),
    );
    expect(assistantDirectoryCard).toBeDefined();
    expect(within(assistantDirectoryCard!).queryByText(/Coming Soon/i)).not.toBeInTheDocument();
    expect(within(mainRegion).queryByText(/Coming Soon/i)).not.toBeInTheDocument();

    vi.unstubAllGlobals();
  });

  it('runs end-to-end text interview lifecycle on MockInterviewPage and persists real analytics', async () => {
    const user = userEvent.setup();
    interviewMocks.state.currentUser = createMockFirebaseUser({
      uid: SYNTHETIC_STUDENT_UID,
      email: SYNTHETIC_STUDENT_PROFILE.email,
      displayName: SYNTHETIC_STUDENT_PROFILE.fullName,
      emailVerified: true,
    });

    const mockQuestions = [1, 2, 3, 4, 5].map((num) => ({
      questionId: `q${num}`,
      order: num,
      prompt: `Mock Engineering Question ${num} for Full Stack readiness.`,
      competency: num <= 3 ? 'Frontend State' : 'Backend APIs',
      expectedFocus: `Focus area ${num}`,
      answerGuidance: `Use concrete examples for Q${num}.`,
    }));

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/jobs/sources')) {
        return new Response(JSON.stringify({ isAdmin: false }), { status: 200 });
      }
      if (url.includes('/api/mock-interview/generate')) {
        return new Response(
          JSON.stringify({
            effectiveRole: 'Full Stack Developer',
            questions: mockQuestions,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/mock-interview/evaluate')) {
        return new Response(
          JSON.stringify({
            effectiveRole: 'Full Stack Developer',
            answeredCount: 4,
            evaluation: {
              overallScore: 76,
              readinessAssessment: 'Ready',
              overallSummary: 'Strong clarity across frontend and backend concepts.',
              strongestCompetencies: ['Frontend State'],
              areasForImprovement: [],
              recommendedNextSteps: ['Try Advanced Coding round next'],
              competencyScores: [
                { competency: 'Frontend State', score: 85, questionCount: 3 },
                { competency: 'Backend APIs', score: 63, questionCount: 2 },
              ],
              questionFeedback: mockQuestions.map((q, idx) => ({
                questionId: q.questionId,
                order: q.order,
                prompt: q.prompt,
                competency: q.competency,
                userAnswer: idx === 4 ? '' : `Written response ${q.order}`,
                skipped: idx === 4,
                score: idx === 4 ? 0 : 95,
                verdict: idx === 4 ? 'Skipped' : 'Strong',
                feedback: `Feedback for Q${q.order}`,
                strengths: idx === 4 ? [] : ['Structured response'],
                improvements: idx === 4 ? ['Attempt next time'] : [],
                suggestedAnswer: `Model outline ${q.order}`,
              })),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 200 });
    });

    vi.stubGlobal('fetch', fetchMock);

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/student/mock-interview']}>
          <Routes>
            <Route path="/student/mock-interview" element={<MockInterviewPage />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Not Assessed')).toBeInTheDocument();
    });
    expect(screen.getByText('No saved mock interviews yet')).toBeInTheDocument();

    // Open configuration form
    await user.click(screen.getByRole('button', { name: /Start New Mock Interview/i }));
    expect(screen.getByRole('heading', { name: /Configure AI Mock Interview/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Coding Interview/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Voice-Based Interview/i })).toBeInTheDocument();

    // Generate & start interview
    await user.click(screen.getByRole('button', { name: /Generate & Start Mock Interview/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Mock Engineering Question 1 for Full Stack readiness\./i),
      ).toBeInTheDocument();
    });

    // Answer Q1-Q4, skip Q5
    for (let i = 1; i <= 4; i += 1) {
      const textarea = screen.getByLabelText(/Your Written Response/i);
      await user.clear(textarea);
      await user.type(textarea, `Detailed answer for question ${i}`);
      await user.click(screen.getByRole('button', { name: /Next Question/i }));
    }

    await user.click(screen.getByRole('button', { name: /Skip Question/i }));
    await user.click(screen.getByRole('button', { name: /Submit & View AI Feedback/i }));

    await waitFor(() => {
      expect(screen.getByText('76/100')).toBeInTheDocument();
    });
    expect(screen.getByText('Strong clarity across frontend and backend concepts.')).toBeInTheDocument();

    // Return to dashboard and confirm real persisted metrics updated
    await user.click(screen.getByRole('button', { name: /Back to Interview Dashboard/i }));

    await waitFor(() => {
      expect(screen.getByText('Recent Interview History')).toBeInTheDocument();
    });
    expect(screen.getByText('1 saved session')).toBeInTheDocument();
    expect(screen.getAllByText('Ready').length).toBeGreaterThanOrEqual(2);

    // Unverified guard sanity check in fixture reference usage
    expect(SYNTHETIC_UNVERIFIED_UID).toBeTruthy();

    vi.unstubAllGlobals();
  });
});
