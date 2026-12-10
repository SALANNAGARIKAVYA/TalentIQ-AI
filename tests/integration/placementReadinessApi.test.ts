import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type ServerApiDependencies,
  createApiApp,
  resetGeminiCooldownForTests,
} from '../../server';
import {
  gradeSubmittedAssessmentSession,
  sealAssessmentAnswerKey,
} from '../../server/assessments/assessmentServerService';
import {
  SYNTHETIC_STUDENT_UID,
  TEST_PROJECT_ID,
} from '../fixtures/syntheticAuthFixtures';

function createReadinessTestApp(
  geminiGenerateMock: ReturnType<typeof vi.fn>,
  studentAuthorized = true,
) {
  return createApiApp({
    verifyIdToken: async () => ({
      uid: SYNTHETIC_STUDENT_UID,
      aud: TEST_PROJECT_ID,
      email: 'student@talentiq.test',
      email_verified: true,
    }),
    verifyStudentRole: async () =>
      studentAuthorized
        ? { authorized: true, status: 200 }
        : { authorized: false, status: 403, message: 'Student role required.' },
    getGeminiClient: () =>
      ({
        models: {
          generateContent: geminiGenerateMock,
        },
      }) as unknown as ReturnType<ServerApiDependencies['getGeminiClient']>,
    waitMs: async () => {},
  });
}

const VALID_READINESS_PAYLOAD = {
  primaryTargetRole: 'Software Engineer',
  overallReadinessScore: 68,
  signalCoveragePct: 75,
  readinessTier: 'Nearly Ready',
  startedDimensionsCount: 5,
  totalDimensionsCount: 7,
  dimensions: [
    {
      id: 'resume_quality',
      label: 'Resume Quality',
      weightPct: 20,
      score: 82,
      status: 'strong',
      evidenceHeadline: '82/100 latest · Software Engineer',
    },
    {
      id: 'technical_assessments',
      label: 'Technical Assessments',
      weightPct: 15,
      score: 52,
      status: 'needs_attention',
      evidenceHeadline: '52% score · 52% accuracy (10 Qs)',
    },
  ],
  topBottlenecks: ['Resume scores 82/100 while Technical Assessment averages 52%.'],
  roleTargetsObserved: ['Software Engineer'],
  evidencedSkills: ['TypeScript', 'React', 'SQL'],
  missingRoleSkills: ['Docker', 'Kubernetes'],
  weakAssessmentTopics: ['DBMS & SQL (40%)'],
  interviewImprovementAreas: ['System Design Depth (58/100)'],
};

describe('Module 04 Stage 4.5 — Placement Readiness AI Endpoint & Stage 4.4 Regressions', () => {
  afterEach(() => {
    resetGeminiCooldownForTests();
  });

  it('rejects unauthenticated or non-student callers on /api/placement-readiness/insights', async () => {
    const geminiMock = vi.fn();
    const unauthApp = createReadinessTestApp(geminiMock, false);

    const res401 = await request(unauthApp)
      .post('/api/placement-readiness/insights')
      .send(VALID_READINESS_PAYLOAD);
    expect(res401.status).toBe(401);

    const res403 = await request(unauthApp)
      .post('/api/placement-readiness/insights')
      .set('Authorization', 'Bearer token')
      .send(VALID_READINESS_PAYLOAD);
    expect(res403.status).toBe(403);
  });

  it('returns 400 on malformed readiness insight request payloads', async () => {
    const geminiMock = vi.fn();
    const app = createReadinessTestApp(geminiMock, true);

    const res400 = await request(app)
      .post('/api/placement-readiness/insights')
      .set('Authorization', 'Bearer token')
      .send({ primaryTargetRole: 'S' }); // Missing dimensions & invalid min length
    expect(res400.status).toBe(400);
    expect(geminiMock).not.toHaveBeenCalled();
  });

  it('synthesizes grounded Career Intelligence Briefings and sanitizes invalid target paths', async () => {
    const geminiMock = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        executiveBrief:
          'Your composite placement readiness is 68/100 across 5 verified modules for Software Engineer roles.',
        recruiterPerspective:
          'Hiring teams see strong React/TypeScript fundamentals on your resume, tempered by lower DBMS timed accuracy.',
        crossModuleCorrelations: [
          {
            title: 'Resume vs Technical Verification Gap',
            signalPair: 'Resume Quality vs Technical Assessments',
            observation:
              'Resume scores 82/100 with SQL listed, while DBMS & SQL timed MCQs dropped to 40%.',
            priority: 'High',
          },
        ],
        fourteenDaySprint: [
          {
            phaseLabel: 'Days 1-4',
            focusArea: 'DBMS & SQL Drill',
            concreteAction: 'Complete two intermediate DBMS & SQL timed practice sets.',
            targetModulePath: '/student/assessments',
            expectedImpact: 'Raise technical MCQ score above 70%.',
          },
          {
            phaseLabel: 'Days 5-14',
            focusArea: 'Mock Interviews',
            concreteAction: 'Run system design mock interviews.',
            targetModulePath: 'https://evil.example.com/phish', // Must fallback cleanly
            expectedImpact: 'Improve problem-solving depth.',
          },
        ],
        honestyDisclaimer:
          'Advisory career guidance based on your saved TalentIQ AI workspace signals; outcomes are not guaranteed.',
      }),
      candidates: [{ finishReason: 'STOP' }],
    });

    const app = createReadinessTestApp(geminiMock, true);
    const res = await request(app)
      .post('/api/placement-readiness/insights')
      .set('Authorization', 'Bearer token')
      .send(VALID_READINESS_PAYLOAD);

    expect(res.status).toBe(200);
    expect(res.body.insights.crossModuleCorrelations).toHaveLength(1);
    expect(res.body.insights.fourteenDaySprint).toHaveLength(2);
    expect(res.body.insights.fourteenDaySprint[1].targetModulePath).toBe('/student/assessments');

    // Prompt wraps telemetry inside <untrusted_career_readiness_context>
    const callArg = geminiMock.mock.calls[0][0];
    expect(callArg.contents).toContain('<untrusted_career_readiness_context>');
    expect(callArg.model).toBe('gemini-4-hydrogen');
  });

  it('propagates 503 error without returning synthetic fallback insights when Gemini fails', async () => {
    const geminiMock = vi.fn().mockRejectedValue({
      status: 503,
      message: 'Service temporarily overloaded',
    });

    const app = createReadinessTestApp(geminiMock, true);
    const res = await request(app)
      .post('/api/placement-readiness/insights')
      .set('Authorization', 'Bearer token')
      .send(VALID_READINESS_PAYLOAD);

    expect(res.status).toBe(503);
    expect(res.body.insights).toBeUndefined();
    expect(res.body.error).toBeTruthy();
  });

  it('Stage 4.4 regression: gradeSubmittedAssessmentSession clamps submittedAtMs >= startedAtMs even under clock skew', () => {
    const startedAtMs = 2_000_000_000_000;
    const deadlineAtMs = 2_000_001_800_000;
    const config = {
      category: 'Quantitative Aptitude' as const,
      selectedTopics: ['Percentages'],
      targetRole: 'Software Engineer / Developer',
      difficulty: 'Intermediate' as const,
      language: 'English' as const,
      questionCount: 10 as const,
      durationMinutes: 30 as const,
      negativeMarkingEnabled: false,
      negativeMarkRatio: 0.25 as const,
      mode: 'Examination' as const,
      companyPreset: 'None' as const,
      customCompanyName: '',
      employerPatternOrJd: '',
    };
    const questions = [
      {
        questionId: 'q_clock_1',
        order: 1,
        category: 'Quantitative Aptitude' as const,
        topic: 'Percentages',
        difficulty: 'Intermediate' as const,
        subType: 'calculation' as const,
        passageText: '',
        codeSnippet: '',
        visualData: null,
        questionText: 'What is 10% of 100?',
        options: [
          { id: 'A' as const, text: '10' },
          { id: 'B' as const, text: '20' },
          { id: 'C' as const, text: '30' },
          { id: 'D' as const, text: '40' },
        ],
        correctOptionId: 'A' as const,
        hint: 'Divide 100 by 10 to compute ten percent.',
        detailedSolution: 'Step 1: Divide 100 by 10 to obtain 10.',
        formula: '10% of X = X / 10',
        explanation: 'Ten percent of 100 equals 10.',
        localizedExplanation: '',
        alternativeMethod: '',
        marks: 1,
        estimatedTimeSec: 60,
      },
    ];
    const sealedAnswerKey = sealAssessmentAnswerKey(
      {
        uid: SYNTHETIC_STUDENT_UID,
        sessionId: 'asess_clock_1',
        mode: config.mode,
        startedAtMs,
        deadlineAtMs,
        negativeMarkingEnabled: false,
        negativeMarkRatio: 0.25,
      },
      questions,
    );

    const graded = gradeSubmittedAssessmentSession({
      uid: SYNTHETIC_STUDENT_UID,
      sessionId: 'asess_clock_1',
      startedAtMs,
      deadlineAtMs,
      config,
      sealedAnswerKey,
      responses: [
        {
          questionId: 'q_clock_1',
          selectedOptionId: 'A',
          markedForReview: false,
          timeSpentSec: 12,
          answeredAtMs: startedAtMs + 12_000,
        },
      ],
      elapsedSeconds: 12,
      timedOut: false,
      nowMs: startedAtMs - 5_000, // Simulated 5s clock skew behind client startedAtMs
    });

    expect(graded.submittedAtMs).toBe(startedAtMs);
    expect(graded.submittedAtMs).toBeGreaterThanOrEqual(startedAtMs);
  });
});
