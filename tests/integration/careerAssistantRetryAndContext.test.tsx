import { Timestamp } from 'firebase/firestore';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CareerAssistantPage } from '../../src/pages/student/CareerAssistantPage';
import { CareerAssistantChatRequestSchema } from '../../src/schemas/careerAssistantSchema';
import type { CareerAssistantThreadRecord } from '../../src/types';
import type { PlacementReadinessInputBundle } from '../../src/utils/placementReadinessAnalytics';
import { SYNTHETIC_STUDENT_PROFILE } from '../fixtures/syntheticAuthFixtures';

const assistantMocks = vi.hoisted(() => ({
  loadAllCareerReadinessData: vi.fn(),
  listThreads: vi.fn(),
  createThread: vi.fn(),
  updateThread: vi.fn(),
  deleteThread: vi.fn(),
  sendChatMessage: vi.fn(),
  listCareerStudyPlans: vi.fn(),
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

vi.mock('../../src/services/placementReadinessService', () => ({
  placementReadinessService: {
    loadAllCareerReadinessData: assistantMocks.loadAllCareerReadinessData,
  },
}));

vi.mock('../../src/services/careerAssistantService', () => ({
  careerAssistantService: {
    listThreads: assistantMocks.listThreads,
    createThread: assistantMocks.createThread,
    updateThread: assistantMocks.updateThread,
    deleteThread: assistantMocks.deleteThread,
    sendChatMessage: assistantMocks.sendChatMessage,
    listCareerStudyPlans: assistantMocks.listCareerStudyPlans,
  },
}));

vi.mock('../../src/services/notificationService', () => ({
  notificationService: {
    getNotifications: vi.fn().mockResolvedValue({ notifications: [], unreadCount: 0 }),
    markNotificationRead: vi.fn().mockResolvedValue(undefined),
    markAllNotificationsRead: vi.fn().mockResolvedValue(undefined),
  },
}));

function buildOversizedWeaknessesBundle(): PlacementReadinessInputBundle {
  const w1 =
    'Missing quantified backend latency metrics, concurrency benchmarks, and error-budget SLA measurements on distributed projects';
  const w2 =
    'Limited evidence of container orchestration, CI/CD automated rollback pipelines, and production observability dashboards';
  const w3 = 'Add architectural trade-off explanations for caching and SQL indexing choices';

  return {
    resumes: [
      {
        analysisId: 'res_long_1',
        uid: SYNTHETIC_STUDENT_PROFILE.uid,
        fileName: 'student-resume.pdf',
        targetRole: 'Software Engineer',
        createdAt: Timestamp.fromMillis(1_750_000_000_000),
        results: {
          overallScore: 76,
          roleRelevanceScore: 78,
          resumeStructureScore: 74,
          projectExperienceScore: 75,
          technicalSkills: ['TypeScript', 'React', 'Node.js', 'SQL'],
          softSkills: ['Communication'],
          educationSummary: 'B.Tech CSE',
          projectExperience: ['Scalable Job Portal'],
          workExperience: ['Backend Intern'],
          matchingSkills: ['TypeScript', 'React'],
          missingSkills: ['Kubernetes', 'Redis'],
          strengths: ['Full stack projects'],
          weaknesses: [w1, w2, w3],
          recommendations: [
            { priority: 'High', title: 'Add benchmarks', detail: 'Include latency numbers.' },
          ],
          rubricNote: 'Advisory',
        },
      },
    ],
    skillGaps: [],
    roadmaps: [],
    roadmapProgressMap: {},
    assessmentSessions: [],
    assessmentReports: [],
    assessmentStudyPlans: [],
    mockInterviews: [],
    jobMatches: [],
    savedInternalJobs: [],
    savedExternalJobs: [],
    internalApplications: [],
    externalApplications: [],
    universalProfile: null,
    openCampusDrives: [],
  };
}

describe('CareerAssistantPage — Normalized Context, Retry Reuse, Message Status & Concurrency Guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    assistantMocks.loadAllCareerReadinessData.mockResolvedValue({
      bundle: buildOversizedWeaknessesBundle(),
    });
    assistantMocks.listCareerStudyPlans.mockResolvedValue([]);
    assistantMocks.updateThread.mockResolvedValue(undefined);
    assistantMocks.createThread.mockImplementation(async (uid, params) => ({
      threadId: 'thr_created_1',
      uid,
      title: params.title,
      category: params.category,
      language: params.language,
      targetRole: params.targetRole,
      messages: [],
      messageCount: 0,
      lastMessagePreview: '',
      createdAtMs: 1_750_000_000_000,
      updatedAtMs: 1_750_000_000_000,
      createdAt: Timestamp.now(),
    }));
  });

  it('reuses the failed user message ID on retry without creating duplicate messages, preserves prior history, and submits schema-valid context', async () => {
    const existingThread: CareerAssistantThreadRecord = {
      threadId: 'thr_existing_1',
      uid: SYNTHETIC_STUDENT_PROFILE.uid,
      title: 'Resume Coaching',
      category: 'Career guidance',
      language: 'English',
      targetRole: 'Software Engineer',
      messages: [
        {
          id: 'u_hist_1',
          role: 'user',
          content: 'What role fits my resume best?',
          category: 'Career guidance',
          language: 'English',
          createdAtMs: 1_750_000_000_000,
          modelName: '',
          contextSourcesUsed: ['Student Profile'],
          advisoryNotice: '',
          status: 'completed',
        },
        {
          id: 'a_hist_1',
          role: 'assistant',
          content: 'Full Stack or Backend roles match your TypeScript and SQL skills.',
          category: 'Career guidance',
          language: 'English',
          createdAtMs: 1_750_000_001_000,
          modelName: 'gemini-4-hydrogen',
          contextSourcesUsed: ['Student Profile'],
          advisoryNotice: 'Advisory guidance only.',
          status: 'completed',
        },
      ],
      messageCount: 2,
      lastMessagePreview: 'Full Stack or Backend roles...',
      createdAtMs: 1_750_000_000_000,
      updatedAtMs: 1_750_000_001_000,
      createdAt: Timestamp.now(),
    };

    assistantMocks.listThreads.mockResolvedValue([existingThread]);

    assistantMocks.sendChatMessage
      .mockRejectedValueOnce(new Error('Transient backend error (503).'))
      .mockResolvedValueOnce({
        reply: 'Prioritize adding p95 latency benchmarks and Docker CI evidence first.',
        category: 'Career guidance',
        language: 'English',
        contextSourcesUsed: ['Student Profile', 'Resume Analyzer'],
        advisoryNotice: 'Advisory guidance grounded in saved records.',
        modelName: 'gemini-4-hydrogen',
      });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <CareerAssistantPage />
      </MemoryRouter>,
    );

    const textarea = await screen.findByPlaceholderText(/Ask about career guidance/i);
    await user.type(textarea, 'Which resume weaknesses matter most?');
    await user.click(screen.getByRole('button', { name: /^Send$/i }));

    // First attempt fails: message must exist exactly once in failed state
    await waitFor(() => {
      expect(
        screen.getAllByText('Transient backend error (503).').length,
      ).toBeGreaterThanOrEqual(1);
    });

    const messageNodesAfterFail = screen
      .getAllByText('Which resume weaknesses matter most?')
      .filter((el) => Boolean(el.closest('[data-testid^="chat-message-"]')));
    expect(messageNodesAfterFail).toHaveLength(1);
    const failedWrapper = messageNodesAfterFail[0].closest('[data-message-status]');
    expect(failedWrapper).toHaveAttribute('data-message-status', 'failed');
    const originalMessageTestId = failedWrapper?.getAttribute('data-testid');
    expect(originalMessageTestId).toBeTruthy();

    // First request payload must already conform strictly to CareerAssistantChatRequestSchema
    const firstPayload = assistantMocks.sendChatMessage.mock.calls[0][0];
    expect(CareerAssistantChatRequestSchema.safeParse(firstPayload).success).toBe(true);
    expect(firstPayload.history).toEqual([
      { role: 'user', content: 'What role fits my resume best?' },
      {
        role: 'assistant',
        content: 'Full Stack or Backend roles match your TypeScript and SQL skills.',
      },
    ]);

    // Click Retry on the failed turn -> must reuse exact same user message ID, not append duplicate
    await user.click(screen.getByRole('button', { name: /^Retry$/i }));

    await waitFor(() => {
      expect(
        screen.getAllByText(
          'Prioritize adding p95 latency benchmarks and Docker CI evidence first.',
        ).length,
      ).toBeGreaterThanOrEqual(1);
    });

    const messageNodesAfterRetry = screen
      .getAllByText('Which resume weaknesses matter most?')
      .filter((el) => Boolean(el.closest('[data-testid^="chat-message-"]')));
    expect(messageNodesAfterRetry).toHaveLength(1);
    const completedWrapper =
      messageNodesAfterRetry[0].closest('[data-message-status]');
    expect(completedWrapper?.getAttribute('data-testid')).toBe(originalMessageTestId);
    expect(completedWrapper).toHaveAttribute('data-message-status', 'completed');

    // Second request must still preserve original valid history (without duplicating the retried prompt in history)
    expect(assistantMocks.sendChatMessage).toHaveBeenCalledTimes(2);
    const retryPayload = assistantMocks.sendChatMessage.mock.calls[1][0];
    expect(retryPayload.history).toHaveLength(2);
    expect(retryPayload.userMessage).toBe('Which resume weaknesses matter most?');
    expect(CareerAssistantChatRequestSchema.safeParse(retryPayload).success).toBe(true);
  });

  it('prevents concurrent duplicate submissions while a request is already in flight', async () => {
    assistantMocks.listThreads.mockResolvedValue([]);

    let resolveChat!: (val: unknown) => void;
    assistantMocks.sendChatMessage.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveChat = resolve;
        }),
    );

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <CareerAssistantPage />
      </MemoryRouter>,
    );

    const textarea = await screen.findByPlaceholderText(/Ask about career guidance/i);
    await user.type(textarea, 'Give me a focused placement checklist');
    // Rapid double-Enter inside textarea should only dispatch one request via inFlightTurnRef lock
    await user.keyboard('{Enter}{Enter}');

    await waitFor(() => {
      expect(assistantMocks.sendChatMessage).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText('Pending')).toBeInTheDocument();

    resolveChat({
      reply: 'Here is your 3-step placement checklist.',
      category: 'Career guidance',
      language: 'English',
      contextSourcesUsed: ['Student Profile'],
      advisoryNotice: 'Advisory guidance grounded in saved records.',
      modelName: 'gemini-4-hydrogen',
    });

    await waitFor(() => {
      expect(
        screen.getAllByText('Here is your 3-step placement checklist.').length,
      ).toBeGreaterThanOrEqual(1);
    });
    expect(assistantMocks.sendChatMessage).toHaveBeenCalledTimes(1);
  });
});
