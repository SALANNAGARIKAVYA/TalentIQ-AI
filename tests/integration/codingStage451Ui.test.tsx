import { MemoryRouter } from 'react-router-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CURATED_CODING_PROBLEMS_PUBLIC } from '../../src/data/codingProblemsPublic';
import { CodingPracticePage } from '../../src/pages/student/CodingPracticePage';
import type { CodingProblemPublic } from '../../src/schemas/codingSchema';
import type {
  CodingDraftRecord,
  CodingProgressRecord,
  CodingSubmissionRecord,
} from '../../src/types';
import { ROUTES, STUDENT_NAV_ITEMS } from '../../src/utils/routes';
import { SYNTHETIC_STUDENT_PROFILE } from '../fixtures/syntheticAuthFixtures';

const codingUiMocks = vi.hoisted(() => ({
  listPublishedProblemsFromFirestore: vi.fn(),
  listSubmissions: vi.fn(),
  listProgress: vi.fn(),
  listDrafts: vi.fn(),
}));

vi.mock('../../src/hooks/useAuth', () => ({
  useAuth: () => ({
    firebaseUser: {
      uid: SYNTHETIC_STUDENT_PROFILE.uid,
      email: SYNTHETIC_STUDENT_PROFILE.email,
      displayName: SYNTHETIC_STUDENT_PROFILE.fullName,
      emailVerified: true,
      getIdToken: vi.fn().mockResolvedValue('mock-id-token'),
    },
    userProfile: SYNTHETIC_STUDENT_PROFILE,
    emailVerified: true,
    authLoading: false,
    logout: vi.fn(),
  }),
}));

vi.mock('../../src/services/codingService', () => ({
  codingService: {
    listPublishedProblemsFromFirestore:
      codingUiMocks.listPublishedProblemsFromFirestore,
    listSubmissions: codingUiMocks.listSubmissions,
    listProgress: codingUiMocks.listProgress,
    listDrafts: codingUiMocks.listDrafts,
  },
}));

vi.mock('../../src/services/notificationService', () => ({
  notificationService: {
    getNotifications: vi.fn().mockResolvedValue({ notifications: [], unreadCount: 0 }),
    markNotificationRead: vi.fn().mockResolvedValue(undefined),
    markAllNotificationsRead: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('Stage 4.5.1 Coding Practice Dashboard, Library & Sidebar Navigation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    codingUiMocks.listPublishedProblemsFromFirestore.mockResolvedValue([]);
    codingUiMocks.listSubmissions.mockResolvedValue([]);
    codingUiMocks.listProgress.mockResolvedValue([]);
    codingUiMocks.listDrafts.mockResolvedValue([]);
  });

  it('includes Coding Practice in student sidebar navigation and shows strict zero-state analytics when no student records exist', async () => {
    expect(
      STUDENT_NAV_ITEMS.some(
        (item) =>
          item.label === 'Coding Practice' &&
          item.path === ROUTES.STUDENT_CODING_PRACTICE,
      ),
    ).toBe(true);

    render(
      <MemoryRouter initialEntries={[ROUTES.STUDENT_CODING_PRACTICE]}>
        <CodingPracticePage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(codingUiMocks.listPublishedProblemsFromFirestore).toHaveBeenCalledTimes(1);
    });
    expect(codingUiMocks.listSubmissions).toHaveBeenCalledWith(
      SYNTHETIC_STUDENT_PROFILE.uid,
    );
    expect(codingUiMocks.listProgress).toHaveBeenCalledWith(
      SYNTHETIC_STUDENT_PROFILE.uid,
    );
    expect(codingUiMocks.listDrafts).toHaveBeenCalledWith(
      SYNTHETIC_STUDENT_PROFILE.uid,
    );

    expect(
      screen.getByRole('heading', { name: /Coding Practice Dashboard/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('0 / 0')).toBeInTheDocument();
    expect(
      screen.getByText(/0 accepted \/ 0 total submissions/i),
    ).toBeInTheDocument();
    expect(screen.getByText('Not set yet')).toBeInTheDocument();

    // Stage 4.5.1 exclusion checks: no execution, AI code review, or timed exams
    expect(screen.queryByText(/Run Code/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Submit Solution/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/AI Code Review/i)).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Timed Coding Examination Mode/i),
    ).not.toBeInTheDocument();
  });

  it('merges Firestore-published coding problems, calculates real KPIs from Firestore records, and supports search, topic categories, difficulty filters, and read-only problem inspection', async () => {
    const firstProblem = CURATED_CODING_PROBLEMS_PUBLIC[0];
    const firestoreAddedProblem: CodingProblemPublic = {
      ...firstProblem,
      problemId: 'firestore-custom-graph-problem',
      title: 'Firestore Shortest Bridge Path',
      topicGroup: 'Algorithms',
      topicTags: ['Graphs', 'BFS'],
      difficulty: 'Hard',
      companyTags: ['Google'],
      statement:
        'Find the shortest path bridge between two islands in an N x N binary grid.',
      isCustomAdminProblem: true,
    };

    const nowMs = Date.now();
    const realSubmissions: CodingSubmissionRecord[] = [
      {
        submissionId: 'sub_real_1',
        uid: SYNTHETIC_STUDENT_PROFILE.uid,
        problemId: firstProblem.problemId,
        problemTitle: firstProblem.title,
        topicGroup: firstProblem.topicGroup,
        topicTags: firstProblem.topicTags,
        difficulty: firstProblem.difficulty,
        language: 'python',
        mode: 'practice',
        code: 'print("80 5 Distinction")',
        status: 'Accepted',
        passedTests: 4,
        totalTests: 4,
        executionTimeMs: 36,
        memoryKb: 1024,
        compileError: '',
        runtimeError: '',
        aiReview: null,
        assessmentId: null,
        submittedAtMs: nowMs,
      },
    ];
    const realProgress: CodingProgressRecord[] = [
      {
        progressId: firstProblem.problemId,
        uid: SYNTHETIC_STUDENT_PROFILE.uid,
        problemId: firstProblem.problemId,
        problemTitle: firstProblem.title,
        topicGroup: firstProblem.topicGroup,
        topicTags: firstProblem.topicTags,
        difficulty: firstProblem.difficulty,
        status: 'solved',
        attemptsCount: 1,
        successfulSubmissionsCount: 1,
        bestExecutionTimeMs: 36,
        lastLanguage: 'python',
        firstAttemptAtMs: nowMs,
        lastAttemptAtMs: nowMs,
        solvedAtMs: nowMs,
      },
    ];
    const realDrafts: CodingDraftRecord[] = [
      {
        draftId: `${firestoreAddedProblem.problemId}__python`,
        uid: SYNTHETIC_STUDENT_PROFILE.uid,
        problemId: firestoreAddedProblem.problemId,
        language: 'python',
        code: '# Draft BFS queue implementation',
        customInput: '',
        updatedAtMs: nowMs,
      },
    ];

    codingUiMocks.listPublishedProblemsFromFirestore.mockResolvedValue([
      firestoreAddedProblem,
    ]);
    codingUiMocks.listSubmissions.mockResolvedValue(realSubmissions);
    codingUiMocks.listProgress.mockResolvedValue(realProgress);
    codingUiMocks.listDrafts.mockResolvedValue(realDrafts);

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={[ROUTES.STUDENT_CODING_PRACTICE]}>
        <CodingPracticePage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('1 / 1')).toBeInTheDocument();
    });
    expect(screen.getAllByText('100%').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Python 3')).toBeInTheDocument();
    expect(
      screen.getByText(/Continue Previous Coding Session/i),
    ).toBeInTheDocument();

    // Switch to Problem Library
    await user.click(
      screen.getByRole('button', { name: /^Problem Library \(/i }),
    );

    expect(
      screen.getByRole('heading', { name: /Coding Problem Library/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Firestore Shortest Bridge Path'),
    ).toBeInTheDocument();

    // Filter by Topic Category: Algorithms
    await user.selectOptions(
      screen.getByLabelText('Filter by topic category'),
      'Algorithms',
    );
    expect(
      screen.getByText('Firestore Shortest Bridge Path'),
    ).toBeInTheDocument();

    // Filter by Difficulty: Hard
    await user.selectOptions(
      screen.getByLabelText('Filter by difficulty'),
      'Hard',
    );
    expect(
      screen.getByText('Firestore Shortest Bridge Path'),
    ).toBeInTheDocument();

    // Search filter
    const searchInput = screen.getByLabelText('Search coding problems');
    await user.type(searchInput, 'Bridge');
    expect(
      screen.getByText('Firestore Shortest Bridge Path'),
    ).toBeInTheDocument();

    // Open problem specification (Stage 4.5.1 read-only view)
    const problemCard = screen
      .getByText('Firestore Shortest Bridge Path')
      .closest('article')!;
    await user.click(
      within(problemCard).getByRole('button', { name: /View Problem/i }),
    );

    expect(
      screen.getByText(/Problem Specification View \(Stage 4\.5\.1\)/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Showing your saved Firestore draft/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/# Draft BFS queue implementation/i),
    ).toBeInTheDocument();

    // Confirm Stage 4.5.2/4.5.3 controls remain absent in detail view
    expect(screen.queryByRole('button', { name: /Run Code/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Submit Solution/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /AI Code Review/i }),
    ).not.toBeInTheDocument();
  });
});
