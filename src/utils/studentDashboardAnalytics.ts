import {
  CAREER_ASSISTANT_ADVISORY_NOTICE,
} from '../schemas/careerAssistantSchema.ts';
import { PLACEMENT_READINESS_ADVISORY_NOTICE } from '../schemas/placementReadinessSchema.ts';
import type {
  CareerStudyPlanRecord,
  PlatformUser,
  UniversalStudentProfileRecord,
} from '../types/index.ts';
import { computeAssessmentDashboardStats } from './assessmentAnalytics.ts';
import { computeMockInterviewDashboardMetrics } from './mockInterviewAnalytics.ts';
import {
  type CareerReadinessReport,
  type PlacementReadinessInputBundle,
  type PlacementReadinessSnapshotRecord,
  computeCareerReadinessReport,
} from './placementReadinessAnalytics.ts';
import { computeRoadmapProgress } from './roadmapProgress.ts';
import { ROUTES } from './routes.ts';
import { reconcileSkillGapDataset } from './skillCoverage.ts';

export interface DashboardActivityItem {
  id: string;
  timestampMs: number;
  module: string;
  title: string;
  detail: string;
  actionPath: string;
}

export interface DashboardDeadlineItem {
  id: string;
  sourceLabel: string;
  title: string;
  organization: string;
  deadlineMs: number;
  actionPath: string;
}

export interface DashboardActionRecommendation {
  id: string;
  priority: 'High' | 'Medium' | 'Normal';
  title: string;
  reason: string;
  actionLabel: string;
  actionPath: string;
}

export interface StudentOverviewSummary {
  displayName: string;
  firstName: string;
  profileCompletionPct: number;
  latestResumeScore: number | null;
  latestResumeFileName: string | null;
  targetCareerRole: string;
  skillCoveragePct: number | null;
  roadmapCompletionPct: number | null;
  studyPlanCompletionPct: number | null;
  interviewReadiness: {
    score: number | null;
    level: string;
    completedCount: number;
  };
  assessmentPerformance: {
    averageScorePct: number | null;
    overallAccuracyPct: number | null;
    completedCount: number;
    pendingCount: number;
  };
  savedJobsCount: number;
  activeApplicationsCount: number;
  totalApplicationsCount: number;
  placementReadiness: {
    score: number | null;
    isProvisional: boolean;
    signalCoveragePct: number;
    startedDimensionsCount: number;
    totalDimensionsCount: number;
    tier: CareerReadinessReport['readinessTier'];
    summary: string;
    advisoryNotice: string;
  };
  recentActivities: DashboardActivityItem[];
  recommendedNextActions: DashboardActionRecommendation[];
  upcomingDeadlines: DashboardDeadlineItem[];
  readinessReport: CareerReadinessReport;
}

export interface SkillCompetencyRadarPoint {
  subject: string;
  score: number;
  sourceLabel: string;
}

export interface TrendChartPoint {
  id: string;
  label: string;
  value: number;
  secondaryValue?: number;
  meta: string;
  timestampMs: number;
}

export interface LearningProgressChartBar {
  id: string;
  label: string;
  kind: 'Learning Roadmap' | 'Career Study Plan' | 'Assessment Plan';
  completedCount: number;
  totalCount: number;
  completionPct: number;
}

export interface SubjectAccuracyBar {
  subject: string;
  accuracyPct: number;
  attemptedCount: number;
  correctCount: number;
}

export interface ApplicationStatusSlice {
  status: string;
  count: number;
}

export interface CareerPerformanceChartsData {
  skillCompetencyRadar: SkillCompetencyRadarPoint[];
  assessmentTrends: TrendChartPoint[];
  resumeHistory: TrendChartPoint[];
  interviewTrends: TrendChartPoint[];
  learningCompletion: LearningProgressChartBar[];
  subjectAssessmentAccuracy: SubjectAccuracyBar[];
  applicationStatusDistribution: ApplicationStatusSlice[];
  readinessHistory: TrendChartPoint[];
}

export function computeStudentProfileCompletionPct(
  userProfile: PlatformUser | null,
  universalProfile: UniversalStudentProfileRecord | null,
): number {
  let pct = 0;
  if (userProfile?.fullName?.trim() || universalProfile?.fullName?.trim()) pct += 15;
  if (userProfile?.institution?.trim() || universalProfile?.university?.trim()) pct += 15;
  if (universalProfile?.degreeSpecialization?.trim()) pct += 10;
  if (typeof universalProfile?.cgpa === 'number' && universalProfile.cgpa > 0) pct += 10;
  if ((universalProfile?.technicalSkills?.length ?? 0) >= 3) pct += 15;
  if ((universalProfile?.academicProjects?.length ?? 0) >= 1) pct += 15;
  if ((universalProfile?.preferredRoles?.length ?? 0) >= 1) pct += 10;
  if (
    universalProfile?.githubUrl?.trim() ||
    universalProfile?.portfolioUrl?.trim() ||
    universalProfile?.linkedInUrl?.trim()
  ) {
    pct += 10;
  }
  return Math.min(100, pct);
}

function shortDateLabel(timestampMs: number): string {
  if (!timestampMs || !Number.isFinite(timestampMs)) return 'Recorded';
  try {
    return new Date(timestampMs).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return 'Recorded';
  }
}

export function computeStudentOverviewSummary(params: {
  userProfile: PlatformUser | null;
  bundle: PlacementReadinessInputBundle;
  snapshots: PlacementReadinessSnapshotRecord[];
  careerStudyPlans?: CareerStudyPlanRecord[];
  nowMs?: number;
}): StudentOverviewSummary {
  const { userProfile, bundle, snapshots } = params;
  const careerStudyPlans = params.careerStudyPlans ?? [];
  const nowMs = params.nowMs ?? Date.now();

  const readinessReport = computeCareerReadinessReport(bundle);
  const assessmentStats = computeAssessmentDashboardStats(
    bundle.assessmentSessions,
    bundle.assessmentReports,
  );
  const interviewMetrics = computeMockInterviewDashboardMetrics(bundle.mockInterviews);
  const profileCompletionPct = computeStudentProfileCompletionPct(
    userProfile,
    bundle.universalProfile,
  );

  const displayName =
    bundle.universalProfile?.fullName?.trim() ||
    userProfile?.fullName?.trim() ||
    'Student';
  const firstName = displayName.split(/\s+/)[0] || displayName;

  const latestResume = bundle.resumes[0] ?? null;

  let studyPlanCompletionPct: number | null = null;
  if (careerStudyPlans.length > 0) {
    const plan = careerStudyPlans[0];
    const totalTasks = plan.plan.days.reduce(
      (sum, d) =>
        sum +
        d.learningTasks.length +
        d.practicalExercises.length +
        d.revisionSessions.length,
      0,
    );
    studyPlanCompletionPct =
      totalTasks > 0
        ? Math.min(100, Math.round((plan.completedTaskIds.length / totalTasks) * 100))
        : 0;
  }

  const savedJobsCount =
    bundle.savedInternalJobs.length + bundle.savedExternalJobs.length;
  const totalApplicationsCount =
    bundle.internalApplications.length + bundle.externalApplications.length;
  const activeInternal = bundle.internalApplications.filter(
    (a) => !['withdrawn', 'rejected'].includes(a.status.toLowerCase()),
  ).length;
  const activeExternal = bundle.externalApplications.filter(
    (a) => !['withdrawn', 'rejected'].includes(a.status.toLowerCase()),
  ).length;
  const activeApplicationsCount = activeInternal + activeExternal;

  const isProvisional =
    readinessReport.signalCoveragePct < 100 ||
    readinessReport.startedDimensionsCount < 2;

  // Chronological real activity feed (strictly derived from real persisted records)
  const activityFeed: DashboardActivityItem[] = [];

  for (const r of bundle.resumes.slice(0, 3)) {
    activityFeed.push({
      id: `act-res-${r.analysisId}`,
      timestampMs: r.createdAt?.toMillis?.() ?? 0,
      module: 'Resume Analyzer',
      title: `Analyzed ${r.fileName}`,
      detail: `Overall ${Math.round(r.results.overallScore)}/100 · Target: ${r.targetRole}`,
      actionPath: ROUTES.STUDENT_RESUME_ANALYZER,
    });
  }

  for (const sg of bundle.skillGaps.slice(0, 2)) {
    activityFeed.push({
      id: `act-sg-${sg.analysisId}`,
      timestampMs: sg.createdAt?.toMillis?.() ?? 0,
      module: 'Skill Gap Analysis',
      title: `Skill gap scan for ${sg.targetRole}`,
      detail: `${sg.coverageMetrics.coveragePercentage}% coverage · ${sg.coverageMetrics.missingCount} unverified skills`,
      actionPath: ROUTES.STUDENT_SKILL_GAP,
    });
  }

  for (const rm of bundle.roadmaps.slice(0, 2)) {
    const prog = computeRoadmapProgress(
      rm.roadmap,
      bundle.roadmapProgressMap[rm.roadmapId] ?? null,
    );
    activityFeed.push({
      id: `act-rm-${rm.roadmapId}`,
      timestampMs: rm.createdAt?.toMillis?.() ?? 0,
      module: 'Learning Roadmap',
      title: `Roadmap: ${rm.targetRole}`,
      detail: `${prog.overallProgressPercentage}% complete (${prog.completedTasksCount}/${prog.totalTasksCount} tasks)`,
      actionPath: ROUTES.STUDENT_LEARNING_ROADMAP,
    });
  }

  for (const ar of bundle.assessmentReports.slice(0, 3)) {
    activityFeed.push({
      id: `act-asmt-${ar.reportId}`,
      timestampMs: ar.submittedAtMs,
      module: 'Placement Assessments',
      title: ar.title,
      detail: `${ar.config.category} · Score ${ar.metrics.scorePercentage}% · Accuracy ${ar.metrics.accuracyPercentage}%`,
      actionPath: ROUTES.STUDENT_ASSESSMENTS,
    });
  }

  for (const mi of bundle.mockInterviews.slice(0, 3)) {
    activityFeed.push({
      id: `act-mi-${mi.sessionId}`,
      timestampMs: mi.createdAtMs,
      module: 'Mock Interview',
      title: `${mi.category} (${mi.effectiveRole})`,
      detail: `Score ${mi.overallScore}/100 · ${mi.readinessAssessment}`,
      actionPath: ROUTES.STUDENT_MOCK_INTERVIEW,
    });
  }

  for (const app of bundle.internalApplications.slice(0, 3)) {
    activityFeed.push({
      id: `act-app-${app.applicationId}`,
      timestampMs: app.updatedAtMs || app.submittedAtMs || 0,
      module: 'My Applications',
      title: `${app.jobTitle} at ${app.companyName}`,
      detail: `Status: ${app.status}`,
      actionPath: ROUTES.STUDENT_MY_APPLICATIONS,
    });
  }

  for (const sp of careerStudyPlans.slice(0, 2)) {
    activityFeed.push({
      id: `act-sp-${sp.planId}`,
      timestampMs: sp.updatedAtMs || sp.createdAtMs,
      module: 'AI Study Planner',
      title: sp.title,
      detail: `${sp.durationDays}-day plan · ${sp.completedTaskIds.length} task(s) checked`,
      actionPath: ROUTES.STUDENT_CAREER_ASSISTANT,
    });
  }

  for (const sn of snapshots.slice(0, 2)) {
    activityFeed.push({
      id: `act-sn-${sn.snapshotId}`,
      timestampMs: sn.createdAtMs,
      module: 'Placement Readiness',
      title: `Readiness snapshot saved (${sn.readinessTier})`,
      detail: `${sn.overallReadinessScore !== null ? `${sn.overallReadinessScore}/100` : 'Insufficient Data'} · ${sn.signalCoveragePct}% coverage`,
      actionPath: ROUTES.STUDENT_PLACEMENT_READINESS,
    });
  }

  const recentActivities = activityFeed
    .sort((a, b) => b.timestampMs - a.timestampMs)
    .slice(0, 8);

  // Dynamic Intelligent Action Recommendations grounded strictly in real state
  const recommendedNextActions: DashboardActionRecommendation[] = [];

  if (profileCompletionPct < 75) {
    recommendedNextActions.push({
      id: 'act-complete-profile',
      priority: 'High',
      title: `Complete your Student Profile (${profileCompletionPct}% filled)`,
      reason:
        'Adding degree details, CGPA, technical skills, projects, and GitHub/LinkedIn links powers Easy Apply and sharper career recommendations.',
      actionLabel: 'Update Profile',
      actionPath: ROUTES.STUDENT_PROFILE,
    });
  }

  if (!latestResume) {
    recommendedNextActions.push({
      id: 'act-upload-resume',
      priority: 'High',
      title: 'Analyze your resume for your target role',
      reason:
        'Uploading a PDF resume establishes your baseline score, evidenced skills, and unlocks Skill Gap and AI Job Matching.',
      actionLabel: 'Open Resume Analyzer',
      actionPath: ROUTES.STUDENT_RESUME_ANALYZER,
    });
  } else if (latestResume.results.overallScore < 72) {
    recommendedNextActions.push({
      id: 'act-improve-resume',
      priority: 'High',
      title: `Strengthen weak resume areas (${Math.round(latestResume.results.overallScore)}/100)`,
      reason:
        latestResume.results.weaknesses[0] ||
        'Focus on measurable project impact and role relevance before applying broadly.',
      actionLabel: 'Review Resume Feedback',
      actionPath: ROUTES.STUDENT_RESUME_ANALYZER,
    });
  }

  if (readinessReport.missingRoleSkills.length > 0) {
    recommendedNextActions.push({
      id: 'act-close-skill-gaps',
      priority: 'High',
      title: `Practice missing target skills (${readinessReport.missingRoleSkills.slice(0, 2).join(', ')})`,
      reason: `${readinessReport.missingRoleSkills.length} role competency gap(s) detected for ${readinessReport.primaryTargetRole}.`,
      actionLabel:
        bundle.roadmaps.length > 0 ? 'Continue Learning Roadmap' : 'Build Roadmap',
      actionPath:
        bundle.roadmaps.length > 0
          ? ROUTES.STUDENT_LEARNING_ROADMAP
          : ROUTES.STUDENT_SKILL_GAP,
    });
  }

  if (assessmentStats.unfinishedSessions.length > 0) {
    recommendedNextActions.push({
      id: 'act-finish-assessment',
      priority: 'High',
      title: `Finish ${assessmentStats.unfinishedSessions.length} in-progress assessment(s)`,
      reason:
        'Completed assessment sessions immediately update your accuracy, subject strengths, and readiness index.',
      actionLabel: 'Resume Assessment',
      actionPath: ROUTES.STUDENT_ASSESSMENTS,
    });
  } else if (assessmentStats.recommendedPracticeTopics.length > 0) {
    const topWeak = assessmentStats.recommendedPracticeTopics[0];
    recommendedNextActions.push({
      id: 'act-drill-weak-topic',
      priority: 'Medium',
      title: `Drill low-scoring topic: ${topWeak.topic}`,
      reason: topWeak.reason,
      actionLabel: 'Practice Assessments',
      actionPath: ROUTES.STUDENT_ASSESSMENTS,
    });
  } else if (bundle.assessmentReports.length === 0) {
    recommendedNextActions.push({
      id: 'act-first-assessment',
      priority: 'Medium',
      title: 'Complete a timed Aptitude or Technical Assessment',
      reason:
        'Objective timed MCQ benchmarks calibrate your readiness score and highlight weak topics.',
      actionLabel: 'Start Assessment',
      actionPath: ROUTES.STUDENT_ASSESSMENTS,
    });
  }

  if (bundle.mockInterviews.length === 0) {
    recommendedNextActions.push({
      id: 'act-first-mock',
      priority: 'Medium',
      title: 'Run an AI Mock Interview session',
      reason:
        'Test communication clarity, problem solving, and role-specific confidence before live recruiter rounds.',
      actionLabel: 'Start Mock Interview',
      actionPath: ROUTES.STUDENT_MOCK_INTERVIEW,
    });
  }

  if (bundle.openCampusDrives.length > 0 || savedJobsCount > 0) {
    recommendedNextActions.push({
      id: 'act-review-opportunities',
      priority: 'Normal',
      title: 'Review matching jobs and open campus drives',
      reason: `You have ${savedJobsCount} saved role(s) and ${bundle.openCampusDrives.length} open campus drive(s). Review eligibility and apply directly inside TalentIQ AI or verified links.`,
      actionLabel: 'Open Job Matching',
      actionPath: ROUTES.STUDENT_JOB_MATCHING,
    });
  }

  if (recommendedNextActions.length < 5) {
    recommendedNextActions.push({
      id: 'act-assistant-study-plan',
      priority: 'Normal',
      title: 'Ask AI Career Assistant or build a personalized study plan',
      reason:
        'Generate a Daily, 7-day, 15-day, 30-day, or custom schedule synced to your actual readiness metrics.',
      actionLabel: 'Open Career Assistant',
      actionPath: ROUTES.STUDENT_CAREER_ASSISTANT,
    });
  }

  // Real upcoming deadlines only
  const upcomingDeadlines: DashboardDeadlineItem[] = [];

  for (const drive of bundle.openCampusDrives) {
    if (drive.registrationDeadlineMs > nowMs) {
      upcomingDeadlines.push({
        id: `dl-drive-${drive.driveId}`,
        sourceLabel: 'Campus Drive',
        title: drive.title,
        organization: drive.companyName,
        deadlineMs: drive.registrationDeadlineMs,
        actionPath: ROUTES.CAMPUS_PLACEMENTS,
      });
    }
  }

  for (const sess of assessmentStats.unfinishedSessions) {
    if (sess.deadlineAtMs > nowMs) {
      upcomingDeadlines.push({
        id: `dl-asmt-${sess.sessionId}`,
        sourceLabel: 'Timed Assessment',
        title: sess.title,
        organization: sess.config.category,
        deadlineMs: sess.deadlineAtMs,
        actionPath: ROUTES.STUDENT_ASSESSMENTS,
      });
    }
  }

  for (const sj of bundle.savedInternalJobs) {
    const deadlineMs = sj.applicationDeadline?.toMillis?.() ?? null;
    if (deadlineMs && deadlineMs > nowMs) {
      upcomingDeadlines.push({
        id: `dl-job-${sj.jobId}`,
        sourceLabel: 'Saved Job',
        title: sj.jobTitle,
        organization: sj.companyName,
        deadlineMs,
        actionPath: ROUTES.studentJobDetailPath(sj.jobId),
      });
    }
  }

  for (const sej of bundle.savedExternalJobs) {
    if (sej.applicationDeadlineMs && sej.applicationDeadlineMs > nowMs) {
      upcomingDeadlines.push({
        id: `dl-ext-${sej.jobId}`,
        sourceLabel: `Saved (${sej.sourceLabel})`,
        title: sej.jobTitle,
        organization: sej.companyName,
        deadlineMs: sej.applicationDeadlineMs,
        actionPath: ROUTES.studentExternalJobDetailPath(sej.jobId),
      });
    }
  }

  return {
    displayName,
    firstName,
    profileCompletionPct,
    latestResumeScore: readinessReport.statsHighlights.latestResumeScore,
    latestResumeFileName: latestResume?.fileName ?? null,
    targetCareerRole: readinessReport.primaryTargetRole,
    skillCoveragePct: readinessReport.statsHighlights.skillCoveragePct,
    roadmapCompletionPct: readinessReport.statsHighlights.roadmapProgressPct,
    studyPlanCompletionPct,
    interviewReadiness: {
      score: interviewMetrics.averageScore,
      level: interviewMetrics.readinessAssessment.level,
      completedCount: interviewMetrics.totalInterviewsCompleted,
    },
    assessmentPerformance: {
      averageScorePct: assessmentStats.averageScorePercentage,
      overallAccuracyPct: assessmentStats.overallAccuracyPercentage,
      completedCount: assessmentStats.completedAssessmentsCount,
      pendingCount: assessmentStats.unfinishedSessions.length,
    },
    savedJobsCount,
    activeApplicationsCount,
    totalApplicationsCount,
    placementReadiness: {
      score: readinessReport.overallReadinessScore,
      isProvisional,
      signalCoveragePct: readinessReport.signalCoveragePct,
      startedDimensionsCount: readinessReport.startedDimensionsCount,
      totalDimensionsCount: readinessReport.totalDimensionsCount,
      tier: readinessReport.readinessTier,
      summary: readinessReport.readinessSummary,
      advisoryNotice:
        PLACEMENT_READINESS_ADVISORY_NOTICE || CAREER_ASSISTANT_ADVISORY_NOTICE,
    },
    recentActivities,
    recommendedNextActions: recommendedNextActions.slice(0, 6),
    upcomingDeadlines: upcomingDeadlines
      .sort((a, b) => a.deadlineMs - b.deadlineMs)
      .slice(0, 6),
    readinessReport,
  };
}

export function computeCareerPerformanceChartsData(
  bundle: PlacementReadinessInputBundle,
  snapshots: PlacementReadinessSnapshotRecord[],
  careerStudyPlans: CareerStudyPlanRecord[] = [],
): CareerPerformanceChartsData {
  // 1. Skill Competency Radar Chart (real subject accuracies + skill coverage competencies)
  const assessmentStats = computeAssessmentDashboardStats(
    bundle.assessmentSessions,
    bundle.assessmentReports,
  );
  const interviewMetrics = computeMockInterviewDashboardMetrics(bundle.mockInterviews);
  const skillCompetencyRadar: SkillCompetencyRadarPoint[] = [];

  for (const subj of assessmentStats.subjectPerformance) {
    skillCompetencyRadar.push({
      subject: subj.subject.replace(' Assessment', ''),
      score: subj.averageAccuracyPct,
      sourceLabel: `${subj.attempts} assessment(s)`,
    });
  }

  for (const comp of interviewMetrics.strongestCompetencies.slice(0, 4)) {
    if (
      !skillCompetencyRadar.some(
        (p) => p.subject.toLowerCase() === comp.competency.toLowerCase(),
      )
    ) {
      skillCompetencyRadar.push({
        subject: comp.competency,
        score: comp.averageScore,
        sourceLabel: `${comp.attempts} interview rating(s)`,
      });
    }
  }

  const latestSkillGap = bundle.skillGaps[0];
  if (latestSkillGap) {
    const matchedResume =
      bundle.resumes.find((r) => r.analysisId === latestSkillGap.sourceResumeAnalysisId) ??
      bundle.resumes[0];
    const matchedSkills = matchedResume
      ? reconcileSkillGapDataset({
          analysis: matchedResume.results,
          evaluation: latestSkillGap.evaluation,
        }).inventory.matchingSkills
      : [];
    const missingSkills = latestSkillGap.evaluation.skillEvaluations.map(
      (s) => s.skillName,
    );

    for (const matched of matchedSkills.slice(0, 3)) {
      if (
        !skillCompetencyRadar.some(
          (p) => p.subject.toLowerCase() === matched.toLowerCase(),
        )
      ) {
        skillCompetencyRadar.push({
          subject: matched,
          score: 85,
          sourceLabel: 'Evidenced in Resume & Skill Gap',
        });
      }
    }
    for (const missing of missingSkills.slice(0, 2)) {
      if (
        !skillCompetencyRadar.some(
          (p) => p.subject.toLowerCase() === missing.toLowerCase(),
        )
      ) {
        skillCompetencyRadar.push({
          subject: missing,
          score: 20,
          sourceLabel: 'Unverified in Skill Gap',
        });
      }
    }
  }

  // 2. Assessment Performance Trends
  const assessmentTrends: TrendChartPoint[] = [...bundle.assessmentReports]
    .sort((a, b) => a.submittedAtMs - b.submittedAtMs)
    .map((r, idx) => ({
      id: r.reportId,
      label: shortDateLabel(r.submittedAtMs) || `Test ${idx + 1}`,
      value: Math.round(r.metrics.scorePercentage),
      secondaryValue: Math.round(r.metrics.accuracyPercentage),
      meta: `${r.title} (${r.config.category})`,
      timestampMs: r.submittedAtMs,
    }));

  // 3. Resume Improvement History
  const resumeHistory: TrendChartPoint[] = [...bundle.resumes]
    .map((r, idx) => {
      const ts = r.createdAt?.toMillis?.() ?? idx;
      return {
        id: r.analysisId,
        label: shortDateLabel(ts) || `Scan ${idx + 1}`,
        value: Math.round(r.results.overallScore),
        secondaryValue: Math.round(r.results.roleRelevanceScore),
        meta: `${r.fileName} (${r.targetRole})`,
        timestampMs: ts,
      };
    })
    .sort((a, b) => a.timestampMs - b.timestampMs);

  // 4. Interview Performance Trends
  const interviewTrends: TrendChartPoint[] = [...bundle.mockInterviews]
    .sort((a, b) => a.createdAtMs - b.createdAtMs)
    .map((s, idx) => ({
      id: s.sessionId,
      label: shortDateLabel(s.createdAtMs) || `Mock ${idx + 1}`,
      value: Math.round(s.overallScore),
      meta: `${s.category} · ${s.effectiveRole}`,
      timestampMs: s.createdAtMs,
    }));

  // 5. Learning Completion Chart
  const learningCompletion: LearningProgressChartBar[] = [];
  for (const rm of bundle.roadmaps.slice(0, 4)) {
    const prog = computeRoadmapProgress(
      rm.roadmap,
      bundle.roadmapProgressMap[rm.roadmapId] ?? null,
    );
    learningCompletion.push({
      id: `rm-${rm.roadmapId}`,
      label: rm.targetRole,
      kind: 'Learning Roadmap',
      completedCount: prog.completedTasksCount,
      totalCount: prog.totalTasksCount,
      completionPct: prog.overallProgressPercentage,
    });
  }
  for (const cp of careerStudyPlans.slice(0, 3)) {
    const totalTasks = cp.plan.days.reduce(
      (sum, d) =>
        sum +
        d.learningTasks.length +
        d.practicalExercises.length +
        d.revisionSessions.length,
      0,
    );
    learningCompletion.push({
      id: `cp-${cp.planId}`,
      label: cp.title,
      kind: 'Career Study Plan',
      completedCount: cp.completedTaskIds.length,
      totalCount: Math.max(1, totalTasks),
      completionPct:
        totalTasks > 0
          ? Math.min(100, Math.round((cp.completedTaskIds.length / totalTasks) * 100))
          : 0,
    });
  }
  for (const asp of bundle.assessmentStudyPlans.slice(0, 3)) {
    learningCompletion.push({
      id: `asp-${asp.planId}`,
      label: `${asp.category} (${asp.durationDays}d)`,
      kind: 'Assessment Plan',
      completedCount: asp.completedDays.length,
      totalCount: Math.max(1, asp.durationDays),
      completionPct: Math.min(
        100,
        Math.round((asp.completedDays.length / Math.max(1, asp.durationDays)) * 100),
      ),
    });
  }

  // 6. Subject-wise Assessment Accuracy
  const subjectAssessmentAccuracy: SubjectAccuracyBar[] = assessmentStats.subjectPerformance.map(
    (s) => {
      let attempted = 0;
      let correct = 0;
      for (const r of bundle.assessmentReports) {
        if (r.config.category === s.subject) {
          attempted += r.metrics.attemptedCount;
          correct += r.metrics.correctCount;
        }
      }
      return {
        subject: s.subject,
        accuracyPct: s.averageAccuracyPct,
        attemptedCount: attempted,
        correctCount: correct,
      };
    },
  );

  // 7. Application Status Distribution
  const statusCounts = new Map<string, number>();
  for (const app of bundle.internalApplications) {
    const st = app.status || 'Submitted';
    statusCounts.set(st, (statusCounts.get(st) ?? 0) + 1);
  }
  for (const ext of bundle.externalApplications) {
    const st = ext.status || 'Applied';
    statusCounts.set(st, (statusCounts.get(st) ?? 0) + 1);
  }
  const applicationStatusDistribution: ApplicationStatusSlice[] = Array.from(
    statusCounts.entries(),
  )
    .map(([status, count]) => ({ status, count }))
    .sort((a, b) => b.count - a.count);

  // 8. Placement Readiness History
  const readinessHistory: TrendChartPoint[] = [...snapshots]
    .filter((s) => typeof s.overallReadinessScore === 'number')
    .sort((a, b) => a.createdAtMs - b.createdAtMs)
    .map((s, idx) => ({
      id: s.snapshotId,
      label: shortDateLabel(s.createdAtMs) || `Snap ${idx + 1}`,
      value: Math.round(s.overallReadinessScore ?? 0),
      secondaryValue: s.signalCoveragePct,
      meta: `${s.readinessTier} (${s.signalCoveragePct}% coverage)`,
      timestampMs: s.createdAtMs,
    }));

  return {
    skillCompetencyRadar: skillCompetencyRadar.slice(0, 8),
    assessmentTrends,
    resumeHistory,
    interviewTrends,
    learningCompletion,
    subjectAssessmentAccuracy,
    applicationStatusDistribution,
    readinessHistory,
  };
}
