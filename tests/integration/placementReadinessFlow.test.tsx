import { MemoryRouter } from 'react-router-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Timestamp } from 'firebase/firestore';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlacementReadinessPage } from '../../src/pages/student/PlacementReadinessPage';
import { SYNTHETIC_STUDENT_PROFILE } from '../fixtures/syntheticAuthFixtures';

const readinessMocks = vi.hoisted(() => ({
  loadAllCareerReadinessData: vi.fn(),
  generateAiInsights: vi.fn(),
  saveReadinessSnapshot: vi.fn(),
  deleteReadinessSnapshot: vi.fn(),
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

vi.mock('../../src/services/placementReadinessService', () => ({
  placementReadinessService: {
    loadAllCareerReadinessData: readinessMocks.loadAllCareerReadinessData,
    generateAiInsights: readinessMocks.generateAiInsights,
    saveReadinessSnapshot: readinessMocks.saveReadinessSnapshot,
    deleteReadinessSnapshot: readinessMocks.deleteReadinessSnapshot,
  },
}));

vi.mock('../../src/services/notificationService', () => ({
  notificationService: {
    getNotifications: vi.fn().mockResolvedValue({ notifications: [], unreadCount: 0 }),
    markAsRead: vi.fn().mockResolvedValue(undefined),
    markAllAsRead: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('../../src/services/pdfReportService', () => ({
  downloadPlacementReadinessPdf: readinessMocks.downloadPlacementReadinessPdf,
}));

describe('Module 04 Stage 4.5 — PlacementReadinessPage UI Flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    readinessMocks.loadAllCareerReadinessData.mockResolvedValue({
      bundle: {
        resumes: [
          {
            analysisId: 'res_ui_1',
            uid: SYNTHETIC_STUDENT_PROFILE.uid,
            fileName: 'alice-resume.pdf',
            fileSizeBytes: 2048,
            pageCount: 1,
            targetRole: 'Software Engineer',
            targetRoleKey: 'software engineer',
            createdAt: Timestamp.now(),
            results: {
              overallScore: 78,
              roleRelevanceScore: 80,
              resumeStructureScore: 76,
              projectExperienceScore: 78,
              skillsPresentationScore: 78,
              scoreSummary: 'Solid resume structure.',
              technicalSkills: ['React', 'TypeScript', 'SQL'],
              softSkills: ['Teamwork'],
              matchingSkills: ['React'],
              missingSkills: ['Docker'],
              strengths: ['Projects'],
              weaknesses: ['Metrics'],
              recommendations: ['Quantify outcomes'],
              sectionFeedback: {
                summary: 'Good',
                skills: 'Good',
                projects: 'Good',
                experience: 'Good',
                education: 'Good',
              },
              notice: 'Advisory',
            },
          },
        ],
        skillGaps: [],
        roadmaps: [],
        roadmapProgressMap: {},
        assessmentSessions: [],
        assessmentReports: [
          {
            reportId: 'rep_ui_1',
            sessionId: 'sess_ui_1',
            uid: SYNTHETIC_STUDENT_PROFILE.uid,
            title: 'Technical MCQs',
            config: {
              category: 'Technical MCQs',
              selectedTopics: ['DBMS & SQL'],
              targetRole: 'Software Engineer',
              difficulty: 'Intermediate',
              language: 'English',
              questionCount: 10,
              durationMinutes: 15,
              negativeMarkingEnabled: false,
              negativeMarkRatio: 0.25,
              mode: 'Practice',
              companyPreset: 'None',
              customCompanyName: '',
              employerPatternOrJd: '',
            },
            effectiveCompanyLabel: '',
            startedAtMs: 1_700_000_000_000,
            submittedAtMs: 1_700_000_300_000,
            timedOut: false,
            metrics: {
              totalQuestions: 10,
              attemptedCount: 10,
              correctCount: 5,
              incorrectCount: 5,
              unansweredCount: 0,
              completionPercentage: 100,
              totalMarks: 10,
              marksObtained: 5,
              negativeMarksDeducted: 0,
              scorePercentage: 50,
              accuracyPercentage: 50,
              totalTimeSpentSec: 300,
              averageResponseTimeSec: 30,
              topicBreakdown: [
                {
                  topic: 'DBMS & SQL',
                  category: 'Technical MCQs',
                  total: 10,
                  attempted: 10,
                  correct: 5,
                  incorrect: 5,
                  accuracyPct: 50,
                  avgTimeSec: 30,
                },
              ],
              difficultyBreakdown: [],
              strongestTopics: [],
              weakestTopics: ['DBMS & SQL'],
              timeManagementAnalysis: {
                averageActualTimeSec: 30,
                averageEstimatedTimeSec: 60,
                pacingRatio: 0.5,
                rushedIncorrectCount: 2,
                slowTopicNames: [],
                pacingSummary: 'Fast pacing.',
              },
              recommendedPracticeTopics: ['DBMS & SQL'],
              recommendedImprovementPlan: ['Drill SQL joins.'],
            },
          },
        ],
        assessmentStudyPlans: [],
        mockInterviews: [],
        jobMatches: [],
        savedInternalJobs: [],
        savedExternalJobs: [],
        internalApplications: [],
        externalApplications: [],
        universalProfile: null,
        openCampusDrives: [],
      },
      snapshots: [],
      partialWarnings: [],
    });

    readinessMocks.generateAiInsights.mockResolvedValue({
      executiveBrief: 'Verified signals span Resume Quality and Technical Assessments.',
      recruiterPerspective: 'Strong resume foundation; deepen SQL & system execution.',
      crossModuleCorrelations: [
        {
          title: 'Resume vs Technical Score Spread',
          signalPair: 'Resume Quality vs Technical Assessments',
          observation: 'Resume is at 78/100 while DBMS & SQL timed practice averaged 50%.',
          priority: 'High',
        },
      ],
      fourteenDaySprint: [
        {
          phaseLabel: 'Days 1-5',
          focusArea: 'DBMS & SQL Revision',
          concreteAction: 'Practice 20 SQL query questions in Placement Assessments.',
          targetModulePath: '/student/assessments',
          expectedImpact: 'Raise technical score toward 75%.',
        },
        {
          phaseLabel: 'Days 6-14',
          focusArea: 'Establish Mock Interviews',
          concreteAction: 'Complete your first Technical mock interview session.',
          targetModulePath: '/student/mock-interview',
          expectedImpact: 'Unlock live communication signal coverage.',
        },
      ],
      honestyDisclaimer: 'Advisory guidance grounded strictly in saved workspace records.',
    });

    readinessMocks.saveReadinessSnapshot.mockResolvedValue({
      snapshotId: 'snap_new_1',
      uid: SYNTHETIC_STUDENT_PROFILE.uid,
      primaryTargetRole: 'Software Engineer',
      overallReadinessScore: 66,
      signalCoveragePct: 35,
      readinessTier: 'Developing',
      startedDimensionsCount: 2,
      dimensionScores: [],
      aiInsights: null,
      createdAtMs: Date.now(),
    });

    readinessMocks.downloadPlacementReadinessPdf.mockReturnValue(
      'talentiq-placement-readiness-software-engineer.pdf',
    );
  });

  it('renders 7-dimension readiness metrics, filters unstarted modules, generates AI brief, saves snapshot, and exports PDF', async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <PlacementReadinessPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Placement Readiness Command Center')).toBeInTheDocument();
    });

    // Composite score: (78*20 + 50*15) / 35 = (1560 + 750) / 35 = 66
    expect(screen.getByText('66/100')).toBeInTheDocument();
    expect(screen.getByText('35%')).toBeInTheDocument();
    expect(screen.getByText('2 of 7 modules with live data')).toBeInTheDocument();

    // Filter to Not Started modules
    await user.click(screen.getByRole('tab', { name: /Not Started/i }));
    expect(
      screen.getByRole('heading', { name: 'Aptitude Assessments' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Resume Quality' }),
    ).not.toBeInTheDocument();

    // Trigger AI Career Brief generation
    await user.click(screen.getByRole('button', { name: /Generate AI Career Brief/i }));
    await waitFor(() => {
      expect(screen.getByText('Resume vs Technical Score Spread')).toBeInTheDocument();
    });

    // Save Snapshot
    await user.click(screen.getByRole('button', { name: /Save Snapshot/i }));
    await waitFor(() => {
      expect(readinessMocks.saveReadinessSnapshot).toHaveBeenCalledTimes(1);
    });

    // Export Readiness PDF
    await user.click(screen.getByRole('button', { name: /Export Readiness PDF/i }));
    expect(readinessMocks.downloadPlacementReadinessPdf).toHaveBeenCalledTimes(1);
  });
});
