import request from 'supertest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
  TEST_PROJECT_ID,
  createMockFirebaseUser,
} from '../fixtures/syntheticAuthFixtures';
import {
  SYNTHETIC_RESUME_RECORD,
  SYNTHETIC_SKILL_GAP_RECORD,
  createSyntheticRoadmapRecord,
} from '../fixtures/syntheticCareerChainFixtures';

const e2eFsMocks = vi.hoisted(() => ({
  reload: vi.fn(),
  collection: vi.fn((_db: unknown, uCol: string, uid: string, subCol: string) => ({
    path: `${uCol}/${uid}/${subCol}`,
  })),
  doc: vi.fn((colRef: { path: string }, docId?: string) => ({
    id: docId ?? 'gapDedupeNew001',
    path: `${colRef.path}/${docId ?? 'gapDedupeNew001'}`,
  })),
  setDoc: vi.fn(),
  getDocs: vi.fn(),
  deleteDoc: vi.fn(),
  query: vi.fn((colRef: unknown) => colRef),
  where: vi.fn(),
  limit: vi.fn(),
  serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
  auth: { currentUser: null as unknown },
  db: { __mockDb: true },
  getResumeAnalysisHistory: vi.fn(),
  getSavedRoadmaps: vi.fn(),
  getAllRoadmapProgress: vi.fn(),
  downloadSkillGapPdf: vi.fn(
    (_input?: unknown) => 'talentiq-skill-gap-full-stack-developer.pdf',
  ),
  logout: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('firebase/auth', async () => {
  const actual = await vi.importActual<typeof import('firebase/auth')>('firebase/auth');
  return {
    ...actual,
    getAuth: vi.fn(() => e2eFsMocks.auth),
    setPersistence: vi.fn().mockResolvedValue(undefined),
    reload: e2eFsMocks.reload,
  };
});

vi.mock('firebase/firestore', async () => {
  const actual = await vi.importActual<typeof import('firebase/firestore')>('firebase/firestore');
  return {
    ...actual,
    collection: e2eFsMocks.collection,
    doc: e2eFsMocks.doc,
    setDoc: e2eFsMocks.setDoc,
    getDocs: e2eFsMocks.getDocs,
    deleteDoc: e2eFsMocks.deleteDoc,
    query: e2eFsMocks.query,
    where: e2eFsMocks.where,
    limit: e2eFsMocks.limit,
    serverTimestamp: e2eFsMocks.serverTimestamp,
  };
});

vi.mock('../../src/firebase', async () => {
  const actual = await vi.importActual<typeof import('../../src/firebase')>('../../src/firebase');
  return {
    ...actual,
    auth: e2eFsMocks.auth,
    db: e2eFsMocks.db,
    firebaseConfigError: null,
  };
});

vi.mock('../../src/hooks/useAuth', () => ({
  useAuth: () => ({
    firebaseUser: createMockFirebaseUser({ emailVerified: true }),
    userProfile: SYNTHETIC_STUDENT_PROFILE,
    emailVerified: true,
    isLoading: false,
    isProfileLoading: false,
    configError: null,
    profileError: null,
    refreshAuthAndProfile: vi.fn(),
    refreshProfile: vi.fn(),
    setUserProfile: vi.fn(),
    logout: e2eFsMocks.logout,
  }),
}));

vi.mock('../../src/services/resumeService', async () => {
  const actual = await vi.importActual<typeof import('../../src/services/resumeService')>(
    '../../src/services/resumeService',
  );
  return {
    ...actual,
    resumeService: {
      ...actual.resumeService,
      getResumeAnalysisHistory: e2eFsMocks.getResumeAnalysisHistory,
    },
  };
});

vi.mock('../../src/services/learningRoadmapService', async () => {
  const actual = await vi.importActual<
    typeof import('../../src/services/learningRoadmapService')
  >('../../src/services/learningRoadmapService');
  return {
    ...actual,
    learningRoadmapService: {
      ...actual.learningRoadmapService,
      getSavedRoadmaps: e2eFsMocks.getSavedRoadmaps,
      getAllRoadmapProgress: e2eFsMocks.getAllRoadmapProgress,
    },
  };
});

vi.mock('../../src/services/pdfReportService', async () => {
  const actual = await vi.importActual<typeof import('../../src/services/pdfReportService')>(
    '../../src/services/pdfReportService',
  );
  return {
    ...actual,
    downloadSkillGapPdf: e2eFsMocks.downloadSkillGapPdf,
  };
});

import { skillGapService } from '../../src/services/skillGapService';
import { SkillGapPage } from '../../src/pages/student/SkillGapPage';
import { LearningRoadmapPage } from '../../src/pages/student/LearningRoadmapPage';
import { DashboardLayout } from '../../src/layouts/DashboardLayout';
import { ROUTES } from '../../src/utils/routes';

const FULL_STACK_RESUME = {
  ...SYNTHETIC_RESUME_RECORD,
  analysisId: 'fullStackResume001',
  targetRole: 'Full Stack Developer',
  results: {
    ...SYNTHETIC_RESUME_RECORD.results,
    overallScore: 76,
    roleRelevanceScore: 74,
    technicalSkills: [
      'JavaScript',
      'TypeScript',
      'React',
      'Node.js',
      'Express',
      'PostgreSQL',
      'MongoDB',
      'HTML',
      'CSS',
    ],
    softSkills: ['Technical Communication', 'Agile Collaboration'],
    matchingSkills: [
      'JavaScript',
      'JS',
      'TypeScript',
      'React',
      'React.js',
      'Node.js',
      'HTML5',
      'CSS3',
      'RESTful APIs',
      'Git / GitHub',
    ],
    missingSkills: [
      'Backend Frameworks (Node.js / Express)',
      'Backend Framework',
      'Database Management (SQL & NoSQL)',
      'DBMS',
      'Docker',
      'K8s',
      'CI/CD',
    ],
  },
};

const FULL_STACK_EVALUATION = {
  summary:
    'Strong TypeScript, JavaScript, and React foundation; 5 unique competencies need portfolio evidence.',
  verificationDisclaimer:
    'Skills listed as missing or unverified reflect competencies not explicitly evidenced in the analyzed resume PDF. They do not imply absence of real-world capability or represent proficiency test scores.',
  skillEvaluations: [
    {
      skillName: 'Backend Frameworks (Node.js / Express)',
      skillCategory: 'Backend Architecture',
      importance: 'Critical' as const,
      learningPriority: 'High' as const,
      whyRelevant: 'Production backend service architecture and middleware.',
      recommendedTopics: ['Express middleware', 'Error handling'],
      practicalExercise: 'Build a typed Express API with validation.',
      estimatedDuration: '1 week',
    },
    {
      skillName: 'Backend Framework',
      skillCategory: 'Backend Architecture',
      importance: 'High' as const,
      learningPriority: 'Medium' as const,
      whyRelevant: 'API modularity and auth guards.',
      recommendedTopics: ['Route modularization'],
      practicalExercise: 'Add role middleware tests.',
      estimatedDuration: '1 week',
    },
    {
      skillName: 'Database Management (SQL & NoSQL)',
      skillCategory: 'Data Persistence',
      importance: 'Critical' as const,
      learningPriority: 'High' as const,
      whyRelevant: 'Relational and document query design.',
      recommendedTopics: ['Indexing', 'Transactions'],
      practicalExercise: 'Optimize PostgreSQL + MongoDB schemas.',
      estimatedDuration: '1 week',
    },
    {
      skillName: 'Docker',
      skillCategory: 'DevOps',
      importance: 'High' as const,
      learningPriority: 'Medium' as const,
      whyRelevant: 'Reproducible containerized environments.',
      recommendedTopics: ['Multi-stage Dockerfiles'],
      practicalExercise: 'Dockerize the full stack app.',
      estimatedDuration: '5 days',
    },
    {
      skillName: 'Kubernetes',
      skillCategory: 'DevOps',
      importance: 'Moderate' as const,
      learningPriority: 'Low' as const,
      whyRelevant: 'Cluster deployment & probes.',
      recommendedTopics: ['Pods & Services'],
      practicalExercise: 'Write K8s deployment YAML.',
      estimatedDuration: '1 week',
    },
    {
      skillName: 'CI/CD',
      skillCategory: 'DevOps',
      importance: 'High' as const,
      learningPriority: 'High' as const,
      whyRelevant: 'Automated test & deployment gates.',
      recommendedTopics: ['GitHub Actions'],
      practicalExercise: 'Configure lint + test CI pipeline.',
      estimatedDuration: '3 days',
    },
  ],
};

function createBackendTestApp(generateContentMock: ReturnType<typeof vi.fn>) {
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
        models: { generateContent: generateContentMock },
      }) as unknown as ReturnType<ServerApiDependencies['getGeminiClient']>,
    waitMs: async () => {},
  });
}

describe('Skill Gap Quality Fix — API, Firestore Deduplication, UI & Admin Nav', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetGeminiCooldownForTests();
    window.scrollTo = vi.fn();
    e2eFsMocks.auth.currentUser = createMockFirebaseUser({ emailVerified: true });
    e2eFsMocks.reload.mockResolvedValue(undefined);
    e2eFsMocks.getResumeAnalysisHistory.mockResolvedValue([FULL_STACK_RESUME]);
    e2eFsMocks.getSavedRoadmaps.mockResolvedValue([]);
    e2eFsMocks.getAllRoadmapProgress.mockResolvedValue({});
  });

  it('1. Backend /api/skill-gap/analyze deduplicates inputs, retries omitted missing skills, and errors if still incomplete', async () => {
    // First call omits CI/CD; second targeted retry returns CI/CD -> succeeds cleanly with 5 unique gaps
    const retryMock = vi
      .fn()
      .mockResolvedValueOnce({
        text: JSON.stringify({
          ...FULL_STACK_EVALUATION,
          skillEvaluations: FULL_STACK_EVALUATION.skillEvaluations.filter(
            (e) => e.skillName !== 'CI/CD',
          ),
        }),
        candidates: [{ finishReason: 'STOP' }],
      })
      .mockResolvedValueOnce({
        text: JSON.stringify({
          summary: 'Added omitted skill.',
          skillEvaluations: [
            FULL_STACK_EVALUATION.skillEvaluations.find(
              (e) => e.skillName === 'CI/CD',
            )!,
          ],
        }),
        candidates: [{ finishReason: 'STOP' }],
      });

    const app = createBackendTestApp(retryMock);
    const res = await request(app)
      .post('/api/skill-gap/analyze')
      .set('Authorization', 'Bearer valid-student-token')
      .send({
        sourceResumeAnalysisId: FULL_STACK_RESUME.analysisId,
        targetRole: 'Full Stack Developer',
        roleRelevanceScore: 74,
        overallResumeScore: 76,
        technicalSkills: FULL_STACK_RESUME.results.technicalSkills,
        softSkills: FULL_STACK_RESUME.results.softSkills,
        matchingSkills: FULL_STACK_RESUME.results.matchingSkills,
        missingSkills: FULL_STACK_RESUME.results.missingSkills,
      });

    expect(res.status).toBe(200);
    expect(retryMock).toHaveBeenCalledTimes(2);
    expect(res.body.evaluation.skillEvaluations).toHaveLength(5);
    expect(
      res.body.evaluation.skillEvaluations.map((s: { skillName: string }) => s.skillName),
    ).toEqual([
      'Backend Frameworks',
      'Database Management',
      'Docker',
      'Kubernetes',
      'CI/CD',
    ]);

    // When retry STILL omits a missing skill, endpoint returns 502 retryable error instead of partial Pending state
    const incompleteMock = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        summary: 'Partial.',
        skillEvaluations: [FULL_STACK_EVALUATION.skillEvaluations[3]],
      }),
      candidates: [{ finishReason: 'STOP' }],
    });
    const incompleteApp = createBackendTestApp(incompleteMock);
    const errRes = await request(incompleteApp)
      .post('/api/skill-gap/analyze')
      .set('Authorization', 'Bearer valid-student-token')
      .send({
        sourceResumeAnalysisId: FULL_STACK_RESUME.analysisId,
        targetRole: 'Full Stack Developer',
        roleRelevanceScore: 74,
        overallResumeScore: 76,
        technicalSkills: ['React'],
        softSkills: [],
        matchingSkills: ['React'],
        missingSkills: ['Docker', 'Kubernetes'],
      });

    expect(errRes.status).toBe(502);
    expect(errRes.body.error).toMatch(/Kubernetes/i);
  });

  it('2. Prevents duplicate identical Firestore saves while allowing intentional refreshed historical snapshots and normalizing legacy history', async () => {
    const existingDoc = {
      analysisId: 'gapExisting001',
      uid: SYNTHETIC_STUDENT_UID,
      sourceResumeAnalysisId: FULL_STACK_RESUME.analysisId,
      sourceFileName: FULL_STACK_RESUME.fileName,
      targetRole: 'Full Stack Developer',
      coverageMetrics: {
        matchingCount: 8,
        missingCount: 5,
        technicalCount: 9,
        softCount: 2,
        coveragePercentage: 62,
        roleRelevanceScore: 74,
        overallResumeScore: 76,
      },
      evaluation: {
        ...FULL_STACK_EVALUATION,
        skillEvaluations: FULL_STACK_EVALUATION.skillEvaluations.slice(1), // 5 unique
      },
      createdAt: Timestamp.fromMillis(1735862400000),
    };

    e2eFsMocks.getDocs.mockResolvedValue({
      docs: [{ id: existingDoc.analysisId, data: () => existingDoc }],
    });

    // Repeat save of identical snapshot should return existing record without setDoc
    const repeatResult = await skillGapService.saveSkillGapAnalysis(
      SYNTHETIC_STUDENT_UID,
      {
        sourceResumeAnalysisId: FULL_STACK_RESUME.analysisId,
        sourceFileName: FULL_STACK_RESUME.fileName,
        targetRole: 'Full Stack Developer',
        coverageMetrics: existingDoc.coverageMetrics,
        evaluation: existingDoc.evaluation,
      },
    );
    expect(repeatResult.analysisId).toBe('gapExisting001');
    expect(e2eFsMocks.setDoc).not.toHaveBeenCalled();

    // Intentional refreshed evaluation with different summary creates a new historical document
    e2eFsMocks.setDoc.mockResolvedValue(undefined);
    const refreshedResult = await skillGapService.saveSkillGapAnalysis(
      SYNTHETIC_STUDENT_UID,
      {
        sourceResumeAnalysisId: FULL_STACK_RESUME.analysisId,
        sourceFileName: FULL_STACK_RESUME.fileName,
        targetRole: 'Full Stack Developer',
        coverageMetrics: existingDoc.coverageMetrics,
        evaluation: {
          ...existingDoc.evaluation,
          summary: 'Refreshed evaluation highlighting microservices and CI/CD.',
        },
      },
    );
    expect(refreshedResult.analysisId).toBe('gapDedupeNew001');
    expect(e2eFsMocks.setDoc).toHaveBeenCalledTimes(1);

    // Legacy Firestore doc with duplicate Backend Framework rows heals automatically on read
    e2eFsMocks.getDocs.mockResolvedValue({
      docs: [
        {
          id: 'legacyGap001',
          data: () => ({
            ...existingDoc,
            analysisId: 'legacyGap001',
            coverageMetrics: {
              ...existingDoc.coverageMetrics,
              missingCount: 6,
              coveragePercentage: 57,
            },
            evaluation: FULL_STACK_EVALUATION,
          }),
        },
      ],
    });
    const history = await skillGapService.getSkillGapHistory(SYNTHETIC_STUDENT_UID);
    expect(history).toHaveLength(1);
    expect(history[0].evaluation.skillEvaluations).toHaveLength(5);
    expect(history[0].coverageMetrics.missingCount).toBe(5);
    expect(history[0].coverageMetrics.coveragePercentage).toBe(62);
  });

  it('3. Renders exact 13 rows (8 matching + 5 missing, 62%) on SkillGapPage with filters, search, Learning Plan, Refresh, Load & PDF export', async () => {
    const savedGap = {
      analysisId: 'gapFullStack001',
      uid: SYNTHETIC_STUDENT_UID,
      sourceResumeAnalysisId: FULL_STACK_RESUME.analysisId,
      sourceFileName: FULL_STACK_RESUME.fileName,
      targetRole: 'Full Stack Developer',
      coverageMetrics: {
        matchingCount: 8,
        missingCount: 5,
        technicalCount: 9,
        softCount: 2,
        coveragePercentage: 62,
        roleRelevanceScore: 74,
        overallResumeScore: 76,
      },
      evaluation: FULL_STACK_EVALUATION,
      createdAt: Timestamp.fromMillis(1735862400000),
    };

    const olderGap = {
      ...savedGap,
      analysisId: 'gapFullStackOlder',
      evaluation: {
        ...savedGap.evaluation,
        summary: 'Historical snapshot loaded via Saved Evaluations Load button.',
      },
      createdAt: Timestamp.fromMillis(1735000000000),
    };

    e2eFsMocks.getDocs.mockResolvedValue({
      docs: [
        { id: savedGap.analysisId, data: () => savedGap },
        { id: olderGap.analysisId, data: () => olderGap },
      ],
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ isAdmin: false, isPlacementCoordinator: false }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    render(
      <MemoryRouter initialEntries={[ROUTES.STUDENT_SKILL_GAP]}>
        <Routes>
          <Route path={ROUTES.STUDENT_SKILL_GAP} element={<SkillGapPage />} />
          <Route path={ROUTES.STUDENT_LEARNING_ROADMAP} element={<LearningRoadmapPage />} />
        </Routes>
      </MemoryRouter>,
    );

    // Exact 62%, 13 total unique role skills, 13 of 13 rows, zero Pending!
    expect(await screen.findByText('Showing 13 of 13 skills')).toBeInTheDocument();
    expect(screen.getByText('13 total unique role skills')).toBeInTheDocument();
    expect(screen.getAllByText('62%').length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText('Pending')).not.toBeInTheDocument();

    const table = screen.getByRole('table');
    const bodyRows = within(table).getAllByRole('row').slice(1); // Exclude thead
    expect(bodyRows).toHaveLength(13);

    // Consolidated Backend Frameworks & Database Management preserve concrete evidence
    expect(within(table).getByText('Backend Frameworks')).toBeInTheDocument();
    expect(within(table).getByText('Database Management')).toBeInTheDocument();
    expect(within(table).getByText(/Context:.*PostgreSQL.*MongoDB/i)).toBeInTheDocument();

    // Filter by Missing / Unverified -> 5 rows
    fireEvent.click(screen.getByRole('button', { name: 'Missing / Unverified' }));
    expect(screen.getByText('Showing 5 of 13 skills')).toBeInTheDocument();

    // Filter by High priority -> 3 High gaps (Backend Frameworks, Database Management, CI/CD)
    fireEvent.click(screen.getByRole('button', { name: /^High$/i }));
    expect(screen.getByText('Showing 3 of 13 skills')).toBeInTheDocument();

    // Reset filters & search for concrete evidence "PostgreSQL"
    fireEvent.click(screen.getByRole('button', { name: 'All Skills' }));
    fireEvent.click(screen.getByRole('button', { name: 'All Priorities' }));
    fireEvent.change(screen.getByRole('searchbox', { name: /Search skills or category/i }), {
      target: { value: 'PostgreSQL' },
    });
    expect(screen.getByText('Showing 1 of 13 skills')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('Database Management')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox', { name: /Search skills or category/i }), {
      target: { value: '' },
    });

    // Expand Learning Plan
    const planButtons = screen.getAllByRole('button', { name: 'Learning Plan' });
    fireEvent.click(planButtons[0]);
    expect(await screen.findByText('Recommended Learning Topics')).toBeInTheDocument();

    // Load older historical evaluation
    const loadButtons = screen.getAllByRole('button', { name: /^Load$/i });
    fireEvent.click(loadButtons[1]);
    expect(
      await screen.findByText('Historical snapshot loaded via Saved Evaluations Load button.'),
    ).toBeInTheDocument();

    // PDF download receives reconciled 8/5/62% metrics
    fireEvent.click(screen.getByRole('button', { name: /Download Skill Gap Report/i }));
    expect(e2eFsMocks.downloadSkillGapPdf).toHaveBeenCalledTimes(1);
    const pdfCall = e2eFsMocks.downloadSkillGapPdf.mock.calls[0]?.[0] as {
      metrics: { matchingCount: number; missingCount: number; coveragePercentage: number };
      evaluation: { skillEvaluations: unknown[] };
    };
    expect(pdfCall.metrics.matchingCount).toBe(8);
    expect(pdfCall.metrics.missingCount).toBe(5);
    expect(pdfCall.metrics.coveragePercentage).toBe(62);
    expect(pdfCall.evaluation.skillEvaluations).toHaveLength(5);

    // Navigate to Learning Roadmap and confirm preselected gap & deduplicated gap count
    const mainRegion = screen.getByRole('main');
    fireEvent.click(within(mainRegion).getByRole('link', { name: /Learning Roadmap/i }));
    expect(await screen.findByText(/5 evaluated skill gaps/i)).toBeInTheDocument();
    expect(screen.getAllByText(/62% coverage/i).length).toBeGreaterThanOrEqual(1);
  });

  it('4. Surfaces incomplete evaluation banner + Needs Retry when an existing record omitted a missing skill', async () => {
    const partialGap = {
      analysisId: 'gapPartial001',
      uid: SYNTHETIC_STUDENT_UID,
      sourceResumeAnalysisId: FULL_STACK_RESUME.analysisId,
      sourceFileName: FULL_STACK_RESUME.fileName,
      targetRole: 'Full Stack Developer',
      coverageMetrics: {
        matchingCount: 8,
        missingCount: 5,
        technicalCount: 9,
        softCount: 2,
        coveragePercentage: 62,
        roleRelevanceScore: 74,
        overallResumeScore: 76,
      },
      evaluation: {
        ...FULL_STACK_EVALUATION,
        skillEvaluations: FULL_STACK_EVALUATION.skillEvaluations.filter(
          (e) => e.skillName !== 'Docker',
        ),
      },
      createdAt: Timestamp.fromMillis(1735862400000),
    };

    e2eFsMocks.getDocs.mockResolvedValue({
      docs: [{ id: partialGap.analysisId, data: () => partialGap }],
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ isAdmin: false, isPlacementCoordinator: false }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    render(
      <MemoryRouter>
        <SkillGapPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/Incomplete AI Evaluation for Missing Competencies/i),
    ).toBeInTheDocument();
    expect(screen.getByText('Needs Retry')).toBeInTheDocument();
    expect(screen.queryByText('Pending')).not.toBeInTheDocument();
  });

  it('5. Hides Job Sources (Admin) & Campus Drives for unauthorized users and displays them for verified admin', async () => {
    const fetchUnauthorized = vi.fn().mockImplementation(async (url: string) => {
      if (String(url).includes('/api/notifications')) {
        return new Response(JSON.stringify({ notifications: [], unreadCount: 0 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ isAdmin: false, isPlacementCoordinator: false }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchUnauthorized);

    const { unmount } = render(
      <MemoryRouter>
        <DashboardLayout pageTitle="Overview" breadcrumb="Student Workspace">
          <div>Content</div>
        </DashboardLayout>
      </MemoryRouter>,
    );

    await waitFor(() => expect(fetchUnauthorized).toHaveBeenCalled());
    expect(screen.queryByText('Job Sources (Admin)')).not.toBeInTheDocument();
    expect(screen.queryByText('Campus Drives')).not.toBeInTheDocument();
    unmount();

    const fetchAdmin = vi.fn().mockImplementation(async (url: string) => {
      if (String(url).includes('/api/notifications')) {
        return new Response(JSON.stringify({ notifications: [], unreadCount: 0 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ isAdmin: true, isPlacementCoordinator: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchAdmin);

    render(
      <MemoryRouter>
        <DashboardLayout pageTitle="Overview" breadcrumb="Student Workspace">
          <div>Content</div>
        </DashboardLayout>
      </MemoryRouter>,
    );

    expect(await screen.findAllByText('Job Sources (Admin)')).not.toHaveLength(0);
    expect(screen.getAllByText('Campus Drives').length).toBeGreaterThanOrEqual(1);
  });
});
