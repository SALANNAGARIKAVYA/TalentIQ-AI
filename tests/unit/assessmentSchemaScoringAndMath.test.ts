import { Timestamp } from 'firebase/firestore';
import { describe, expect, it } from 'vitest';
import {
  AssessmentConfigSchema,
  AssessmentQuestion,
  DATA_INTERPRETATION_TOPICS,
  LOGICAL_REASONING_TOPICS,
  QUANTITATIVE_APTITUDE_TOPICS,
  TECHNICAL_MCQ_TOPICS,
  VERBAL_ABILITY_TOPICS,
  computeDeterministicAssessmentScore,
  normalizeAssessmentQuestionFingerprint,
  toStudentSafeAssessmentQuestion,
  verifyAssessmentQuestionConsistency,
} from '../../src/schemas/assessmentSchema';
import { AssessmentReportRecord, AssessmentSessionRecord } from '../../src/types';
import {
  buildPracticeConfigFromWeakTopics,
  computeAssessmentDashboardStats,
} from '../../src/utils/assessmentAnalytics';

function makeQuestion(overrides: Partial<AssessmentQuestion> = {}): AssessmentQuestion {
  return {
    questionId: 'q_1',
    order: 1,
    category: 'Quantitative Aptitude',
    topic: 'Percentages',
    difficulty: 'Intermediate',
    subType: 'calculation',
    passageText: '',
    codeSnippet: '',
    visualData: null,
    questionText: 'If 20% of a number is 50, what is 60% of that same number?',
    options: [
      { id: 'A', text: '120' },
      { id: 'B', text: '150' },
      { id: 'C', text: '180' },
      { id: 'D', text: '200' },
    ],
    correctOptionId: 'B',
    hint: 'Find 100% first or multiply 50 by 3.',
    detailedSolution:
      'Step 1: Let x be the number. 0.20 * x = 50 -> x = 250.\nStep 2: 60% of 250 = 0.60 * 250 = 150',
    formula: 'Part = (Percentage / 100) * Whole',
    explanation: 'Since 60% is three times 20%, multiplying 50 by 3 yields 150.',
    localizedExplanation: '',
    alternativeMethod: '60% / 20% = 3, so 50 * 3 = 150.',
    marks: 1,
    estimatedTimeSec: 60,
    ...overrides,
  };
}

describe('Module 04 Stage 4.4 — Schemas, Taxonomies & Verification', () => {
  it('contains exact required topic inventories across all placement categories', () => {
    expect(QUANTITATIVE_APTITUDE_TOPICS).toHaveLength(19);
    expect(LOGICAL_REASONING_TOPICS).toHaveLength(14);
    expect(VERBAL_ABILITY_TOPICS).toHaveLength(12);
    expect(DATA_INTERPRETATION_TOPICS).toHaveLength(8);
    expect(TECHNICAL_MCQ_TOPICS).toHaveLength(19);
  });

  it('enforces strict AssessmentConfigSchema rules (non-empty unique topics & custom company name)', () => {
    const emptyTopics = AssessmentConfigSchema.safeParse({
      category: 'Quantitative Aptitude',
      selectedTopics: [],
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
    });
    expect(emptyTopics.success).toBe(false);

    const missingCustomCompany = AssessmentConfigSchema.safeParse({
      category: 'Technical MCQs',
      selectedTopics: ['SQL'],
      targetRole: 'Data Analyst',
      difficulty: 'Beginner',
      language: 'English',
      questionCount: 10,
      durationMinutes: 15,
      negativeMarkingEnabled: true,
      negativeMarkRatio: 0.33,
      mode: 'Examination',
      companyPreset: 'Custom Company',
      customCompanyName: ' ',
      employerPatternOrJd: '',
    });
    expect(missingCustomCompany.success).toBe(false);

    const validCustom = AssessmentConfigSchema.safeParse({
      category: 'Technical MCQs',
      selectedTopics: ['SQL', 'DBMS'],
      targetRole: 'Data Analyst',
      difficulty: 'Advanced',
      language: 'Hindi',
      questionCount: 20,
      durationMinutes: 30,
      negativeMarkingEnabled: true,
      negativeMarkRatio: 0.5,
      mode: 'Examination',
      companyPreset: 'Custom Company',
      customCompanyName: 'Acme FinTech',
      employerPatternOrJd: 'Focus on SQL joins and normalization.',
    });
    expect(validCustom.success).toBe(true);
    if (validCustom.success) {
      expect(validCustom.data.selectedTopics).toEqual(['SQL', 'DBMS']);
    }
  });

  it('rejects duplicate options, numeric answer mismatches, and broken DI datasets in verifyAssessmentQuestionConsistency', () => {
    expect(verifyAssessmentQuestionConsistency(makeQuestion()).valid).toBe(true);

    const duplicateOption = makeQuestion({
      options: [
        { id: 'A', text: '150' },
        { id: 'B', text: '150 ' },
        { id: 'C', text: '180' },
        { id: 'D', text: '200' },
      ],
    });
    expect(verifyAssessmentQuestionConsistency(duplicateOption).valid).toBe(false);

    const mathMismatch = makeQuestion({
      detailedSolution:
        'Step 1: x = 250.\nStep 2: 60% of 250 = 180',
      correctOptionId: 'B', // B is 150, contradicts 180
    });
    expect(verifyAssessmentQuestionConsistency(mathMismatch).valid).toBe(false);

    const brokenDiRow = makeQuestion({
      category: 'Data Interpretation',
      topic: 'Bar Charts',
      subType: 'data_interpretation',
      visualData: {
        chartType: 'bar',
        title: 'Quarterly Revenue',
        unit: 'INR Lakhs',
        columns: ['Quarter', 'Rev'],
        rows: [['Q1', '120'], ['Q2']], // broken row length
        categories: ['Q1', 'Q2'],
        series: [{ name: 'Revenue', values: [120, 150] }],
        notes: '',
      },
      detailedSolution: 'Q1 + Q2 = 270',
      options: [
        { id: 'A', text: '250' },
        { id: 'B', text: '270' },
        { id: 'C', text: '290' },
        { id: 'D', text: '310' },
      ],
    });
    expect(verifyAssessmentQuestionConsistency(brokenDiRow).valid).toBe(false);
  });

  it('strips answers/solutions via toStudentSafeAssessmentQuestion and preserves hints only in Practice mode', () => {
    const q = makeQuestion();
    const examQ = toStudentSafeAssessmentQuestion(q, 'Examination');
    expect((examQ as Record<string, unknown>).correctOptionId).toBeUndefined();
    expect((examQ as Record<string, unknown>).detailedSolution).toBeUndefined();
    expect((examQ as Record<string, unknown>).explanation).toBeUndefined();
    expect(examQ.hint).toBe('');

    const practiceQ = toStudentSafeAssessmentQuestion(q, 'Practice');
    expect(practiceQ.hint).toBe(q.hint);
    expect((practiceQ as Record<string, unknown>).correctOptionId).toBeUndefined();
  });

  it('normalizes question fingerprints consistently', () => {
    expect(normalizeAssessmentQuestionFingerprint('What is 20% of 100?')).toBe(
      normalizeAssessmentQuestionFingerprint('what  is  20% of 100!'),
    );
  });
});

describe('Module 04 Stage 4.4 — Deterministic Scoring & Analytics', () => {
  it('computes exact score, accuracy, negative marks (0.25/0.33/0.5), and leaves unanswered unpenalized', () => {
    const questions: AssessmentQuestion[] = [
      makeQuestion({
        questionId: 'q1',
        order: 1,
        topic: 'Percentages',
        difficulty: 'Beginner',
        correctOptionId: 'A',
        marks: 1,
        estimatedTimeSec: 60,
      }),
      makeQuestion({
        questionId: 'q2',
        order: 2,
        topic: 'Percentages',
        difficulty: 'Intermediate',
        correctOptionId: 'B',
        marks: 1,
        estimatedTimeSec: 60,
      }),
      makeQuestion({
        questionId: 'q3',
        order: 3,
        topic: 'Time and Work',
        difficulty: 'Advanced',
        correctOptionId: 'C',
        marks: 2,
        estimatedTimeSec: 90,
      }),
      makeQuestion({
        questionId: 'q4',
        order: 4,
        topic: 'Profit and Loss',
        difficulty: 'Intermediate',
        correctOptionId: 'D',
        marks: 1,
        estimatedTimeSec: 60,
      }),
    ];

    const result = computeDeterministicAssessmentScore({
      questions,
      responses: [
        {
          questionId: 'q1',
          selectedOptionId: 'A', // correct (+1)
          markedForReview: false,
          timeSpentSec: 30,
          answeredAtMs: 1000,
        },
        {
          questionId: 'q2',
          selectedOptionId: 'D', // wrong (-0.25)
          markedForReview: true,
          timeSpentSec: 15, // < 40% of 60s -> rushed incorrect
          answeredAtMs: 2000,
        },
        {
          questionId: 'q3',
          selectedOptionId: 'C', // correct (+2)
          markedForReview: false,
          timeSpentSec: 180, // > 1.75 * 90 -> slow question
          answeredAtMs: 3000,
        },
        // q4 unanswered -> 0 penalty
      ],
      config: {
        negativeMarkingEnabled: true,
        negativeMarkRatio: 0.25,
        durationMinutes: 15,
      },
      elapsedSeconds: 225,
    });

    const m = result.metrics;
    expect(m.totalQuestions).toBe(4);
    expect(m.attemptedCount).toBe(3);
    expect(m.correctCount).toBe(2);
    expect(m.incorrectCount).toBe(1);
    expect(m.unansweredCount).toBe(1);
    expect(m.totalMarks).toBe(5);
    expect(m.grossMarksObtained).toBe(3);
    expect(m.negativeMarksDeducted).toBe(0.25);
    expect(m.marksObtained).toBe(2.75);
    expect(m.scorePercentage).toBe(55);
    expect(m.accuracyPercentage).toBe(66.7);
    expect(m.completionPercentage).toBe(75);
    expect(m.averageResponseTimeSec).toBe(75);
    expect(m.timeManagementAnalysis.rushedIncorrectCount).toBe(1);
    expect(m.timeManagementAnalysis.slowQuestionIds).toEqual(['q3']);
    expect(m.weakestTopics).toContain('Profit and Loss');
    expect(m.strongestTopics).toContain('Time and Work');
  });

  it('handles zero attempted questions without NaN or division errors', () => {
    const questions = [makeQuestion()];
    const res = computeDeterministicAssessmentScore({
      questions,
      responses: [],
      config: {
        negativeMarkingEnabled: true,
        negativeMarkRatio: 0.5,
        durationMinutes: 10,
      },
      elapsedSeconds: 0,
    });

    expect(res.metrics.attemptedCount).toBe(0);
    expect(res.metrics.scorePercentage).toBe(0);
    expect(res.metrics.accuracyPercentage).toBe(0);
    expect(res.metrics.negativeMarksDeducted).toBe(0);
    expect(res.metrics.averageResponseTimeSec).toBe(0);
  });

  it('computes real dashboard KPIs strictly from saved sessions and reports', () => {
    const empty = computeAssessmentDashboardStats([], []);
    expect(empty.totalAssessmentsAttempted).toBe(0);
    expect(empty.completedAssessmentsCount).toBe(0);
    expect(empty.averageScorePercentage).toBeNull();
    expect(empty.bestPerformingSubject).toBeNull();

    const baseSession: AssessmentSessionRecord = {
      sessionId: 'sess_1',
      uid: 'u1',
      title: 'Quant Assessment',
      config: {
        category: 'Quantitative Aptitude',
        selectedTopics: ['Percentages'],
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
      status: 'in_progress',
      startedAtMs: 1000,
      deadlineAtMs: 901000,
      submittedAtMs: null,
      updatedAtMs: 2000,
      elapsedSeconds: 120,
      currentQuestionIndex: 2,
      questions: [],
      sealedAnswerKey: 'v1.a.b.c',
      timedOut: false,
      reportId: null,
      createdAt: Timestamp.now(),
    };

    const completedReportA: AssessmentReportRecord = {
      reportId: 'rep_a',
      sessionId: 'rep_a',
      uid: 'u1',
      title: 'Logical Test',
      config: {
        ...baseSession.config,
        category: 'Logical Reasoning',
        selectedTopics: ['Syllogisms'],
      },
      effectiveCompanyLabel: '',
      status: 'submitted',
      timedOut: false,
      startedAtMs: 100,
      submittedAtMs: 500,
      createdAt: Timestamp.now(),
      questionReviews: [],
      metrics: {
        totalQuestions: 10,
        attemptedCount: 10,
        correctCount: 9,
        incorrectCount: 1,
        unansweredCount: 0,
        totalMarks: 10,
        grossMarksObtained: 9,
        negativeMarksDeducted: 0,
        marksObtained: 9,
        scorePercentage: 90,
        accuracyPercentage: 90,
        completionPercentage: 100,
        totalTimeSpentSec: 400,
        averageResponseTimeSec: 40,
        strongestTopics: ['Syllogisms'],
        weakestTopics: [],
        topicBreakdown: [
          {
            topic: 'Syllogisms',
            category: 'Logical Reasoning',
            total: 10,
            attempted: 10,
            correct: 9,
            incorrect: 1,
            unanswered: 0,
            accuracyPct: 90,
            avgTimeSec: 40,
          },
        ],
        difficultyBreakdown: [],
        timeManagementAnalysis: {
          pacingSummary: 'Steady',
          averageEstimatedTimeSec: 60,
          averageActualTimeSec: 40,
          rushedIncorrectCount: 0,
          slowQuestionIds: [],
        },
        recommendedImprovementPlan: [],
      },
    };

    const completedReportB: AssessmentReportRecord = {
      ...completedReportA,
      reportId: 'rep_b',
      sessionId: 'rep_b',
      title: 'Quant Test',
      config: {
        ...baseSession.config,
        category: 'Quantitative Aptitude',
        selectedTopics: ['Percentages'],
      },
      submittedAtMs: 700,
      metrics: {
        ...completedReportA.metrics,
        correctCount: 4,
        incorrectCount: 6,
        scorePercentage: 40,
        accuracyPercentage: 40,
        averageResponseTimeSec: 80,
        strongestTopics: [],
        weakestTopics: ['Percentages'],
        topicBreakdown: [
          {
            topic: 'Percentages',
            category: 'Quantitative Aptitude',
            total: 10,
            attempted: 10,
            correct: 4,
            incorrect: 6,
            unanswered: 0,
            accuracyPct: 40,
            avgTimeSec: 80,
          },
        ],
      },
    };

    const stats = computeAssessmentDashboardStats(
      [
        baseSession,
        { ...baseSession, sessionId: 'rep_a', status: 'submitted' },
        { ...baseSession, sessionId: 'rep_b', status: 'submitted' },
      ],
      [completedReportA, completedReportB],
    );

    expect(stats.totalAssessmentsAttempted).toBe(3);
    expect(stats.completedAssessmentsCount).toBe(2);
    expect(stats.unfinishedSessions).toHaveLength(1);
    expect(stats.averageScorePercentage).toBe(65);
    expect(stats.overallAccuracyPercentage).toBe(65);
    expect(stats.averageResponseTimeSec).toBe(60);
    expect(stats.bestPerformingSubject).toBe('Logical Reasoning');
    expect(stats.weakestSubject).toBe('Quantitative Aptitude');
    expect(stats.recommendedPracticeTopics[0].topic).toBe('Percentages');

    const drill = buildPracticeConfigFromWeakTopics({
      topics: ['Percentages'],
      category: 'Quantitative Aptitude',
      targetRole: 'Software Engineer',
    });
    expect(drill.mode).toBe('Practice');
    expect(drill.selectedTopics).toEqual(['Percentages']);
  });
});
