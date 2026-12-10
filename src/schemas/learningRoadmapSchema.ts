import { z } from 'zod';
import { formatZodIssuePaths } from './resumeAnalysisSchema.ts';

export const LEARNING_DURATION_OPTIONS = [15, 30, 60, 90] as const;
export type LearningDurationDays = (typeof LEARNING_DURATION_OPTIONS)[number];

export const DAILY_STUDY_HOUR_OPTIONS = [1, 2, 3, 4] as const;
export type DailyStudyHours = (typeof DAILY_STUDY_HOUR_OPTIONS)[number];

export const LEARNING_LEVEL_OPTIONS = ['Beginner', 'Intermediate', 'Advanced'] as const;
export type LearningLevel = (typeof LEARNING_LEVEL_OPTIONS)[number];

export const LEARNING_STYLE_OPTIONS = ['Theory', 'Practical', 'Balanced'] as const;
export type LearningStyle = (typeof LEARNING_STYLE_OPTIONS)[number];

export const ROADMAP_RESOURCE_TYPES = [
  'Official Docs',
  'Guide / Tutorial',
  'Practice / Sandbox',
  'Search Query',
] as const;
export type RoadmapResourceType = (typeof ROADMAP_RESOURCE_TYPES)[number];

export const LEARNING_ROADMAP_ADVISORY_DISCLAIMER =
  'This roadmap provides structured daily practice activities derived from your saved skill gap report. Completing tasks tracks your study progress and does not represent verified professional proficiency, formal certification, or guaranteed hiring outcomes.';

export const VERIFIED_RESOURCE_DOMAINS: ReadonlyArray<{
  keywords: string[];
  label: string;
  url: string;
  resourceType: RoadmapResourceType;
}> = [
  {
    keywords: ['python', 'django', 'flask', 'fastapi'],
    label: 'Python Official Documentation',
    url: 'https://docs.python.org/3/',
    resourceType: 'Official Docs',
  },
  {
    keywords: ['typescript', 'ts'],
    label: 'TypeScript Handbook (Official Docs)',
    url: 'https://www.typescriptlang.org/docs/',
    resourceType: 'Official Docs',
  },
  {
    keywords: ['javascript', 'es6', 'dom', 'html', 'css', 'web'],
    label: 'MDN Web Docs',
    url: 'https://developer.mozilla.org/',
    resourceType: 'Official Docs',
  },
  {
    keywords: ['react', 'hooks', 'jsx', 'frontend'],
    label: 'React Official Documentation',
    url: 'https://react.dev/learn',
    resourceType: 'Official Docs',
  },
  {
    keywords: ['node', 'nodejs', 'node.js', 'npm'],
    label: 'Node.js Official Documentation',
    url: 'https://nodejs.org/en/docs',
    resourceType: 'Official Docs',
  },
  {
    keywords: ['express', 'rest api', 'middleware'],
    label: 'Express.js Guide',
    url: 'https://expressjs.com/',
    resourceType: 'Official Docs',
  },
  {
    keywords: ['sql', 'postgres', 'postgresql', 'database', 'rdbms'],
    label: 'PostgreSQL Official Documentation',
    url: 'https://www.postgresql.org/docs/',
    resourceType: 'Official Docs',
  },
  {
    keywords: ['docker', 'container', 'dockerfile'],
    label: 'Docker Official Guides',
    url: 'https://docs.docker.com/get-started/',
    resourceType: 'Official Docs',
  },
  {
    keywords: ['kubernetes', 'k8s'],
    label: 'Kubernetes Documentation',
    url: 'https://kubernetes.io/docs/home/',
    resourceType: 'Official Docs',
  },
  {
    keywords: ['git', 'github', 'version control'],
    label: 'Git Official Documentation',
    url: 'https://git-scm.com/doc',
    resourceType: 'Official Docs',
  },
  {
    keywords: ['pandas', 'dataframe'],
    label: 'pandas User Guide',
    url: 'https://pandas.pydata.org/docs/user_guide/index.html',
    resourceType: 'Official Docs',
  },
  {
    keywords: ['numpy'],
    label: 'NumPy Documentation',
    url: 'https://numpy.org/doc/',
    resourceType: 'Official Docs',
  },
  {
    keywords: ['scikit', 'sklearn', 'machine learning', 'ml'],
    label: 'scikit-learn User Guide',
    url: 'https://scikit-learn.org/stable/user_guide.html',
    resourceType: 'Official Docs',
  },
  {
    keywords: ['pytorch', 'deep learning'],
    label: 'PyTorch Tutorials',
    url: 'https://pytorch.org/tutorials/',
    resourceType: 'Official Docs',
  },
  {
    keywords: ['tensorflow', 'keras'],
    label: 'TensorFlow Guide',
    url: 'https://www.tensorflow.org/guide',
    resourceType: 'Official Docs',
  },
  {
    keywords: ['java', 'spring', 'spring boot'],
    label: 'Spring Boot Official Guides',
    url: 'https://spring.io/guides',
    resourceType: 'Official Docs',
  },
  {
    keywords: ['firebase', 'firestore'],
    label: 'Firebase Documentation',
    url: 'https://firebase.google.com/docs',
    resourceType: 'Official Docs',
  },
  {
    keywords: ['tailwind', 'tailwindcss'],
    label: 'Tailwind CSS Documentation',
    url: 'https://tailwindcss.com/docs',
    resourceType: 'Official Docs',
  },
];

const ALLOWED_RESOURCE_HOSTS = new Set(
  VERIFIED_RESOURCE_DOMAINS.map((entry) => new URL(entry.url).hostname),
);

export function findVerifiedResourceForSkill(
  skillOrTopic: string,
): { label: string; url: string; resourceType: RoadmapResourceType } | null {
  const lower = skillOrTopic.toLowerCase();
  for (const entry of VERIFIED_RESOURCE_DOMAINS) {
    if (entry.keywords.some((kw) => lower.includes(kw))) {
      return {
        label: entry.label,
        url: entry.url,
        resourceType: entry.resourceType,
      };
    }
  }
  return null;
}

export function sanitizeVerifiedResourceUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return undefined;
    if (!ALLOWED_RESOURCE_HOSTS.has(parsed.hostname)) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export const LearningPreferencesSchema = z.object({
  durationDays: z
    .number()
    .int()
    .refine(
      (v): v is LearningDurationDays =>
        (LEARNING_DURATION_OPTIONS as readonly number[]).includes(v),
      { message: 'Duration must be 15, 30, 60, or 90 days.' },
    ),
  dailyHours: z
    .number()
    .int()
    .refine(
      (v): v is DailyStudyHours =>
        (DAILY_STUDY_HOUR_OPTIONS as readonly number[]).includes(v),
      { message: 'Daily study time must be 1, 2, 3, or 4 hours.' },
    ),
  learningLevel: z.enum(LEARNING_LEVEL_OPTIONS),
  learningStyle: z.enum(LEARNING_STYLE_OPTIONS),
});
export type LearningPreferences = z.infer<typeof LearningPreferencesSchema>;

export const DEFAULT_LEARNING_PREFERENCES: LearningPreferences = {
  durationDays: 30,
  dailyHours: 2,
  learningLevel: 'Intermediate',
  learningStyle: 'Balanced',
};

export const RoadmapResourceSchema = z.object({
  label: z.string().trim().min(1).max(140),
  resourceType: z.enum(ROADMAP_RESOURCE_TYPES),
  searchQuery: z.string().trim().min(1).max(160),
  verifiedUrl: z.string().trim().max(240).optional(),
});
export type RoadmapResource = z.infer<typeof RoadmapResourceSchema>;

export const RoadmapDayTaskSchema = z.object({
  taskId: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[a-zA-Z0-9_-]+$/),
  dayNumber: z.number().int().min(1).max(90),
  milestoneId: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[a-zA-Z0-9_-]+$/),
  learningTopic: z.string().trim().min(1).max(140),
  targetSkill: z.string().trim().min(1).max(100),
  priority: z.enum(['High', 'Medium', 'Low']),
  learningObjectives: z.array(z.string().trim().min(1).max(180)).min(1).max(4),
  studyConcepts: z.array(z.string().trim().min(1).max(160)).min(1).max(5),
  practicalAssignment: z.string().trim().min(1).max(420),
  estimatedMinutes: z.number().int().min(15).max(240),
  estimatedDurationLabel: z.string().trim().min(1).max(40),
  recommendedResources: z.array(RoadmapResourceSchema).min(1).max(3),
  expectedOutcome: z.string().trim().min(1).max(280),
});
export type RoadmapDayTask = z.infer<typeof RoadmapDayTaskSchema>;

export const RoadmapMilestoneSchema = z.object({
  milestoneId: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[a-zA-Z0-9_-]+$/),
  title: z.string().trim().min(1).max(120),
  phaseLabel: z.string().trim().min(1).max(60),
  startDay: z.number().int().min(1).max(90),
  endDay: z.number().int().min(1).max(90),
  focusSkills: z.array(z.string().trim().min(1).max(80)).min(1).max(8),
  goal: z.string().trim().min(1).max(320),
  milestoneCheck: z.string().trim().min(1).max(240),
});
export type RoadmapMilestone = z.infer<typeof RoadmapMilestoneSchema>;

export const RoadmapCapstoneDeliverableSchema = z.object({
  itemId: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[a-zA-Z0-9_-]+$/),
  title: z.string().trim().min(1).max(120),
  detail: z.string().trim().min(1).max(260),
});
export type RoadmapCapstoneDeliverable = z.infer<typeof RoadmapCapstoneDeliverableSchema>;

export const RoadmapCapstoneSchema = z.object({
  title: z.string().trim().min(1).max(140),
  overview: z.string().trim().min(1).max(600),
  targetSkillsApplied: z.array(z.string().trim().min(1).max(80)).min(1).max(10),
  estimatedHours: z.number().int().min(2).max(40),
  deliverables: z.array(RoadmapCapstoneDeliverableSchema).min(2).max(6),
  evaluationNote: z.string().trim().min(1).max(300),
});
export type RoadmapCapstone = z.infer<typeof RoadmapCapstoneSchema>;

export const LearningRoadmapDataSchema = z
  .object({
    summary: z.string().trim().min(1).max(700),
    advisoryDisclaimer: z.string().trim().min(1).max(400),
    totalDays: z.number().int().min(15).max(90),
    totalEstimatedHours: z.number().int().min(1).max(360),
    milestones: z.array(RoadmapMilestoneSchema).min(1).max(16),
    days: z.array(RoadmapDayTaskSchema).min(15).max(90),
    capstone: RoadmapCapstoneSchema,
  })
  .superRefine((val, ctx) => {
    if (val.days.length !== val.totalDays) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['days'],
        message: `Expected ${val.totalDays} daily tasks, received ${val.days.length}.`,
      });
    }
    const milestoneIds = new Set(val.milestones.map((m) => m.milestoneId));
    const seenDays = new Set<number>();
    for (let i = 0; i < val.days.length; i += 1) {
      const day = val.days[i];
      if (day.dayNumber !== i + 1 || seenDays.has(day.dayNumber)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['days', i, 'dayNumber'],
          message: `Daily tasks must be continuously numbered 1..${val.totalDays}.`,
        });
      }
      seenDays.add(day.dayNumber);
      if (!milestoneIds.has(day.milestoneId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['days', i, 'milestoneId'],
          message: `Unknown milestoneId "${day.milestoneId}".`,
        });
      }
    }
  });
export type LearningRoadmapData = z.infer<typeof LearningRoadmapDataSchema>;

export const LearningRoadmapGenerateRequestSchema = z.object({
  sourceSkillGapAnalysisId: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .regex(/^[a-zA-Z0-9_-]+$/),
  targetRole: z.string().trim().min(2).max(120),
  preferences: LearningPreferencesSchema,
  coveragePercentage: z.number().int().min(0).max(100),
  skillGapSummary: z.string().trim().max(800).optional().default(''),
  skillEvaluations: z
    .array(
      z.object({
        skillName: z.string().trim().min(1).max(100),
        skillCategory: z.string().trim().min(1).max(80),
        importance: z.enum(['Critical', 'High', 'Moderate']),
        learningPriority: z.enum(['High', 'Medium', 'Low']),
        recommendedTopics: z.array(z.string().trim().min(1).max(160)).max(6),
        practicalExercise: z.string().trim().max(500),
        estimatedDuration: z.string().trim().max(80),
      }),
    )
    .max(25),
});
export type LearningRoadmapGenerateRequest = z.infer<
  typeof LearningRoadmapGenerateRequestSchema
>;

export const LearningRoadmapGenerateApiSuccessSchema = z
  .object({
    sourceSkillGapAnalysisId: z.string().trim().min(1).max(128),
    targetRole: z.string().trim().min(2).max(120),
    preferences: LearningPreferencesSchema,
    roadmap: LearningRoadmapDataSchema,
  })
  .superRefine((val, ctx) => {
    const maxHours = val.preferences.durationDays * val.preferences.dailyHours;
    const maxMinutesPerDay = val.preferences.dailyHours * 60;
    if (val.roadmap.totalDays !== val.preferences.durationDays) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['roadmap', 'totalDays'],
        message: `totalDays (${val.roadmap.totalDays}) must match selected duration (${val.preferences.durationDays}).`,
      });
    }
    if (val.roadmap.totalEstimatedHours > maxHours) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['roadmap', 'totalEstimatedHours'],
        message: `totalEstimatedHours (${val.roadmap.totalEstimatedHours}) exceeds schedule budget (${maxHours}h).`,
      });
    }
    for (let i = 0; i < val.roadmap.days.length; i += 1) {
      if (val.roadmap.days[i].estimatedMinutes > maxMinutesPerDay) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['roadmap', 'days', i, 'estimatedMinutes'],
          message: `Day ${val.roadmap.days[i].dayNumber} exceeds daily limit (${maxMinutesPerDay} mins).`,
        });
      }
    }
  });
export type LearningRoadmapGenerateApiSuccess = z.infer<
  typeof LearningRoadmapGenerateApiSuccessSchema
>;

export const LearningRoadmapProgressPayloadSchema = z.object({
  roadmapId: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .regex(/^[a-zA-Z0-9_-]+$/),
  uid: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .regex(/^[a-zA-Z0-9_-]+$/),
  completedTaskIds: z.array(z.string().trim().min(1).max(32)).max(90),
  completedMilestoneIds: z.array(z.string().trim().min(1).max(32)).max(20),
  completedCapstoneItemIds: z.array(z.string().trim().min(1).max(32)).max(12),
  currentDay: z.number().int().min(1).max(90),
});

export interface MilestoneWindow {
  milestoneId: string;
  phaseLabel: string;
  startDay: number;
  endDay: number;
}

export function buildMilestoneSchedule(
  durationDays: LearningDurationDays,
): MilestoneWindow[] {
  const span = durationDays === 15 ? 5 : 7;
  const windows: MilestoneWindow[] = [];
  let start = 1;
  let idx = 1;

  while (start <= durationDays) {
    const remainingAfterThis = durationDays - (start + span - 1);
    const end =
      remainingAfterThis > 0 && remainingAfterThis <= 2
        ? durationDays
        : Math.min(durationDays, start + span - 1);

    const prefix = durationDays === 15 ? `Phase ${idx}` : `Week ${idx}`;
    windows.push({
      milestoneId: `milestone-${idx}`,
      phaseLabel: `${prefix} (Days ${start}–${end})`,
      startDay: start,
      endDay: end,
    });
    start = end + 1;
    idx += 1;
  }

  return windows;
}

export function formatMinutesLabel(minutes: number): string {
  const clamped = Math.max(15, Math.round(minutes));
  if (clamped < 60) {
    return `${clamped} mins`;
  }
  const hrs = Math.floor(clamped / 60);
  const rem = clamped % 60;
  if (rem === 0) {
    return `${hrs} ${hrs === 1 ? 'hr' : 'hrs'}`;
  }
  return `${hrs}h ${rem}m`;
}

export function formatDayTaskId(dayNumber: number): string {
  return `day-${String(dayNumber).padStart(2, '0')}`;
}

export function stripJsonCodeFences(rawText: string): string {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fencedMatch && fencedMatch[1]) {
    return fencedMatch[1].trim();
  }
  return trimmed;
}

export function normalizeStringList(
  value: unknown,
  fallback: string[],
  maxItems: number,
  maxLength: number,
): string[] {
  if (!Array.isArray(value)) {
    return fallback;
  }
  const cleaned: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item === 'string') {
      const text = item.trim().slice(0, maxLength);
      if (text && !seen.has(text.toLowerCase())) {
        seen.add(text.toLowerCase());
        cleaned.push(text);
      }
    }
    if (cleaned.length >= maxItems) break;
  }
  return cleaned.length > 0 ? cleaned : fallback;
}

export function normalizeRoadmapResources(
  rawResources: unknown,
  targetSkill: string,
  learningTopic: string,
): RoadmapResource[] {
  const items = Array.isArray(rawResources) ? rawResources : [];
  const normalized: RoadmapResource[] = [];
  const seenLabels = new Set<string>();

  for (const entry of items) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const rawLabel = typeof obj.label === 'string' ? obj.label.trim().slice(0, 140) : '';
    if (!rawLabel) continue;
    if (seenLabels.has(rawLabel.toLowerCase())) continue;
    seenLabels.add(rawLabel.toLowerCase());

    const rawType = typeof obj.resourceType === 'string' ? obj.resourceType.trim() : '';
    const resourceType: RoadmapResourceType = (
      ROADMAP_RESOURCE_TYPES as readonly string[]
    ).includes(rawType)
      ? (rawType as RoadmapResourceType)
      : 'Search Query';

    const searchQuery =
      typeof obj.searchQuery === 'string' && obj.searchQuery.trim()
        ? obj.searchQuery.trim().slice(0, 160)
        : `${targetSkill} ${learningTopic}`.trim().slice(0, 160);

    const safeUrl = sanitizeVerifiedResourceUrl(obj.verifiedUrl);
    normalized.push({
      label: rawLabel,
      resourceType: safeUrl ? resourceType : 'Search Query',
      searchQuery,
      ...(safeUrl ? { verifiedUrl: safeUrl } : {}),
    });
    if (normalized.length >= 2) break;
  }

  const verifiedMatch =
    findVerifiedResourceForSkill(targetSkill) ??
    findVerifiedResourceForSkill(learningTopic);

  if (verifiedMatch && !normalized.some((r) => r.verifiedUrl === verifiedMatch.url)) {
    if (normalized.length >= 2) {
      normalized.pop();
    }
    normalized.unshift({
      label: verifiedMatch.label,
      resourceType: verifiedMatch.resourceType,
      searchQuery: `${targetSkill} official documentation`,
      verifiedUrl: verifiedMatch.url,
    });
  }

  if (normalized.length === 0) {
    normalized.push({
      label: `Search: ${targetSkill} — ${learningTopic}`.slice(0, 140),
      resourceType: 'Search Query',
      searchQuery: `${targetSkill} ${learningTopic} tutorial documentation`.slice(0, 160),
    });
  }

  return normalized;
}

export function normalizeDayTask(
  rawDay: unknown,
  expectedDayNumber: number,
  milestoneId: string,
  maxDailyMinutes: number,
  fallbackSkill: string,
): RoadmapDayTask {
  const obj =
    rawDay && typeof rawDay === 'object' ? (rawDay as Record<string, unknown>) : {};

  const targetSkill =
    typeof obj.targetSkill === 'string' && obj.targetSkill.trim()
      ? obj.targetSkill.trim().slice(0, 100)
      : fallbackSkill.slice(0, 100) || 'Core Role Skill';

  const learningTopic =
    typeof obj.learningTopic === 'string' && obj.learningTopic.trim()
      ? obj.learningTopic.trim().slice(0, 140)
      : `Foundations of ${targetSkill}`.slice(0, 140);

  const rawPriority =
    typeof obj.priority === 'string' ? obj.priority.trim().toLowerCase() : '';
  const priority: 'High' | 'Medium' | 'Low' =
    rawPriority === 'high' ? 'High' : rawPriority === 'low' ? 'Low' : 'Medium';

  const rawMinutes = Number(obj.estimatedMinutes);
  const estimatedMinutes = Number.isFinite(rawMinutes)
    ? Math.max(20, Math.min(maxDailyMinutes, Math.round(rawMinutes)))
    : Math.min(maxDailyMinutes, Math.max(30, Math.round(maxDailyMinutes * 0.85)));

  const learningObjectives = normalizeStringList(
    obj.learningObjectives,
    [`Understand core concepts and practical application of ${targetSkill}`],
    4,
    180,
  );

  const studyConcepts = normalizeStringList(
    obj.studyConcepts,
    [`${targetSkill} core principles`, 'Common workflows and error handling'],
    5,
    160,
  );

  const practicalAssignment =
    typeof obj.practicalAssignment === 'string' && obj.practicalAssignment.trim()
      ? obj.practicalAssignment.trim().slice(0, 420)
      : `Complete a hands-on exercise applying ${learningTopic} and document key takeaways.`;

  const expectedOutcome =
    typeof obj.expectedOutcome === 'string' && obj.expectedOutcome.trim()
      ? obj.expectedOutcome.trim().slice(0, 280)
      : `Able to explain and apply ${learningTopic} in a scoped practice task.`;

  const recommendedResources = normalizeRoadmapResources(
    obj.recommendedResources,
    targetSkill,
    learningTopic,
  );

  return {
    taskId: formatDayTaskId(expectedDayNumber),
    dayNumber: expectedDayNumber,
    milestoneId,
    learningTopic,
    targetSkill,
    priority,
    learningObjectives,
    studyConcepts,
    practicalAssignment,
    estimatedMinutes,
    estimatedDurationLabel: formatMinutesLabel(estimatedMinutes),
    recommendedResources,
    expectedOutcome,
  };
}

export function reconcileDurationSummary(
  rawSummary: unknown,
  durationDays: LearningDurationDays,
  dailyHours: DailyStudyHours,
  targetRole: string,
  learningLevel: LearningLevel,
  learningStyle: LearningStyle,
): string {
  const fallback = `Structured ${durationDays}-day ${learningStyle.toLowerCase()} curriculum for ${targetRole} (${learningLevel} level, capped at ${dailyHours} hour${dailyHours === 1 ? '' : 's'}/day), prioritizing core skill gaps through milestone checkpoints and an integrated capstone project.`;
  if (typeof rawSummary !== 'string' || !rawSummary.trim()) {
    return fallback.slice(0, 700);
  }

  let text = rawSummary.trim().replace(/\s+/g, ' ');

  if (durationDays !== 15) {
    text = text.replace(/\b15([-\s]*days?)\b/gi, `${durationDays}$1`);
  }

  const mentionsDuration = new RegExp(`\\b${durationDays}[-\\s]*days?\\b`, 'i').test(text);
  if (!mentionsDuration) {
    text = `${durationDays}-day ${learningStyle.toLowerCase()} plan for ${targetRole}: ${text}`;
  }

  return text.slice(0, 700);
}

export function validateAssembledRoadmap(
  candidate: unknown,
):
  | { ok: true; data: LearningRoadmapData }
  | { ok: false; message: string; fields: string[] } {
  const parsed = LearningRoadmapDataSchema.safeParse(candidate);
  if (!parsed.success) {
    const fields = formatZodIssuePaths(parsed.error);
    return {
      ok: false,
      message: `Generated roadmap failed schema validation on fields: ${fields.join(', ')}.`,
      fields,
    };
  }
  return { ok: true, data: parsed.data };
}
