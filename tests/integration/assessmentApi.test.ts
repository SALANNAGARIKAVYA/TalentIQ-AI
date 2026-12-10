import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type ServerApiDependencies,
  createApiApp,
  resetGeminiCooldownForTests,
} from '../../server';
import {
  SYNTHETIC_STUDENT_UID,
  TEST_PROJECT_ID,
} from '../fixtures/syntheticAuthFixtures';

function buildBatchQuestions(batchSize: number, startIdx = 1) {
  return Array.from({ length: batchSize }, (_, idx) => {
    const n = startIdx + idx;
    const answerVal = 100 + n * 10;
    return {
      questionId: `q_raw_${n}`,
      order: n,
      category: 'Quantitative Aptitude',
      topic: 'Percentages',
      difficulty: 'Intermediate',
      subType: 'calculation',
      passageText: '',
      codeSnippet: '',
      visualData: null,
      questionText: `Question ${n}: What is 20% of ${answerVal * 5}?`,
      options: [
        { id: 'A', text: String(answerVal - 20) },
        { id: 'B', text: String(answerVal) },
        { id: 'C', text: String(answerVal + 15) },
        { id: 'D', text: String(answerVal + 30) },
      ],
      correctOptionId: 'B',
      hint: `Divide ${answerVal * 5} by 5 to find 20%.`,
      detailedSolution: `Step 1: 20% = 1/5.\nStep 2: ${answerVal * 5} / 5 = ${answerVal}`,
      formula: '20% of X = X / 5',
      explanation: `One fifth of ${answerVal * 5} equals ${answerVal}.`,
      localizedExplanation: '',
      alternativeMethod: `Multiply ${answerVal * 5} by 0.2.`,
      marks: 1,
      estimatedTimeSec: 60,
    };
  });
}

function createAssessmentTestApp(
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

const VALID_EXAM_CONFIG = {
  category: 'Quantitative Aptitude',
  selectedTopics: ['Percentages', 'Time and Work'],
  targetRole: 'Software Engineer / Developer',
  difficulty: 'Intermediate',
  language: 'English',
  questionCount: 20,
  durationMinutes: 30,
  negativeMarkingEnabled: true,
  negativeMarkRatio: 0.25,
  mode: 'Examination',
  companyPreset: 'TCS',
  customCompanyName: '',
  employerPatternOrJd: '',
};

describe('Module 04 Stage 4.4 — Assessment API Integration & Examination Security', () => {
  afterEach(() => {
    resetGeminiCooldownForTests();
  });

  it('rejects unauthenticated or non-student callers on assessment routes', async () => {
    const geminiMock = vi.fn();
    const unauthApp = createAssessmentTestApp(geminiMock, false);

    const resNoHeader = await request(unauthApp)
      .post('/api/assessments/generate')
      .send({ config: VALID_EXAM_CONFIG });
    expect(resNoHeader.status).toBe(401);

    const resForbidden = await request(unauthApp)
      .post('/api/assessments/generate')
      .set('Authorization', 'Bearer token')
      .send({ config: VALID_EXAM_CONFIG });
    expect(resForbidden.status).toBe(403);
  });

  it('batches 20-question generation into batches of 10, strips Examination answers, blocks practice hints, and detects duplicate submission', async () => {
    let callCount = 0;
    const geminiMock = vi.fn().mockImplementation(async () => {
      callCount += 1;
      const start = (callCount - 1) * 10 + 1;
      return {
        text: JSON.stringify({ questions: buildBatchQuestions(10, start) }),
        candidates: [{ finishReason: 'STOP' }],
      };
    });

    const app = createAssessmentTestApp(geminiMock);

    // 1. Generate 20 Examination questions
    const genRes = await request(app)
      .post('/api/assessments/generate')
      .set('Authorization', 'Bearer student-token')
      .send({ config: VALID_EXAM_CONFIG, recentFingerprints: [] });

    expect(genRes.status).toBe(200);
    expect(geminiMock).toHaveBeenCalledTimes(2);
    expect(genRes.body.questions).toHaveLength(20);
    expect(genRes.body.effectiveCompanyLabel).toBe('TCS Placement-Oriented Practice');
    expect(genRes.body.companyDisclaimer).toContain('do not represent');
    expect(genRes.body.sealedAnswerKey).toMatch(/^v1\./);

    // Examination mode strips correctOptionId, solution, explanation, and hint
    for (const q of genRes.body.questions) {
      expect(q.correctOptionId).toBeUndefined();
      expect(q.detailedSolution).toBeUndefined();
      expect(q.explanation).toBeUndefined();
      expect(q.hint).toBe('');
    }

    // 2. Verify-practice rejects Examination mode with 403
    const verifyInExam = await request(app)
      .post('/api/assessments/verify-practice')
      .set('Authorization', 'Bearer student-token')
      .send({
        sessionId: genRes.body.sessionId,
        questionId: genRes.body.questions[0].questionId,
        selectedOptionId: 'B',
        action: 'check',
        startedAtMs: genRes.body.startedAtMs,
        deadlineAtMs: genRes.body.deadlineAtMs,
        config: VALID_EXAM_CONFIG,
        sealedAnswerKey: genRes.body.sealedAnswerKey,
      });
    expect(verifyInExam.status).toBe(403);

    // 3. Submit rejects tampered mode swap
    const tamperedModeRes = await request(app)
      .post('/api/assessments/submit')
      .set('Authorization', 'Bearer student-token')
      .send({
        sessionId: genRes.body.sessionId,
        startedAtMs: genRes.body.startedAtMs,
        deadlineAtMs: genRes.body.deadlineAtMs,
        config: { ...VALID_EXAM_CONFIG, mode: 'Practice' },
        responses: [
          {
            questionId: genRes.body.questions[0].questionId,
            selectedOptionId: 'B',
            markedForReview: false,
            timeSpentSec: 30,
            answeredAtMs: genRes.body.startedAtMs + 5000,
          },
        ],
        elapsedSeconds: 30,
        timedOut: false,
        sealedAnswerKey: genRes.body.sealedAnswerKey,
      });
    expect(tamperedModeRes.status).toBe(403);

    // 4. Legitimate submission grades deterministically
    const submitRes = await request(app)
      .post('/api/assessments/submit')
      .set('Authorization', 'Bearer student-token')
      .send({
        sessionId: genRes.body.sessionId,
        startedAtMs: genRes.body.startedAtMs,
        deadlineAtMs: genRes.body.deadlineAtMs,
        config: VALID_EXAM_CONFIG,
        responses: [
          {
            questionId: genRes.body.questions[0].questionId,
            selectedOptionId: 'B', // correct (+1)
            markedForReview: false,
            timeSpentSec: 40,
            answeredAtMs: genRes.body.startedAtMs + 1000,
          },
          {
            questionId: genRes.body.questions[1].questionId,
            selectedOptionId: 'A', // wrong (-0.25)
            markedForReview: true,
            timeSpentSec: 50,
            answeredAtMs: genRes.body.startedAtMs + 2000,
          },
          {
            // Post-deadline answer must be dropped by server grace enforcement
            questionId: genRes.body.questions[2].questionId,
            selectedOptionId: 'B',
            markedForReview: false,
            timeSpentSec: 10,
            answeredAtMs: genRes.body.deadlineAtMs + 60_000,
          },
        ],
        elapsedSeconds: 100,
        timedOut: false,
        sealedAnswerKey: genRes.body.sealedAnswerKey,
      });

    expect(submitRes.status).toBe(200);
    expect(submitRes.body.metrics.correctCount).toBe(1);
    expect(submitRes.body.metrics.incorrectCount).toBe(1);
    expect(submitRes.body.metrics.unansweredCount).toBe(18);
    expect(submitRes.body.metrics.negativeMarksDeducted).toBe(0.25);
    expect(submitRes.body.metrics.marksObtained).toBe(0.75);
    expect(submitRes.body.questionReviews).toHaveLength(20);

    // 5. Duplicate submission returns 409
    const dupSubmitRes = await request(app)
      .post('/api/assessments/submit')
      .set('Authorization', 'Bearer student-token')
      .send({
        sessionId: genRes.body.sessionId,
        startedAtMs: genRes.body.startedAtMs,
        deadlineAtMs: genRes.body.deadlineAtMs,
        config: VALID_EXAM_CONFIG,
        responses: [
          {
            questionId: genRes.body.questions[0].questionId,
            selectedOptionId: 'B',
            markedForReview: false,
            timeSpentSec: 40,
            answeredAtMs: genRes.body.startedAtMs + 1000,
          },
        ],
        elapsedSeconds: 100,
        timedOut: false,
        sealedAnswerKey: genRes.body.sealedAnswerKey,
      });
    expect(dupSubmitRes.status).toBe(409);
  });

  it('supports Practice mode hint and answer checking plus targeted 7-day study plan generation', async () => {
    const geminiMock = vi.fn().mockImplementation(async (args: { contents: string }) => {
      if (args.contents.includes('study plan')) {
        return {
          text: JSON.stringify({
            title: '7-Day Quant Speed & Accuracy Sprint',
            summary: 'Targets missed Percentages and Time & Work fundamentals.',
            assessmentVsResumeNote:
              'Timed test scores measure active solving speed separately from resume project history.',
            focusTopics: ['Percentages', 'Time and Work'],
            days: Array.from({ length: 7 }, (_, i) => ({
              dayNumber: i + 1,
              focusTopic: i % 2 === 0 ? 'Percentages' : 'Time and Work',
              objective: `Drill day ${i + 1} formulas and word problems`,
              practiceActivity: 'Solve 15 timed questions and review mistakes.',
              targetQuestionCount: 15,
              estimatedMinutes: 45,
            })),
          }),
          candidates: [{ finishReason: 'STOP' }],
        };
      }
      return {
        text: JSON.stringify({ questions: buildBatchQuestions(10, 1) }),
        candidates: [{ finishReason: 'STOP' }],
      };
    });

    const app = createAssessmentTestApp(geminiMock);
    const practiceConfig = {
      ...VALID_EXAM_CONFIG,
      questionCount: 10,
      mode: 'Practice',
      negativeMarkingEnabled: false,
    };

    const genRes = await request(app)
      .post('/api/assessments/generate')
      .set('Authorization', 'Bearer student-token')
      .send({ config: practiceConfig });
    expect(genRes.status).toBe(200);
    expect(genRes.body.questions[0].hint).toBeTruthy();

    const checkRes = await request(app)
      .post('/api/assessments/verify-practice')
      .set('Authorization', 'Bearer student-token')
      .send({
        sessionId: genRes.body.sessionId,
        questionId: genRes.body.questions[0].questionId,
        selectedOptionId: 'B',
        action: 'check',
        startedAtMs: genRes.body.startedAtMs,
        deadlineAtMs: genRes.body.deadlineAtMs,
        config: practiceConfig,
        sealedAnswerKey: genRes.body.sealedAnswerKey,
      });
    expect(checkRes.status).toBe(200);
    expect(checkRes.body.isCorrect).toBe(true);
    expect(checkRes.body.detailedSolution).toContain('Step 1');

    const planRes = await request(app)
      .post('/api/assessments/study-plan')
      .set('Authorization', 'Bearer student-token')
      .send({
        sourceReportId: genRes.body.sessionId,
        targetRole: 'Software Engineer / Developer',
        category: 'Quantitative Aptitude',
        preset: '7_days',
        durationDays: 7,
        weakTopics: ['Percentages'],
        strongTopics: ['Time and Work'],
        overallAccuracyPct: 45,
        averageResponseTimeSec: 72,
        resumeEvidencedSkills: ['React', 'SQL'],
        skillGapMissingSkills: ['Docker'],
      });
    expect(planRes.status).toBe(200);
    expect(planRes.body.plan.days).toHaveLength(7);
    expect(planRes.body.plan.assessmentVsResumeNote).toBeTruthy();
  });

  it('propagates Gemini overload (503) without synthesizing fallback mock questions', async () => {
    const geminiMock = vi.fn().mockRejectedValue({
      status: 503,
      message: 'Service Unavailable 503 high demand',
    });
    const app = createAssessmentTestApp(geminiMock);

    const res = await request(app)
      .post('/api/assessments/generate')
      .set('Authorization', 'Bearer student-token')
      .send({
        config: { ...VALID_EXAM_CONFIG, questionCount: 10 },
      });
    expect(res.status).toBe(503);
    expect(res.body.questions).toBeUndefined();
  });
});
