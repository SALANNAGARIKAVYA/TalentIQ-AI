import { Timestamp } from 'firebase/firestore';
import { describe, expect, it } from 'vitest';
import {
  MOCK_INTERVIEW_ADVISORY_NOTICE,
  MOCK_INTERVIEW_CATEGORIES,
  MOCK_INTERVIEW_LANGUAGES,
  MOCK_INTERVIEW_ROLES,
  MockInterviewConfigSchema,
  MockInterviewQuestion,
  parseAndDeduplicateInterviewQuestions,
  parseAndReconcileInterviewEvaluation,
  resolveEffectiveInterviewRole,
} from '../../src/schemas/mockInterviewSchema';
import {
  buildResumeBasedInterviewRecommendations,
  computeMockInterviewDashboardMetrics,
} from '../../src/utils/mockInterviewAnalytics';
import {
  MockInterviewSessionRecord,
  ResumeAnalysisRecord,
  SkillGapAnalysisRecord,
} from '../../src/types';
import { SYNTHETIC_GEMINI_ANALYSIS_RESULT } from '../fixtures/syntheticResumeFixtures';

function makeSampleQuestions(count = 5): MockInterviewQuestion[] {
  return Array.from({ length: count }, (_, idx) => ({
    questionId: `q${idx + 1}`,
    order: idx + 1,
    prompt: `Explain practical architecture scenario #${idx + 1} for distributed web services.`,
    competency: idx % 2 === 0 ? 'System Design' : 'API Engineering',
    expectedFocus: 'Explain trade-offs, bottlenecks, and monitoring.',
    answerGuidance: 'State assumptions first, then trade-offs.',
  }));
}

describe('Mock Interview Schemas, Normalization & Analytics', () => {
  it('supports all 8 categories, 12 target roles, and 3 languages', () => {
    expect(MOCK_INTERVIEW_CATEGORIES).toHaveLength(8);
    expect(MOCK_INTERVIEW_ROLES).toHaveLength(12);
    expect(MOCK_INTERVIEW_LANGUAGES).toEqual(['English', 'Telugu', 'Hindi']);

    const invalidCustom = MockInterviewConfigSchema.safeParse({
      category: 'Technical Interview',
      targetRole: 'Custom Job Role',
      customRoleTitle: '',
      experienceLevel: 'Fresher',
      difficulty: 'Beginner',
      questionCount: 5,
      durationMinutes: 15,
      language: 'English',
    });
    expect(invalidCustom.success).toBe(false);

    const validCustom = MockInterviewConfigSchema.safeParse({
      category: 'Technical Interview',
      targetRole: 'Custom Job Role',
      customRoleTitle: 'Site Reliability Engineer',
      experienceLevel: 'Entry Level',
      difficulty: 'Intermediate',
      questionCount: 10,
      durationMinutes: 30,
      language: 'Telugu',
    });
    expect(validCustom.success).toBe(true);
    if (validCustom.success) {
      expect(resolveEffectiveInterviewRole(validCustom.data)).toBe(
        'Site Reliability Engineer',
      );
    }
  });

  it('deduplicates repeated prompts and excludes previously asked questions', () => {
    const excluded = new Set(['explain react reconciliation in detail']);
    const rawJson = JSON.stringify({
      questions: [
        {
          prompt: 'Explain React reconciliation in detail?',
          competency: 'React',
          expectedFocus: 'Virtual DOM diffing and keys.',
          answerGuidance: 'Give concrete list key examples.',
        },
        {
          prompt: 'How do you design idempotent REST APIs for payment webhooks?',
          competency: 'API Design',
          expectedFocus: 'Idempotency keys and database constraints.',
          answerGuidance: 'Walk through failure retries.',
        },
        {
          prompt: 'How do you design idempotent REST APIs for payment webhooks',
          competency: 'API Design',
          expectedFocus: 'Duplicate.',
          answerGuidance: '',
        },
      ],
    });

    const parsed = parseAndDeduplicateInterviewQuestions(rawJson, excluded);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.questions).toHaveLength(1);
      expect(parsed.questions[0].questionId).toBe('q1');
      expect(parsed.questions[0].competency).toBe('API Design');
    }
  });

  it('enforces 0 score on skipped/empty answers and computes deterministic overall & competency scores', () => {
    const questions = makeSampleQuestions(5);
    const answers = [
      { questionId: 'q1', answerText: 'Detailed explanation of load balancers and circuit breakers.', skipped: false, timeSpentSeconds: 90 },
      { questionId: 'q2', answerText: '', skipped: true, timeSpentSeconds: 5 },
      { questionId: 'q3', answerText: 'Sharding by tenant key with consistent hashing.', skipped: false, timeSpentSeconds: 100 },
      { questionId: 'q4', answerText: 'Versioning via URI prefix and backward-compatible DTOs.', skipped: false, timeSpentSeconds: 80 },
      { questionId: 'q5', answerText: 'a', skipped: false, timeSpentSeconds: 3 },
    ];

    const aiResponse = JSON.stringify({
      overallSummary: 'Good system design fundamentals; complete skipped answers next time.',
      recommendedNextSteps: ['Practice API rate-limiting patterns'],
      questionFeedback: [
        { questionId: 'q1', score: 85, feedback: 'Strong answer.', strengths: ['Clear trade-offs'], improvements: [], suggestedAnswer: 'Model answer 1' },
        { questionId: 'q2', score: 90, feedback: 'Skipped.', strengths: ['Tried'], improvements: [], suggestedAnswer: 'Model answer 2' },
        { questionId: 'q3', score: 75, feedback: 'Solid partitioning logic.', strengths: ['Hashing'], improvements: ['Hot keys'], suggestedAnswer: 'Model answer 3' },
        { questionId: 'q4', score: 80, feedback: 'Good versioning approach.', strengths: ['Compatibility'], improvements: [], suggestedAnswer: 'Model answer 4' },
        { questionId: 'q5', score: 60, feedback: 'Too short.', strengths: [], improvements: ['Elaborate'], suggestedAnswer: 'Model answer 5' },
      ],
    });

    const reconciled = parseAndReconcileInterviewEvaluation(aiResponse, questions, answers);
    expect(reconciled.ok).toBe(true);
    if (reconciled.ok) {
      expect(reconciled.answeredCount).toBe(3);
      // q2 and q5 forced to 0 despite AI returning 90 and 60
      expect(reconciled.evaluation.questionFeedback[1].score).toBe(0);
      expect(reconciled.evaluation.questionFeedback[1].verdict).toBe('Skipped');
      expect(reconciled.evaluation.questionFeedback[4].score).toBe(0);
      expect(reconciled.evaluation.questionFeedback[4].verdict).toBe('Skipped');
      // (85 + 0 + 75 + 80 + 0) / 5 = 48
      expect(reconciled.evaluation.overallScore).toBe(48);
      expect(reconciled.evaluation.readinessAssessment).toBe('Foundational');
    }
  });

  it('returns honest empty dashboard metrics with zero sessions and accurate aggregates with real sessions', () => {
    const emptyMetrics = computeMockInterviewDashboardMetrics([]);
    expect(emptyMetrics.totalInterviewsCompleted).toBe(0);
    expect(emptyMetrics.averageScore).toBeNull();
    expect(emptyMetrics.latestSession).toBeNull();
    expect(emptyMetrics.readinessAssessment.level).toBe('Not Assessed');
    expect(emptyMetrics.strongestCompetencies).toEqual([]);
    expect(emptyMetrics.areasRequiringImprovement).toEqual([]);

    const sessions: MockInterviewSessionRecord[] = [
      {
        sessionId: 'sess-2',
        uid: 'u1',
        category: 'Technical Interview',
        targetRole: 'Full Stack Developer',
        customRoleTitle: '',
        effectiveRole: 'Full Stack Developer',
        experienceLevel: 'Fresher',
        difficulty: 'Intermediate',
        questionCount: 5,
        answeredCount: 5,
        durationMinutes: 15,
        elapsedSeconds: 420,
        language: 'English',
        companyName: '',
        sourceResumeAnalysisId: null,
        sourceSkillGapAnalysisId: null,
        sourceSavedJobId: null,
        sourceSavedJobTitle: '',
        overallScore: 82,
        readinessAssessment: 'Ready',
        overallSummary: 'Strong round.',
        strongestCompetencies: ['React Architecture'],
        areasForImprovement: ['Database Indexing'],
        recommendedNextSteps: ['Study B-trees'],
        competencyScores: [
          { competency: 'React Architecture', score: 90, questionCount: 3 },
          { competency: 'Database Indexing', score: 58, questionCount: 2 },
        ],
        questionFeedback: [],
        advisoryNotice: MOCK_INTERVIEW_ADVISORY_NOTICE,
        createdAtMs: 2000,
        createdAt: Timestamp.fromMillis(2000),
      },
      {
        sessionId: 'sess-1',
        uid: 'u1',
        category: 'Technical Interview',
        targetRole: 'Full Stack Developer',
        customRoleTitle: '',
        effectiveRole: 'Full Stack Developer',
        experienceLevel: 'Fresher',
        difficulty: 'Beginner',
        questionCount: 5,
        answeredCount: 5,
        durationMinutes: 15,
        elapsedSeconds: 500,
        language: 'English',
        companyName: '',
        sourceResumeAnalysisId: null,
        sourceSkillGapAnalysisId: null,
        sourceSavedJobId: null,
        sourceSavedJobTitle: '',
        overallScore: 70,
        readinessAssessment: 'Developing',
        overallSummary: 'Good start.',
        strongestCompetencies: ['React Architecture'],
        areasForImprovement: [],
        recommendedNextSteps: ['Keep practicing'],
        competencyScores: [
          { competency: 'React Architecture', score: 78, questionCount: 3 },
          { competency: 'Database Indexing', score: 54, questionCount: 2 },
        ],
        questionFeedback: [],
        advisoryNotice: MOCK_INTERVIEW_ADVISORY_NOTICE,
        createdAtMs: 1000,
        createdAt: Timestamp.fromMillis(1000),
      },
    ];

    const populated = computeMockInterviewDashboardMetrics(sessions);
    expect(populated.totalInterviewsCompleted).toBe(2);
    expect(populated.averageScore).toBe(76);
    expect(populated.latestScoreDelta).toBe(12);
    expect(populated.readinessAssessment.level).toBe('Ready');
    expect(populated.strongestCompetencies[0]).toEqual({
      competency: 'React Architecture',
      averageScore: 84,
      attempts: 2,
    });
    expect(populated.areasRequiringImprovement[0]).toEqual({
      competency: 'Database Indexing',
      averageScore: 56,
      attempts: 2,
    });
  });

  it('builds resume and skill-gap grounded recommendations without inventing missing context', () => {
    const emptyRecs = buildResumeBasedInterviewRecommendations([], [], []);
    expect(emptyRecs).toEqual([]);

    const fakeResume: ResumeAnalysisRecord = {
      analysisId: 'res-1',
      uid: 'u1',
      fileName: 'Candidate_Resume.pdf',
      targetRole: 'Frontend Developer',
      results: {
        ...SYNTHETIC_GEMINI_ANALYSIS_RESULT,
        roleRelevanceScore: 80,
        resumeStructureScore: 82,
        projectExperienceScore: 78,
        overallScore: 80,
        technicalSkills: ['React', 'TypeScript', 'Tailwind CSS'],
        softSkills: ['Communication'],
        matchingSkills: ['React', 'TypeScript'],
        missingSkills: ['Testing'],
        educationSummary: 'B.Tech CSE',
        workExperience: [],
        projectExperience: ['Built TalentIQ SPA'],
        strengths: ['Clean UI'],
        weaknesses: ['Missing Jest metrics'],
        recommendations: [],
      },
    };

    const fakeGap: SkillGapAnalysisRecord = {
      analysisId: 'gap-1',
      uid: 'u1',
      sourceResumeAnalysisId: 'res-1',
      sourceFileName: 'Candidate_Resume.pdf',
      targetRole: 'Frontend Developer',
      coverageMetrics: {
        matchingCount: 2,
        missingCount: 1,
        technicalCount: 3,
        softCount: 1,
        coveragePercentage: 67,
        roleRelevanceScore: 80,
        overallResumeScore: 80,
      },
      evaluation: {
        summary: 'Focus on automated testing.',
        verificationDisclaimer: 'Advisory.',
        skillEvaluations: [
          {
            skillName: 'Automated Testing',
            skillCategory: 'Engineering Quality',
            importance: 'High',
            learningPriority: 'High',
            whyRelevant: 'Ensures UI reliability.',
            recommendedTopics: ['Vitest', 'Testing Library'],
            practicalExercise: 'Write integration tests.',
            estimatedDuration: '1 week',
          },
        ],
      },
    };

    const recs = buildResumeBasedInterviewRecommendations([fakeResume], [fakeGap], []);
    expect(recs).toHaveLength(2);
    expect(recs[0].suggestedCategory).toBe('Resume-Based Interview');
    expect(recs[0].suggestedRole).toBe('Frontend Developer');
    expect(recs[1].suggestedCategory).toBe('Role-Specific Interview');
    expect(recs[1].reason).toContain('Automated Testing');
  });
});
