import { Timestamp } from 'firebase/firestore';
import {
  LearningRoadmapData,
  LearningRoadmapProgressRecord,
  LearningRoadmapRecord,
  ResumeAnalysisRecord,
  SkillGapAnalysisRecord,
} from '../../src/types';
import { LEARNING_ROADMAP_ADVISORY_DISCLAIMER } from '../../src/schemas/learningRoadmapSchema';
import { SYNTHETIC_STUDENT_UID } from './syntheticAuthFixtures';
import { SYNTHETIC_GEMINI_ANALYSIS_RESULT } from './syntheticResumeFixtures';

export const SYNTHETIC_RESUME_RECORD: ResumeAnalysisRecord = {
  analysisId: 'syntheticResumeDoc001',
  uid: SYNTHETIC_STUDENT_UID,
  fileName: 'jordan-software-developer-resume-2026-with-extended-filename.pdf',
  targetRole: 'Software Developer',
  results: SYNTHETIC_GEMINI_ANALYSIS_RESULT,
  createdAt: Timestamp.fromMillis(1735776000000),
};

export const SYNTHETIC_SKILL_GAP_RECORD: SkillGapAnalysisRecord = {
  analysisId: 'syntheticSkillGapDoc001',
  uid: SYNTHETIC_STUDENT_UID,
  sourceResumeAnalysisId: SYNTHETIC_RESUME_RECORD.analysisId,
  sourceFileName: SYNTHETIC_RESUME_RECORD.fileName,
  targetRole: 'Software Developer',
  coverageMetrics: {
    matchingCount: 4,
    missingCount: 2,
    technicalCount: 5,
    softCount: 2,
    coveragePercentage: 67,
    roleRelevanceScore: 82,
    overallResumeScore: 79,
  },
  evaluation: {
    summary:
      'Strong core TypeScript and React alignment; container orchestration and GraphQL API schema design are unverified in the analyzed resume.',
    verificationDisclaimer:
      'Missing or unverified skills reflect items not evidenced in the uploaded resume PDF and do not represent proficiency scores.',
    skillEvaluations: [
      {
        skillName: 'Kubernetes',
        skillCategory: 'Architecture & Tools',
        importance: 'High',
        learningPriority: 'High',
        whyRelevant: 'Production web teams package and scale services on managed Kubernetes clusters.',
        recommendedTopics: ['Pods & Deployments', 'Health Probes', 'ConfigMaps & Secrets'],
        practicalExercise: 'Deploy a Node.js API container locally with readiness probes.',
        estimatedDuration: '1 week',
      },
      {
        skillName: 'GraphQL',
        skillCategory: 'Technical',
        importance: 'Moderate',
        learningPriority: 'Medium',
        whyRelevant: 'Modern full-stack roles frequently integrate typed GraphQL schemas alongside REST.',
        recommendedTopics: ['Schema SDL', 'Resolvers & N+1 Prevention'],
        practicalExercise: 'Expose a read-only GraphQL query endpoint with validation.',
        estimatedDuration: '5 days',
      },
    ],
  },
  createdAt: Timestamp.fromMillis(1735862400000),
};

export function createSyntheticRoadmapData(totalDays: 15 | 30 | 60 | 90 = 15): LearningRoadmapData {
  const milestoneCount = totalDays === 15 ? 3 : totalDays === 30 ? 4 : totalDays === 60 ? 4 : 6;
  const chunk = Math.ceil(totalDays / milestoneCount);

  const milestones = Array.from({ length: milestoneCount }, (_, idx) => {
    const startDay = idx * chunk + 1;
    const endDay = Math.min(totalDays, (idx + 1) * chunk);
    return {
      milestoneId: `m${idx + 1}`,
      phaseLabel: `Phase ${idx + 1}`,
      title: `Phase ${idx + 1}: Core Skill Execution`,
      startDay,
      endDay,
      focusSkills: idx % 2 === 0 ? ['Kubernetes'] : ['GraphQL'],
      goal: `Complete hands-on labs for days ${startDay} to ${endDay}.`,
      milestoneCheck: `Verify working deliverable for Phase ${idx + 1}.`,
    };
  });

  const days = Array.from({ length: totalDays }, (_, idx) => {
    const dayNumber = idx + 1;
    const milestone =
      milestones.find((m) => dayNumber >= m.startDay && dayNumber <= m.endDay) ?? milestones[0];
    const targetSkill = dayNumber % 2 === 1 ? 'Kubernetes' : 'GraphQL';
    return {
      dayNumber,
      taskId: `day-${dayNumber}`,
      milestoneId: milestone.milestoneId,
      learningTopic: `Day ${dayNumber} Practice: ${targetSkill}`,
      targetSkill,
      priority: (dayNumber % 2 === 1 ? 'High' : 'Medium') as 'High' | 'Medium',
      learningObjectives: [`Apply ${targetSkill} workflow in a small verified sandbox.`],
      studyConcepts: [`${targetSkill} architecture patterns and failure modes`],
      practicalAssignment: `Complete structured lab exercise ${dayNumber} and document results.`,
      estimatedMinutes: 90,
      estimatedDurationLabel: '1 hr 30 min',
      recommendedResources: [
        {
          label: `${targetSkill} Official Documentation`,
          resourceType: 'Official Docs' as const,
          searchQuery: `${targetSkill} official getting started guide`,
        },
      ],
      expectedOutcome: `Working tested code snippet for ${targetSkill} module ${dayNumber}.`,
    };
  });

  return {
    summary: `Complete ${totalDays}-day balanced curriculum for Software Developer covering Kubernetes and GraphQL.`,
    advisoryDisclaimer: LEARNING_ROADMAP_ADVISORY_DISCLAIMER,
    totalDays,
    totalEstimatedHours: Math.round((totalDays * 90) / 60),
    milestones,
    days,
    capstone: {
      title: 'Cloud-Native Service & GraphQL Gateway Capstone',
      overview: 'Package a tested service with GraphQL gateway and container deployment manifests.',
      targetSkillsApplied: ['Kubernetes', 'GraphQL'],
      estimatedHours: 4,
      deliverables: [
        {
          itemId: 'cap-1',
          title: 'Container Manifests & Probes',
          detail: 'Create deployment and liveness probe manifests.',
        },
        {
          itemId: 'cap-2',
          title: 'Typed API Schema & Tests',
          detail: 'Implement schema validation and integration tests.',
        },
      ],
      evaluationNote: 'Self-paced portfolio deliverable included within scheduled roadmap hours.',
    },
  };
}

export function createSyntheticRoadmapRecord(
  totalDays: 15 | 30 | 60 | 90 = 15,
): LearningRoadmapRecord {
  return {
    roadmapId: `syntheticRoadmapDoc${totalDays}`,
    uid: SYNTHETIC_STUDENT_UID,
    sourceSkillGapAnalysisId: SYNTHETIC_SKILL_GAP_RECORD.analysisId,
    sourceFileName: SYNTHETIC_RESUME_RECORD.fileName,
    targetRole: 'Software Developer',
    preferences: {
      durationDays: totalDays,
      dailyHours: 2,
      learningLevel: 'Intermediate',
      learningStyle: 'Balanced',
    },
    roadmap: createSyntheticRoadmapData(totalDays),
    createdAt: Timestamp.fromMillis(1735948800000),
  };
}

export const SYNTHETIC_PROGRESS_RECORD: LearningRoadmapProgressRecord = {
  roadmapId: 'syntheticRoadmapDoc15',
  uid: SYNTHETIC_STUDENT_UID,
  completedTaskIds: ['day-1', 'day-2', 'day-3'],
  completedMilestoneIds: [],
  completedCapstoneItemIds: ['cap-1'],
  currentDay: 4,
  updatedAt: Timestamp.fromMillis(1736035200000),
};
