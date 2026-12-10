import {
  MOCK_INTERVIEW_ROLES,
  MockInterviewCategory,
  MockInterviewDifficulty,
  MockInterviewReadinessLevel,
  MockInterviewRole,
  MockInterviewSessionRecord,
  ResumeAnalysisRecord,
  SkillGapAnalysisRecord,
} from '../types';

export interface CompetencyAggregateStat {
  competency: string;
  averageScore: number;
  attempts: number;
}

export interface PracticeRecommendation {
  id: string;
  title: string;
  reason: string;
  suggestedCategory: MockInterviewCategory;
  suggestedRole: MockInterviewRole;
  customRoleTitle: string;
  suggestedDifficulty: MockInterviewDifficulty;
  sourceResumeAnalysisId?: string | null;
  sourceSkillGapAnalysisId?: string | null;
}

export interface MockInterviewDashboardMetrics {
  totalInterviewsCompleted: number;
  averageScore: number | null;
  latestSession: MockInterviewSessionRecord | null;
  latestScoreDelta: number | null;
  readinessAssessment: {
    level: MockInterviewReadinessLevel | 'Not Assessed';
    summary: string;
  };
  strongestCompetencies: CompetencyAggregateStat[];
  areasRequiringImprovement: CompetencyAggregateStat[];
  recommendedPractice: PracticeRecommendation[];
}

export function mapTargetRoleToMockInterviewRole(roleString: string): {
  targetRole: MockInterviewRole;
  customRoleTitle: string;
} {
  const clean = roleString.trim();
  const matched = MOCK_INTERVIEW_ROLES.find(
    (r) => r !== 'Custom Job Role' && r.toLowerCase() === clean.toLowerCase(),
  );
  if (matched) {
    return { targetRole: matched, customRoleTitle: '' };
  }
  return {
    targetRole: 'Custom Job Role',
    customRoleTitle: clean || 'Software Developer',
  };
}

export function computeMockInterviewDashboardMetrics(
  sessions: MockInterviewSessionRecord[],
): MockInterviewDashboardMetrics {
  if (sessions.length === 0) {
    return {
      totalInterviewsCompleted: 0,
      averageScore: null,
      latestSession: null,
      latestScoreDelta: null,
      readinessAssessment: {
        level: 'Not Assessed',
        summary:
          'Complete your first AI mock interview to establish your readiness baseline and competency breakdown.',
      },
      strongestCompetencies: [],
      areasRequiringImprovement: [],
      recommendedPractice: [],
    };
  }

  const sorted = [...sessions].sort((a, b) => b.createdAtMs - a.createdAtMs);
  const totalInterviewsCompleted = sorted.length;
  const sumScore = sorted.reduce((acc, s) => acc + s.overallScore, 0);
  const averageScore = Math.round(sumScore / totalInterviewsCompleted);
  const latestSession = sorted[0];
  const previousSession = sorted.length > 1 ? sorted[1] : null;
  const latestScoreDelta = previousSession
    ? latestSession.overallScore - previousSession.overallScore
    : null;

  const recentWindow = sorted.slice(0, 3);
  const recentAvg = Math.round(
    recentWindow.reduce((acc, s) => acc + s.overallScore, 0) /
      recentWindow.length,
  );

  let level: MockInterviewReadinessLevel = 'Foundational';
  let summary =
    'Focus on structured examples and core fundamentals before attempting timed technical rounds.';
  if (recentAvg >= 75) {
    level = 'Ready';
    summary = `Consistent recent performance (${recentAvg}/100 across your last ${recentWindow.length} session${recentWindow.length === 1 ? '' : 's'}) indicates strong interview readiness.`;
  } else if (recentAvg >= 50) {
    level = 'Developing';
    summary = `Recent average of ${recentAvg}/100 shows solid foundation with targeted room to sharpen depth and clarity.`;
  }

  const competencyMap = new Map<
    string,
    { label: string; scoreTotal: number; attempts: number }
  >();

  for (const session of sorted) {
    for (const comp of session.competencyScores) {
      const key = comp.competency.trim().toLowerCase();
      if (!key) continue;
      const existing = competencyMap.get(key);
      if (existing) {
        existing.scoreTotal += comp.score;
        existing.attempts += 1;
      } else {
        competencyMap.set(key, {
          label: comp.competency.trim(),
          scoreTotal: comp.score,
          attempts: 1,
        });
      }
    }
  }

  const allCompetencies: CompetencyAggregateStat[] = Array.from(
    competencyMap.values(),
  ).map((entry) => ({
    competency: entry.label,
    averageScore: Math.round(entry.scoreTotal / entry.attempts),
    attempts: entry.attempts,
  }));

  const strongestCompetencies = [...allCompetencies]
    .filter((c) => c.averageScore >= 65)
    .sort((a, b) => b.averageScore - a.averageScore || b.attempts - a.attempts)
    .slice(0, 5);

  const areasRequiringImprovement = [...allCompetencies]
    .filter((c) => c.averageScore < 70)
    .sort((a, b) => a.averageScore - b.averageScore || b.attempts - a.attempts)
    .slice(0, 5);

  const recommendedPractice: PracticeRecommendation[] = [];
  const latestRoleMapped = mapTargetRoleToMockInterviewRole(
    latestSession.effectiveRole,
  );

  if (areasRequiringImprovement.length > 0) {
    const weakest = areasRequiringImprovement[0];
    recommendedPractice.push({
      id: 'practice-weakest-competency',
      title: `Strengthen ${weakest.competency}`,
      reason: `Your average score in ${weakest.competency} is ${weakest.averageScore}/100 across ${weakest.attempts} session${weakest.attempts === 1 ? '' : 's'}.`,
      suggestedCategory: 'Technical Interview',
      suggestedRole: latestRoleMapped.targetRole,
      customRoleTitle: latestRoleMapped.customRoleTitle,
      suggestedDifficulty: weakest.averageScore < 45 ? 'Beginner' : 'Intermediate',
    });
  }

  const practicedCategories = new Set(sorted.map((s) => s.category));
  if (!practicedCategories.has('HR and Behavioral Interview')) {
    recommendedPractice.push({
      id: 'practice-behavioral-balance',
      title: 'Add HR & Behavioral Practice',
      reason:
        'You have not completed an HR & Behavioral round yet; rehearse STAR ownership and communication examples.',
      suggestedCategory: 'HR and Behavioral Interview',
      suggestedRole: latestRoleMapped.targetRole,
      customRoleTitle: latestRoleMapped.customRoleTitle,
      suggestedDifficulty: 'Intermediate',
    });
  } else if (
    latestSession.difficulty === 'Beginner' &&
    latestSession.overallScore >= 75
  ) {
    recommendedPractice.push({
      id: 'practice-step-up-difficulty',
      title: `Step Up to Intermediate (${latestSession.effectiveRole})`,
      reason: `You scored ${latestSession.overallScore}/100 at Beginner difficulty; challenge yourself with deeper trade-offs.`,
      suggestedCategory: latestSession.category,
      suggestedRole: latestRoleMapped.targetRole,
      customRoleTitle: latestRoleMapped.customRoleTitle,
      suggestedDifficulty: 'Intermediate',
    });
  } else if (
    latestSession.difficulty === 'Intermediate' &&
    latestSession.overallScore >= 80
  ) {
    recommendedPractice.push({
      id: 'practice-advanced-round',
      title: `Advance to Hard Mode (${latestSession.effectiveRole})`,
      reason: `Strong ${latestSession.overallScore}/100 performance qualifies you for Advanced architecture and edge-case questioning.`,
      suggestedCategory: latestSession.category,
      suggestedRole: latestRoleMapped.targetRole,
      customRoleTitle: latestRoleMapped.customRoleTitle,
      suggestedDifficulty: 'Advanced',
    });
  }

  return {
    totalInterviewsCompleted,
    averageScore,
    latestSession,
    latestScoreDelta,
    readinessAssessment: {
      level,
      summary,
    },
    strongestCompetencies,
    areasRequiringImprovement,
    recommendedPractice,
  };
}

export function buildResumeBasedInterviewRecommendations(
  resumes: ResumeAnalysisRecord[],
  skillGaps: SkillGapAnalysisRecord[],
  sessions: MockInterviewSessionRecord[],
): PracticeRecommendation[] {
  if (resumes.length === 0) {
    return [];
  }

  const latestResume = resumes[0];
  const roleMapped = mapTargetRoleToMockInterviewRole(latestResume.targetRole);
  const matchingSkillGap = skillGaps.find(
    (gap) => gap.sourceResumeAnalysisId === latestResume.analysisId,
  ) ?? skillGaps[0];

  const recommendations: PracticeRecommendation[] = [];
  const hasResumeSession = sessions.some(
    (s) =>
      s.category === 'Resume-Based Interview' &&
      s.sourceResumeAnalysisId === latestResume.analysisId,
  );

  recommendations.push({
    id: `resume-rec-${latestResume.analysisId}`,
    title: hasResumeSession
      ? `Refresh Resume Defense · ${latestResume.targetRole}`
      : `Resume-Based Interview · ${latestResume.targetRole}`,
    reason: `Grounded in ${latestResume.fileName} (${latestResume.results.technicalSkills.slice(0, 4).join(', ') || 'evidenced skills'}).`,
    suggestedCategory: 'Resume-Based Interview',
    suggestedRole: roleMapped.targetRole,
    customRoleTitle: roleMapped.customRoleTitle,
    suggestedDifficulty:
      latestResume.results.overallScore >= 75 ? 'Intermediate' : 'Beginner',
    sourceResumeAnalysisId: latestResume.analysisId,
    sourceSkillGapAnalysisId: matchingSkillGap?.analysisId ?? null,
  });

  if (matchingSkillGap && matchingSkillGap.evaluation.skillEvaluations.length > 0) {
    const topMissing = matchingSkillGap.evaluation.skillEvaluations
      .slice(0, 3)
      .map((s) => s.skillName)
      .join(', ');
    recommendations.push({
      id: `gap-rec-${matchingSkillGap.analysisId}`,
      title: `Target Skill Gaps · ${matchingSkillGap.targetRole}`,
      reason: `Address ${matchingSkillGap.coverageMetrics.missingCount} unverified competencies (${topMissing}) identified in your Skill Gap report.`,
      suggestedCategory: 'Role-Specific Interview',
      suggestedRole: roleMapped.targetRole,
      customRoleTitle: roleMapped.customRoleTitle,
      suggestedDifficulty: 'Intermediate',
      sourceResumeAnalysisId: latestResume.analysisId,
      sourceSkillGapAnalysisId: matchingSkillGap.analysisId,
    });
  }

  return recommendations;
}
