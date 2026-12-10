import { Timestamp } from 'firebase/firestore';
import { describe, expect, it } from 'vitest';
import {
  CAREER_ASSISTANT_CATEGORIES,
  CAREER_ASSISTANT_LANGUAGES,
  CAREER_CONTEXT_LIMITS,
  CAREER_STUDY_PLAN_PRESETS,
  CareerAssistantChatRequestSchema,
  CareerAssistantSelectedContextSchema,
  CareerStudyPlanRequestSchema,
} from '../../src/schemas/careerAssistantSchema';
import type { CareerStudyPlanRecord } from '../../src/types';
import {
  getSuggestedPromptsForCategory,
  normalizeCareerSelectedContext,
  selectRelevantCareerContext,
  splitTextIntoBoundedChunks,
  validateAndPrepareChatRequest,
  validateAndPrepareStudyPlanRequest,
} from '../../src/utils/careerAssistantContext';
import {
  type PlacementReadinessInputBundle,
  computeCareerReadinessReport,
} from '../../src/utils/placementReadinessAnalytics';
import {
  computeCareerPerformanceChartsData,
  computeStudentOverviewSummary,
  computeStudentProfileCompletionPct,
} from '../../src/utils/studentDashboardAnalytics';
import { SYNTHETIC_STUDENT_PROFILE } from '../fixtures/syntheticAuthFixtures';

function buildEmptyBundle(): PlacementReadinessInputBundle {
  return {
    resumes: [],
    skillGaps: [],
    roadmaps: [],
    roadmapProgressMap: {},
    assessmentSessions: [],
    assessmentReports: [],
    assessmentStudyPlans: [],
    mockInterviews: [],
    jobMatches: [],
    savedInternalJobs: [],
    savedExternalJobs: [],
    internalApplications: [],
    externalApplications: [],
    universalProfile: null,
    openCampusDrives: [],
  };
}

function buildPopulatedBundle(): PlacementReadinessInputBundle {
  const now = 1_750_000_000_000;
  return {
    resumes: [
      {
        analysisId: 'res_1',
        uid: SYNTHETIC_STUDENT_PROFILE.uid,
        fileName: 'kiran-resume-v2.pdf',
        targetRole: 'Full Stack Developer',
        createdAt: Timestamp.fromMillis(now - 2 * 86_400_000),
        results: {
          overallScore: 81,
          roleRelevanceScore: 84,
          resumeStructureScore: 80,
          projectExperienceScore: 79,
          technicalSkills: ['React', 'TypeScript', 'Node.js', 'SQL'],
          softSkills: ['Communication'],
          educationSummary: 'B.Tech CSE',
          projectExperience: ['Campus Portal'],
          workExperience: ['Intern'],
          matchingSkills: ['React', 'TypeScript', 'SQL'],
          missingSkills: ['Docker', 'Redis'],
          strengths: ['Full stack projects'],
          weaknesses: ['Missing quantified latency/scale outcomes'],
          recommendations: [{ priority: 'High', title: 'Quantify API impact', detail: 'Add p95 latency numbers.' }],
          rubricNote: 'Advisory score only.',
        },
      },
    ],
    skillGaps: [
      {
        analysisId: 'gap_1',
        uid: SYNTHETIC_STUDENT_PROFILE.uid,
        sourceResumeAnalysisId: 'res_1',
        sourceFileName: 'kiran-resume-v2.pdf',
        targetRole: 'Full Stack Developer',
        createdAt: Timestamp.fromMillis(now - 86_400_000),
        coverageMetrics: {
          coveragePercentage: 70,
          matchingCount: 3,
          missingCount: 2,
          technicalCount: 4,
          softCount: 1,
          overallResumeScore: 81,
          roleRelevanceScore: 84,
        },
        evaluation: {
          summary: 'Strong frontend/SQL, missing containerization & caching.',
          verificationDisclaimer: 'Advisory',
          skillEvaluations: [],
        },
      },
    ],
    roadmaps: [],
    roadmapProgressMap: {},
    assessmentSessions: [],
    assessmentReports: [
      {
        reportId: 'asmt_1',
        sessionId: 'sess_1',
        uid: SYNTHETIC_STUDENT_PROFILE.uid,
        title: 'Technical MCQs — Web & DBMS',
        config: {
          category: 'Technical MCQs',
          selectedTopics: ['DBMS & SQL', 'React'],
          targetRole: 'Full Stack Developer',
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
        startedAtMs: now - 3 * 86_400_000,
        submittedAtMs: now - 3 * 86_400_000 + 400_000,
        timedOut: false,
        status: 'submitted',
        questionReviews: [],
        metrics: {
          totalQuestions: 10,
          attemptedCount: 10,
          correctCount: 6,
          incorrectCount: 4,
          unansweredCount: 0,
          completionPercentage: 100,
          totalMarks: 10,
          grossMarksObtained: 6,
          marksObtained: 6,
          negativeMarksDeducted: 0,
          scorePercentage: 60,
          accuracyPercentage: 60,
          totalTimeSpentSec: 400,
          averageResponseTimeSec: 40,
          topicBreakdown: [],
          difficultyBreakdown: [],
          strongestTopics: ['React'],
          weakestTopics: ['DBMS & SQL'],
          timeManagementAnalysis: {
            averageActualTimeSec: 40,
            averageEstimatedTimeSec: 60,
            rushedIncorrectCount: 1,
            slowQuestionIds: [],
            pacingSummary: 'Balanced pacing.',
          },
          recommendedImprovementPlan: ['Practice query indexing'],
        },
      },
    ],
    assessmentStudyPlans: [],
    mockInterviews: [
      {
        sessionId: 'mi_1',
        uid: SYNTHETIC_STUDENT_PROFILE.uid,
        category: 'Technical Interview',
        effectiveRole: 'Full Stack Developer',
        difficulty: 'Intermediate',
        overallScore: 76,
        readinessAssessment: 'Interview Ready',
        overallSummary: 'Good component architecture explanation.',
        competencyScores: [
          { competency: 'Technical Knowledge', score: 78, feedback: 'Solid' },
          { competency: 'Communication', score: 74, feedback: 'Clear' },
        ],
        questions: [],
        createdAtMs: now - 4 * 86_400_000,
      } as unknown as PlacementReadinessInputBundle['mockInterviews'][number],
    ],
    jobMatches: [],
    savedInternalJobs: [
      {
        jobId: 'job_saved_1',
        jobTitle: 'Junior Full Stack Engineer',
        companyName: 'CloudCraft Systems',
        applicationDeadline: Timestamp.fromMillis(now + 5 * 86_400_000),
      } as unknown as PlacementReadinessInputBundle['savedInternalJobs'][number],
    ],
    savedExternalJobs: [],
    internalApplications: [
      {
        applicationId: 'app_1',
        jobId: 'job_1',
        uid: SYNTHETIC_STUDENT_PROFILE.uid,
        jobTitle: 'Frontend Developer',
        companyName: 'BrightStack',
        status: 'Shortlisted',
        submittedAtMs: now - 5 * 86_400_000,
        updatedAtMs: now - 86_400_000,
      } as unknown as PlacementReadinessInputBundle['internalApplications'][number],
    ],
    externalApplications: [],
    universalProfile: {
      uid: SYNTHETIC_STUDENT_PROFILE.uid,
      fullName: 'Kiran Rao',
      university: 'National Institute of Tech',
      degreeSpecialization: 'B.Tech CSE',
      cgpa: 8.6,
      cgpaScale: 10,
      technicalSkills: ['React', 'TypeScript', 'SQL', 'Node.js'],
      academicProjects: [{ title: 'Campus Portal', description: 'Built portal', techStack: ['React'] }],
      preferredRoles: ['Full Stack Developer'],
      githubUrl: 'https://github.com/kiran-demo',
      portfolioUrl: '',
      linkedInUrl: '',
      updatedAtMs: now - 10_000,
    } as unknown as PlacementReadinessInputBundle['universalProfile'],
    openCampusDrives: [
      {
        driveId: 'drive_1',
        companyName: 'Apex Software',
        title: 'Software Trainee',
        registrationDeadlineMs: now + 7 * 86_400_000,
      } as unknown as PlacementReadinessInputBundle['openCampusDrives'][number],
    ],
  };
}

describe('Module 04 Stage 4.5 — Career Assistant Context, Overview & Charts Analytics', () => {
  it('validates Stage 4.5 constants and Zod schemas for categories, languages, and presets', () => {
    expect(CAREER_ASSISTANT_CATEGORIES).toHaveLength(12);
    expect(CAREER_ASSISTANT_LANGUAGES).toEqual(['English', 'Telugu', 'Hindi']);
    expect(CAREER_STUDY_PLAN_PRESETS).toContain('daily');
    expect(CAREER_STUDY_PLAN_PRESETS).toContain('90_days');
    expect(CAREER_STUDY_PLAN_PRESETS).toContain('custom');

    expect(
      CareerAssistantChatRequestSchema.safeParse({
        threadId: 'thr_1',
        userMessage: 'Analyze my resume bottlenecks',
        category: 'Resume improvement',
        language: 'Telugu',
        history: [],
        selectedContext: {
          category: 'Resume improvement',
          language: 'Telugu',
          targetRole: 'Full Stack Developer',
          contextSourcesUsed: ['Student Profile'],
          studentProvidedFacts: [],
          calculatedMetrics: [],
          unavailableSignals: [],
        },
      }).success,
    ).toBe(true);

    expect(
      CareerStudyPlanRequestSchema.safeParse({
        preset: 'custom',
        durationDays: 21,
        dailyAvailableHours: 3,
        targetRole: 'Backend Engineer',
        language: 'Hindi',
        selectedContext: {
          category: 'Daily study planning',
          language: 'Hindi',
          targetRole: 'Backend Engineer',
          contextSourcesUsed: ['Student Profile'],
          studentProvidedFacts: [],
          calculatedMetrics: [],
          unavailableSignals: [],
        },
      }).success,
    ).toBe(true);
  });

  it('selects relevant context selectively per category and strictly separates facts vs metrics vs unavailable signals', () => {
    const bundle = buildPopulatedBundle();

    const aptitudeContext = selectRelevantCareerContext({
      category: 'Aptitude preparation',
      language: 'English',
      userQuery: 'How do I improve my assessment accuracy?',
      bundle,
      userProfile: SYNTHETIC_STUDENT_PROFILE,
    });
    expect(aptitudeContext.contextSourcesUsed).toContain('Placement Assessments');
    expect(aptitudeContext.contextSourcesUsed).not.toContain('Jobs & Applications');
    expect(aptitudeContext.studentProvidedFacts.every((f) => f.sourceType === 'student_provided')).toBe(true);
    expect(aptitudeContext.calculatedMetrics.every((m) => m.sourceType === 'calculated_metric')).toBe(true);

    const jobContext = selectRelevantCareerContext({
      category: 'Job search guidance',
      language: 'Telugu',
      userQuery: 'Which roles match me?',
      bundle,
      userProfile: SYNTHETIC_STUDENT_PROFILE,
    });
    expect(jobContext.contextSourcesUsed).toContain('Jobs & Applications');
    expect(jobContext.contextSourcesUsed).not.toContain('Placement Assessments');

    const emptyCtx = selectRelevantCareerContext({
      category: 'Career guidance',
      language: 'Hindi',
      bundle: buildEmptyBundle(),
      userProfile: SYNTHETIC_STUDENT_PROFILE,
    });
    expect(emptyCtx.unavailableSignals.length).toBeGreaterThanOrEqual(4);

    const report = computeCareerReadinessReport(bundle);
    expect(getSuggestedPromptsForCategory('Career guidance', 'Telugu', report)[0]).toContain(
      'Full Stack Developer',
    );
    expect(getSuggestedPromptsForCategory('Career guidance', 'Hindi', report)[0]).toContain(
      'Full Stack Developer',
    );
  });

  it('computes overview summary & positive pipeline status handling strictly from real records', () => {
    const emptyBundle = buildEmptyBundle();
    const emptyOverview = computeStudentOverviewSummary({
      userProfile: SYNTHETIC_STUDENT_PROFILE,
      bundle: emptyBundle,
      snapshots: [],
      nowMs: 1_750_000_000_000,
    });

    expect(emptyOverview.placementReadiness.score).toBeNull();
    expect(emptyOverview.placementReadiness.isProvisional).toBe(true);
    expect(emptyOverview.recentActivities).toHaveLength(0);
    expect(emptyOverview.upcomingDeadlines).toHaveLength(0);
    expect(emptyOverview.recommendedNextActions.length).toBeGreaterThan(0);

    const populated = buildPopulatedBundle();
    const studyPlan: CareerStudyPlanRecord = {
      planId: 'pln_1',
      uid: SYNTHETIC_STUDENT_PROFILE.uid,
      title: '7-Day Full Stack Sprint',
      preset: '7_days',
      durationDays: 7,
      dailyAvailableHours: 2,
      targetRole: 'Full Stack Developer',
      language: 'English',
      linkedRoadmapId: null,
      linkedRoadmapTitle: null,
      completedTaskIds: ['d1_learn_1'],
      completedMilestoneIds: [],
      createdAtMs: 1_750_000_000_000,
      updatedAtMs: 1_750_000_000_000,
      plan: {
        summary: 'Targeted sprint',
        dailyScheduleNote: '2 hours daily',
        advisoryNote: 'Advisory',
        weeklyMilestones: [],
        days: [
          {
            dayNumber: 1,
            focusTitle: 'DBMS Joins',
            estimatedHours: 2,
            learningTasks: [{ taskId: 'd1_learn_1', kind: 'learning', title: 'Review B-Tree indexes', estimatedMinutes: 45, targetModulePath: '/student/learning-roadmap' }],
            practicalExercises: [{ taskId: 'd1_prac_1', kind: 'practical_exercise', title: 'Write 5 join queries', estimatedMinutes: 45, targetModulePath: '/student/skill-gap' }],
            revisionSessions: [{ taskId: 'd1_rev_1', kind: 'revision', title: 'Flashcard recap', estimatedMinutes: 30, targetModulePath: '/student/assessments' }],
            assessmentPractice: 'Take DBMS timed drill',
            mockInterviewPrep: 'Explain ACID properties',
            milestoneCheck: 'Complete Day 1 checklist',
          },
        ],
      },
    };

    const populatedOverview = computeStudentOverviewSummary({
      userProfile: SYNTHETIC_STUDENT_PROFILE,
      bundle: populated,
      snapshots: [],
      careerStudyPlans: [studyPlan],
      nowMs: 1_750_000_000_000,
    });

    expect(computeStudentProfileCompletionPct(SYNTHETIC_STUDENT_PROFILE, populated.universalProfile)).toBe(100);
    expect(populatedOverview.firstName).toBe('Kiran');
    expect(populatedOverview.latestResumeScore).toBe(81);
    expect(populatedOverview.skillCoveragePct).toBe(60);
    expect(populatedOverview.studyPlanCompletionPct).toBe(33);
    expect(populatedOverview.savedJobsCount).toBe(1);
    expect(populatedOverview.activeApplicationsCount).toBe(1);
    expect(populatedOverview.upcomingDeadlines).toHaveLength(2);
    expect(populatedOverview.recentActivities.length).toBeGreaterThanOrEqual(4);
    expect(populatedOverview.readinessReport.dimensions.find((d) => d.id === 'job_readiness')?.score).toBeGreaterThan(20);
  });

  it('builds all 8 Career Performance Chart series with clean empty vs populated datasets', () => {
    const emptyCharts = computeCareerPerformanceChartsData(buildEmptyBundle(), [], []);
    expect(emptyCharts.assessmentTrends).toHaveLength(0);
    expect(emptyCharts.resumeHistory).toHaveLength(0);
    expect(emptyCharts.interviewTrends).toHaveLength(0);
    expect(emptyCharts.learningCompletion).toHaveLength(0);
    expect(emptyCharts.subjectAssessmentAccuracy).toHaveLength(0);
    expect(emptyCharts.applicationStatusDistribution).toHaveLength(0);
    expect(emptyCharts.readinessHistory).toHaveLength(0);

    const populated = buildPopulatedBundle();
    const charts = computeCareerPerformanceChartsData(
      populated,
      [
        {
          snapshotId: 'snap_1',
          uid: SYNTHETIC_STUDENT_PROFILE.uid,
          primaryTargetRole: 'Full Stack Developer',
          overallReadinessScore: 73,
          signalCoveragePct: 70,
          readinessTier: 'Nearly Ready',
          startedDimensionsCount: 5,
          dimensionScores: [],
          aiInsights: null,
          createdAtMs: 1_750_000_000_000,
        },
      ],
      [],
    );

    expect(charts.skillCompetencyRadar.length).toBeGreaterThanOrEqual(3);
    expect(charts.assessmentTrends).toHaveLength(1);
    expect(charts.resumeHistory).toHaveLength(1);
    expect(charts.interviewTrends).toHaveLength(1);
    expect(charts.subjectAssessmentAccuracy).toHaveLength(1);
    expect(charts.applicationStatusDistribution).toEqual([
      { status: 'Shortlisted', count: 1 },
    ]);
    expect(charts.readinessHistory).toHaveLength(1);
  });

  it('splits oversized 267-char resume weaknesses without losing information and conforms to 240-char schema limits', () => {
    const bundle = buildPopulatedBundle();
    const w1 = 'Missing quantified latency, throughput, and p95 SLA metrics across core backend API portfolio projects';
    const w2 = 'Limited production DevOps experience covering Docker containerization, CI/CD pipelines, and cloud deployment';
    const w3 = 'Insufficient emphasis on system design trade-offs and database indexing';
    const combined = `${w1} | ${w2} | ${w3}`;
    expect(combined.length).toBeGreaterThan(240);

    bundle.resumes[0].results.weaknesses = [w1, w2, w3];

    const selected = selectRelevantCareerContext({
      category: 'Career guidance',
      language: 'English',
      userQuery: 'Analyze my resume weaknesses and recommend next steps.',
      bundle,
      userProfile: SYNTHETIC_STUDENT_PROFILE,
    });

    expect(CareerAssistantSelectedContextSchema.safeParse(selected).success).toBe(true);
    for (const metric of selected.calculatedMetrics) {
      expect(metric.value.length).toBeLessThanOrEqual(CAREER_CONTEXT_LIMITS.factValueMax);
      expect(metric.label.length).toBeLessThanOrEqual(CAREER_CONTEXT_LIMITS.factLabelMax);
    }

    const weaknessMetrics = selected.calculatedMetrics.filter((m) =>
      m.label.startsWith('Flagged Resume Weaknesses'),
    );
    expect(weaknessMetrics.length).toBeGreaterThanOrEqual(2);
    const rejoined = weaknessMetrics.map((m) => m.value).join(' | ');
    expect(rejoined).toContain('p95 SLA metrics');
    expect(rejoined).toContain('Docker containerization');
    expect(rejoined).toContain('database indexing');

    const preparedChat = validateAndPrepareChatRequest({
      threadId: 'thr_norm_1',
      category: 'Career guidance',
      language: 'English',
      userMessage: 'How do I strengthen my resume?',
      history: [],
      selectedContext: selected,
    });
    expect(preparedChat.ok).toBe(true);

    const preparedPlan = validateAndPrepareStudyPlanRequest({
      targetRole: 'Full Stack Developer',
      preset: '7_days',
      durationDays: 7,
      dailyAvailableHours: 2,
      language: 'English',
      selectedContext: selected,
    });
    expect(preparedPlan.ok).toBe(true);
  });

  it('handles empty, null, oversized single sentences, and >24 item overflows while explicitly marking unavailable metrics', () => {
    const longSingleParagraph =
      'Candidate demonstrates strong fundamentals in TypeScript React PostgreSQL REST APIs microservices architecture distributed caching observability telemetry tracing and unit testing workflows across multi-tenant production cloud environments requiring strict role-based security controls and automated CI deployment gates.';
    expect(longSingleParagraph.length).toBeGreaterThan(240);
    const chunks = splitTextIntoBoundedChunks(longSingleParagraph, 240);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.length >= 1 && c.length <= 240)).toBe(true);

    const overflowFacts = Array.from({ length: 30 }, (_, i) => ({
      label: `Metric ${i + 1}`,
      value: `Detailed competency observation number ${i + 1} with extended description covering real project metrics.`,
      sourceType: 'calculated_metric' as const,
    }));

    const normalized = normalizeCareerSelectedContext({
      category: 'Career guidance',
      language: 'English',
      targetRole: '',
      contextSourcesUsed: ['Student Profile', 'Student Profile', 'Resume Analyzer'],
      studentProvidedFacts: [
        { label: 'Empty Fact', value: '   ', sourceType: 'student_provided' },
        { label: 'Valid Fact', value: '  B.Tech CSE  ', sourceType: 'student_provided' },
      ],
      calculatedMetrics: overflowFacts,
      unavailableSignals: ['', 'Mock Interview sessions'],
    });

    expect(normalized.targetRole).toBe('General Placement Preparation');
    expect(normalized.studentProvidedFacts).toHaveLength(1);
    expect(normalized.calculatedMetrics.length).toBeLessThanOrEqual(24);
    expect(normalized.calculatedMetrics.every((m) => m.value.length <= 240)).toBe(true);
    expect(CareerAssistantSelectedContextSchema.safeParse(normalized).success).toBe(true);

    // Ensure unavailable metrics are marked explicitly rather than inventing zeros
    const partialBundle = buildEmptyBundle();
    const noZeroContext = selectRelevantCareerContext({
      category: 'Aptitude preparation',
      language: 'English',
      bundle: partialBundle,
      userProfile: null,
    });
    const profileMetric = noZeroContext.calculatedMetrics.find(
      (m) => m.label === 'Profile Completeness',
    );
    expect(profileMetric?.value).toContain('Unavailable');
    expect(noZeroContext.unavailableSignals).toContain('Completed Placement Assessments');

    // Submitted session with pending/missing scored report must mark metric values as Unavailable instead of 0%
    const pendingScoreBundle = buildEmptyBundle();
    pendingScoreBundle.assessmentSessions = [
      {
        sessionId: 'sess_pending_1',
        uid: SYNTHETIC_STUDENT_PROFILE.uid,
        title: 'Pending Score Session',
        status: 'submitted',
        startedAtMs: 1_750_000_000_000,
        updatedAtMs: 1_750_000_010_000,
      } as unknown as PlacementReadinessInputBundle['assessmentSessions'][number],
    ];
    const baseReport = buildPopulatedBundle().assessmentReports[0];
    pendingScoreBundle.assessmentReports = [
      {
        ...baseReport,
        reportId: 'rep_null_metrics',
        metrics: {
          ...baseReport.metrics,
          scorePercentage: null as unknown as number,
          accuracyPercentage: null as unknown as number,
          averageResponseTimeSec: null as unknown as number,
        },
      },
    ];
    const pendingScoreContext = selectRelevantCareerContext({
      category: 'Aptitude preparation',
      language: 'English',
      bundle: pendingScoreBundle,
      userProfile: SYNTHETIC_STUDENT_PROFILE,
    });
    const perfMetric = pendingScoreContext.calculatedMetrics.find(
      (m) => m.label === 'Assessment Performance',
    );
    expect(perfMetric?.value).toContain('Unavailable');
    expect(perfMetric?.value).not.toContain('Avg 0%');

    // Client-side validation rejects invalid userMessage before submission
    const invalidReq = validateAndPrepareChatRequest({
      threadId: 'thr_bad',
      category: 'Career guidance',
      language: 'English',
      userMessage: ' ',
      history: [],
      selectedContext: normalized,
    });
    expect(invalidReq.ok).toBe(false);
  });
});
