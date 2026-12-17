import { z } from 'zod';
import { formatZodIssuePaths } from './resumeAnalysisSchema.ts';

export const MOCK_INTERVIEW_ADVISORY_NOTICE =
  'AI mock interview evaluations and readiness assessments are advisory practice feedback designed for preparation. They do not represent guaranteed hiring outcomes.';

export const MOCK_INTERVIEW_CATEGORIES = [
  'Technical Interview',
  'HR and Behavioral Interview',
  'Aptitude and Logical Reasoning',
  'Coding Interview',
  'Resume-Based Interview',
  'Company-Oriented Interview',
  'Role-Specific Interview',
  'Voice-Based Interview',
] as const;

export type MockInterviewCategory = (typeof MOCK_INTERVIEW_CATEGORIES)[number];

export interface MockInterviewCategoryMeta {
  id: MockInterviewCategory;
  shortLabel: string;
  description: string;
  executionModeLabel: string;
  previewNote: string | null;
}

export const MOCK_INTERVIEW_CATEGORY_METADATA: Record<
  MockInterviewCategory,
  MockInterviewCategoryMeta
> = {
  'Technical Interview': {
    id: 'Technical Interview',
    shortLabel: 'Technical',
    description:
      'Core CS concepts, system architecture, APIs, debugging scenarios, and stack-specific depth.',
    executionModeLabel: 'Interactive Text Q&A',
    previewNote: null,
  },
  'HR and Behavioral Interview': {
    id: 'HR and Behavioral Interview',
    shortLabel: 'HR & Behavioral',
    description:
      'STAR-structured teamwork, ownership, conflict resolution, and communication scenarios.',
    executionModeLabel: 'Interactive Text Q&A',
    previewNote: null,
  },
  'Aptitude and Logical Reasoning': {
    id: 'Aptitude and Logical Reasoning',
    shortLabel: 'Aptitude & Logic',
    description:
      'Quantitative reasoning, probability, analytical puzzles, and structured problem-solving.',
    executionModeLabel: 'Interactive Text Q&A',
    previewNote: null,
  },
  'Coding Interview': {
    id: 'Coding Interview',
    shortLabel: 'Coding (Text Mode)',
    description:
      'Algorithmic reasoning, pseudocode/written code solutions, time-space complexity, and edge cases.',
    executionModeLabel: 'Text & Algorithm Mode',
    previewNote:
      'Stage 4.1 runs in written code/pseudocode text evaluation mode. Live interactive code execution arrives in Stage 4.2.',
  },
  'Resume-Based Interview': {
    id: 'Resume-Based Interview',
    shortLabel: 'Resume-Based',
    description:
      'Deep-dive questions probing projects, skills, internships, and claims from your saved resume analysis.',
    executionModeLabel: 'Interactive Text Q&A',
    previewNote: null,
  },
  'Company-Oriented Interview': {
    id: 'Company-Oriented Interview',
    shortLabel: 'Company-Oriented',
    description:
      'Questions calibrated to a target employer, job posting, engineering expectations, and product context.',
    executionModeLabel: 'Interactive Text Q&A',
    previewNote: null,
  },
  'Role-Specific Interview': {
    id: 'Role-Specific Interview',
    shortLabel: 'Role-Specific',
    description:
      'Focused practice aligned to target role competencies and missing/unverified skills from your Skill Gap report.',
    executionModeLabel: 'Interactive Text Q&A',
    previewNote: null,
  },
  'Voice-Based Interview': {
    id: 'Voice-Based Interview',
    shortLabel: 'Voice & Text Mode',
    description:
      'Conversational spoken-style interview prompts focused on concise verbal pacing and clarity.',
    executionModeLabel: 'Voice Mic + Text Fallback',
    previewNote:
      'Supports browser Web Speech API microphone dictation and spoken question readout where supported, with full manual transcript editing as fallback.',
  },
};

export const MOCK_INTERVIEW_ROLES = [
  'Full Stack Developer',
  'Software Developer',
  'Frontend Developer',
  'Backend Developer',
  'Data Analyst',
  'Data Scientist',
  'AI/ML Engineer',
  'Python Developer',
  'Java Developer',
  'Business Analyst',
  'Business Development Associate',
  'Custom Job Role',
] as const;

export type MockInterviewRole = (typeof MOCK_INTERVIEW_ROLES)[number];

export const MOCK_INTERVIEW_EXPERIENCE_LEVELS = [
  'Fresher',
  'Internship',
  'Entry Level',
  'Intermediate',
  'Experienced',
] as const;

export type MockInterviewExperienceLevel =
  (typeof MOCK_INTERVIEW_EXPERIENCE_LEVELS)[number];

export const MOCK_INTERVIEW_DIFFICULTIES = [
  'Beginner',
  'Intermediate',
  'Advanced',
] as const;

export type MockInterviewDifficulty =
  (typeof MOCK_INTERVIEW_DIFFICULTIES)[number];

export const MOCK_INTERVIEW_QUESTION_COUNTS = [5, 10, 15, 20] as const;
export type MockInterviewQuestionCount =
  (typeof MOCK_INTERVIEW_QUESTION_COUNTS)[number];

export const MOCK_INTERVIEW_DURATIONS_MINUTES = [10, 15, 30, 45, 60] as const;
export type MockInterviewDurationMinutes =
  (typeof MOCK_INTERVIEW_DURATIONS_MINUTES)[number];

export const MOCK_INTERVIEW_LANGUAGES = ['English', 'Telugu', 'Hindi'] as const;
export type MockInterviewLanguage = (typeof MOCK_INTERVIEW_LANGUAGES)[number];

export const MOCK_INTERVIEW_READINESS_LEVELS = [
  'Ready',
  'Developing',
  'Foundational',
] as const;
export type MockInterviewReadinessLevel =
  (typeof MOCK_INTERVIEW_READINESS_LEVELS)[number];

export const MOCK_INTERVIEW_VERDICTS = [
  'Strong',
  'Solid',
  'Developing',
  'Needs Work',
  'Skipped',
] as const;
export type MockInterviewVerdict = (typeof MOCK_INTERVIEW_VERDICTS)[number];

export const MockInterviewConfigSchema = z
  .object({
    category: z.enum(MOCK_INTERVIEW_CATEGORIES),
    targetRole: z.enum(MOCK_INTERVIEW_ROLES),
    customRoleTitle: z.string().trim().max(120).optional().default(''),
    experienceLevel: z.enum(MOCK_INTERVIEW_EXPERIENCE_LEVELS),
    difficulty: z.enum(MOCK_INTERVIEW_DIFFICULTIES),
    questionCount: z.union([
      z.literal(5),
      z.literal(10),
      z.literal(15),
      z.literal(20),
    ]),
    durationMinutes: z.union([
      z.literal(10),
      z.literal(15),
      z.literal(30),
      z.literal(45),
      z.literal(60),
    ]),
    language: z.enum(MOCK_INTERVIEW_LANGUAGES),
    companyName: z.string().trim().max(120).optional().default(''),
    jobDescription: z.string().trim().max(4000).optional().default(''),
    sourceResumeAnalysisId: z.string().trim().max(128).nullable().optional().default(null),
    sourceSkillGapAnalysisId: z.string().trim().max(128).nullable().optional().default(null),
    sourceSavedJobId: z.string().trim().max(128).nullable().optional().default(null),
    sourceSavedJobTitle: z.string().trim().max(180).optional().default(''),
  })
  .superRefine((val, ctx) => {
    if (
      val.targetRole === 'Custom Job Role' &&
      val.customRoleTitle.trim().length < 2
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['customRoleTitle'],
        message: 'Enter a custom job role title (at least 2 characters).',
      });
    }
  });

export type MockInterviewConfig = z.infer<typeof MockInterviewConfigSchema>;

export function resolveEffectiveInterviewRole(config: {
  targetRole: string;
  customRoleTitle?: string;
}): string {
  if (
    config.targetRole === 'Custom Job Role' &&
    config.customRoleTitle &&
    config.customRoleTitle.trim().length >= 2
  ) {
    return config.customRoleTitle.trim().slice(0, 120);
  }
  return config.targetRole.trim().slice(0, 120) || 'Software Developer';
}

export const MockInterviewContextSummarySchema = z.object({
  resumeTargetRole: z.string().trim().max(120).optional().default(''),
  evidencedTechnicalSkills: z
    .array(z.string().trim().max(80))
    .max(30)
    .optional()
    .default([]),
  evidencedSoftSkills: z
    .array(z.string().trim().max(80))
    .max(20)
    .optional()
    .default([]),
  projectHighlights: z
    .array(z.string().trim().max(260))
    .max(10)
    .optional()
    .default([]),
  workHighlights: z
    .array(z.string().trim().max(260))
    .max(10)
    .optional()
    .default([]),
  missingGapSkills: z
    .array(z.string().trim().max(100))
    .max(20)
    .optional()
    .default([]),
  recentAskedPrompts: z
    .array(z.string().trim().max(240))
    .max(25)
    .optional()
    .default([]),
});

export type MockInterviewContextSummary = z.infer<
  typeof MockInterviewContextSummarySchema
>;

export const MockInterviewGenerateRequestSchema = z.object({
  config: MockInterviewConfigSchema,
  context: MockInterviewContextSummarySchema.optional().default({
    resumeTargetRole: '',
    evidencedTechnicalSkills: [],
    evidencedSoftSkills: [],
    projectHighlights: [],
    workHighlights: [],
    missingGapSkills: [],
    recentAskedPrompts: [],
  }),
});

export type MockInterviewGenerateRequest = z.infer<
  typeof MockInterviewGenerateRequestSchema
>;

export const MockInterviewQuestionSchema = z.object({
  questionId: z.string().trim().min(1).max(32),
  order: z.number().int().min(1).max(20),
  prompt: z.string().trim().min(10).max(1200),
  competency: z.string().trim().min(2).max(100),
  expectedFocus: z.string().trim().min(5).max(400),
  answerGuidance: z.string().trim().max(300),
});

export type MockInterviewQuestion = z.infer<typeof MockInterviewQuestionSchema>;

export const MockInterviewGenerateApiSuccessSchema = z.object({
  effectiveRole: z.string().trim().min(2).max(120),
  questions: z.array(MockInterviewQuestionSchema).min(5).max(20),
});

export const MockInterviewSubmittedAnswerSchema = z.object({
  questionId: z.string().trim().min(1).max(32),
  answerText: z.string().max(5000),
  skipped: z.boolean(),
  timeSpentSeconds: z.number().int().min(0).max(7200).optional().default(0),
});

export type MockInterviewSubmittedAnswer = z.infer<
  typeof MockInterviewSubmittedAnswerSchema
>;

export const MockInterviewEvaluateRequestSchema = z.object({
  config: MockInterviewConfigSchema,
  questions: z.array(MockInterviewQuestionSchema).min(5).max(20),
  answers: z.array(MockInterviewSubmittedAnswerSchema).min(5).max(20),
  elapsedSeconds: z.number().int().min(0).max(7200),
});

export type MockInterviewEvaluateRequest = z.infer<
  typeof MockInterviewEvaluateRequestSchema
>;

export const MockInterviewQuestionFeedbackSchema = z.object({
  questionId: z.string().trim().min(1).max(32),
  order: z.number().int().min(1).max(20),
  prompt: z.string().trim().min(10).max(1200),
  competency: z.string().trim().min(2).max(100),
  userAnswer: z.string().max(5000),
  skipped: z.boolean(),
  score: z.number().int().min(0).max(100),
  verdict: z.enum(MOCK_INTERVIEW_VERDICTS),
  feedback: z.string().trim().min(1).max(700),
  strengths: z.array(z.string().trim().min(1).max(220)).max(3),
  improvements: z.array(z.string().trim().min(1).max(220)).max(3),
  suggestedAnswer: z.string().trim().min(1).max(1000),
});

export type MockInterviewQuestionFeedback = z.infer<
  typeof MockInterviewQuestionFeedbackSchema
>;

export const MockInterviewCompetencyScoreSchema = z.object({
  competency: z.string().trim().min(2).max(100),
  score: z.number().int().min(0).max(100),
  questionCount: z.number().int().min(1).max(20),
});

export type MockInterviewCompetencyScore = z.infer<
  typeof MockInterviewCompetencyScoreSchema
>;

export const MockInterviewEvaluationSchema = z.object({
  overallScore: z.number().int().min(0).max(100),
  readinessAssessment: z.enum(MOCK_INTERVIEW_READINESS_LEVELS),
  overallSummary: z.string().trim().min(1).max(900),
  strongestCompetencies: z.array(z.string().trim().min(1).max(100)).max(6),
  areasForImprovement: z.array(z.string().trim().min(1).max(100)).max(6),
  recommendedNextSteps: z.array(z.string().trim().min(1).max(280)).min(1).max(6),
  competencyScores: z
    .array(MockInterviewCompetencyScoreSchema)
    .min(1)
    .max(20),
  questionFeedback: z
    .array(MockInterviewQuestionFeedbackSchema)
    .min(5)
    .max(20),
});

export type MockInterviewEvaluation = z.infer<
  typeof MockInterviewEvaluationSchema
>;

export const MockInterviewEvaluateApiSuccessSchema = z.object({
  effectiveRole: z.string().trim().min(2).max(120),
  answeredCount: z.number().int().min(0).max(20),
  evaluation: MockInterviewEvaluationSchema,
});

export function deriveReadinessLevelFromScore(
  score: number,
): MockInterviewReadinessLevel {
  if (score >= 75) return 'Ready';
  if (score >= 50) return 'Developing';
  return 'Foundational';
}

export function deriveVerdictFromScore(
  score: number,
  skipped: boolean,
): MockInterviewVerdict {
  if (skipped) return 'Skipped';
  if (score >= 82) return 'Strong';
  if (score >= 65) return 'Solid';
  if (score >= 45) return 'Developing';
  return 'Needs Work';
}

export function stripJsonCodeFencesSafe(rawText: string): string {
  const trimmed = rawText.trim();
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return match ? match[1].trim() : trimmed;
}

export function normalizePromptFingerprint(prompt: string): string {
  return prompt
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseAndDeduplicateInterviewQuestions(
  rawText: string,
  excludedFingerprints: Set<string> = new Set(),
):
  | { ok: true; questions: MockInterviewQuestion[] }
  | { ok: false; code: 'MALFORMED_JSON' | 'SCHEMA_MISMATCH'; message: string; fields?: string[] } {
  const cleaned = stripJsonCodeFencesSafe(rawText);
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return {
      ok: false,
      code: 'MALFORMED_JSON',
      message:
        'The AI model returned malformed JSON while generating interview questions. Please retry.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as { questions?: unknown }).questions)) {
    return {
      ok: false,
      code: 'SCHEMA_MISMATCH',
      message: 'The AI response omitted the questions list. Please retry.',
      fields: ['questions'],
    };
  }

  const rawQuestions = (parsed as { questions: unknown[] }).questions;
  const seen = new Set<string>(excludedFingerprints);
  const normalized: MockInterviewQuestion[] = [];

  for (let i = 0; i < rawQuestions.length; i += 1) {
    const item = rawQuestions[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const prompt =
      typeof obj.prompt === 'string' ? obj.prompt.trim().slice(0, 1200) : '';
    const competency =
      typeof obj.competency === 'string'
        ? obj.competency.trim().slice(0, 100)
        : 'Core Competency';
    const expectedFocus =
      typeof obj.expectedFocus === 'string'
        ? obj.expectedFocus.trim().slice(0, 400)
        : 'Demonstrate structured reasoning with concrete examples.';
    const answerGuidance =
      typeof obj.answerGuidance === 'string'
        ? obj.answerGuidance.trim().slice(0, 300)
        : '';

    if (prompt.length < 10) continue;
    const fp = normalizePromptFingerprint(prompt);
    if (!fp || seen.has(fp)) continue;
    seen.add(fp);

    const candidate: MockInterviewQuestion = {
      questionId: `q${normalized.length + 1}`,
      order: normalized.length + 1,
      prompt,
      competency: competency.length >= 2 ? competency : 'Core Competency',
      expectedFocus:
        expectedFocus.length >= 5
          ? expectedFocus
          : 'Demonstrate structured reasoning with concrete examples.',
      answerGuidance,
    };

    const validated = MockInterviewQuestionSchema.safeParse(candidate);
    if (validated.success) {
      normalized.push(validated.data);
    }
  }

  if (normalized.length === 0) {
    return {
      ok: false,
      code: 'SCHEMA_MISMATCH',
      message:
        'AI generated zero valid unique interview questions. Please retry.',
      fields: ['questions'],
    };
  }

  return { ok: true, questions: normalized };
}

export function buildDeterministicCompetencyScores(
  feedbackItems: MockInterviewQuestionFeedback[],
): MockInterviewCompetencyScore[] {
  const buckets = new Map<
    string,
    { label: string; totalScore: number; count: number }
  >();

  for (const item of feedbackItems) {
    const cleanLabel = item.competency.trim().slice(0, 100) || 'General';
    const key = cleanLabel.toLowerCase();
    const existing = buckets.get(key);
    if (existing) {
      existing.totalScore += item.score;
      existing.count += 1;
    } else {
      buckets.set(key, {
        label: cleanLabel,
        totalScore: item.score,
        count: 1,
      });
    }
  }

  return Array.from(buckets.values())
    .map((bucket) => ({
      competency: bucket.label,
      score: Math.max(0, Math.min(100, Math.round(bucket.totalScore / bucket.count))),
      questionCount: bucket.count,
    }))
    .sort((a, b) => b.score - a.score);
}

export function parseAndReconcileInterviewEvaluation(
  rawText: string,
  questions: MockInterviewQuestion[],
  submittedAnswers: MockInterviewSubmittedAnswer[],
):
  | { ok: true; answeredCount: number; evaluation: MockInterviewEvaluation }
  | { ok: false; code: 'MALFORMED_JSON' | 'SCHEMA_MISMATCH'; message: string; fields?: string[] } {
  const cleaned = stripJsonCodeFencesSafe(rawText);
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return {
      ok: false,
      code: 'MALFORMED_JSON',
      message:
        'The AI evaluator returned malformed JSON while scoring your responses. Please retry.',
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      ok: false,
      code: 'SCHEMA_MISMATCH',
      message: 'The AI evaluator returned an invalid response shape.',
      fields: ['root'],
    };
  }

  const obj = parsed as Record<string, unknown>;
  const rawFeedbackList = Array.isArray(obj.questionFeedback)
    ? (obj.questionFeedback as Array<Record<string, unknown>>)
    : [];

  const aiFeedbackById = new Map<string, Record<string, unknown>>();
  for (const entry of rawFeedbackList) {
    if (entry && typeof entry === 'object' && typeof entry.questionId === 'string') {
      aiFeedbackById.set(entry.questionId.trim(), entry);
    }
  }

  const answerById = new Map<string, MockInterviewSubmittedAnswer>();
  for (const ans of submittedAnswers) {
    answerById.set(ans.questionId, ans);
  }

  let answeredCount = 0;
  const reconciledFeedback: MockInterviewQuestionFeedback[] = questions.map(
    (q, idx) => {
      const submitted = answerById.get(q.questionId);
      const userAnswer = submitted ? submitted.answerText.trim().slice(0, 5000) : '';
      const isEffectivelySkipped =
        !submitted || submitted.skipped || userAnswer.length < 2;

      if (!isEffectivelySkipped) {
        answeredCount += 1;
      }

      const aiItem =
        aiFeedbackById.get(q.questionId) ??
        (rawFeedbackList[idx] && typeof rawFeedbackList[idx] === 'object'
          ? rawFeedbackList[idx]
          : undefined);

      const rawScore =
        aiItem && typeof aiItem.score === 'number' && Number.isFinite(aiItem.score)
          ? Math.max(0, Math.min(100, Math.round(aiItem.score)))
          : isEffectivelySkipped
            ? 0
            : 50;

      const finalScore = isEffectivelySkipped ? 0 : rawScore;
      const verdict = deriveVerdictFromScore(finalScore, isEffectivelySkipped);

      const toCleanStringArray = (val: unknown, maxItems: number): string[] =>
        Array.isArray(val)
          ? val
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .map((s) => s.trim().slice(0, 220))
              .slice(0, maxItems)
          : [];

      const strengths = isEffectivelySkipped
        ? []
        : toCleanStringArray(aiItem?.strengths, 3);
      const improvements = isEffectivelySkipped
        ? ['Question was skipped; attempt a structured written response on your next practice run.']
        : toCleanStringArray(aiItem?.improvements, 3);

      const feedback = isEffectivelySkipped
        ? typeof aiItem?.feedback === 'string' && aiItem.feedback.trim().length > 0
          ? aiItem.feedback.trim().slice(0, 700)
          : 'This question was skipped during the session. Review the suggested answer outline below before retrying.'
        : typeof aiItem?.feedback === 'string' && aiItem.feedback.trim().length > 0
          ? aiItem.feedback.trim().slice(0, 700)
          : 'Response evaluated against the question focus criteria.';

      const suggestedAnswer =
        typeof aiItem?.suggestedAnswer === 'string' &&
        aiItem.suggestedAnswer.trim().length > 0
          ? aiItem.suggestedAnswer.trim().slice(0, 1000)
          : q.expectedFocus;

      return {
        questionId: q.questionId,
        order: q.order,
        prompt: q.prompt,
        competency: q.competency,
        userAnswer,
        skipped: isEffectivelySkipped,
        score: finalScore,
        verdict,
        feedback,
        strengths,
        improvements,
        suggestedAnswer,
      };
    },
  );

  const totalScore = reconciledFeedback.reduce((sum, item) => sum + item.score, 0);
  const overallScore =
    reconciledFeedback.length > 0
      ? Math.max(0, Math.min(100, Math.round(totalScore / reconciledFeedback.length)))
      : 0;
  const readinessAssessment = deriveReadinessLevelFromScore(overallScore);
  const competencyScores = buildDeterministicCompetencyScores(reconciledFeedback);

  const strongestCompetencies = competencyScores
    .filter((c) => c.score >= 65)
    .slice(0, 5)
    .map((c) => c.competency);
  const areasForImprovement = [...competencyScores]
    .sort((a, b) => a.score - b.score)
    .filter((c) => c.score < 70)
    .slice(0, 5)
    .map((c) => c.competency);

  const rawNextSteps = Array.isArray(obj.recommendedNextSteps)
    ? obj.recommendedNextSteps
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.trim().slice(0, 280))
        .slice(0, 6)
    : [];

  const recommendedNextSteps =
    rawNextSteps.length > 0
      ? rawNextSteps
      : [
          areasForImprovement.length > 0
            ? `Review fundamentals and structured examples for ${areasForImprovement.slice(0, 2).join(' and ')}.`
            : 'Attempt an Intermediate or Advanced session to test deeper trade-off reasoning.',
        ];

  const overallSummary =
    typeof obj.overallSummary === 'string' && obj.overallSummary.trim().length > 0
      ? obj.overallSummary.trim().slice(0, 900)
      : `Completed ${answeredCount} of ${questions.length} interview questions with an overall readiness score of ${overallScore}/100 (${readinessAssessment}).`;

  const candidate: MockInterviewEvaluation = {
    overallScore,
    readinessAssessment,
    overallSummary,
    strongestCompetencies,
    areasForImprovement,
    recommendedNextSteps,
    competencyScores,
    questionFeedback: reconciledFeedback,
  };

  const validated = MockInterviewEvaluationSchema.safeParse(candidate);
  if (!validated.success) {
    return {
      ok: false,
      code: 'SCHEMA_MISMATCH',
      message: 'Evaluated interview feedback did not satisfy validation rules.',
      fields: formatZodIssuePaths(validated.error),
    };
  }

  return {
    ok: true,
    answeredCount,
    evaluation: validated.data,
  };
}
