import { MemoryRouter } from 'react-router-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Timestamp } from 'firebase/firestore';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StudentOverviewPage } from '../../src/pages/dashboard/StudentOverviewPage';
import { CareerAssistantPage } from '../../src/pages/student/CareerAssistantPage';
import { PlacementReadinessPage } from '../../src/pages/student/PlacementReadinessPage';
import { ReportsPage } from '../../src/pages/student/ReportsPage';
import { SYNTHETIC_STUDENT_PROFILE } from '../fixtures/syntheticAuthFixtures';

const uiMocks = vi.hoisted(() => ({
  loadAllCareerReadinessData: vi.fn(),
  listThreads: vi.fn(),
  createThread: vi.fn(),
  updateThread: vi.fn(),
  deleteThread: vi.fn(),
  listCareerStudyPlans: vi.fn(),
  sendChatMessage: vi.fn(),
  generateStudyPlan: vi.fn(),
  saveCareerStudyPlan: vi.fn(),
  updateCareerStudyPlanProgress: vi.fn(),
  deleteCareerStudyPlan: vi.fn(),
  getResumeAnalysisHistory: vi.fn(),
  getSkillGapHistory: vi.fn(),
  getSavedRoadmaps: vi.fn(),
  getAllRoadmapProgress: vi.fn(),
  getAssessmentReports: vi.fn(),
  getAssessmentStudyPlans: vi.fn(),
  getInterviewHistory: vi.fn(),
  downloadInterviewReadinessPdf: vi.fn(),
  downloadCareerStudyPlanPdf: vi.fn(),
  downloadCombinedStudentPerformancePdf: vi.fn(),
  downloadPlacementReadinessPdf: vi.fn(),
}));

vi.mock('../../src/hooks/useAuth', () => ({
  useAuth: () => ({
    firebaseUser: {
      uid: SYNTHETIC_STUDENT_PROFILE.uid,
      email: SYNTHETIC_STUDENT_PROFILE.email,
      displayName: SYNTHETIC_STUDENT_PROFILE.fullName,
      emailVerified: true,
    },
    userProfile: SYNTHETIC_STUDENT_PROFILE,
    emailVerified: true,
    authLoading: false,
    logout: vi.fn(),
  }),
}));

vi.mock('../../src/services/notificationService', () => ({
  notificationService: {
    getNotifications: vi.fn().mockResolvedValue({ notifications: [], unreadCount: 0 }),
    markAsRead: vi.fn().mockResolvedValue(undefined),
    markAllAsRead: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('../../src/services/placementReadinessService', () => ({
  placementReadinessService: {
    loadAllCareerReadinessData: uiMocks.loadAllCareerReadinessData,
    generateAiInsights: vi.fn(),
    saveReadinessSnapshot: vi.fn(),
    deleteReadinessSnapshot: vi.fn(),
  },
}));

vi.mock('../../src/services/careerAssistantService', () => ({
  careerAssistantService: {
    listThreads: uiMocks.listThreads,
    createThread: uiMocks.createThread,
    updateThread: uiMocks.updateThread,
    deleteThread: uiMocks.deleteThread,
    listCareerStudyPlans: uiMocks.listCareerStudyPlans,
    sendChatMessage: uiMocks.sendChatMessage,
    generateStudyPlan: uiMocks.generateStudyPlan,
    saveCareerStudyPlan: uiMocks.saveCareerStudyPlan,
    updateCareerStudyPlanProgress: uiMocks.updateCareerStudyPlanProgress,
    deleteCareerStudyPlan: uiMocks.deleteCareerStudyPlan,
  },
}));

vi.mock('../../src/services/resumeService', () => ({
  resumeService: { getResumeAnalysisHistory: uiMocks.getResumeAnalysisHistory },
}));
vi.mock('../../src/services/skillGapService', () => ({
  skillGapService: { getSkillGapHistory: uiMocks.getSkillGapHistory },
}));
vi.mock('../../src/services/learningRoadmapService', () => ({
  learningRoadmapService: {
    getSavedRoadmaps: uiMocks.getSavedRoadmaps,
    getAllRoadmapProgress: uiMocks.getAllRoadmapProgress,
    getRoadmapProgress: vi.fn().mockResolvedValue(null),
  },
}));
vi.mock('../../src/services/assessmentService', () => ({
  assessmentService: {
    getAssessmentReports: uiMocks.getAssessmentReports,
    getAssessmentStudyPlans: uiMocks.getAssessmentStudyPlans,
  },
}));
vi.mock('../../src/services/mockInterviewService', () => ({
  mockInterviewService: { getInterviewHistory: uiMocks.getInterviewHistory },
}));
vi.mock('../../src/services/pdfReportService', () => ({
  downloadAssessmentReportPdf: vi.fn().mockReturnValue('asmt.pdf'),
  downloadCareerStudyPlanPdf: uiMocks.downloadCareerStudyPlanPdf,
  downloadCodingPerformancePdf: vi.fn().mockReturnValue('coding.pdf'),
  downloadCombinedCareerReportPdf: vi.fn().mockReturnValue('combined.pdf'),
  downloadCombinedStudentPerformancePdf: uiMocks.downloadCombinedStudentPerformancePdf,
  downloadInterviewReadinessPdf: uiMocks.downloadInterviewReadinessPdf,
  downloadLearningProgressPdf: vi.fn().mockReturnValue('progress.pdf'),
  downloadLearningRoadmapPdf: vi.fn().mockReturnValue('roadmap.pdf'),
  downloadPlacementReadinessPdf: uiMocks.downloadPlacementReadinessPdf,
  downloadResumeAnalysisPdf: vi.fn().mockReturnValue('resume.pdf'),
  downloadSkillGapPdf: vi.fn().mockReturnValue('gap.pdf'),
}));

function buildReadinessPayload() {
  return {
    bundle: {
      resumes: [
        {
          analysisId: 'res_1',
          uid: SYNTHETIC_STUDENT_PROFILE.uid,
          fileName: 'jordan-resume.pdf',
          fileSizeBytes: 12000,
          pageCount: 1,
          targetRole: 'Software Engineer',
          targetRoleKey: 'software engineer',
          createdAt: Timestamp.now(),
          results: {
            overallScore: 80,
            roleRelevanceScore: 82,
            resumeStructureScore: 79,
            projectExperienceScore: 78,
            skillsPresentationScore: 81,
            scoreSummary: 'Solid resume',
            technicalSkills: ['React', 'TypeScript', 'SQL'],
            softSkills: ['Teamwork'],
            matchingSkills: ['React', 'TypeScript'],
            missingSkills: ['Docker'],
            strengths: ['Full-stack depth'],
            weaknesses: ['Quantified benchmarks'],
            recommendations: ['Add latency metrics'],
            sectionFeedback: {
              summary: 'Good',
              skills: 'Strong',
              projects: 'Good',
              experience: 'Good',
              education: 'Complete',
            },
            notice: 'Advisory',
          },
        },
      ],
      skillGaps: [],
      roadmaps: [],
      roadmapProgressMap: {},
      assessmentSessions: [],
      assessmentReports: [],
      assessmentStudyPlans: [],
      mockInterviews: [
        {
          sessionId: 'mi_1',
          uid: SYNTHETIC_STUDENT_PROFILE.uid,
          category: 'Technical Interview',
          effectiveRole: 'Software Engineer',
          difficulty: 'Intermediate',
          overallScore: 74,
          readinessAssessment: 'Developing Confidence',
          overallSummary: 'Clear communication, refine system design.',
          competencyScores: [{ competency: 'Communication', score: 78, feedback: 'Clear' }],
          questions: [],
          createdAtMs: Date.now(),
        },
      ],
      jobMatches: [],
      savedInternalJobs: [],
      savedExternalJobs: [],
      internalApplications: [],
      externalApplications: [],
      universalProfile: null,
      openCampusDrives: [
        {
          driveId: 'drv_1',
          companyName: 'CloudScale Corp',
          title: 'Associate Engineer',
          registrationDeadlineMs: Date.now() + 86_400_000,
        },
      ],
    },
    snapshots: [],
    partialWarnings: [],
  };
}

describe('Module 04 Stage 4.5 — Career Assistant, Overview, Analytics & Reports UI Flows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    uiMocks.loadAllCareerReadinessData.mockResolvedValue(buildReadinessPayload());
    uiMocks.listThreads.mockResolvedValue([]);
    uiMocks.createThread.mockImplementation(async (_uid: string, input: { title: string; category: string; language: string; targetRole: string }) => ({
      threadId: 'thr_created_1',
      uid: SYNTHETIC_STUDENT_PROFILE.uid,
      title: input.title,
      category: input.category,
      language: input.language,
      targetRole: input.targetRole,
      messages: [],
      messageCount: 0,
      lastMessagePreview: '',
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    }));
    uiMocks.updateThread.mockResolvedValue(undefined);
    uiMocks.listCareerStudyPlans.mockResolvedValue([]);
    uiMocks.getResumeAnalysisHistory.mockResolvedValue(buildReadinessPayload().bundle.resumes);
    uiMocks.getSkillGapHistory.mockResolvedValue([]);
    uiMocks.getSavedRoadmaps.mockResolvedValue([]);
    uiMocks.getAllRoadmapProgress.mockResolvedValue({});
    uiMocks.getAssessmentReports.mockResolvedValue([]);
    uiMocks.getAssessmentStudyPlans.mockResolvedValue([]);
    uiMocks.getInterviewHistory.mockResolvedValue(buildReadinessPayload().bundle.mockInterviews);
    uiMocks.downloadInterviewReadinessPdf.mockReturnValue('interview-readiness.pdf');
    uiMocks.downloadCareerStudyPlanPdf.mockReturnValue('study-plan.pdf');
    uiMocks.downloadCombinedStudentPerformancePdf.mockReturnValue('combined-performance.pdf');
  });

  it('renders StudentOverviewPage with live telemetry, recommendations, deadlines, and zero Coming Soon placeholders', async () => {
    render(
      <MemoryRouter>
        <StudentOverviewPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Welcome back, Jordan/i)).toBeInTheDocument();
    });

    expect(screen.getByText('80/100')).toBeInTheDocument();
    expect(screen.getByText('74/100')).toBeInTheDocument();
    expect(screen.getByText('Associate Engineer')).toBeInTheDocument();
    expect(screen.queryByText(/Coming Soon/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/View Placeholder/i)).not.toBeInTheDocument();
  });

  it('renders CareerAssistantPage chat + context transparency + multilingual switching + study planner', async () => {
    const user = userEvent.setup();
    uiMocks.sendChatMessage.mockImplementation(
      async (_req: unknown, callbacks?: { onDelta?: (t: string) => void }) => {
        callbacks?.onDelta?.('Grounded advice for Software Engineer.');
        return {
          reply: 'Grounded advice for Software Engineer.',
          category: 'Career guidance',
          language: 'Telugu',
          modelName: 'gemini-4-hydrogen',
          contextSourcesUsed: ['Student Profile', 'Resume Analyzer'],
          advisoryNotice: 'Advisory guidance',
        };
      },
    );

    const generatedPlan = {
      summary: 'Focused 7-day sprint.',
      dailyScheduleNote: '2 hours daily',
      advisoryNote: 'Advisory',
      weeklyMilestones: [
        {
          milestoneId: 'wk_1',
          weekNumber: 1,
          title: 'Day 1 SQL Practice',
          successCriteria: 'Finish 5 exercises',
          recommendedAssessmentAction: 'Take DBMS test',
        },
      ],
      days: [
        {
          dayNumber: 1,
          focusTitle: 'Docker & SQL',
          estimatedHours: 2,
          learningTasks: [{ taskId: 'd1_t1', kind: 'learning' as const, title: 'Review Dockerfile basics', estimatedMinutes: 40, targetModulePath: '/student/learning-roadmap' }],
          practicalExercises: [{ taskId: 'd1_p1', kind: 'practical_exercise' as const, title: 'Containerize API app', estimatedMinutes: 50, targetModulePath: '/student/skill-gap' }],
          revisionSessions: [{ taskId: 'd1_r1', kind: 'revision' as const, title: 'SQL joins review', estimatedMinutes: 30, targetModulePath: '/student/assessments' }],
          assessmentPractice: 'DBMS drill',
          mockInterviewPrep: 'Describe caching trade-offs',
          milestoneCheck: 'Pass Day 1 review',
        },
      ],
    };

    uiMocks.generateStudyPlan.mockResolvedValue({
      plan: generatedPlan,
      modelName: 'gemini-4-hydrogen',
    });

    uiMocks.saveCareerStudyPlan.mockResolvedValue({
      planId: 'pln_ui_1',
      uid: SYNTHETIC_STUDENT_PROFILE.uid,
      title: '7-Day Software Engineer Prep Plan',
      preset: '7_days',
      durationDays: 7,
      dailyAvailableHours: 2,
      targetRole: 'Software Engineer',
      language: 'English',
      linkedRoadmapId: null,
      linkedRoadmapTitle: null,
      completedTaskIds: [],
      completedMilestoneIds: [],
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
      plan: generatedPlan,
    });

    render(
      <MemoryRouter>
        <CareerAssistantPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Personalized Career Guidance/i)).toBeInTheDocument();
    });

    // Switch language & toggle Context Transparency panel
    await user.selectOptions(screen.getByLabelText('Language'), 'Telugu');
    await user.click(screen.getByRole('button', { name: /Inspect Grounded Context/i }));
    expect(screen.getByText(/Selective Career Intelligence Context/i)).toBeInTheDocument();

    // Send prompt
    const input = screen.getByPlaceholderText(/Ask about/i);
    await user.type(input, 'How can I prepare for Docker interviews?');
    await user.click(screen.getByRole('button', { name: /^Send$/i }));

    await waitFor(() => {
      expect(
        screen.getAllByText('Grounded advice for Software Engineer.').length,
      ).toBeGreaterThanOrEqual(1);
    });

    // Switch to Study Planner & generate a 7-day plan
    await user.click(screen.getByRole('button', { name: /Personalized Study Planner/i }));
    await user.click(screen.getByRole('button', { name: /Generate 7-Day Plan/i }));

    await waitFor(() => {
      expect(
        screen.getAllByText('7-Day Software Engineer Prep Plan').length,
      ).toBeGreaterThanOrEqual(1);
    });
    expect(screen.getByText(/Review Dockerfile basics/i)).toBeInTheDocument();
  });

  it('renders 8 analytics charts and Provisional Readiness indicator on PlacementReadinessPage', async () => {
    render(
      <MemoryRouter>
        <PlacementReadinessPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Career Performance Analytics')).toBeInTheDocument();
    });

    expect(
      screen.getByText(/Provisional Readiness Score — Partial Signal Coverage/i),
    ).toBeInTheDocument();
    expect(screen.getByText('1. Skill Competency Radar')).toBeInTheDocument();
    expect(screen.getByText('8. Placement Readiness History')).toBeInTheDocument();
  });

  it('renders Interview Readiness PDF, Study Plan PDF, and Combined Student Performance PDF in ReportsPage', async () => {
    const user = userEvent.setup();
    uiMocks.listCareerStudyPlans.mockResolvedValue([
      {
        planId: 'pln_rep_1',
        uid: SYNTHETIC_STUDENT_PROFILE.uid,
        title: '30-Day Placement Plan',
        preset: '30_days',
        durationDays: 30,
        dailyAvailableHours: 2,
        targetRole: 'Software Engineer',
        language: 'English',
        linkedRoadmapId: null,
        linkedRoadmapTitle: null,
        completedTaskIds: ['t1'],
        completedMilestoneIds: [],
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
        plan: {
          summary: 'Summary',
          dailyScheduleNote: '2h',
          advisoryNote: 'Advisory',
          weeklyMilestones: [],
          days: [],
        },
      },
    ]);

    render(
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/08\. Interview Readiness Report PDF/i)).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole('button', { name: /Download Interview Readiness PDF/i }),
    );
    expect(uiMocks.downloadInterviewReadinessPdf).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /Download Study Plan PDF/i }));
    expect(uiMocks.downloadCareerStudyPlanPdf).toHaveBeenCalledTimes(1);

    await user.click(
      screen.getByRole('button', { name: /Download Combined Student Performance PDF/i }),
    );
    await waitFor(() => {
      expect(uiMocks.downloadCombinedStudentPerformancePdf).toHaveBeenCalledTimes(1);
    });
  });
});
