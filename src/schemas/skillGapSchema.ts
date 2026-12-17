import { z } from 'zod';
import { formatZodIssuePaths } from './resumeAnalysisSchema.ts';
import { deduplicateAndMergeSkillEvaluations } from '../utils/skillCoverage.ts';

export const SkillGapPrioritySchema = z.enum(['High', 'Medium', 'Low']);
export type SkillGapPriority = z.infer<typeof SkillGapPrioritySchema>;

export const SkillGapImportanceSchema = z.enum(['Critical', 'High', 'Moderate']);
export type SkillGapImportance = z.infer<typeof SkillGapImportanceSchema>;

export const SKILL_GAP_VERIFICATION_DISCLAIMER =
  'Skills listed as missing or unverified reflect competencies not explicitly evidenced in the analyzed resume PDF. They do not imply absence of real-world capability or represent proficiency test scores.';

export const SkillGapItemEvaluationSchema = z.object({
  skillName: z.string().trim().min(1).max(100),
  skillCategory: z.string().trim().min(1).max(80),
  importance: SkillGapImportanceSchema,
  learningPriority: SkillGapPrioritySchema,
  whyRelevant: z.string().trim().min(1).max(500),
  recommendedTopics: z.array(z.string().trim().min(1).max(160)).min(1).max(6),
  practicalExercise: z.string().trim().min(1).max(500),
  estimatedDuration: z.string().trim().min(1).max(80),
});
export type SkillGapItemEvaluation = z.infer<typeof SkillGapItemEvaluationSchema>;

export const SkillGapEvaluationResultSchema = z.object({
  summary: z.string().trim().min(1).max(800),
  verificationDisclaimer: z.string().trim().min(1).max(400),
  skillEvaluations: z.array(SkillGapItemEvaluationSchema).max(25),
});
export type SkillGapEvaluationResult = z.infer<typeof SkillGapEvaluationResultSchema>;

export const SkillCoverageMetricsSchema = z.object({
  matchingCount: z.number().int().min(0).max(100),
  missingCount: z.number().int().min(0).max(100),
  technicalCount: z.number().int().min(0).max(100),
  softCount: z.number().int().min(0).max(100),
  coveragePercentage: z.number().int().min(0).max(100),
  roleRelevanceScore: z.number().int().min(0).max(100),
  overallResumeScore: z.number().int().min(0).max(100),
});

export const SkillGapAnalyzeRequestSchema = z.object({
  sourceResumeAnalysisId: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .regex(/^[a-zA-Z0-9_-]+$/),
  targetRole: z.string().trim().min(2).max(120),
  roleRelevanceScore: z.number().int().min(0).max(100),
  overallResumeScore: z.number().int().min(0).max(100),
  technicalSkills: z.array(z.string().trim().min(1).max(80)).max(30),
  softSkills: z.array(z.string().trim().min(1).max(80)).max(20),
  matchingSkills: z.array(z.string().trim().min(1).max(80)).max(25),
  missingSkills: z.array(z.string().trim().min(1).max(80)).max(25),
  educationSummary: z.string().trim().max(1000).optional().default(''),
  projectExperience: z.array(z.string().trim().min(1).max(900)).max(12).optional().default([]),
  workExperience: z.array(z.string().trim().min(1).max(900)).max(12).optional().default([]),
});
export type SkillGapAnalyzeRequest = z.infer<typeof SkillGapAnalyzeRequestSchema>;

export const SkillGapAnalyzeApiSuccessSchema = z.object({
  sourceResumeAnalysisId: z.string().trim().min(1).max(128),
  targetRole: z.string().trim().min(2).max(120),
  evaluation: SkillGapEvaluationResultSchema,
});
export type SkillGapAnalyzeApiSuccess = z.infer<typeof SkillGapAnalyzeApiSuccessSchema>;

function normalizePriority(value: unknown): SkillGapPriority {
  if (typeof value !== 'string') return 'Medium';
  const lower = value.trim().toLowerCase();
  if (lower === 'high') return 'High';
  if (lower === 'low') return 'Low';
  return 'Medium';
}

function normalizeImportance(value: unknown): SkillGapImportance {
  if (typeof value !== 'string') return 'High';
  const lower = value.trim().toLowerCase();
  if (lower === 'critical' || lower === 'essential' || lower === 'must-have') {
    return 'Critical';
  }
  if (lower === 'moderate' || lower === 'medium' || lower === 'nice-to-have') {
    return 'Moderate';
  }
  return 'High';
}

function normalizeTopics(value: unknown): string[] {
  if (!Array.isArray(value)) {
    if (typeof value === 'string' && value.trim()) {
      return [value.trim().slice(0, 160)];
    }
    return ['Core fundamentals and practical implementation patterns'];
  }

  const topics: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item === 'string') {
      const cleaned = item.trim().slice(0, 160);
      if (cleaned && !seen.has(cleaned.toLowerCase())) {
        seen.add(cleaned.toLowerCase());
        topics.push(cleaned);
      }
    }
    if (topics.length >= 6) break;
  }

  return topics.length > 0
    ? topics
    : ['Core fundamentals and practical implementation patterns'];
}

function stripJsonCodeFences(rawText: string): string {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fencedMatch && fencedMatch[1]) {
    return fencedMatch[1].trim();
  }
  return trimmed;
}

export type SkillGapParseOutcome =
  | { ok: true; data: SkillGapEvaluationResult }
  | { ok: false; code: 'EMPTY' | 'MALFORMED_JSON' | 'INVALID_SCHEMA'; message: string; fields?: string[] };

export function parseAndNormalizeSkillGapEvaluation(rawText: string): SkillGapParseOutcome {
  const cleaned = stripJsonCodeFences(rawText);
  if (!cleaned) {
    return {
      ok: false,
      code: 'EMPTY',
      message: 'Gemini returned an empty skill gap evaluation. Please try again.',
    };
  }

  let parsedUnknown: unknown;
  try {
    parsedUnknown = JSON.parse(cleaned);
  } catch {
    return {
      ok: false,
      code: 'MALFORMED_JSON',
      message: 'Gemini returned malformed or truncated JSON output. Please refresh the evaluation.',
    };
  }

  if (!parsedUnknown || typeof parsedUnknown !== 'object' || Array.isArray(parsedUnknown)) {
    return {
      ok: false,
      code: 'INVALID_SCHEMA',
      message: 'Gemini returned an unexpected JSON structure instead of a skill gap evaluation object.',
      fields: ['root'],
    };
  }

  const record = parsedUnknown as Record<string, unknown>;
  const rawEvaluations = Array.isArray(record.skillEvaluations)
    ? record.skillEvaluations
    : [];

  const rawNormalizedEvaluations: SkillGapItemEvaluation[] = [];

  for (const entry of rawEvaluations) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const skillName =
      typeof item.skillName === 'string' ? item.skillName.trim().slice(0, 100) : '';
    if (!skillName) continue;

    const skillCategory =
      typeof item.skillCategory === 'string' && item.skillCategory.trim()
        ? item.skillCategory.trim().slice(0, 80)
        : 'Technical Competency';

    const whyRelevant =
      typeof item.whyRelevant === 'string' && item.whyRelevant.trim()
        ? item.whyRelevant.trim().slice(0, 500)
        : 'Frequently expected in target role workflows and technical evaluations.';

    const practicalExercise =
      typeof item.practicalExercise === 'string' && item.practicalExercise.trim()
        ? item.practicalExercise.trim().slice(0, 500)
        : 'Build a focused mini-project or portfolio module demonstrating this competency.';

    const estimatedDuration =
      typeof item.estimatedDuration === 'string' && item.estimatedDuration.trim()
        ? item.estimatedDuration.trim().slice(0, 80)
        : '1–2 weeks';

    rawNormalizedEvaluations.push({
      skillName,
      skillCategory,
      importance: normalizeImportance(item.importance),
      learningPriority: normalizePriority(item.learningPriority),
      whyRelevant,
      recommendedTopics: normalizeTopics(item.recommendedTopics),
      practicalExercise,
      estimatedDuration,
    });

    if (rawNormalizedEvaluations.length >= 25) break;
  }

  const normalizedEvaluations = deduplicateAndMergeSkillEvaluations(
    rawNormalizedEvaluations,
  ).slice(0, 25);

  const summaryRaw =
    typeof record.summary === 'string' ? record.summary.trim().slice(0, 800) : '';

  const candidate = {
    summary:
      summaryRaw ||
      'Structured evaluation of skills not yet evidenced on the selected resume report against target role requirements.',
    verificationDisclaimer: SKILL_GAP_VERIFICATION_DISCLAIMER,
    skillEvaluations: normalizedEvaluations,
  };

  const validation = SkillGapEvaluationResultSchema.safeParse(candidate);
  if (!validation.success) {
    const fields = formatZodIssuePaths(validation.error);
    return {
      ok: false,
      code: 'INVALID_SCHEMA',
      message: `AI skill gap response failed validation on fields: ${fields.join(', ')}.`,
      fields,
    };
  }

  return {
    ok: true,
    data: validation.data,
  };
}
