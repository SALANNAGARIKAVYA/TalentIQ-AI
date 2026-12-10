import { MemoryRouter } from 'react-router-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Timestamp } from 'firebase/firestore';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AssessmentsPage } from '../../src/pages/student/AssessmentsPage';
import {
  AssessmentReportRecord,
  AssessmentSessionRecord,
  AssessmentStudyPlanRecord,
  BookmarkedQuestionRecord,
} from '../../src/types';
import { SYNTHETIC_STUDENT_PROFILE } from '../fixtures/syntheticAuthFixtures';

const uiMocks = vi.hoisted(() => ({
  getAssessmentSessions: vi.fn(),
  getAssessmentReports: vi.fn(),
  getBookmarkedQuestions: vi.fn(),
  getAssessmentStudyPlans: vi.fn(),
  getSessionResponses: vi.fn(),
  generateAssessment: vi.fn(),
  createAssessmentSession: vi.fn(),
  saveQuestionResponse: vi.fn(),
  syncSessionCursor: vi.fn(),
  verifyPracticeAnswer: vi.fn(),
  submitAndFinalizeAssessment: vi.fn(),
  bookmarkQuestion: vi.fn(),
  removeBookmark: vi.fn(),
  updateBookmarkNote: vi.fn(),
  generateStudyPlan: vi.fn(),
  saveAssessmentStudyPlan: vi.fn(),
  updateStudyPlanCompletedDays: vi.fn(),
  deleteStudyPlan: vi.fn(),
  deleteAssessmentSessionAndReport: vi.fn(),
  getResumeAnalysisHistory: vi.fn(),
  getSkillGapHistory: vi.fn(),
  downloadAssessmentReportPdf: vi.fn(),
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
    authLoading: false,
    signOut: vi.fn(),
  }),
}));

vi.mock('../../src/services/assessmentService', () => ({
  assessmentService: {
    getAssessmentSessions: uiMocks.getAssessmentSessions,
    getAssessmentReports: uiMocks.getAssessmentReports,
    getBookmarkedQuestions: uiMocks.getBookmarkedQuestions,
    getAssessmentStudyPlans: uiMocks.getAssessmentStudyPlans,
    getSessionResponses: uiMocks.getSessionResponses,
    generateAssessment: uiMocks.generateAssessment,
    createAssessmentSession: uiMocks.createAssessmentSession,
    saveQuestionResponse: uiMocks.saveQuestionResponse,
    syncSessionCursor: uiMocks.syncSessionCursor,
    verifyPracticeAnswer: uiMocks.verifyPracticeAnswer,
    submitAndFinalizeAssessment: uiMocks.submitAndFinalizeAssessment,
    bookmarkQuestion: uiMocks.bookmarkQuestion,
    removeBookmark: uiMocks.removeBookmark,
    updateBookmarkNote: uiMocks.updateBookmarkNote,
    generateStudyPlan: uiMocks.generateStudyPlan,
    saveAssessmentStudyPlan: uiMocks.saveAssessmentStudyPlan,
    updateStudyPlanCompletedDays: uiMocks.updateStudyPlanCompletedDays,
    deleteStudyPlan: uiMocks.deleteStudyPlan,
    deleteAssessmentSessionAndReport: uiMocks.deleteAssessmentSessionAndReport,
  },
}));

vi.mock('../../src/services/resumeService', () => ({
  resumeService: {
    getResumeAnalysisHistory: uiMocks.getResumeAnalysisHistory,
  },
}));

vi.mock('../../src/services/skillGapService', () => ({
  skillGapService: {
    getSkillGapHistory: uiMocks.getSkillGapHistory,
  },
}));

vi.mock('../../src/services/pdfReportService', () => ({
  downloadAssessmentReportPdf: uiMocks.downloadAssessmentReportPdf,
}));

function buildSampleSession(): AssessmentSessionRecord {
  const now = Date.now();
  return {
    sessionId: 'asess_ui_1',
    uid: SYNTHETIC_STUDENT_PROFILE.uid,
    title: 'Quantitative Aptitude (Intermediate)',
    config: {
      category: 'Quantitative Aptitude',
      selectedTopics: ['Percentages', 'Time and Work'],
      targetRole: 'Software Engineer / Developer',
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
    status: 'in_progress',
    startedAtMs: now,
    deadlineAtMs: now + 15 * 60 * 1000,
    submittedAtMs: null,
    updatedAtMs: now,
    elapsedSeconds: 0,
    currentQuestionIndex: 0,
    questions: [
      {
        questionId: 'q_ui_1',
        order: 1,
        category: 'Quantitative Aptitude',
        topic: 'Percentages',
        difficulty: 'Intermediate',
        subType: 'calculation',
        passageText: '',
        codeSnippet: '',
        visualData: null,
        questionText: 'If 25% of a number is 40, what is the number?',
        options: [
          { id: 'A', text: '120' },
          { id: 'B', text: '160' },
          { id: 'C', text: '180' },
          { id: 'D', text: '200' },
        ],
        hint: 'Multiply 40 by 4.',
        marks: 1,
        estimatedTimeSec: 60,
      },
      {
        questionId: 'q_ui_2',
        order: 2,
        category: 'Quantitative Aptitude',
        topic: 'Time and Work',
        difficulty: 'Intermediate',
        subType: 'calculation',
        passageText: '',
        codeSnippet: '',
        visualData: null,
        questionText: 'A completes a job in 10 days. How much work is done per day?',
        options: [
          { id: 'A', text: '10%' },
          { id: 'B', text: '20%' },
          { id: 'C', text: '25%' },
          { id: 'D', text: '5%' },
        ],
        hint: 'Daily rate = 1 / total days.',
        marks: 1,
        estimatedTimeSec: 60,
      },
    ],
    sealedAnswerKey: 'v1.mock.tag.cipher',
    timedOut: false,
    reportId: null,
    createdAt: Timestamp.now(),
  };
}

function buildSubmittedReport(): AssessmentReportRecord {
  const session = buildSampleSession();
  return {
    reportId: session.sessionId,
    sessionId: session.sessionId,
    uid: session.uid,
    title: session.title,
    config: session.config,
    effectiveCompanyLabel: '',
    status: 'submitted',
    timedOut: false,
    startedAtMs: session.startedAtMs,
    submittedAtMs: session.startedAtMs + 60_000,
    createdAt: Timestamp.now(),
    metrics: {
      totalQuestions: 2,
      attemptedCount: 2,
      correctCount: 1,
      incorrectCount: 1,
      unansweredCount: 0,
      totalMarks: 2,
      grossMarksObtained: 1,
      negativeMarksDeducted: 0,
      marksObtained: 1,
      scorePercentage: 50,
      accuracyPercentage: 50,
      completionPercentage: 100,
      totalTimeSpentSec: 60,
      averageResponseTimeSec: 30,
      strongestTopics: ['Percentages'],
      weakestTopics: ['Time and Work'],
      topicBreakdown: [
        {
          topic: 'Percentages',
          category: 'Quantitative Aptitude',
          total: 1,
          attempted: 1,
          correct: 1,
          incorrect: 0,
          unanswered: 0,
          accuracyPct: 100,
          avgTimeSec: 25,
        },
        {
          topic: 'Time and Work',
          category: 'Quantitative Aptitude',
          total: 1,
          attempted: 1,
          correct: 0,
          incorrect: 1,
          unanswered: 0,
          accuracyPct: 0,
          avgTimeSec: 35,
        },
      ],
      difficultyBreakdown: [
        {
          difficulty: 'Intermediate',
          total: 2,
          attempted: 2,
          correct: 1,
          incorrect: 1,
          unanswered: 0,
          accuracyPct: 50,
        },
      ],
      timeManagementAnalysis: {
        pacingSummary: 'Good pacing.',
        averageEstimatedTimeSec: 60,
        averageActualTimeSec: 30,
        rushedIncorrectCount: 0,
        slowQuestionIds: [],
      },
      recommendedImprovementPlan: ['Review Time and Work fundamentals.'],
    },
    questionReviews: [
      {
        ...session.questions[0],
        selectedOptionId: 'B',
        correctOptionId: 'B',
        isAttempted: true,
        isCorrect: true,
        markedForReview: false,
        timeSpentSec: 25,
        marksAwarded: 1,
        detailedSolution: '40 * 4 = 160.',
        formula: 'Whole = Part * (100 / 25)',
        explanation: '25% is 1/4, so 40 * 4 = 160.',
        localizedExplanation: '',
        alternativeMethod: '',
      },
      {
        ...session.questions[1],
        selectedOptionId: 'B',
        correctOptionId: 'A',
        isAttempted: true,
        isCorrect: false,
        markedForReview: false,
        timeSpentSec: 35,
        marksAwarded: 0,
        detailedSolution: '1/10 = 10% per day.',
        formula: 'Rate = 1 / Time',
        explanation: 'Completing in 10 days equals 10% work daily.',
        localizedExplanation: '',
        alternativeMethod: '',
      },
    ],
  };
}

describe('Module 04 Stage 4.4 — AssessmentsPage End-to-End UI Flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    uiMocks.getAssessmentSessions.mockResolvedValue([]);
    uiMocks.getAssessmentReports.mockResolvedValue([]);
    uiMocks.getBookmarkedQuestions.mockResolvedValue([] as BookmarkedQuestionRecord[]);
    uiMocks.getAssessmentStudyPlans.mockResolvedValue([] as AssessmentStudyPlanRecord[]);
    uiMocks.getSessionResponses.mockResolvedValue({});
    uiMocks.saveQuestionResponse.mockResolvedValue(undefined);
    uiMocks.syncSessionCursor.mockResolvedValue(undefined);
    uiMocks.getResumeAnalysisHistory.mockResolvedValue([]);
    uiMocks.getSkillGapHistory.mockResolvedValue([]);
    uiMocks.downloadAssessmentReportPdf.mockReturnValue('talentiq-assessment.pdf');
  });

  it('completes full Practice flow: Dashboard -> Configure -> Answer & Verify -> Submit -> Results -> Solution Review & Bookmark', async () => {
    const user = userEvent.setup();
    const session = buildSampleSession();
    const report = buildSubmittedReport();

    uiMocks.generateAssessment.mockResolvedValue({
      sessionId: session.sessionId,
      startedAtMs: session.startedAtMs,
      deadlineAtMs: session.deadlineAtMs,
      effectiveCompanyLabel: '',
      companyDisclaimer: '',
      questions: session.questions,
      sealedAnswerKey: session.sealedAnswerKey,
    });
    uiMocks.createAssessmentSession.mockResolvedValue(session);
    uiMocks.verifyPracticeAnswer.mockResolvedValue({
      questionId: 'q_ui_1',
      action: 'check',
      hint: session.questions[0].hint,
      isCorrect: true,
      correctOptionId: 'B',
      detailedSolution: '40 * 4 = 160.',
      formula: 'Whole = Part * 4',
      explanation: 'Correct!',
      localizedExplanation: '',
      alternativeMethod: '',
    });
    uiMocks.submitAndFinalizeAssessment.mockResolvedValue({
      submitResult: {
        sessionId: session.sessionId,
        status: 'submitted',
        submittedAtMs: report.submittedAtMs,
        timedOut: false,
        metrics: report.metrics,
        questionReviews: report.questionReviews,
      },
      report,
    });
    uiMocks.bookmarkQuestion.mockResolvedValue({
      bookmarkId: `${report.reportId}__q_ui_2`,
      questionId: 'q_ui_2',
      uid: session.uid,
      sourceReportId: report.reportId,
      assessmentTitle: report.title,
      category: 'Quantitative Aptitude',
      topic: 'Time and Work',
      difficulty: 'Intermediate',
      questionText: session.questions[1].questionText,
      passageText: '',
      codeSnippet: '',
      options: session.questions[1].options,
      correctOptionId: 'A',
      detailedSolution: '1/10 = 10% per day.',
      formula: 'Rate = 1 / Time',
      explanation: '10% per day.',
      localizedExplanation: '',
      alternativeMethod: '',
      userNote: '',
      bookmarkedAtMs: Date.now(),
      createdAt: Timestamp.now(),
    });

    render(
      <MemoryRouter>
        <AssessmentsPage />
      </MemoryRouter>,
    );

    // 1. Empty Dashboard loads
    expect(
      await screen.findByText(/Aptitude & Placement Assessment Dashboard/i),
    ).toBeInTheDocument();

    // 2. Navigate to configuration form
    await user.click(
      screen.getByRole('button', { name: /Start New Assessment/i }),
    );
    expect(
      await screen.findByText(/Configure Placement Assessment/i),
    ).toBeInTheDocument();

    // 3. Submit config to generate questions & start runner
    await user.click(
      screen.getByRole('button', { name: /Start Practice Assessment/i }),
    );

    expect(
      await screen.findByText(/If 25% of a number is 40, what is the number\?/i),
    ).toBeInTheDocument();

    // 4. Select Option B and verify in Practice Mode
    await user.click(screen.getByRole('button', { name: /160/i }));
    await user.click(
      screen.getByRole('button', { name: /Check Answer & Solution/i }),
    );
    expect(await screen.findByText(/Option B is right/i)).toBeInTheDocument();

    // 5. Submit assessment via modal
    await user.click(screen.getByRole('button', { name: /Submit Assessment/i }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Confirm & Submit/i }));

    // 6. Results view shows score & PDF button works
    expect(await screen.findByText(/1 correct of 2 attempted/i)).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: /Download PDF Report/i }),
    );
    expect(uiMocks.downloadAssessmentReportPdf).toHaveBeenCalledTimes(1);

    // 7. Navigate to Solution Review and bookmark incorrect question
    await user.click(
      screen.getByRole('button', { name: /Detailed Solution Review/i }),
    );
    expect(
      await screen.findByText(/Step-by-Step Explanations/i),
    ).toBeInTheDocument();

    const bookmarkButtons = screen.getAllByRole('button', { name: /^Bookmark$/i });
    await user.click(bookmarkButtons[0]);
    await waitFor(() => {
      expect(uiMocks.bookmarkQuestion).toHaveBeenCalled();
    });
  });
});
