import type {
  PlacementReadinessAiInsights,
  PlacementReadinessInsightRequest,
  ReadinessDimensionId,
  ReadinessDimensionStatus,
  ReadinessDimensionSummary,
  ReadinessTier,
} from '../schemas/placementReadinessSchema.ts';
import { TECHNICAL_MCQ_TOPICS } from '../schemas/assessmentSchema.ts';
import type {
  AssessmentReportRecord,
  AssessmentSessionRecord,
  AssessmentStudyPlanRecord,
  CampusPlacementDriveRecord,
  ExternalTrackedApplicationRecord,
  JobApplicationRecord,
  JobMatchAnalysisRecord,
  LearningRoadmapProgressRecord,
  LearningRoadmapRecord,
  MockInterviewSessionRecord,
  ResumeAnalysisRecord,
  SavedExternalJobRecord,
  SavedJobRecord,
  SkillGapAnalysisRecord,
  UniversalStudentProfileRecord,
} from '../types/index.ts';
import { computeAssessmentDashboardStats } from './assessmentAnalytics.ts';
import { computeMockInterviewDashboardMetrics } from './mockInterviewAnalytics.ts';
import { computeRoadmapProgress } from './roadmapProgress.ts';
import { ROUTES } from './routes.ts';
import {
  reconcileSkillGapDataset,
  reconcileSkillGapForReport,
} from './skillCoverage.ts';

export interface PlacementReadinessInputBundle {
  resumes: ResumeAnalysisRecord[];
  skillGaps: SkillGapAnalysisRecord[];
  roadmaps: LearningRoadmapRecord[];
  roadmapProgressMap: Record<string, LearningRoadmapProgressRecord>;
  assessmentSessions: AssessmentSessionRecord[];
  assessmentReports: AssessmentReportRecord[];
  assessmentStudyPlans: AssessmentStudyPlanRecord[];
  mockInterviews: MockInterviewSessionRecord[];
  jobMatches: JobMatchAnalysisRecord[];
  savedInternalJobs: SavedJobRecord[];
  savedExternalJobs: SavedExternalJobRecord[];
  internalApplications: JobApplicationRecord[];
  externalApplications: ExternalTrackedApplicationRecord[];
  universalProfile: UniversalStudentProfileRecord | null;
  openCampusDrives: CampusPlacementDriveRecord[];
}

export interface ReadinessBottleneckItem {
  id: string;
  severity: 'critical' | 'moderate' | 'info';
  title: string;
  detail: string;
  actionLabel: string;
  actionPath: string;
}

export interface ReadinessPriorityAction {
  id: string;
  priorityRank: number;
  title: string;
  rationale: string;
  dimensionId: ReadinessDimensionId;
  actionLabel: string;
  actionPath: string;
}

export interface RoleAlignmentSummary {
  primaryTargetRole: string;
  observedRoles: Array<{ role: string; sources: string[] }>;
  isAlignedAcrossModules: boolean;
  alignmentNote: string;
}

export interface CareerReadinessReport {
  primaryTargetRole: string;
  overallReadinessScore: number | null;
  signalCoveragePct: number;
  startedDimensionsCount: number;
  totalDimensionsCount: number;
  readinessTier: ReadinessTier;
  readinessSummary: string;
  dimensions: ReadinessDimensionSummary[];
  roleAlignment: RoleAlignmentSummary;
  bottlenecks: ReadinessBottleneckItem[];
  priorityActions: ReadinessPriorityAction[];
  evidencedSkills: string[];
  missingRoleSkills: string[];
  weakAssessmentTopics: string[];
  interviewImprovementAreas: string[];
  aiRequestPayload: PlacementReadinessInsightRequest;
  statsHighlights: {
    latestResumeScore: number | null;
    skillCoveragePct: number | null;
    roadmapProgressPct: number | null;
    technicalAvgScore: number | null;
    aptitudeAvgScore: number | null;
    mockInterviewAvgScore: number | null;
    jobMatchAvgScore: number | null;
    totalSavedOpportunities: number;
    totalSubmittedApplications: number;
    pendingAssessmentsCount: number;
    eligibleCampusDrivesCount: number;
  };
}

export const DIMENSION_WEIGHTS: Record<ReadinessDimensionId, number> = {
  resume_quality: 20,
  skill_coverage: 15,
  roadmap_completion: 15,
  technical_assessments: 15,
  aptitude_assessments: 15,
  mock_interviews: 10,
  job_readiness: 10,
};

const TECHNICAL_TOPIC_LOWER_SET = new Set(
  TECHNICAL_MCQ_TOPICS.map((t) => t.toLowerCase()),
);

function classifyStatus(score: number | null): ReadinessDimensionStatus {
  if (score === null) return 'not_started';
  if (score >= 75) return 'strong';
  if (score >= 55) return 'moderate';
  return 'needs_attention';
}

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function normalizeRoleKey(role: string): string {
  return role
    .trim()
    .toLowerCase()
    .replace(/\b(engineer|developer|intern|fresher|associate)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function isTechnicalAssessmentTopic(category: string, topic: string): boolean {
  if (category === 'Technical MCQs') return true;
  if (
    category === 'Quantitative Aptitude' ||
    category === 'Logical Reasoning' ||
    category === 'Verbal Ability' ||
    category === 'Data Interpretation'
  ) {
    return false;
  }
  const lower = topic.trim().toLowerCase();
  if (TECHNICAL_TOPIC_LOWER_SET.has(lower)) return true;
  return /\b(python|java|c\+\+|react|sql|dbms|oop|object-oriented|data structures|operating|network|software|machine learning|artificial|cloud|rest|api|html|css|excel|power bi)\b/i.test(
    lower,
  );
}

function computeUniversalProfileCompleteness(
  profile: UniversalStudentProfileRecord | null,
): number {
  if (!profile) return 0;
  let points = 0;
  if (profile.fullName.trim().length >= 2) points += 15;
  if (profile.university.trim().length >= 2) points += 15;
  if (profile.degreeSpecialization.trim().length >= 2) points += 10;
  if (profile.cgpa !== null && profile.cgpa > 0) points += 10;
  if (profile.technicalSkills.length >= 3) points += 15;
  if (profile.academicProjects.length >= 1) points += 15;
  if (profile.preferredRoles.length >= 1) points += 10;
  if (profile.githubUrl.trim() || profile.portfolioUrl.trim() || profile.linkedInUrl.trim()) {
    points += 10;
  }
  return Math.min(100, points);
}

export function computeCareerReadinessReport(
  input: PlacementReadinessInputBundle,
): CareerReadinessReport {
  const resumes = [...input.resumes];
  const latestResume = resumes[0] ?? null;

  // 1. Resume Quality
  let resumeScore: number | null = null;
  let resumeFacts: ReadinessDimensionSummary['facts'] = [];
  let resumeHeadline = 'No resume analyzed yet';
  let resumeSummary =
    'Upload a PDF resume in Resume Analyzer to establish your role relevance, structure, and project quality baseline.';

  if (latestResume) {
    resumeScore = clampScore(latestResume.results.overallScore);
    const bestResumeScore = resumes.reduce(
      (max, r) => Math.max(max, clampScore(r.results.overallScore)),
      0,
    );
    resumeHeadline = `${resumeScore}/100 latest · ${latestResume.targetRole}`;
    resumeSummary = `Latest scan (${latestResume.fileName}) scored ${resumeScore}/100 with ${latestResume.results.technicalSkills.length} evidenced technical skills.`;
    resumeFacts = [
      { label: 'Role Relevance', value: `${Math.round(latestResume.results.roleRelevanceScore)}/100` },
      { label: 'Structure', value: `${Math.round(latestResume.results.resumeStructureScore)}/100` },
      { label: 'Projects', value: `${Math.round(latestResume.results.projectExperienceScore)}/100` },
      { label: 'Best Saved Score', value: `${bestResumeScore}/100 (${resumes.length} scans)` },
    ];
  }

  // 2. Role-Specific Skill Coverage
  const latestSkillGap = input.skillGaps[0] ?? null;
  let skillCoverageScore: number | null = null;
  let skillCoverageFacts: ReadinessDimensionSummary['facts'] = [];
  let skillCoverageHeadline = 'No skill gap analysis saved yet';
  let skillCoverageSummary =
    'Run Skill Gap Analysis from a saved resume to benchmark matched competencies against missing target-role requirements.';
  let missingRoleSkills: string[] = [];

  if (latestSkillGap) {
    const linkedResume =
      resumes.find((r) => r.analysisId === latestSkillGap.sourceResumeAnalysisId) ??
      latestResume;
    const reconciledMetrics = linkedResume
      ? reconcileSkillGapDataset({
          analysis: linkedResume.results,
          evaluation: latestSkillGap.evaluation,
        }).inventory.metrics
      : reconcileSkillGapForReport({
          metrics: latestSkillGap.coverageMetrics,
          matchingSkills: [],
          missingSkills: [],
          evaluation: latestSkillGap.evaluation,
        }).metrics;

    const coveragePct = reconciledMetrics.coveragePercentage;
    const matchedCount = reconciledMetrics.matchingCount;
    const missingCount = reconciledMetrics.missingCount;

    skillCoverageScore = clampScore(coveragePct);
    missingRoleSkills = latestSkillGap.evaluation.skillEvaluations
      .slice(0, 15)
      .map((s) => s.skillName);

    const criticalCount = latestSkillGap.evaluation.skillEvaluations.filter(
      (s) => s.importance === 'Critical',
    ).length;

    skillCoverageHeadline = `${skillCoverageScore}% coverage · ${matchedCount} matched / ${missingCount} unverified`;
    skillCoverageSummary = `Target role ${latestSkillGap.targetRole} shows ${matchedCount} evidenced competencies and ${missingCount} unverified role skills (${criticalCount} critical).`;
    skillCoverageFacts = [
      { label: 'Matched Skills', value: String(matchedCount) },
      { label: 'Unverified Skills', value: String(missingCount) },
      { label: 'Critical Priority', value: String(criticalCount) },
      { label: 'Target Role', value: latestSkillGap.targetRole },
    ];
  }

  // 3. Learning Roadmap Completion
  const latestRoadmap = input.roadmaps[0] ?? null;
  const activeStudyPlans = input.assessmentStudyPlans;
  let roadmapScore: number | null = null;
  let roadmapFacts: ReadinessDimensionSummary['facts'] = [];
  let roadmapHeadline = 'No learning roadmap or study plan started';
  let roadmapSummary =
    'Generate a personalized Learning Roadmap or Assessment Prep Plan to convert identified skill gaps into tracked daily milestones.';

  let mainRoadmapPct: number | null = null;
  let completedTasks = 0;
  let totalTasks = 0;

  if (latestRoadmap) {
    const prog = computeRoadmapProgress(
      latestRoadmap.roadmap,
      input.roadmapProgressMap[latestRoadmap.roadmapId] ?? null,
    );
    mainRoadmapPct = prog.overallProgressPercentage;
    completedTasks = prog.completedTasksCount;
    totalTasks = prog.totalTasksCount;
  }

  let studyPlanPct: number | null = null;
  let completedStudyDays = 0;
  let totalStudyDays = 0;
  if (activeStudyPlans.length > 0) {
    for (const sp of activeStudyPlans) {
      completedStudyDays += sp.completedDays.length;
      totalStudyDays += Math.max(1, sp.durationDays);
    }
    studyPlanPct = Math.round((completedStudyDays / totalStudyDays) * 100);
  }

  if (mainRoadmapPct !== null && studyPlanPct !== null) {
    roadmapScore = clampScore(mainRoadmapPct * 0.75 + studyPlanPct * 0.25);
    roadmapHeadline = `${roadmapScore}% combined (${mainRoadmapPct}% roadmap · ${studyPlanPct}% prep)`;
    roadmapSummary = `Completed ${completedTasks}/${totalTasks} roadmap days plus ${completedStudyDays}/${totalStudyDays} assessment improvement days.`;
  } else if (mainRoadmapPct !== null) {
    roadmapScore = clampScore(mainRoadmapPct);
    roadmapHeadline = `${roadmapScore}% complete · ${completedTasks}/${totalTasks} days`;
    roadmapSummary = `Active Learning Roadmap for ${latestRoadmap?.targetRole ?? 'your target role'} is ${roadmapScore}% complete.`;
  } else if (studyPlanPct !== null) {
    roadmapScore = clampScore(studyPlanPct);
    roadmapHeadline = `${roadmapScore}% study plan progress · ${completedStudyDays}/${totalStudyDays} days`;
    roadmapSummary = `Completed ${completedStudyDays} of ${totalStudyDays} scheduled assessment remediation study days.`;
  }

  if (roadmapScore !== null) {
    roadmapFacts = [
      ...(mainRoadmapPct !== null
        ? [
            { label: 'Skill Roadmap', value: `${mainRoadmapPct}% (${completedTasks}/${totalTasks} days)` },
          ]
        : []),
      ...(studyPlanPct !== null
        ? [
            { label: 'Assessment Prep Plans', value: `${studyPlanPct}% (${completedStudyDays}/${totalStudyDays} days)` },
          ]
        : []),
      { label: 'Saved Roadmaps', value: String(input.roadmaps.length) },
    ];
  }

  // 4 & 5. Technical Assessment Performance vs Aptitude Assessment Performance
  const assessmentStats = computeAssessmentDashboardStats(
    input.assessmentSessions,
    input.assessmentReports,
  );

  let techTotalQuestions = 0;
  let techAttempted = 0;
  let techCorrect = 0;
  let techScoreWeightedSum = 0;
  let techWeight = 0;
  let techTimeSum = 0;
  const techTopics: Array<{ topic: string; accuracyPct: number }> = [];

  let aptTotalQuestions = 0;
  let aptAttempted = 0;
  let aptCorrect = 0;
  let aptScoreWeightedSum = 0;
  let aptWeight = 0;
  let aptTimeSum = 0;
  const aptTopics: Array<{ topic: string; accuracyPct: number }> = [];
  const aptSubScoresByCategory = new Map<string, { correct: number; attempted: number }>();

  for (const report of input.assessmentReports) {
    const cat = report.config.category;
    const breakdown = report.metrics.topicBreakdown ?? [];

    if (breakdown.length === 0) {
      const isTech = cat === 'Technical MCQs';
      if (isTech) {
        techTotalQuestions += report.metrics.totalQuestions;
        techAttempted += report.metrics.attemptedCount;
        techCorrect += report.metrics.correctCount;
        techScoreWeightedSum += report.metrics.scorePercentage * Math.max(1, report.metrics.totalQuestions);
        techWeight += Math.max(1, report.metrics.totalQuestions);
        techTimeSum += report.metrics.averageResponseTimeSec * Math.max(1, report.metrics.attemptedCount);
      } else if (cat !== 'Mixed Placement Test') {
        aptTotalQuestions += report.metrics.totalQuestions;
        aptAttempted += report.metrics.attemptedCount;
        aptCorrect += report.metrics.correctCount;
        aptScoreWeightedSum += report.metrics.scorePercentage * Math.max(1, report.metrics.totalQuestions);
        aptWeight += Math.max(1, report.metrics.totalQuestions);
        aptTimeSum += report.metrics.averageResponseTimeSec * Math.max(1, report.metrics.attemptedCount);
      }
      continue;
    }

    for (const tb of breakdown) {
      const topicCat = tb.category || cat;
      const isTech = isTechnicalAssessmentTopic(topicCat, tb.topic);
      if (isTech) {
        techTotalQuestions += tb.total;
        techAttempted += tb.attempted;
        techCorrect += tb.correct;
        const topicScorePct = tb.total > 0 ? (tb.correct / tb.total) * 100 : 0;
        techScoreWeightedSum += topicScorePct * Math.max(1, tb.total);
        techWeight += Math.max(1, tb.total);
        techTimeSum += tb.avgTimeSec * Math.max(1, tb.attempted);
        techTopics.push({ topic: tb.topic, accuracyPct: tb.accuracyPct });
      } else {
        aptTotalQuestions += tb.total;
        aptAttempted += tb.attempted;
        aptCorrect += tb.correct;
        const topicScorePct = tb.total > 0 ? (tb.correct / tb.total) * 100 : 0;
        aptScoreWeightedSum += topicScorePct * Math.max(1, tb.total);
        aptWeight += Math.max(1, tb.total);
        aptTimeSum += tb.avgTimeSec * Math.max(1, tb.attempted);
        aptTopics.push({ topic: tb.topic, accuracyPct: tb.accuracyPct });

        const subKey =
          topicCat === 'Mixed Placement Test' ? 'Quantitative Aptitude' : topicCat;
        const prev = aptSubScoresByCategory.get(subKey) ?? { correct: 0, attempted: 0 };
        prev.correct += tb.correct;
        prev.attempted += tb.attempted;
        aptSubScoresByCategory.set(subKey, prev);
      }
    }
  }

  let techAvgScore: number | null = null;
  let techFacts: ReadinessDimensionSummary['facts'] = [];
  let techHeadline = 'No technical assessment completed yet';
  let techSummary =
    'Complete a Technical MCQs or Mixed Placement assessment to verify core CS, DSA, SQL, and language mastery under timed conditions.';

  if (techTotalQuestions > 0) {
    const accuracyPct =
      techAttempted > 0 ? Math.round((techCorrect / techAttempted) * 100) : 0;
    const rawScorePct = techWeight > 0 ? Math.round(techScoreWeightedSum / techWeight) : 0;
    techAvgScore = clampScore(rawScorePct);
    const avgSec = techAttempted > 0 ? Math.round(techTimeSum / techAttempted) : 0;
    const weakTech = techTopics
      .filter((t) => t.accuracyPct < 70)
      .sort((a, b) => a.accuracyPct - b.accuracyPct)
      .slice(0, 2)
      .map((t) => t.topic);

    techHeadline = `${techAvgScore}% score · ${accuracyPct}% accuracy (${techTotalQuestions} Qs)`;
    techSummary =
      weakTech.length > 0
        ? `Scored ${techAvgScore}% across ${techTotalQuestions} technical questions; focus revision on ${weakTech.join(', ')}.`
        : `Consistent ${techAvgScore}% score and ${accuracyPct}% accuracy across ${techTotalQuestions} verified technical questions.`;
    techFacts = [
      { label: 'Questions Tested', value: String(techTotalQuestions) },
      { label: 'Technical Accuracy', value: `${accuracyPct}%` },
      { label: 'Avg Response Speed', value: `${avgSec}s/q` },
      { label: 'Weak Focus', value: weakTech[0] ?? 'None flagged' },
    ];
  }

  let aptAvgScore: number | null = null;
  let aptFacts: ReadinessDimensionSummary['facts'] = [];
  let aptHeadline = 'No aptitude assessment completed yet';
  let aptSummary =
    'Practice Quantitative Aptitude, Logical Reasoning, Verbal Ability, or Data Interpretation to benchmark placement screening speed.';

  if (aptTotalQuestions > 0) {
    const accuracyPct =
      aptAttempted > 0 ? Math.round((aptCorrect / aptAttempted) * 100) : 0;
    const rawScorePct = aptWeight > 0 ? Math.round(aptScoreWeightedSum / aptWeight) : 0;
    aptAvgScore = clampScore(rawScorePct);
    const avgSec = aptAttempted > 0 ? Math.round(aptTimeSum / aptAttempted) : 0;
    const weakApt = aptTopics
      .filter((t) => t.accuracyPct < 70)
      .sort((a, b) => a.accuracyPct - b.accuracyPct)
      .slice(0, 2)
      .map((t) => t.topic);

    const catBreakdownStr = Array.from(aptSubScoresByCategory.entries())
      .map(
        ([k, v]) =>
          `${k.split(' ')[0]} ${v.attempted > 0 ? Math.round((v.correct / v.attempted) * 100) : 0}%`,
      )
      .slice(0, 3)
      .join(' · ');

    aptHeadline = `${aptAvgScore}% score · ${accuracyPct}% accuracy (${aptTotalQuestions} Qs)`;
    aptSummary =
      weakApt.length > 0
        ? `Scored ${aptAvgScore}% across ${aptTotalQuestions} aptitude items; drill ${weakApt.join(', ')} to raise timed screening odds.`
        : `Strong ${aptAvgScore}% across ${aptTotalQuestions} aptitude questions (${catBreakdownStr || 'balanced tracks'}).`;
    aptFacts = [
      { label: 'Aptitude Items', value: String(aptTotalQuestions) },
      { label: 'Accuracy', value: `${accuracyPct}%` },
      { label: 'Avg Pace', value: `${avgSec}s/q` },
      { label: 'Pending Sessions', value: String(assessmentStats.unfinishedSessions.length) },
    ];
  }

  // 6. Mock Interview Performance
  const interviewMetrics = computeMockInterviewDashboardMetrics(input.mockInterviews);
  let interviewScore: number | null = null;
  let interviewFacts: ReadinessDimensionSummary['facts'] = [];
  let interviewHeadline = 'No AI mock interview completed yet';
  let interviewSummary =
    'Complete a Technical, Behavioral, or Resume-Based mock interview to benchmark communication clarity and problem-solving depth.';

  if (interviewMetrics.totalInterviewsCompleted > 0 && interviewMetrics.averageScore !== null) {
    interviewScore = clampScore(interviewMetrics.averageScore);
    const categoriesCount = new Set(input.mockInterviews.map((s) => s.category)).size;
    interviewHeadline = `${interviewScore}/100 avg · ${interviewMetrics.readinessAssessment.level} (${interviewMetrics.totalInterviewsCompleted} runs)`;
    interviewSummary = interviewMetrics.readinessAssessment.summary;
    interviewFacts = [
      { label: 'Sessions Completed', value: String(interviewMetrics.totalInterviewsCompleted) },
      { label: 'Readiness Tier', value: interviewMetrics.readinessAssessment.level },
      { label: 'Track Diversity', value: `${categoriesCount} category(s)` },
      {
        label: 'Priority Competency',
        value:
          interviewMetrics.areasRequiringImprovement[0]?.competency ??
          'Balanced across rubric',
      },
    ];
  }

  // 7. Job Match & Application Readiness
  const matches = input.jobMatches;
  const totalSavedOpportunities =
    input.savedInternalJobs.length + input.savedExternalJobs.length;
  const totalSubmittedApplications =
    input.internalApplications.length + input.externalApplications.length;
  const profileCompletenessPct = computeUniversalProfileCompleteness(
    input.universalProfile,
  );
  const hasStartedJobModule =
    matches.length > 0 ||
    totalSavedOpportunities > 0 ||
    totalSubmittedApplications > 0 ||
    profileCompletenessPct >= 25;

  let jobMatchAvgScore: number | null = null;
  let jobReadinessScore: number | null = null;
  let jobFacts: ReadinessDimensionSummary['facts'] = [];
  let jobHeadline = 'No job matches, profile, or applications recorded';
  let jobSummary =
    'Run AI Job Matching against published openings, complete your Universal Student Profile, and track applications to verify market readiness.';

  if (matches.length > 0) {
    const topMatches = [...matches]
      .sort((a, b) => b.compatibilityScore - a.compatibilityScore)
      .slice(0, 5);
    jobMatchAvgScore = clampScore(
      topMatches.reduce((acc, m) => acc + m.compatibilityScore, 0) / topMatches.length,
    );
  }

  const positiveApps = input.internalApplications.filter((a) =>
    [
      'shortlisted',
      'interviewing',
      'selected',
      'under review',
      'assessment',
      'interview',
      'offer',
    ].includes(a.status.toLowerCase()),
  ).length;

  if (hasStartedJobModule) {
    const activitySubscore = Math.min(
      100,
      (totalSavedOpportunities > 0 ? 35 : 0) +
        (totalSubmittedApplications > 0 ? 45 : 0) +
        (positiveApps > 0 ? 20 : 0),
    );

    if (jobMatchAvgScore !== null) {
      jobReadinessScore = clampScore(
        jobMatchAvgScore * 0.5 +
          profileCompletenessPct * 0.25 +
          activitySubscore * 0.25,
      );
      jobHeadline = `${jobReadinessScore}/100 composite · ${jobMatchAvgScore}% top AI job fit`;
      jobSummary = `${matches.length} AI role match scan(s), ${totalSubmittedApplications} application(s), and ${profileCompletenessPct}% universal profile completeness.`;
    } else {
      jobReadinessScore = clampScore(
        profileCompletenessPct * 0.55 + activitySubscore * 0.45,
      );
      jobHeadline = `${jobReadinessScore}/100 pipeline · ${totalSavedOpportunities} saved / ${totalSubmittedApplications} applied`;
      jobSummary =
        'Pipeline activity recorded; run AI Job Matching to benchmark resume-to-opening compatibility scores.';
    }

    jobFacts = [
      {
        label: 'Top AI Job Match',
        value: jobMatchAvgScore !== null ? `${jobMatchAvgScore}% avg` : 'Not scanned yet',
      },
      { label: 'Universal Profile', value: `${profileCompletenessPct}% complete` },
      { label: 'Saved Roles', value: String(totalSavedOpportunities) },
      {
        label: 'Applications',
        value: `${totalSubmittedApplications} (${positiveApps} advancing)`,
      },
    ];
  }

  const dimensions: ReadinessDimensionSummary[] = [
    {
      id: 'resume_quality',
      label: 'Resume Quality',
      weightPct: DIMENSION_WEIGHTS.resume_quality,
      score: resumeScore,
      status: classifyStatus(resumeScore),
      summary: resumeSummary,
      evidenceHeadline: resumeHeadline,
      actionLabel: latestResume ? 'Inspect Resume Analyzer' : 'Analyze Resume',
      actionPath: ROUTES.STUDENT_RESUME_ANALYZER,
      facts: resumeFacts,
    },
    {
      id: 'skill_coverage',
      label: 'Role Skill Coverage',
      weightPct: DIMENSION_WEIGHTS.skill_coverage,
      score: skillCoverageScore,
      status: classifyStatus(skillCoverageScore),
      summary: skillCoverageSummary,
      evidenceHeadline: skillCoverageHeadline,
      actionLabel: latestSkillGap ? 'Review Skill Gaps' : 'Run Skill Gap Scan',
      actionPath: ROUTES.STUDENT_SKILL_GAP,
      facts: skillCoverageFacts,
    },
    {
      id: 'roadmap_completion',
      label: 'Learning Roadmap Progress',
      weightPct: DIMENSION_WEIGHTS.roadmap_completion,
      score: roadmapScore,
      status: classifyStatus(roadmapScore),
      summary: roadmapSummary,
      evidenceHeadline: roadmapHeadline,
      actionLabel: latestRoadmap ? 'Continue Roadmap' : 'Build Study Roadmap',
      actionPath: ROUTES.STUDENT_LEARNING_ROADMAP,
      facts: roadmapFacts,
    },
    {
      id: 'technical_assessments',
      label: 'Technical Assessments',
      weightPct: DIMENSION_WEIGHTS.technical_assessments,
      score: techAvgScore,
      status: classifyStatus(techAvgScore),
      summary: techSummary,
      evidenceHeadline: techHeadline,
      actionLabel: techAvgScore !== null ? 'Practice Technical MCQs' : 'Start Technical Test',
      actionPath: ROUTES.STUDENT_ASSESSMENTS,
      facts: techFacts,
    },
    {
      id: 'aptitude_assessments',
      label: 'Aptitude Assessments',
      weightPct: DIMENSION_WEIGHTS.aptitude_assessments,
      score: aptAvgScore,
      status: classifyStatus(aptAvgScore),
      summary: aptSummary,
      evidenceHeadline: aptHeadline,
      actionLabel: aptAvgScore !== null ? 'Drill Weak Aptitude' : 'Start Aptitude Test',
      actionPath: ROUTES.STUDENT_ASSESSMENTS,
      facts: aptFacts,
    },
    {
      id: 'mock_interviews',
      label: 'Mock Interviews',
      weightPct: DIMENSION_WEIGHTS.mock_interviews,
      score: interviewScore,
      status: classifyStatus(interviewScore),
      summary: interviewSummary,
      evidenceHeadline: interviewHeadline,
      actionLabel: interviewScore !== null ? 'Start Next Interview' : 'Try Mock Interview',
      actionPath: ROUTES.STUDENT_MOCK_INTERVIEW,
      facts: interviewFacts,
    },
    {
      id: 'job_readiness',
      label: 'Job Match & Pipeline',
      weightPct: DIMENSION_WEIGHTS.job_readiness,
      score: jobReadinessScore,
      status: classifyStatus(jobReadinessScore),
      summary: jobSummary,
      evidenceHeadline: jobHeadline,
      actionLabel: matches.length > 0 ? 'Explore AI Job Matches' : 'Browse & Match Jobs',
      actionPath: matches.length > 0 ? ROUTES.STUDENT_AI_JOB_MATCHING : ROUTES.STUDENT_JOB_MATCHING,
      facts: jobFacts,
    },
  ];

  // Composite Readiness Calculation (Strict non-fabricated weighting)
  const activeDimensions = dimensions.filter((d) => d.score !== null);
  const startedDimensionsCount = activeDimensions.length;
  const totalDimensionsCount = dimensions.length;
  const availableWeight = activeDimensions.reduce((sum, d) => sum + d.weightPct, 0);
  const signalCoveragePct = Math.round(availableWeight);

  const overallReadinessScore =
    availableWeight > 0
      ? clampScore(
          activeDimensions.reduce(
            (sum, d) => sum + (d.score ?? 0) * d.weightPct,
            0,
          ) / availableWeight,
        )
      : null;

  let readinessTier: ReadinessTier = 'Insufficient Data';
  let readinessSummary =
    'Complete at least two TalentIQ modules (such as Resume Analyzer and an Assessment or Mock Interview) to establish a reliable placement readiness score.';

  if (overallReadinessScore !== null && startedDimensionsCount >= 2) {
    if (overallReadinessScore >= 75 && signalCoveragePct >= 70) {
      readinessTier = 'Placement Ready';
      readinessSummary = `Strong multi-module alignment (${overallReadinessScore}/100 across ${signalCoveragePct}% weighted evidence). Focus on final company-specific mocks and selective applications.`;
    } else if (overallReadinessScore >= 60 && signalCoveragePct >= 45) {
      readinessTier = 'Nearly Ready';
      readinessSummary = `Competitive ${overallReadinessScore}/100 baseline across ${startedDimensionsCount} modules (${signalCoveragePct}% signal coverage). Closing targeted technical/aptitude gaps will push you into Placement Ready territory.`;
    } else if (overallReadinessScore >= 40) {
      readinessTier = 'Developing';
      readinessSummary = `Developing ${overallReadinessScore}/100 profile across ${startedDimensionsCount} modules. Prioritize structured roadmap execution and timed practice drills.`;
    } else {
      readinessTier = 'Foundational';
      readinessSummary = `Early foundational stage (${overallReadinessScore}/100 across ${startedDimensionsCount} modules). Strengthen core skills and fundamentals systematically.`;
    }
  } else if (startedDimensionsCount === 1 && overallReadinessScore !== null) {
    readinessTier = 'Insufficient Data';
    readinessSummary = `Only 1 module (${activeDimensions[0].label}: ${overallReadinessScore}/100) has verified records so far. Complete additional assessments, skill gap scans, or interviews for an accurate overall score.`;
  }

  // Role Alignment Matrix
  const roleSourceMap = new Map<string, { role: string; sources: Set<string> }>();
  const registerRole = (role: string | undefined, source: string) => {
    const clean = (role ?? '').trim();
    if (!clean) return;
    const key = normalizeRoleKey(clean) || clean.toLowerCase();
    const existing = roleSourceMap.get(key);
    if (existing) {
      existing.sources.add(source);
    } else {
      roleSourceMap.set(key, { role: clean, sources: new Set([source]) });
    }
  };

  registerRole(latestResume?.targetRole, 'Resume Analyzer');
  registerRole(latestSkillGap?.targetRole, 'Skill Gap');
  registerRole(latestRoadmap?.targetRole, 'Learning Roadmap');
  if (input.assessmentReports[0]?.config.targetRole) {
    registerRole(input.assessmentReports[0].config.targetRole, 'Assessments');
  }
  if (input.mockInterviews[0]?.effectiveRole) {
    registerRole(input.mockInterviews[0].effectiveRole, 'Mock Interview');
  }
  if (input.universalProfile?.preferredRoles[0]) {
    registerRole(input.universalProfile.preferredRoles[0], 'Universal Profile');
  }

  const observedRoles = Array.from(roleSourceMap.values()).map((v) => ({
    role: v.role,
    sources: Array.from(v.sources),
  }));
  const primaryTargetRole =
    latestResume?.targetRole ||
    latestSkillGap?.targetRole ||
    input.assessmentReports[0]?.config.targetRole ||
    input.mockInterviews[0]?.effectiveRole ||
    input.universalProfile?.preferredRoles[0] ||
    'Software Engineer / Developer';

  const isAlignedAcrossModules = observedRoles.length <= 1;
  const roleAlignment: RoleAlignmentSummary = {
    primaryTargetRole,
    observedRoles,
    isAlignedAcrossModules,
    alignmentNote:
      observedRoles.length === 0
        ? 'No target role saved yet across modules.'
        : isAlignedAcrossModules
          ? `Consistent focus on ${primaryTargetRole} across ${observedRoles[0].sources.join(', ')}.`
          : `Multiple role targets detected (${observedRoles.map((r) => r.role).join(' vs ')}). Aligning assessments and resume keywords around one primary role improves conversion.`,
  };

  // Cross-Module Bottleneck Detection
  const bottlenecks: ReadinessBottleneckItem[] = [];

  if (
    resumeScore !== null &&
    resumeScore >= 70 &&
    ((techAvgScore !== null && techAvgScore < 60) ||
      (interviewScore !== null && interviewScore < 60))
  ) {
    bottlenecks.push({
      id: 'resume-vs-performance-gap',
      severity: 'critical',
      title: 'Resume-to-Performance Verification Gap',
      detail: `Your resume scores ${resumeScore}/100, yet live timed verification (${techAvgScore !== null ? `Technical ${techAvgScore}%` : ''}${techAvgScore !== null && interviewScore !== null ? ', ' : ''}${interviewScore !== null ? `Interview ${interviewScore}/100` : ''}) trails behind.`,
      actionLabel: 'Drill Technical & Interviews',
      actionPath:
        techAvgScore !== null && techAvgScore < 60
          ? ROUTES.STUDENT_ASSESSMENTS
          : ROUTES.STUDENT_MOCK_INTERVIEW,
    });
  }

  if (skillCoverageScore !== null && skillCoverageScore < 65 && (roadmapScore === null || roadmapScore < 40)) {
    bottlenecks.push({
      id: 'unaddressed-skill-gaps',
      severity: 'critical',
      title: 'High Unverified Role Skill Gap Without Active Roadmap Progress',
      detail: `Role skill coverage stands at ${skillCoverageScore}% (${missingRoleSkills.slice(0, 3).join(', ') || 'missing skills'}), while roadmap completion is ${roadmapScore ?? 0}%.`,
      actionLabel: 'Advance Learning Roadmap',
      actionPath: ROUTES.STUDENT_LEARNING_ROADMAP,
    });
  }

  if (aptAvgScore !== null && aptAvgScore < 65) {
    bottlenecks.push({
      id: 'aptitude-screening-risk',
      severity: 'moderate',
      title: 'Initial Placement Cutoff Risk in Aptitude Rounds',
      detail: `Aptitude score averages ${aptAvgScore}% across screening categories. First-round campus/employer tests typically filter heavily on timed Quant/Logical speed.`,
      actionLabel: 'Practice Weak Aptitude',
      actionPath: ROUTES.STUDENT_ASSESSMENTS,
    });
  }

  if (assessmentStats.unfinishedSessions.length > 0) {
    bottlenecks.push({
      id: 'unfinished-assessments',
      severity: 'moderate',
      title: `${assessmentStats.unfinishedSessions.length} Unfinished Assessment Session(s)`,
      detail: 'Submit or resume in-progress tests so their verified scores factor into your official placement profile.',
      actionLabel: 'Resume Assessments',
      actionPath: ROUTES.STUDENT_ASSESSMENTS,
    });
  }

  if (
    jobMatchAvgScore !== null &&
    jobMatchAvgScore >= 65 &&
    totalSubmittedApplications === 0
  ) {
    bottlenecks.push({
      id: 'high-match-zero-applications',
      severity: 'info',
      title: 'High Role Compatibility With Zero Submitted Applications',
      detail: `Your top AI job matches average ${jobMatchAvgScore}%, but no job applications have been submitted yet.`,
      actionLabel: 'Apply to Matched Roles',
      actionPath: ROUTES.STUDENT_AI_JOB_MATCHING,
    });
  }

  if (signalCoveragePct < 60) {
    const missingNames = dimensions
      .filter((d) => d.status === 'not_started')
      .map((d) => d.label)
      .slice(0, 3);
    bottlenecks.push({
      id: 'partial-signal-coverage',
      severity: 'info',
      title: `Partial Signal Coverage (${signalCoveragePct}% weighted evidence)`,
      detail: `Complete ${missingNames.join(', ')} to turn incomplete blind spots into verified readiness metrics.`,
      actionLabel: 'Explore Unstarted Modules',
      actionPath:
        dimensions.find((d) => d.status === 'not_started')?.actionPath ??
        ROUTES.STUDENT_ASSESSMENTS,
    });
  }

  // Prioritized Action Queue
  const prioritizedCandidates = [...dimensions].sort((a, b) => {
    // Unstarted high-weight modules or lowest scoring started modules come first
    const aPenalty = a.score === null ? 35 - a.weightPct : a.score - (100 - a.weightPct) * 0.1;
    const bPenalty = b.score === null ? 35 - b.weightPct : b.score - (100 - b.weightPct) * 0.1;
    return aPenalty - bPenalty;
  });

  const priorityActions: ReadinessPriorityAction[] = prioritizedCandidates
    .filter((d) => d.score === null || d.score < 80)
    .slice(0, 5)
    .map((d, idx) => ({
      id: `prio-${d.id}`,
      priorityRank: idx + 1,
      title: d.score === null ? `Establish ${d.label} Baseline` : `Raise ${d.label} (${d.score}%)`,
      rationale: d.summary,
      dimensionId: d.id,
      actionLabel: d.actionLabel,
      actionPath: d.actionPath,
    }));

  const evidencedSkills = latestResume?.results.technicalSkills.slice(0, 30) ?? [];
  const weakAssessmentTopics = assessmentStats.recommendedPracticeTopics
    .map((t) => `${t.topic} (${t.accuracyPct ?? 0}%)`)
    .slice(0, 15);
  const interviewImprovementAreas = interviewMetrics.areasRequiringImprovement
    .map((c) => `${c.competency} (${c.averageScore}/100)`)
    .slice(0, 10);

  const aiRequestPayload: PlacementReadinessInsightRequest = {
    primaryTargetRole,
    overallReadinessScore,
    signalCoveragePct,
    readinessTier,
    startedDimensionsCount,
    totalDimensionsCount,
    dimensions: dimensions.map((d) => ({
      id: d.id,
      label: d.label,
      weightPct: d.weightPct,
      score: d.score,
      status: d.status,
      evidenceHeadline: d.evidenceHeadline,
    })),
    topBottlenecks: bottlenecks.map((b) => `${b.title}: ${b.detail.slice(0, 160)}`).slice(0, 8),
    roleTargetsObserved: observedRoles.map((r) => r.role).slice(0, 10),
    evidencedSkills,
    missingRoleSkills: missingRoleSkills.slice(0, 20),
    weakAssessmentTopics,
    interviewImprovementAreas,
  };

  return {
    primaryTargetRole,
    overallReadinessScore,
    signalCoveragePct,
    startedDimensionsCount,
    totalDimensionsCount,
    readinessTier,
    readinessSummary,
    dimensions,
    roleAlignment,
    bottlenecks,
    priorityActions,
    evidencedSkills,
    missingRoleSkills,
    weakAssessmentTopics,
    interviewImprovementAreas,
    aiRequestPayload,
    statsHighlights: {
      latestResumeScore: resumeScore,
      skillCoveragePct: skillCoverageScore,
      roadmapProgressPct: roadmapScore,
      technicalAvgScore: techAvgScore,
      aptitudeAvgScore: aptAvgScore,
      mockInterviewAvgScore: interviewScore,
      jobMatchAvgScore,
      totalSavedOpportunities,
      totalSubmittedApplications,
      pendingAssessmentsCount: assessmentStats.unfinishedSessions.length,
      eligibleCampusDrivesCount: input.openCampusDrives.length,
    },
  };
}

export interface PlacementReadinessSnapshotRecord {
  snapshotId: string;
  uid: string;
  primaryTargetRole: string;
  overallReadinessScore: number | null;
  signalCoveragePct: number;
  readinessTier: ReadinessTier;
  startedDimensionsCount: number;
  dimensionScores: Array<{
    id: ReadinessDimensionId;
    label: string;
    score: number | null;
    status: ReadinessDimensionStatus;
  }>;
  aiInsights: PlacementReadinessAiInsights | null;
  createdAtMs: number;
  createdAt?: import('firebase/firestore').Timestamp | null;
}
