import type {
  AssessmentConfig,
  AssessmentDifficulty,
} from '../schemas/assessmentSchema.ts';
import type {
  AssessmentReportRecord,
  AssessmentSessionRecord,
} from '../types/index.ts';

export interface AssessmentDashboardStats {
  totalAssessmentsAttempted: number;
  completedAssessmentsCount: number;
  averageScorePercentage: number | null;
  overallAccuracyPercentage: number | null;
  averageResponseTimeSec: number | null;
  bestPerformingSubject: string | null;
  weakestSubject: string | null;
  unfinishedSessions: AssessmentSessionRecord[];
  recommendedPracticeTopics: Array<{
    topic: string;
    category: string;
    reason: string;
    suggestedDifficulty: AssessmentDifficulty;
    accuracyPct: number | null;
  }>;
  subjectPerformance: Array<{
    subject: string;
    attempts: number;
    averageAccuracyPct: number;
    averageScorePct: number;
  }>;
}

export function computeAssessmentDashboardStats(
  sessions: AssessmentSessionRecord[],
  reports: AssessmentReportRecord[],
): AssessmentDashboardStats {
  const unfinishedSessions = [...sessions]
    .filter((s) => s.status === 'in_progress')
    .sort((a, b) => (b.updatedAtMs || b.startedAtMs) - (a.updatedAtMs || a.startedAtMs));

  const completedSessionsCount = sessions.filter(
    (s) => s.status === 'submitted' || s.status === 'expired',
  ).length;

  const completedReports = [...reports]
    .filter(
      (r) =>
        Boolean(r?.metrics) &&
        typeof r.metrics.scorePercentage === 'number' &&
        Boolean(r.config?.category),
    )
    .sort((a, b) => b.submittedAtMs - a.submittedAtMs);
  const completedCount = Math.max(completedReports.length, completedSessionsCount);
  const totalAssessmentsAttempted = sessions.length;

  if (completedReports.length === 0) {
    return {
      totalAssessmentsAttempted,
      completedAssessmentsCount: completedCount,
      averageScorePercentage: null,
      overallAccuracyPercentage: null,
      averageResponseTimeSec: null,
      bestPerformingSubject: null,
      weakestSubject: null,
      unfinishedSessions,
      recommendedPracticeTopics: [],
      subjectPerformance: [],
    };
  }

  let scoreSum = 0;
  let totalAttemptedQuestions = 0;
  let totalCorrectQuestions = 0;
  let weightedResponseTimeSum = 0;

  const subjectMap = new Map<
    string,
    { attempts: number; scoreSum: number; attempted: number; correct: number }
  >();
  const topicAggMap = new Map<
    string,
    {
      topic: string;
      category: string;
      attempted: number;
      correct: number;
      incorrect: number;
      unanswered: number;
      lastDifficulty: AssessmentDifficulty;
    }
  >();

  for (const r of completedReports) {
    const m = r.metrics;
    scoreSum += m.scorePercentage;
    totalAttemptedQuestions += m.attemptedCount;
    totalCorrectQuestions += m.correctCount;
    weightedResponseTimeSum += m.averageResponseTimeSec * Math.max(1, m.attemptedCount);

    const subjKey = r.config.category;
    const subj = subjectMap.get(subjKey) ?? {
      attempts: 0,
      scoreSum: 0,
      attempted: 0,
      correct: 0,
    };
    subj.attempts += 1;
    subj.scoreSum += m.scorePercentage;
    subj.attempted += m.attemptedCount;
    subj.correct += m.correctCount;
    subjectMap.set(subjKey, subj);

    for (const tb of m.topicBreakdown) {
      const prev = topicAggMap.get(tb.topic) ?? {
        topic: tb.topic,
        category: tb.category,
        attempted: 0,
        correct: 0,
        incorrect: 0,
        unanswered: 0,
        lastDifficulty: r.config.difficulty,
      };
      prev.attempted += tb.attempted;
      prev.correct += tb.correct;
      prev.incorrect += tb.incorrect;
      prev.unanswered += tb.unanswered;
      prev.lastDifficulty = r.config.difficulty;
      topicAggMap.set(tb.topic, prev);
    }
  }

  const averageScorePercentage =
    Math.round((scoreSum / completedReports.length) * 10) / 10;

  const overallAccuracyPercentage =
    totalAttemptedQuestions > 0
      ? Math.round((totalCorrectQuestions / totalAttemptedQuestions) * 1000) / 10
      : 0;

  const averageResponseTimeSec =
    totalAttemptedQuestions > 0
      ? Math.round((weightedResponseTimeSum / totalAttemptedQuestions) * 10) / 10
      : 0;

  const subjectPerformance = Array.from(subjectMap.entries())
    .map(([subject, s]) => ({
      subject,
      attempts: s.attempts,
      averageScorePct: Math.round((s.scoreSum / s.attempts) * 10) / 10,
      averageAccuracyPct:
        s.attempted > 0 ? Math.round((s.correct / s.attempted) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.averageAccuracyPct - a.averageAccuracyPct);

  const bestPerformingSubject =
    subjectPerformance.length > 0 ? subjectPerformance[0].subject : null;
  const weakestSubject =
    subjectPerformance.length > 1
      ? subjectPerformance[subjectPerformance.length - 1].subject
      : subjectPerformance.length === 1 && subjectPerformance[0].averageAccuracyPct < 70
        ? subjectPerformance[0].subject
        : null;

  const recommendedPracticeTopics = Array.from(topicAggMap.values())
    .map((t) => {
      const accuracyPct =
        t.attempted > 0 ? Math.round((t.correct / t.attempted) * 1000) / 10 : null;
      return {
        ...t,
        accuracyPct,
      };
    })
    .filter((t) => t.accuracyPct === null || t.accuracyPct < 75 || t.incorrect > 0)
    .sort((a, b) => (a.accuracyPct ?? -1) - (b.accuracyPct ?? -1) || b.incorrect - a.incorrect)
    .slice(0, 6)
    .map((t) => ({
      topic: t.topic,
      category: t.category,
      accuracyPct: t.accuracyPct,
      suggestedDifficulty:
        (t.accuracyPct ?? 0) < 45 ? 'Beginner' : t.lastDifficulty,
      reason:
        t.accuracyPct === null
          ? `Previously skipped in ${t.category}; drill untried fundamentals.`
          : `${t.accuracyPct}% accuracy across ${t.attempted} attempted question(s) (${t.incorrect} missed).`,
    }));

  return {
    totalAssessmentsAttempted,
    completedAssessmentsCount: completedCount,
    averageScorePercentage,
    overallAccuracyPercentage,
    averageResponseTimeSec,
    bestPerformingSubject,
    weakestSubject,
    unfinishedSessions,
    recommendedPracticeTopics,
    subjectPerformance,
  };
}

export function buildPracticeConfigFromWeakTopics(params: {
  topics: string[];
  category: AssessmentConfig['category'];
  targetRole: string;
  difficulty?: AssessmentDifficulty;
}): Partial<AssessmentConfig> {
  return {
    category: params.category,
    selectedTopics: params.topics.slice(0, 10),
    targetRole: params.targetRole,
    difficulty: params.difficulty ?? 'Intermediate',
    mode: 'Practice',
    questionCount: 10,
    durationMinutes: 15,
    negativeMarkingEnabled: false,
  };
}
