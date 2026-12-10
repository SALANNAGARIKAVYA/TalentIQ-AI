import { z } from 'zod';

export const CAREER_ASSISTANT_CATEGORIES = [
  'Career guidance',
  'Resume improvement',
  'Skill development',
  'Placement preparation',
  'Interview preparation',
  'Aptitude preparation',
  'Technical learning',
  'Job search guidance',
  'Internship preparation',
  'Daily study planning',
  'Professional communication',
  'Career roadmap recommendations',
] as const;

export type CareerAssistantCategory = (typeof CAREER_ASSISTANT_CATEGORIES)[number];

export const CAREER_ASSISTANT_LANGUAGES = ['English', 'Telugu', 'Hindi'] as const;

export type CareerAssistantLanguage = (typeof CAREER_ASSISTANT_LANGUAGES)[number];

export const CAREER_STUDY_PLAN_PRESETS = [
  'daily',
  '7_days',
  '15_days',
  '30_days',
  '60_days',
  '90_days',
  'custom',
] as const;

export type CareerStudyPlanPreset = (typeof CAREER_STUDY_PLAN_PRESETS)[number];

export const CAREER_ASSISTANT_ADVISORY_NOTICE =
  'AI Career Assistant responses and study plans are personalized advisory guidance grounded in your TalentIQ AI records. They do not guarantee job offers or campus selection, and TalentIQ AI does not submit applications on external platforms automatically.';

export const CAREER_CONTEXT_LIMITS = {
  targetRoleMax: 120,
  factLabelMax: 80,
  factValueMax: 240,
  sourceLabelMax: 80,
  unavailableSignalMax: 100,
  sourcesMaxCount: 12,
  factsMaxCount: 24,
  metricsMaxCount: 24,
  unavailableMaxCount: 14,
  userMessageMin: 2,
  userMessageMax: 2500,
  historyMaxCount: 16,
  historyContentMax: 6000,
  focusPriorityMax: 240,
  threadIdMax: 128,
} as const;

export const CareerContextFactSchema = z.object({
  label: z.string().trim().min(1).max(CAREER_CONTEXT_LIMITS.factLabelMax),
  value: z.string().trim().min(1).max(CAREER_CONTEXT_LIMITS.factValueMax),
  sourceType: z.enum(['student_provided', 'calculated_metric']),
});

export type CareerContextFact = z.infer<typeof CareerContextFactSchema>;

export const CareerAssistantSelectedContextSchema = z.object({
  category: z.enum(CAREER_ASSISTANT_CATEGORIES),
  language: z.enum(CAREER_ASSISTANT_LANGUAGES),
  targetRole: z.string().trim().max(CAREER_CONTEXT_LIMITS.targetRoleMax),
  contextSourcesUsed: z
    .array(z.string().trim().min(1).max(CAREER_CONTEXT_LIMITS.sourceLabelMax))
    .max(CAREER_CONTEXT_LIMITS.sourcesMaxCount),
  studentProvidedFacts: z
    .array(CareerContextFactSchema)
    .max(CAREER_CONTEXT_LIMITS.factsMaxCount),
  calculatedMetrics: z
    .array(CareerContextFactSchema)
    .max(CAREER_CONTEXT_LIMITS.metricsMaxCount),
  unavailableSignals: z
    .array(z.string().trim().min(1).max(CAREER_CONTEXT_LIMITS.unavailableSignalMax))
    .max(CAREER_CONTEXT_LIMITS.unavailableMaxCount),
});

export type CareerAssistantSelectedContext = z.infer<
  typeof CareerAssistantSelectedContextSchema
>;

export const CareerAssistantTurnInputSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(CAREER_CONTEXT_LIMITS.historyContentMax),
});

export type CareerAssistantTurnInput = z.infer<typeof CareerAssistantTurnInputSchema>;

export const CareerAssistantChatRequestSchema = z.object({
  threadId: z.string().trim().min(1).max(CAREER_CONTEXT_LIMITS.threadIdMax),
  category: z.enum(CAREER_ASSISTANT_CATEGORIES),
  language: z.enum(CAREER_ASSISTANT_LANGUAGES).default('English'),
  userMessage: z
    .string()
    .trim()
    .min(CAREER_CONTEXT_LIMITS.userMessageMin)
    .max(CAREER_CONTEXT_LIMITS.userMessageMax),
  history: z
    .array(CareerAssistantTurnInputSchema)
    .max(CAREER_CONTEXT_LIMITS.historyMaxCount)
    .default([]),
  selectedContext: CareerAssistantSelectedContextSchema,
  stream: z.boolean().optional(),
});

export type CareerAssistantChatRequest = z.infer<typeof CareerAssistantChatRequestSchema>;

export const CareerAssistantChatApiResponseSchema = z.object({
  reply: z.string().trim().min(1).max(12000),
  category: z.enum(CAREER_ASSISTANT_CATEGORIES),
  language: z.enum(CAREER_ASSISTANT_LANGUAGES),
  contextSourcesUsed: z.array(z.string().trim().min(1).max(80)).max(12),
  advisoryNotice: z.string().trim().min(10).max(400),
  modelName: z.string().trim().min(1).max(80),
});

export type CareerAssistantChatApiResponse = z.infer<
  typeof CareerAssistantChatApiResponseSchema
>;

export const CareerAssistantMessageStatusSchema = z.enum([
  'pending',
  'failed',
  'completed',
]);

export type CareerAssistantMessageStatus = z.infer<
  typeof CareerAssistantMessageStatusSchema
>;

export const CareerAssistantMessageSchema = z.object({
  id: z.string().trim().min(1).max(128),
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(12000),
  category: z.enum(CAREER_ASSISTANT_CATEGORIES),
  language: z.enum(CAREER_ASSISTANT_LANGUAGES),
  createdAtMs: z.number().int().nonnegative(),
  modelName: z.string().trim().max(80),
  contextSourcesUsed: z.array(z.string().trim().min(1).max(80)).max(12),
  advisoryNotice: z.string().trim().max(400),
  status: CareerAssistantMessageStatusSchema.optional(),
  errorMessage: z.string().trim().max(400).optional(),
});

export type CareerAssistantMessage = z.infer<typeof CareerAssistantMessageSchema>;

export const CareerStudyPlanRequestSchema = z
  .object({
    targetRole: z.string().trim().min(2).max(120),
    preset: z.enum(CAREER_STUDY_PLAN_PRESETS),
    durationDays: z.number().int().min(1).max(120),
    dailyAvailableHours: z.number().min(0.5).max(16),
    language: z.enum(CAREER_ASSISTANT_LANGUAGES).default('English'),
    focusPriority: z.string().trim().max(240).optional(),
    linkedRoadmapId: z.string().trim().max(128).nullable().optional(),
    linkedRoadmapTitle: z.string().trim().max(160).nullable().optional(),
    selectedContext: CareerAssistantSelectedContextSchema,
  })
  .superRefine((val, ctx) => {
    const presetDays: Record<CareerStudyPlanPreset, number | null> = {
      daily: 1,
      '7_days': 7,
      '15_days': 15,
      '30_days': 30,
      '60_days': 60,
      '90_days': 90,
      custom: null,
    };
    const expected = presetDays[val.preset];
    if (expected !== null && val.durationDays !== expected) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Duration must be ${expected} day(s) for preset ${val.preset}.`,
        path: ['durationDays'],
      });
    }
  });

export type CareerStudyPlanRequest = z.infer<typeof CareerStudyPlanRequestSchema>;

export const CareerStudyPlanTaskSchema = z.object({
  taskId: z.string().trim().min(1).max(64),
  kind: z.enum([
    'learning',
    'practical_exercise',
    'revision',
    'assessment',
    'mock_interview',
  ]),
  title: z.string().trim().min(2).max(180),
  estimatedMinutes: z.number().int().min(5).max(480),
  targetModulePath: z.string().trim().min(1).max(100),
});

export type CareerStudyPlanTask = z.infer<typeof CareerStudyPlanTaskSchema>;

export const CareerStudyPlanDaySchema = z.object({
  dayNumber: z.number().int().min(1).max(120),
  focusTitle: z.string().trim().min(2).max(160),
  estimatedHours: z.number().min(0.5).max(16),
  learningTasks: z.array(CareerStudyPlanTaskSchema).min(1).max(5),
  practicalExercises: z.array(CareerStudyPlanTaskSchema).max(4),
  revisionSessions: z.array(CareerStudyPlanTaskSchema).max(4),
  assessmentPractice: z.string().trim().min(2).max(260),
  mockInterviewPrep: z.string().trim().min(2).max(260),
  milestoneCheck: z.string().trim().min(2).max(260),
});

export type CareerStudyPlanDay = z.infer<typeof CareerStudyPlanDaySchema>;

export const CareerStudyPlanMilestoneSchema = z.object({
  milestoneId: z.string().trim().min(1).max(64),
  weekNumber: z.number().int().min(1).max(20),
  title: z.string().trim().min(2).max(160),
  successCriteria: z.string().trim().min(5).max(320),
  recommendedAssessmentAction: z.string().trim().min(3).max(200),
});

export type CareerStudyPlanMilestone = z.infer<typeof CareerStudyPlanMilestoneSchema>;

export const CareerStudyPlanDataSchema = z.object({
  summary: z.string().trim().min(10).max(900),
  dailyScheduleNote: z.string().trim().min(5).max(320),
  weeklyMilestones: z.array(CareerStudyPlanMilestoneSchema).min(1).max(16),
  days: z.array(CareerStudyPlanDaySchema).min(1).max(120),
  advisoryNote: z.string().trim().min(10).max(360),
});

export type CareerStudyPlanData = z.infer<typeof CareerStudyPlanDataSchema>;

export const CareerStudyPlanApiResponseSchema = z.object({
  plan: CareerStudyPlanDataSchema,
  modelName: z.string().trim().min(1).max(80),
});

export type CareerStudyPlanApiResponse = z.infer<
  typeof CareerStudyPlanApiResponseSchema
>;
