import { z } from 'zod';

export const TARGET_JOB_ROLES = [
  'Data Analyst',
  'Business Analyst',
  'Software Developer',
  'Full Stack Developer',
  'Python Developer',
  'Java Developer',
  'AI/ML Engineer',
  'Data Scientist',
  'Backend Developer',
  'Custom Job Role',
] as const;

export const TargetJobRoleSchema = z.enum(TARGET_JOB_ROLES);
export type TargetJobRole = z.infer<typeof TargetJobRoleSchema>;

export const RecommendationPrioritySchema = z.enum(['High', 'Medium', 'Low']);
export type RecommendationPriority = z.infer<typeof RecommendationPrioritySchema>;

export const ResumeRecommendationSchema = z.object({
  priority: RecommendationPrioritySchema,
  title: z.string().trim().min(1).max(160),
  detail: z.string().trim().min(1).max(800),
});
export type ResumeRecommendation = z.infer<typeof ResumeRecommendationSchema>;

export const RUBRIC_NOTE_TEXT =
  'Advisory estimate calculated using TalentIQ AI weighted rubric: Role Relevance (40%), Resume Structure & Clarity (30%), and Project & Experience Depth (30%). Not a guaranteed ATS score or hiring decision.';

const BoundedScoreSchema = z.number().int().min(0).max(100);

export const ResumeAnalysisResultSchema = z.object({
  overallScore: BoundedScoreSchema,
  roleRelevanceScore: BoundedScoreSchema,
  resumeStructureScore: BoundedScoreSchema,
  projectExperienceScore: BoundedScoreSchema,
  technicalSkills: z.array(z.string().trim().min(1).max(80)).max(30),
  softSkills: z.array(z.string().trim().min(1).max(80)).max(20),
  educationSummary: z.string().trim().min(1).max(1000),
  projectExperience: z.array(z.string().trim().min(1).max(900)).max(12),
  workExperience: z.array(z.string().trim().min(1).max(900)).max(12),
  strengths: z.array(z.string().trim().min(1).max(500)).max(10),
  weaknesses: z.array(z.string().trim().min(1).max(500)).max(10),
  matchingSkills: z.array(z.string().trim().min(1).max(80)).max(25),
  missingSkills: z.array(z.string().trim().min(1).max(80)).max(25),
  recommendations: z.array(ResumeRecommendationSchema).max(10),
  rubricNote: z.string().trim().min(1).max(500),
});
export type ResumeAnalysisResult = z.infer<typeof ResumeAnalysisResultSchema>;

export const ResumeAnalyzeRequestSchema = z
  .object({
    resumeText: z.string().trim().min(80).max(40000),
    targetRole: TargetJobRoleSchema,
    customRoleTitle: z.string().trim().max(100).optional().default(''),
    jobDescription: z.string().trim().max(8000).optional().default(''),
    consentConfirmed: z.literal(true),
  })
  .superRefine((data, ctx) => {
    if (data.targetRole === 'Custom Job Role' && data.customRoleTitle.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['customRoleTitle'],
        message: 'Enter a custom job role title between 2 and 100 characters.',
      });
    }
  });
export type ResumeAnalyzeRequest = z.infer<typeof ResumeAnalyzeRequestSchema>;

export const ResumeAnalyzeApiSuccessSchema = z.object({
  targetRole: z.string().trim().min(2).max(120),
  analysis: ResumeAnalysisResultSchema,
});
export type ResumeAnalyzeApiSuccess = z.infer<typeof ResumeAnalyzeApiSuccessSchema>;

export const ResumeAnalyzeApiErrorSchema = z.object({
  stage: z.string().optional(),
  error: z.string().min(1),
});

/**
 * Bounds text to `maxLen` without chopping mid-word or mid-sentence when avoidable.
 * Prefers ending on a complete sentence (`[.!?]`), otherwise falls back to the last word boundary.
 */
export function boundTextAtNaturalBoundary(rawText: string, maxLen: number): string {
  const cleaned = rawText.replace(/\s+/g, ' ').trim();
  if (!cleaned || maxLen <= 0) return '';
  if (cleaned.length <= maxLen) return cleaned;

  const candidate = cleaned.slice(0, maxLen).trimEnd();
  const minSentenceFloor = Math.floor(maxLen * 0.5);

  let lastSentenceEnd = -1;
  const sentenceMatcher = /[.!?](?=\s|$)/g;
  let match: RegExpExecArray | null;
  while ((match = sentenceMatcher.exec(candidate)) !== null) {
    lastSentenceEnd = match.index + 1;
  }

  if (lastSentenceEnd >= minSentenceFloor) {
    return candidate.slice(0, lastSentenceEnd).trim();
  }

  const nextChar = cleaned[maxLen];
  if (!nextChar || /\s/.test(nextChar)) {
    return candidate;
  }

  const lastSpaceIdx = candidate.lastIndexOf(' ');
  if (lastSpaceIdx >= Math.floor(maxLen * 0.4)) {
    const wordTrimmed = candidate.slice(0, lastSpaceIdx).replace(/[,;:\-]+$/g, '').trim();
    if (wordTrimmed) return wordTrimmed;
  }

  return candidate;
}

function parseStrictScore(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, Math.min(100, Math.round(value)));
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed)) {
        return Math.max(0, Math.min(100, Math.round(parsed)));
      }
    }
  }
  return null;
}

function normalizeStringArrayField(
  value: unknown,
  maxItems: number,
  maxItemLen: number,
): string[] {
  if (value === null || value === undefined) {
    return [];
  }

  const rawItems = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? [value]
      : [];

  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of rawItems) {
    let text = '';
    if (typeof item === 'string') {
      text = item.trim();
    } else if (item && typeof item === 'object') {
      const record = item as Record<string, unknown>;
      const parts = [record.title, record.name, record.role, record.summary, record.detail, record.description]
        .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
        .map((part) => part.trim());
      text = parts.join(' — ');
    }

    const bounded = boundTextAtNaturalBoundary(text, maxItemLen);
    if (bounded && !seen.has(bounded)) {
      seen.add(bounded);
      result.push(bounded);
    }

    if (result.length >= maxItems) {
      break;
    }
  }

  return result;
}

function normalizePriority(value: unknown): RecommendationPriority {
  if (typeof value !== 'string') {
    return 'Medium';
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === 'high') return 'High';
  if (normalized === 'low') return 'Low';
  return 'Medium';
}

function normalizeRecommendationsField(value: unknown): ResumeRecommendation[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const items: ResumeRecommendation[] = [];
  for (const entry of value) {
    if (typeof entry === 'string') {
      const trimmed = boundTextAtNaturalBoundary(entry, 800);
      if (trimmed) {
        items.push({
          priority: 'Medium',
          title: boundTextAtNaturalBoundary(trimmed, 120),
          detail: trimmed,
        });
      }
    } else if (entry && typeof entry === 'object') {
      const record = entry as Record<string, unknown>;
      const title =
        typeof record.title === 'string'
          ? boundTextAtNaturalBoundary(record.title, 160)
          : '';
      const detail =
        typeof record.detail === 'string'
          ? boundTextAtNaturalBoundary(record.detail, 800)
          : typeof record.description === 'string'
            ? boundTextAtNaturalBoundary(record.description, 800)
            : '';
      if (title && detail) {
        items.push({
          priority: normalizePriority(record.priority),
          title,
          detail,
        });
      } else if (title || detail) {
        const text = title || detail;
        items.push({
          priority: normalizePriority(record.priority),
          title: boundTextAtNaturalBoundary(text, 160),
          detail: boundTextAtNaturalBoundary(text, 800),
        });
      }
    }

    if (items.length >= 10) {
      break;
    }
  }

  return items;
}

function stripJsonCodeFences(rawText: string): string {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fencedMatch && fencedMatch[1]) {
    return fencedMatch[1].trim();
  }
  return trimmed;
}

export type GeminiParseOutcome =
  | { ok: true; data: ResumeAnalysisResult }
  | { ok: false; code: 'EMPTY' | 'MALFORMED_JSON' | 'INVALID_SCHEMA'; message: string; fields?: string[] };

export function parseAndNormalizeGeminiAnalysis(rawText: string): GeminiParseOutcome {
  const cleaned = stripJsonCodeFences(rawText);
  if (!cleaned) {
    return {
      ok: false,
      code: 'EMPTY',
      message: 'Gemini returned an empty analysis response. Please try again.',
    };
  }

  let parsedUnknown: unknown;
  try {
    parsedUnknown = JSON.parse(cleaned);
  } catch {
    return {
      ok: false,
      code: 'MALFORMED_JSON',
      message: 'Gemini returned malformed or truncated JSON output. Please try analyzing again.',
    };
  }

  if (!parsedUnknown || typeof parsedUnknown !== 'object' || Array.isArray(parsedUnknown)) {
    return {
      ok: false,
      code: 'INVALID_SCHEMA',
      message: 'Gemini returned an unexpected JSON structure instead of an analysis object.',
      fields: ['root'],
    };
  }

  const record = parsedUnknown as Record<string, unknown>;
  const roleRelevanceScore = parseStrictScore(record.roleRelevanceScore);
  const resumeStructureScore = parseStrictScore(record.resumeStructureScore);
  const projectExperienceScore = parseStrictScore(record.projectExperienceScore);

  const missingScores: string[] = [];
  if (roleRelevanceScore === null) missingScores.push('roleRelevanceScore');
  if (resumeStructureScore === null) missingScores.push('resumeStructureScore');
  if (projectExperienceScore === null) missingScores.push('projectExperienceScore');

  if (missingScores.length > 0) {
    return {
      ok: false,
      code: 'INVALID_SCHEMA',
      message: `AI response omitted required rubric score fields (${missingScores.join(', ')}). Please try analyzing again.`,
      fields: missingScores,
    };
  }

  const weightedOverallScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        roleRelevanceScore! * 0.4 +
          resumeStructureScore! * 0.3 +
          projectExperienceScore! * 0.3,
      ),
    ),
  );

  const educationSummaryRaw =
    typeof record.educationSummary === 'string'
      ? boundTextAtNaturalBoundary(record.educationSummary, 1000)
      : '';

  const candidate = {
    overallScore: weightedOverallScore,
    roleRelevanceScore: roleRelevanceScore!,
    resumeStructureScore: resumeStructureScore!,
    projectExperienceScore: projectExperienceScore!,
    technicalSkills: normalizeStringArrayField(record.technicalSkills, 30, 80),
    softSkills: normalizeStringArrayField(record.softSkills, 20, 80),
    educationSummary:
      educationSummaryRaw || 'No formal education details detected in the uploaded resume.',
    projectExperience: normalizeStringArrayField(record.projectExperience, 12, 900),
    workExperience: normalizeStringArrayField(record.workExperience, 12, 900),
    strengths: normalizeStringArrayField(record.strengths, 10, 500),
    weaknesses: normalizeStringArrayField(record.weaknesses, 10, 500),
    matchingSkills: normalizeStringArrayField(record.matchingSkills, 25, 80),
    missingSkills: normalizeStringArrayField(record.missingSkills, 25, 80),
    recommendations: normalizeRecommendationsField(record.recommendations),
    rubricNote: RUBRIC_NOTE_TEXT,
  };

  const validation = ResumeAnalysisResultSchema.safeParse(candidate);
  if (!validation.success) {
    const fields = validation.error.issues.map((issue) =>
      issue.path.length > 0 ? issue.path.join('.') : 'analysis',
    );
    return {
      ok: false,
      code: 'INVALID_SCHEMA',
      message: `AI response failed validation on fields: ${Array.from(new Set(fields)).join(', ')}.`,
      fields: Array.from(new Set(fields)),
    };
  }

  return {
    ok: true,
    data: validation.data,
  };
}

/**
 * Safely recovers previously saved Firestore `resumeAnalyses` results that may have been
 * persisted under older schema bounds or legacy formatting, without admitting corrupt payloads.
 */
export function recoverSavedResumeAnalysisResult(
  rawResults: unknown,
): ResumeAnalysisResult | null {
  const strict = ResumeAnalysisResultSchema.safeParse(rawResults);
  if (strict.success) {
    return strict.data;
  }

  if (!rawResults || typeof rawResults !== 'object' || Array.isArray(rawResults)) {
    return null;
  }

  const record = rawResults as Record<string, unknown>;
  const parsedOverall = parseStrictScore(record.overallScore);
  const parsedRole = parseStrictScore(record.roleRelevanceScore);
  const parsedStructure = parseStrictScore(record.resumeStructureScore);
  const parsedProject = parseStrictScore(record.projectExperienceScore);

  if (
    parsedOverall === null &&
    (parsedRole === null || parsedStructure === null || parsedProject === null)
  ) {
    return null;
  }

  const roleRelevanceScore = parsedRole ?? parsedOverall!;
  const resumeStructureScore = parsedStructure ?? parsedOverall!;
  const projectExperienceScore = parsedProject ?? parsedOverall!;
  const overallScore =
    parsedOverall ??
    Math.max(
      0,
      Math.min(
        100,
        Math.round(
          roleRelevanceScore * 0.4 +
            resumeStructureScore * 0.3 +
            projectExperienceScore * 0.3,
        ),
      ),
    );

  const educationSummary =
    typeof record.educationSummary === 'string'
      ? boundTextAtNaturalBoundary(record.educationSummary, 1000)
      : '';
  const rubricNote =
    typeof record.rubricNote === 'string' && record.rubricNote.trim()
      ? boundTextAtNaturalBoundary(record.rubricNote, 500)
      : RUBRIC_NOTE_TEXT;

  const candidate: ResumeAnalysisResult = {
    overallScore,
    roleRelevanceScore,
    resumeStructureScore,
    projectExperienceScore,
    technicalSkills: normalizeStringArrayField(record.technicalSkills, 30, 80),
    softSkills: normalizeStringArrayField(record.softSkills, 20, 80),
    educationSummary:
      educationSummary || 'No formal education details detected in the uploaded resume.',
    projectExperience: normalizeStringArrayField(record.projectExperience, 12, 900),
    workExperience: normalizeStringArrayField(record.workExperience, 12, 900),
    strengths: normalizeStringArrayField(record.strengths, 10, 500),
    weaknesses: normalizeStringArrayField(record.weaknesses, 10, 500),
    matchingSkills: normalizeStringArrayField(record.matchingSkills, 25, 80),
    missingSkills: normalizeStringArrayField(record.missingSkills, 25, 80),
    recommendations: normalizeRecommendationsField(record.recommendations),
    rubricNote,
  };

  const revalidated = ResumeAnalysisResultSchema.safeParse(candidate);
  return revalidated.success ? revalidated.data : null;
}

export function formatZodIssuePaths(error: z.ZodError): string[] {
  return Array.from(
    new Set(
      error.issues.map((issue) =>
        issue.path.length > 0 ? issue.path.join('.') : 'payload',
      ),
    ),
  );
}
