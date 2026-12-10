import { z } from 'zod';

export const PLACEMENT_READINESS_ADVISORY_NOTICE =
  'Placement Readiness scores and Career Intelligence briefings are deterministic and advisory career diagnostics derived strictly from your saved TalentIQ AI activity. They do not guarantee hiring or campus selection outcomes.';

export const READINESS_DIMENSION_IDS = [
  'resume_quality',
  'skill_coverage',
  'roadmap_completion',
  'technical_assessments',
  'aptitude_assessments',
  'mock_interviews',
  'job_readiness',
] as const;

export type ReadinessDimensionId = (typeof READINESS_DIMENSION_IDS)[number];

export const READINESS_TIERS = [
  'Placement Ready',
  'Nearly Ready',
  'Developing',
  'Foundational',
  'Insufficient Data',
] as const;

export type ReadinessTier = (typeof READINESS_TIERS)[number];

export const DIMENSION_STATUS_VALUES = [
  'strong',
  'moderate',
  'needs_attention',
  'not_started',
] as const;

export type ReadinessDimensionStatus = (typeof DIMENSION_STATUS_VALUES)[number];

export const ReadinessSignalFactSchema = z.object({
  label: z.string().trim().min(1).max(80),
  value: z.string().trim().min(1).max(120),
});

export type ReadinessSignalFact = z.infer<typeof ReadinessSignalFactSchema>;

export const ReadinessDimensionSummarySchema = z.object({
  id: z.enum(READINESS_DIMENSION_IDS),
  label: z.string().trim().min(2).max(80),
  weightPct: z.number().int().min(1).max(100),
  score: z.number().min(0).max(100).nullable(),
  status: z.enum(DIMENSION_STATUS_VALUES),
  summary: z.string().trim().min(2).max(280),
  evidenceHeadline: z.string().trim().min(1).max(160),
  actionLabel: z.string().trim().min(2).max(80),
  actionPath: z.string().trim().min(1).max(120),
  facts: z.array(ReadinessSignalFactSchema).max(6),
});

export type ReadinessDimensionSummary = z.infer<typeof ReadinessDimensionSummarySchema>;

export const PlacementReadinessInsightRequestSchema = z.object({
  primaryTargetRole: z.string().trim().min(2).max(120),
  overallReadinessScore: z.number().min(0).max(100).nullable(),
  signalCoveragePct: z.number().int().min(0).max(100),
  readinessTier: z.enum(READINESS_TIERS),
  startedDimensionsCount: z.number().int().min(0).max(7),
  totalDimensionsCount: z.number().int().min(1).max(7),
  dimensions: z
    .array(
      z.object({
        id: z.enum(READINESS_DIMENSION_IDS),
        label: z.string().trim().min(2).max(80),
        weightPct: z.number().int().min(1).max(100),
        score: z.number().min(0).max(100).nullable(),
        status: z.enum(DIMENSION_STATUS_VALUES),
        evidenceHeadline: z.string().trim().min(1).max(160),
      }),
    )
    .min(1)
    .max(7),
  topBottlenecks: z.array(z.string().trim().min(1).max(240)).max(8),
  roleTargetsObserved: z.array(z.string().trim().min(1).max(120)).max(10),
  evidencedSkills: z.array(z.string().trim().min(1).max(80)).max(30),
  missingRoleSkills: z.array(z.string().trim().min(1).max(80)).max(20),
  weakAssessmentTopics: z.array(z.string().trim().min(1).max(100)).max(15),
  interviewImprovementAreas: z.array(z.string().trim().min(1).max(100)).max(10),
});

export type PlacementReadinessInsightRequest = z.infer<
  typeof PlacementReadinessInsightRequestSchema
>;

export const CrossModuleCorrelationItemSchema = z.object({
  title: z.string().trim().min(3).max(140),
  signalPair: z.string().trim().min(3).max(120),
  observation: z.string().trim().min(10).max(400),
  priority: z.enum(['High', 'Medium', 'Low']),
});

export type CrossModuleCorrelationItem = z.infer<
  typeof CrossModuleCorrelationItemSchema
>;

export const ReadinessSprintActionSchema = z.object({
  phaseLabel: z.string().trim().min(2).max(40),
  focusArea: z.string().trim().min(2).max(100),
  concreteAction: z.string().trim().min(10).max(380),
  targetModulePath: z.string().trim().min(1).max(100),
  expectedImpact: z.string().trim().min(5).max(220),
});

export type ReadinessSprintAction = z.infer<typeof ReadinessSprintActionSchema>;

export const PlacementReadinessAiInsightsSchema = z.object({
  executiveBrief: z.string().trim().min(20).max(900),
  recruiterPerspective: z.string().trim().min(20).max(700),
  crossModuleCorrelations: z.array(CrossModuleCorrelationItemSchema).min(1).max(5),
  fourteenDaySprint: z.array(ReadinessSprintActionSchema).min(2).max(5),
  honestyDisclaimer: z.string().trim().min(20).max(400),
});

export type PlacementReadinessAiInsights = z.infer<
  typeof PlacementReadinessAiInsightsSchema
>;

export const PlacementReadinessApiResponseSchema = z.object({
  insights: PlacementReadinessAiInsightsSchema,
});

export type PlacementReadinessApiResponse = z.infer<
  typeof PlacementReadinessApiResponseSchema
>;
