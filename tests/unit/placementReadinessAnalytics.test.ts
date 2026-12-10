import { Timestamp } from 'firebase/firestore';
import { describe, expect, it } from 'vitest';
import {
  PlacementReadinessInputBundle,
  computeCareerReadinessReport,
} from '../../src/utils/placementReadinessAnalytics';
import {
  AssessmentReportRecord,
  AssessmentSessionRecord,
  AssessmentStudyPlanRecord,
  ExternalTrackedApplicationRecord,
  JobApplicationRecord,
  JobMatchAnalysisRecord,
  LearningRoadmapProgressRecord,
  LearningRoadmapRecord,
  MockInterviewSessionRecord,
  ResumeAnalysisRecord,
  SkillGapAnalysisRecord,
  UniversalStudentProfileRecord,
} from '../../src/types';

function emptyBundle(): PlacementReadinessInputBundle {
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

function makeResume(score: number, role = 'Software Engineer'): ResumeAnalysisRecord {
  return {
    analysisId: 'res_1',
    uid: 'student_1',
    fileName: 'resume.pdf',
    targetRole: role,
    createdAt: Timestamp.now(),
    results: {
      overallScore: score,
      roleRelevanceScore: score,
      resumeStructureScore: score,
      projectExperienceScore: score,
      technicalSkills: ['TypeScript', 'React', 'Node.js', 'SQL'],
      softSkills: ['Communication'],
      educationSummary: 'B.Tech CSE',
      projectExperience: ['Campus Portal'],
      workExperience: ['Intern'],
      matchingSkills: ['TypeScript', 'React'],
      missingSkills: ['Docker'],
      strengths: ['Clean project structure'],
      weaknesses: ['Add measurable impact'],
      recommendations: [
        {
          priority: 'High',
          title: 'Add system architecture notes',
          detail: 'Document architecture choices and latency benchmarks.',
        },
      ],
      rubricNote: 'Advisory score only.',
    },
  };
}

function makeMixedAssessmentReport(): AssessmentReportRecord {
  return {
    reportId: 'rep_mixed_1',
    sessionId: 'sess_mixed_1',
    uid: 'student_1',
    title: 'Mixed Placement Test',
    config: {
      category: 'Mixed Placement Test',
      selectedTopics: ['Percentages', 'DBMS & SQL'],
      targetRole: 'Backend Developer',
      difficulty: 'Intermediate',
      language: 'English',
      questionCount: 10,
      durationMinutes: 15,
      negativeMarkingEnabled: false,
      negativeMarkRatio: 0.25,
      mode: 'Examination',
      companyPreset: 'None',
      customCompanyName: '',
      employerPatternOrJd: '',
    },
    effectiveCompanyLabel: '',
    startedAtMs: 1_700_000_000_000,
    submittedAtMs: 1_700_000_600_000,
    timedOut: false,
    status: 'submitted',
    questionReviews: [],
    metrics: {
      totalQuestions: 10,
      attemptedCount: 10,
      correctCount: 7,
      incorrectCount: 3,
      unansweredCount: 0,
      completionPercentage: 100,
      totalMarks: 10,
      grossMarksObtained: 7,
      marksObtained: 7,
      negativeMarksDeducted: 0,
      scorePercentage: 70,
      accuracyPercentage: 70,
      totalTimeSpentSec: 600,
      averageResponseTimeSec: 60,
      topicBreakdown: [
        {
          topic: 'DBMS & SQL',
          category: 'Mixed Placement Test',
          total: 5,
          attempted: 5,
          correct: 2,
          incorrect: 3,
          unanswered: 0,
          accuracyPct: 40,
          avgTimeSec: 70,
        },
        {
          topic: 'Percentages',
          category: 'Mixed Placement Test',
          total: 5,
          attempted: 5,
          correct: 5,
          incorrect: 0,
          unanswered: 0,
          accuracyPct: 100,
          avgTimeSec: 50,
        },
      ],
      difficultyBreakdown: [],
      strongestTopics: ['Percentages'],
      weakestTopics: ['DBMS & SQL'],
      timeManagementAnalysis: {
        averageActualTimeSec: 60,
        averageEstimatedTimeSec: 60,
        rushedIncorrectCount: 0,
        slowQuestionIds: [],
        pacingSummary: 'Balanced pacing.',
      },
      recommendedImprovementPlan: ['Revise DBMS joins and normalization.'],
    },
  };
}

describe('Module 04 Stage 4.5 — Placement Readiness Analytics Engine', () => {
  it('returns Insufficient Data with null score and zero signal coverage for empty workspace', () => {
    const report = computeCareerReadinessReport(emptyBundle());

    expect(report.overallReadinessScore).toBeNull();
    expect(report.signalCoveragePct).toBe(0);
    expect(report.startedDimensionsCount).toBe(0);
    expect(report.readinessTier).toBe('Insufficient Data');
    expect(report.dimensions).toHaveLength(7);
    expect(report.dimensions.every((d) => d.status === 'not_started' && d.score === null)).toBe(true);
  });

  it('keeps readinessTier at Insufficient Data when only 1 module has records without fabricating scores', () => {
    const bundle = emptyBundle();
    bundle.resumes = [makeResume(84)];

    const report = computeCareerReadinessReport(bundle);

    expect(report.startedDimensionsCount).toBe(1);
    expect(report.signalCoveragePct).toBe(20);
    expect(report.overallReadinessScore).toBe(84);
    expect(report.readinessTier).toBe('Insufficient Data');
    expect(report.dimensions.find((d) => d.id === 'technical_assessments')?.score).toBeNull();
  });

  it('splits Mixed Placement Test topics into Technical vs Aptitude and flags resume-vs-performance + role mismatch bottlenecks', () => {
    const bundle = emptyBundle();
    const resumeWithGaps = makeResume(82, 'Software Engineer');
    resumeWithGaps.results.missingSkills = ['Docker', 'Kubernetes', 'Redis', 'GraphQL'];
    bundle.resumes = [resumeWithGaps];
    bundle.assessmentReports = [makeMixedAssessmentReport()]; // Tech DBMS=40%, Apt Percentages=100%, Role='Backend Developer'
    bundle.skillGaps = [
      {
        analysisId: 'sg_1',
        uid: 'student_1',
        sourceResumeAnalysisId: 'res_1',
        sourceFileName: 'resume.pdf',
        targetRole: 'Software Engineer',
        targetRoleKey: 'software engineer',
        coverageMetrics: {
          matchingCount: 2,
          missingCount: 4,
          technicalCount: 4,
          softCount: 1,
          coveragePercentage: 33,
          roleRelevanceScore: 82,
          overallResumeScore: 82,
        },
        matchingSkills: ['TypeScript', 'React'],
        missingSkills: ['Docker', 'Kubernetes', 'Redis', 'GraphQL'],
        evaluation: {
          summary: 'Needs cloud depth.',
          verificationDisclaimer: 'Skills listed are unverified on resume.',
          skillEvaluations: [
            {
              skillName: 'Docker',
              skillCategory: 'Cloud & DevOps',
              importance: 'Critical',
              learningPriority: 'High',
              whyRelevant: 'Required for containerized backend deployment.',
              recommendedTopics: ['Containers', 'Dockerfiles'],
              practicalExercise: 'Dockerize a REST API service',
              estimatedDuration: '1 week',
            },
            {
              skillName: 'Kubernetes',
              skillCategory: 'Cloud & DevOps',
              importance: 'Critical',
              learningPriority: 'High',
              whyRelevant: 'Required for cluster orchestration.',
              recommendedTopics: ['Pods', 'Deployments'],
              practicalExercise: 'Deploy pod manifest locally',
              estimatedDuration: '1 week',
            },
            {
              skillName: 'Redis',
              skillCategory: 'Databases',
              importance: 'High',
              learningPriority: 'Medium',
              whyRelevant: 'Required for distributed caching.',
              recommendedTopics: ['Caching', 'Pub/Sub'],
              practicalExercise: 'Add Redis session cache',
              estimatedDuration: '4 days',
            },
          ],
        },
      } as SkillGapAnalysisRecord,
    ];
    bundle.assessmentSessions = [
      {
        sessionId: 'pending_1',
        uid: 'student_1',
        title: 'Pending Test',
        status: 'in_progress',
      } as AssessmentSessionRecord,
    ];

    const report = computeCareerReadinessReport(bundle);

    const techDim = report.dimensions.find((d) => d.id === 'technical_assessments');
    const aptDim = report.dimensions.find((d) => d.id === 'aptitude_assessments');
    expect(techDim?.score).toBe(40);
    expect(aptDim?.score).toBe(100);
    expect(report.roleAlignment.isAlignedAcrossModules).toBe(false);
    expect(report.bottlenecks.some((b) => b.id === 'resume-vs-performance-gap')).toBe(true);
    expect(report.bottlenecks.some((b) => b.id === 'unaddressed-skill-gaps')).toBe(true);
    expect(report.bottlenecks.some((b) => b.id === 'unfinished-assessments')).toBe(true);
  });

  it('computes weighted composite Placement Ready tier when all 7 dimensions exceed threshold', () => {
    const bundle = emptyBundle();
    bundle.resumes = [makeResume(88)];
    bundle.skillGaps = [
      {
        analysisId: 'sg_ok',
        uid: 'student_1',
        sourceResumeAnalysisId: 'res_1',
        sourceFileName: 'resume.pdf',
        targetRole: 'Software Engineer',
        targetRoleKey: 'software engineer',
        coverageMetrics: {
          matchingCount: 4,
          missingCount: 1,
          technicalCount: 4,
          softCount: 1,
          coveragePercentage: 80,
          roleRelevanceScore: 88,
          overallResumeScore: 88,
        },
        matchingSkills: ['TypeScript', 'React', 'Node.js', 'SQL'],
        missingSkills: ['Docker'],
        evaluation: {
          summary: 'Strong coverage',
          verificationDisclaimer: 'Skills listed are unverified on resume.',
          skillEvaluations: [
            {
              skillName: 'Docker',
              skillCategory: 'Cloud & DevOps',
              importance: 'Moderate',
              learningPriority: 'Low',
              whyRelevant: 'Helpful for packaging backend builds.',
              recommendedTopics: ['Docker Compose'],
              practicalExercise: 'Write multi-stage Dockerfile',
              estimatedDuration: '3 days',
            },
          ],
        },
      } as SkillGapAnalysisRecord,
    ];
    bundle.roadmaps = [
      {
        roadmapId: 'rm_1',
        uid: 'student_1',
        targetRole: 'Software Engineer',
        roadmap: {
          summary: '15-day plan',
          advisoryDisclaimer: 'Self-reported study progress.',
          totalDays: 2,
          totalEstimatedHours: 2,
          milestones: [
            {
              milestoneId: 'm_1',
              title: 'W1 Foundations',
              phaseLabel: 'Week 1',
              startDay: 1,
              endDay: 2,
              focusSkills: ['TypeScript', 'SQL'],
              goal: 'Complete foundational exercises.',
              milestoneCheck: 'Pass review',
            },
          ],
          days: [
            {
              taskId: 'task_1',
              dayNumber: 1,
              milestoneId: 'm_1',
              learningTopic: 'TypeScript',
              targetSkill: 'TypeScript',
              priority: 'High',
              learningObjectives: ['Strict typing'],
              studyConcepts: ['Generics'],
              practicalAssignment: 'Build typed service',
              estimatedMinutes: 60,
              estimatedDurationLabel: '1h',
              recommendedResources: [
                {
                  title: 'TypeScript Docs',
                  url: 'https://www.typescriptlang.org/docs/',
                  resourceType: 'Official Docs',
                },
              ],
              expectedOutcome: 'Typed modules',
            },
            {
              taskId: 'task_2',
              dayNumber: 2,
              milestoneId: 'm_1',
              learningTopic: 'SQL Joins',
              targetSkill: 'SQL',
              priority: 'High',
              learningObjectives: ['Joins & Indexes'],
              studyConcepts: ['Query Plans'],
              practicalAssignment: 'Write indexed queries',
              estimatedMinutes: 60,
              estimatedDurationLabel: '1h',
              recommendedResources: [
                {
                  title: 'PostgreSQL Docs',
                  url: 'https://www.postgresql.org/docs/',
                  resourceType: 'Official Docs',
                },
              ],
              expectedOutcome: 'Optimized queries',
            },
          ],
          capstone: {
            title: 'Capstone',
            overview: 'API Project',
            targetSkillsApplied: ['TypeScript', 'SQL'],
            estimatedHours: 4,
            deliverables: [
              { itemId: 'cap_1', title: 'Repo', detail: 'Push clean codebase' },
              { itemId: 'cap_2', title: 'Tests', detail: 'Add integration tests' },
            ],
            evaluationNote: 'Review PR',
          },
        },
      } as unknown as LearningRoadmapRecord,
    ];
    bundle.roadmapProgressMap = {
      rm_1: {
        roadmapId: 'rm_1',
        uid: 'student_1',
        completedTaskIds: ['task_1', 'task_2'],
        completedCapstoneItemIds: ['cap_1', 'cap_2'],
        updatedAtMs: Date.now(),
      } as unknown as LearningRoadmapProgressRecord,
    };
    bundle.assessmentStudyPlans = [
      {
        planId: 'sp_1',
        uid: 'student_1',
        durationDays: 5,
        completedDays: [1, 2, 3, 4, 5],
      } as unknown as AssessmentStudyPlanRecord,
    ];
    bundle.assessmentReports = [
      {
        ...makeMixedAssessmentReport(),
        config: {
          ...makeMixedAssessmentReport().config,
          targetRole: 'Software Engineer',
        },
        metrics: {
          ...makeMixedAssessmentReport().metrics,
          topicBreakdown: [
            {
              topic: 'DBMS & SQL',
              category: 'Technical MCQs',
              total: 5,
              attempted: 5,
              correct: 4,
              incorrect: 1,
              unanswered: 0,
              accuracyPct: 80,
              avgTimeSec: 45,
            },
            {
              topic: 'Percentages',
              category: 'Quantitative Aptitude',
              total: 5,
              attempted: 5,
              correct: 4,
              incorrect: 1,
              unanswered: 0,
              accuracyPct: 80,
              avgTimeSec: 45,
            },
          ],
        },
      },
    ];
    bundle.mockInterviews = [
      {
        sessionId: 'mi_1',
        uid: 'student_1',
        category: 'Technical',
        effectiveRole: 'Software Engineer',
        overallScore: 84,
        competencyScores: [
          { competency: 'Technical Accuracy', score: 85, rationale: 'Accurate concepts' },
          { competency: 'Communication Clarity', score: 83, rationale: 'Clear structure' },
          { competency: 'Problem Solving Depth', score: 84, rationale: 'Handled edge cases' },
        ],
        createdAtMs: Date.now(),
      } as unknown as MockInterviewSessionRecord,
    ];
    bundle.jobMatches = [
      {
        matchId: 'jm_1',
        uid: 'student_1',
        compatibilityScore: 85,
      } as unknown as JobMatchAnalysisRecord,
    ];
    bundle.internalApplications = [
      {
        applicationId: 'app_1',
        status: 'shortlisted',
      } as unknown as JobApplicationRecord,
    ];
    bundle.externalApplications = [] as ExternalTrackedApplicationRecord[];
    bundle.universalProfile = {
      uid: 'student_1',
      fullName: 'Alice Student',
      university: 'State University',
      degreeSpecialization: 'B.Tech CS',
      cgpa: 8.8,
      technicalSkills: ['TypeScript', 'React', 'SQL'],
      academicProjects: [{ title: 'Platform', summary: 'Built app' }],
      preferredRoles: ['Software Engineer'],
      githubUrl: 'https://github.com/alice',
      portfolioUrl: '',
      linkedInUrl: '',
    } as unknown as UniversalStudentProfileRecord;

    const report = computeCareerReadinessReport(bundle);

    expect(report.startedDimensionsCount).toBe(7);
    expect(report.signalCoveragePct).toBe(100);
    expect(report.readinessTier).toBe('Placement Ready');
    expect(report.overallReadinessScore).toBeGreaterThanOrEqual(80);
    expect(report.roleAlignment.isAlignedAcrossModules).toBe(true);
  });
});
