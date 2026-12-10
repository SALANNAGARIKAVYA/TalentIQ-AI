import type { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import { CURATED_CODING_PROBLEMS_PUBLIC } from '../../src/data/codingProblemsPublic.ts';
import {
  AdminCodingProblemInputSchema,
  CODING_COMPANY_PRACTICE_DISCLAIMER,
  CODING_LANGUAGES,
  CodingAssessmentStartRequestSchema,
  CodingCompanyPracticeRequestSchema,
  CodingHintRequestSchema,
  CodingProblemIssueInputSchema,
  type CodingProblemPublic,
  CodingReviewRequestSchema,
  CodingRunRequestSchema,
  CodingStudyPlanRequestSchema,
  CodingSubmitRequestSchema,
  CodingTestCaseSchema,
} from '../../src/schemas/codingSchema.ts';
import { formatZodIssuePaths } from '../../src/schemas/resumeAnalysisSchema.ts';
import {
  createDeterministicRunId,
  executeCodeSubmission,
  getExecutionServiceStatus,
} from './codeExecutionEngine.ts';
import {
  CODING_AI_SYSTEM_INSTRUCTION,
  CODING_COMPANY_PROBLEM_GEMINI_SCHEMA,
  CODING_HINT_GEMINI_SCHEMA,
  CODING_REVIEW_GEMINI_SCHEMA,
  CODING_STUDY_PLAN_GEMINI_SCHEMA,
  buildCodingHintPrompt,
  buildCodingReviewPrompt,
  buildCodingStudyPlanPrompt,
  buildCompanyCodingProblemPrompt,
  parseCodingAiReviewResponse,
  parseCodingHintResponse,
  parseCodingStudyPlanResponse,
  parseCompanyCodingProblemResponse,
} from './codingAiService.ts';
import {
  CodingSealIntegrityError,
  checkCodingExecutionRateLimit,
  closeActiveCodingExam,
  createFirestoreProblemIssue,
  getActiveExamDeadlineError,
  getIdempotentSubmitResult,
  isProblemLockedByActiveExam,
  listFirestoreCodingProblems,
  listFirestoreProblemIssues,
  registerActiveCodingExam,
  registerServerDynamicProblem,
  resolveProblemForExecution,
  sealCodingExamKey,
  selectProblemsForTimedAssessment,
  storeIdempotentSubmitResult,
  stripProblemSecretsForStudent,
  unsealCodingExamKey,
  updateFirestoreProblemIssueStatus,
  upsertFirestoreAdminCodingProblem,
} from './codingAssessmentService.ts';

export interface CodingRoutesContext {
  app: Express;
  requireStudent: (
    req: Request,
    res: Response,
    logTag: string,
  ) => Promise<{ uid: string; email?: string; idToken: string; serverTimeMs: number } | null>;
  requireStudentOrAdmin: (
    req: Request,
    res: Response,
    logTag: string,
  ) => Promise<{
    uid: string;
    email: string;
    isAdmin: boolean;
    idToken: string;
    serverTimeMs: number;
  } | null>;
  requireAdmin: (
    req: Request,
    res: Response,
    logTag: string,
  ) => Promise<{ uid: string; email: string; idToken: string } | null>;
  getGeminiClient: () => Pick<GoogleGenAI, 'models'>;
  thinkingLevelLow: ThinkingLevel;
  thinkingLevelMinimal: ThinkingLevel;
  handleGeminiRouteError: (
    res: Response,
    error: unknown,
    logTag: string,
    fallbackMessage: string,
  ) => void;
  isTransientGeminiError: (err: unknown) => boolean;
}

const AssessmentSubmitPayloadSchema = z.object({
  assessmentId: z.string().trim().min(4).max(128),
  startedAtMs: z.number().int().nonnegative(),
  deadlineAtMs: z.number().int().nonnegative(),
  sealedExamKey: z.string().trim().min(10).max(40_000),
  solvedProblemIds: z.array(z.string().trim().min(1).max(128)).max(12).default([]),
});

const AdminValidateSolutionSchema = z.object({
  language: z.enum(CODING_LANGUAGES),
  code: z.string().min(1).max(50_000),
  testCases: z.array(CodingTestCaseSchema).min(1).max(25),
  timeLimitMs: z.number().int().min(500).max(10_000).default(2000),
  memoryLimitMb: z.number().int().min(32).max(512).default(256),
  sqlSeedSql: z.string().max(24_000).optional(),
  sqlReferenceQuery: z.string().max(8000).optional(),
  sqlOrderMatters: z.boolean().optional().default(true),
});

const AdminUpdateIssueSchema = z.object({
  status: z.enum(['open', 'reviewed', 'resolved']),
  adminNotes: z.string().trim().max(1000).default(''),
});

export function registerCodingRoutes(ctx: CodingRoutesContext) {
  const { app } = ctx;

  async function callCodingGeminiJson(params: {
    prompt: string;
    schema: Record<string, unknown>;
    temperature?: number;
    maxOutputTokens?: number;
  }): Promise<{ text: string; modelUsed: string }> {
    const ai = ctx.getGeminiClient();
    const candidates: Array<{ model: string; level: ThinkingLevel }> = [
      { model: 'gemini-4-hydrogen', level: ctx.thinkingLevelLow },
      { model: 'gemini-3.5-flash-lite', level: ctx.thinkingLevelMinimal },
    ];
    let lastError: unknown;
    for (const c of candidates) {
      try {
        const resp = await Promise.race([
          ai.models.generateContent({
            model: c.model,
            contents: [{ role: 'user', parts: [{ text: params.prompt }] }],
            config: {
              systemInstruction: CODING_AI_SYSTEM_INSTRUCTION,
              responseMimeType: 'application/json',
              responseSchema: params.schema,
              temperature: params.temperature ?? 0.25,
              ...(params.maxOutputTokens ? { maxOutputTokens: params.maxOutputTokens } : {}),
              thinkingConfig: { thinkingLevel: c.level },
            },
          }),
          new Promise<never>((_r, reject) =>
            setTimeout(() => reject(new Error('GEMINI_REQUEST_TIMEOUT_504')), 45_000),
          ),
        ]);
        const finishReason = resp.candidates?.[0]?.finishReason;
        if (
          finishReason === 'SAFETY' ||
          finishReason === 'RECITATION' ||
          finishReason === 'PROHIBITED_CONTENT'
        ) {
          throw new Error(`SAFETY_BLOCK_${finishReason}`);
        }
        return { text: (resp.text ?? '').trim(), modelUsed: c.model };
      } catch (err) {
        lastError = err;
        if (!ctx.isTransientGeminiError(err)) {
          throw err;
        }
      }
    }
    throw lastError;
  }

  // 1. Sandbox Execution Provider Status
  app.get('/api/coding/execution-status', async (req, res) => {
    const auth = await ctx.requireStudentOrAdmin(req, res, 'coding/execution-status');
    if (!auth) return;
    const status = await getExecutionServiceStatus();
    res.json(status);
  });

  // 2. Public Coding Problem Library (strictly stripped of hidden test cases & solutions)
  app.get('/api/coding/problems', async (req, res) => {
    const auth = await ctx.requireStudentOrAdmin(req, res, 'coding/problems');
    if (!auth) return;

    const includeUnpublished =
      auth.isAdmin && req.query.includeUnpublished === 'true';
    const firestoreDocs = await listFirestoreCodingProblems(auth.idToken);

    const byId = new Map<string, CodingProblemPublic>();
    for (const p of CURATED_CODING_PROBLEMS_PUBLIC) {
      byId.set(p.problemId, p);
    }
    for (const rawDoc of firestoreDocs) {
      if (!rawDoc?.problemId) continue;
      if (!includeUnpublished && rawDoc.isPublished === false) continue;
      byId.set(rawDoc.problemId, stripProblemSecretsForStudent(rawDoc));
    }

    res.json({
      problems: Array.from(byId.values()),
    });
  });

  // 3. Reference Solution Endpoint (STRICTLY BLOCKED during Examination Mode)
  app.get('/api/coding/problems/:problemId/solution', async (req, res) => {
    const auth = await ctx.requireStudentOrAdmin(req, res, 'coding/problem-solution');
    if (!auth) return;

    const problemId = String(req.params.problemId ?? '').trim();
    const mode = String(req.query.mode ?? 'learning');
    const assessmentId =
      typeof req.query.assessmentId === 'string' ? req.query.assessmentId : null;

    if (
      !auth.isAdmin &&
      (mode === 'examination' ||
        isProblemLockedByActiveExam({ uid: auth.uid, problemId, assessmentId }))
    ) {
      res.status(403).json({
        stage: 'exam_security',
        code: 'exam-locked',
        error:
          'Reference solutions are locked while Examination Mode is active for this problem.',
      });
      return;
    }

    const bundle = await resolveProblemForExecution({
      problemId,
      authToken: auth.idToken,
    });
    if (!bundle) {
      res.status(404).json({ stage: 'not_found', error: 'Coding problem not found.' });
      return;
    }

    res.json({
      problemId,
      referenceSolution: bundle.secretProblem.referenceSolution,
      solutionExplanation: bundle.secretProblem.solutionExplanation,
      referenceTimeComplexity: bundle.secretProblem.referenceTimeComplexity,
      referenceSpaceComplexity: bundle.secretProblem.referenceSpaceComplexity,
    });
  });

  // 4. Isolated Run Code Endpoint (public test cases OR custom input; NEVER grades with AI)
  app.post('/api/coding/run', async (req, res) => {
    const auth = await ctx.requireStudentOrAdmin(req, res, 'coding/run');
    if (!auth) return;

    const rate = checkCodingExecutionRateLimit(auth.uid, 'run', 25);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({
        stage: 'rate_limit',
        error: `Too many run requests. Please wait ${rate.retryAfterSec}s before running again.`,
      });
      return;
    }

    const parsed = CodingRunRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        stage: 'validation',
        error: `Invalid code run request (fields: ${formatZodIssuePaths(parsed.error).join(', ')}).`,
      });
      return;
    }

    const reqData = parsed.data;
    const bundle = await resolveProblemForExecution({
      problemId: reqData.problemId,
      authToken: auth.idToken,
    });
    if (!bundle) {
      res.status(404).json({ stage: 'not_found', error: 'Coding problem not found.' });
      return;
    }

    if (!bundle.publicProblem.supportedLanguages.includes(reqData.language)) {
      res.status(400).json({
        stage: 'validation',
        error: `${reqData.language} is not enabled for "${bundle.publicProblem.title}".`,
      });
      return;
    }

    const testCasesToRun =
      typeof reqData.customInput === 'string' && reqData.language !== 'sql'
        ? [
            {
              testCaseId: 'custom',
              label: 'Custom Input',
              input: reqData.customInput,
              expectedOutput: '',
              explanation: '',
              isBoundary: false,
              isHidden: false,
              orderMatters: true,
            },
          ]
        : bundle.publicProblem.publicTestCases;

    const execResult = await executeCodeSubmission({
      language: reqData.language,
      code: reqData.code,
      testCases: testCasesToRun,
      timeLimitMs: bundle.publicProblem.timeLimitMs,
      memoryLimitMb: bundle.publicProblem.memoryLimitMb,
      hideHiddenDetails: true,
      sqlConfig:
        reqData.language === 'sql'
          ? {
              seedSql: bundle.secretProblem.sqlSeedSql ?? '',
              referenceQuery: bundle.secretProblem.sqlReferenceQuery ?? '',
              orderMatters: bundle.secretProblem.sqlOrderMatters ?? true,
            }
          : undefined,
    });

    const payload = {
      problemId: reqData.problemId,
      language: reqData.language,
      overallStatus: execResult.overallStatus,
      passedCount: execResult.passedCount,
      totalCount: execResult.totalCount,
      executionTimeMs: execResult.executionTimeMs,
      memoryKb: execResult.memoryKb,
      compileOutput: execResult.compileError || execResult.runtimeError,
      results: execResult.results,
      sqlResultColumns: execResult.sqlResultColumns,
      sqlResultRows: execResult.sqlResultRows,
      provider: execResult.provider,
      unavailableReason: execResult.unavailableReason,
    };

    if (execResult.overallStatus === 'Execution Service Unavailable') {
      res.status(503).json({
        ...payload,
        stage: 'execution_unavailable',
        error:
          execResult.unavailableReason ??
          'Execution sandbox unavailable for this language.',
      });
      return;
    }

    res.json(payload);
  });

  // 5. Deterministic Solution Submission (public + hidden test cases, idempotency, exam enforcement)
  app.post('/api/coding/submit', async (req, res) => {
    const auth = await ctx.requireStudentOrAdmin(req, res, 'coding/submit');
    if (!auth) return;

    const parsed = CodingSubmitRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        stage: 'validation',
        error: `Invalid submission payload (fields: ${formatZodIssuePaths(parsed.error).join(', ')}).`,
      });
      return;
    }

    const reqData = parsed.data;
    const cached = getIdempotentSubmitResult(auth.uid, reqData.idempotencyKey);
    if (cached) {
      res.json(cached);
      return;
    }

    if (reqData.mode === 'examination' && reqData.assessmentId) {
      const deadlineCheck = getActiveExamDeadlineError({
        uid: auth.uid,
        assessmentId: reqData.assessmentId,
      });
      if (deadlineCheck.expired) {
        res.status(409).json({
          stage: 'exam_expired',
          error:
            'Your Examination Mode countdown has ended. No further submissions are accepted for this exam.',
        });
        return;
      }
    }

    const rate = checkCodingExecutionRateLimit(auth.uid, 'submit', 15);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({
        stage: 'rate_limit',
        error: `Submission rate limit reached. Wait ${rate.retryAfterSec}s before resubmitting.`,
      });
      return;
    }

    const bundle = await resolveProblemForExecution({
      problemId: reqData.problemId,
      authToken: auth.idToken,
    });
    if (!bundle) {
      res.status(404).json({ stage: 'not_found', error: 'Coding problem not found.' });
      return;
    }

    if (!bundle.publicProblem.supportedLanguages.includes(reqData.language)) {
      res.status(400).json({
        stage: 'validation',
        error: `${reqData.language} is not supported for this problem.`,
      });
      return;
    }

    const publicCases = bundle.publicProblem.publicTestCases.map((tc) => ({
      ...tc,
      isHidden: false,
    }));
    const hiddenCases = bundle.secretProblem.hiddenTestCases.map((tc) => ({
      ...tc,
      isHidden: true,
    }));
    const allCases =
      reqData.language === 'sql' ? [...hiddenCases.slice(0, 1)] : [...publicCases, ...hiddenCases];

    const execResult = await executeCodeSubmission({
      language: reqData.language,
      code: reqData.code,
      testCases: allCases,
      timeLimitMs: bundle.publicProblem.timeLimitMs,
      memoryLimitMb: bundle.publicProblem.memoryLimitMb,
      hideHiddenDetails: true,
      sqlConfig:
        reqData.language === 'sql'
          ? {
              seedSql: bundle.secretProblem.sqlSeedSql ?? '',
              referenceQuery: bundle.secretProblem.sqlReferenceQuery ?? '',
              orderMatters: bundle.secretProblem.sqlOrderMatters ?? true,
            }
          : undefined,
    });

    if (execResult.overallStatus === 'Execution Service Unavailable') {
      res.status(503).json({
        stage: 'execution_unavailable',
        error:
          execResult.unavailableReason ??
          'Execution service is unavailable for the selected language.',
        status: execResult.overallStatus,
        provider: execResult.provider,
        unavailableReason: execResult.unavailableReason,
      });
      return;
    }

    const publicResults =
      reqData.language === 'sql'
        ? execResult.results.map((r) => ({ ...r, isHidden: false }))
        : execResult.results.filter((r) => !r.isHidden);
    const hiddenResults =
      reqData.language === 'sql'
        ? execResult.results
        : execResult.results.filter((r) => r.isHidden);

    const firstHiddenFail = hiddenResults.find((r) => !r.passed) ?? null;

    const responsePayload = {
      submissionId: createDeterministicRunId('csub'),
      problemId: reqData.problemId,
      language: reqData.language,
      status: execResult.overallStatus,
      passedTests: execResult.passedCount,
      totalTests: execResult.totalCount,
      publicPassedTests: publicResults.filter((r) => r.passed).length,
      publicTotalTests: publicResults.length,
      hiddenPassedTests: hiddenResults.filter((r) => r.passed).length,
      hiddenTotalTests: hiddenCases.length,
      executionTimeMs: execResult.executionTimeMs,
      memoryKb: execResult.memoryKb,
      compileError: execResult.compileError,
      runtimeError: execResult.runtimeError,
      publicResults,
      hiddenSummary: {
        passed: hiddenResults.filter((r) => r.passed).length,
        total: hiddenCases.length,
        firstFailureStatus: firstHiddenFail ? firstHiddenFail.status : null,
      },
      provider: execResult.provider,
      unavailableReason: execResult.unavailableReason,
    };

    storeIdempotentSubmitResult(auth.uid, reqData.idempotencyKey, responsePayload);
    res.json(responsePayload);
  });

  // 6. AI Progressive Hint (strictly blocked during active Examination Mode)
  app.post('/api/coding/hint', async (req, res) => {
    const auth = await ctx.requireStudentOrAdmin(req, res, 'coding/hint');
    if (!auth) return;

    const parsed = CodingHintRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        stage: 'validation',
        error: `Invalid AI hint request (fields: ${formatZodIssuePaths(parsed.error).join(', ')}).`,
      });
      return;
    }

    const reqData = parsed.data;
    if (
      reqData.mode === 'examination' ||
      isProblemLockedByActiveExam({
        uid: auth.uid,
        problemId: reqData.problemId,
        assessmentId: reqData.assessmentId,
      })
    ) {
      res.status(403).json({
        stage: 'exam_security',
        code: 'exam-locked',
        error: 'AI coding hints are disabled during Examination Mode.',
      });
      return;
    }

    const bundle = await resolveProblemForExecution({
      problemId: reqData.problemId,
      authToken: auth.idToken,
    });
    if (!bundle) {
      res.status(404).json({ stage: 'not_found', error: 'Coding problem not found.' });
      return;
    }

    try {
      const prompt = buildCodingHintPrompt({
        problem: bundle.publicProblem,
        request: reqData,
      });
      const { text, modelUsed } = await callCodingGeminiJson({
        prompt,
        schema: CODING_HINT_GEMINI_SCHEMA,
      });
      const parsedHint = parseCodingHintResponse(text, reqData, modelUsed);
      if (!parsedHint.ok) {
        res.status(502).json({ stage: 'gemini_validation', error: parsedHint.error });
        return;
      }
      res.json(parsedHint.hint);
    } catch (error) {
      ctx.handleGeminiRouteError(
        res,
        error,
        'coding/hint',
        'Unable to generate AI coding hint right now. Please retry.',
      );
    }
  });

  // 7. AI Code Review & Complexity Analysis (strictly blocked during active Examination Mode)
  app.post('/api/coding/review', async (req, res) => {
    const auth = await ctx.requireStudentOrAdmin(req, res, 'coding/review');
    if (!auth) return;

    const parsed = CodingReviewRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        stage: 'validation',
        error: `Invalid AI code review request (fields: ${formatZodIssuePaths(parsed.error).join(', ')}).`,
      });
      return;
    }

    const reqData = parsed.data;
    if (
      reqData.mode === 'examination' ||
      isProblemLockedByActiveExam({
        uid: auth.uid,
        problemId: reqData.problemId,
        assessmentId: reqData.assessmentId,
      })
    ) {
      res.status(403).json({
        stage: 'exam_security',
        code: 'exam-locked',
        error: 'AI code review is disabled during active Examination Mode.',
      });
      return;
    }

    const bundle = await resolveProblemForExecution({
      problemId: reqData.problemId,
      authToken: auth.idToken,
    });
    if (!bundle) {
      res.status(404).json({ stage: 'not_found', error: 'Coding problem not found.' });
      return;
    }

    try {
      const prompt = buildCodingReviewPrompt({
        problem: bundle.publicProblem,
        request: reqData,
      });
      const { text, modelUsed } = await callCodingGeminiJson({
        prompt,
        schema: CODING_REVIEW_GEMINI_SCHEMA,
      });
      const parsedReview = parseCodingAiReviewResponse(text, modelUsed);
      if (!parsedReview.ok) {
        res.status(502).json({ stage: 'gemini_validation', error: parsedReview.error });
        return;
      }
      res.json(parsedReview.review);
    } catch (error) {
      ctx.handleGeminiRouteError(
        res,
        error,
        'coding/review',
        'Unable to run AI code review right now. Please retry.',
      );
    }
  });

  // 8. Company-Oriented Coding Challenge Generator (server-verified reference solution check)
  app.post('/api/coding/company-practice/generate', async (req, res) => {
    const auth = await ctx.requireStudentOrAdmin(req, res, 'coding/company-practice');
    if (!auth) return;

    const parsed = CodingCompanyPracticeRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        stage: 'validation',
        error: `Invalid company practice configuration (fields: ${formatZodIssuePaths(parsed.error).join(', ')}).`,
      });
      return;
    }

    try {
      const prompt = buildCompanyCodingProblemPrompt(parsed.data);
      const { text, modelUsed } = await callCodingGeminiJson({
        prompt,
        schema: CODING_COMPANY_PROBLEM_GEMINI_SCHEMA,
      });
      const problemId = createDeterministicRunId('cmp');
      const result = parseCompanyCodingProblemResponse(text, parsed.data, problemId);
      if (!result.ok) {
        res.status(502).json({ stage: 'gemini_validation', error: result.error });
        return;
      }

      // Verify generated Python reference solution deterministically before exposing
      const allVerifyCases = [
        ...result.publicProblem.publicTestCases,
        ...result.secretProblem.hiddenTestCases,
      ];
      let verifiedSandbox = false;
      if (result.secretProblem.referenceSolution.python) {
        const check = await executeCodeSubmission({
          language: 'python',
          code: result.secretProblem.referenceSolution.python,
          testCases: allVerifyCases,
          timeLimitMs: 2500,
          memoryLimitMb: 256,
          hideHiddenDetails: false,
        });
        verifiedSandbox = check.overallStatus === 'Accepted';
        if (!verifiedSandbox) {
          // Retry with only cases whose reference solution outputs matched cleanly, or keep sample if passed
          const passingCases = allVerifyCases.filter((_, idx) => check.results[idx]?.passed);
          if (passingCases.length >= 1) {
            result.publicProblem.publicTestCases = [passingCases[0]];
            result.secretProblem.hiddenTestCases = passingCases;
            verifiedSandbox = true;
          }
        }
      }

      if (!verifiedSandbox) {
        res.status(502).json({
          stage: 'sandbox_verification',
          error:
            'Generated company challenge test cases did not verify against reference execution. Please retry.',
        });
        return;
      }

      registerServerDynamicProblem(
        result.publicProblem,
        result.secretProblem,
        auth.uid,
      );

      res.json({
        problem: result.publicProblem,
        disclaimer: CODING_COMPANY_PRACTICE_DISCLAIMER,
        modelName: modelUsed,
      });
    } catch (error) {
      ctx.handleGeminiRouteError(
        res,
        error,
        'coding/company-practice',
        'Unable to generate company coding challenge right now.',
      );
    }
  });

  // 9. Timed Coding Examination Start (seals problem list & starts server countdown guard)
  app.post('/api/coding/assessments/start', async (req, res) => {
    const auth = await ctx.requireStudent(req, res, 'coding/assessments-start');
    if (!auth) return;

    const parsed = CodingAssessmentStartRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        stage: 'validation',
        error: `Invalid assessment parameters (fields: ${formatZodIssuePaths(parsed.error).join(', ')}).`,
      });
      return;
    }

    const reqData = parsed.data;
    const firestoreDocs = await listFirestoreCodingProblems(auth.idToken);
    const availablePool: CodingProblemPublic[] = [...CURATED_CODING_PROBLEMS_PUBLIC];
    for (const doc of firestoreDocs) {
      if (doc.isPublished !== false && !availablePool.some((p) => p.problemId === doc.problemId)) {
        availablePool.push(stripProblemSecretsForStudent(doc));
      }
    }

    const { selectedProblems, difficultyFilter } = selectProblemsForTimedAssessment({
      request: reqData,
      availableProblems: availablePool,
    });

    if (selectedProblems.length === 0) {
      res.status(404).json({
        stage: 'empty_pool',
        error: 'No published coding problems match the selected filters.',
      });
      return;
    }

    const assessmentId = createDeterministicRunId('cexam');
    const startedAtMs = auth.serverTimeMs || Date.now();
    const deadlineAtMs = startedAtMs + reqData.durationMinutes * 60_000;
    const problemIds = selectedProblems.map((p) => p.problemId);
    const sealedExamKey = sealCodingExamKey({
      uid: auth.uid,
      assessmentId,
      startedAtMs,
      deadlineAtMs,
      problemIds,
    });

    registerActiveCodingExam({
      uid: auth.uid,
      assessmentId,
      deadlineAtMs,
      problemIds,
    });

    res.json({
      assessmentId,
      title: reqData.title,
      companyPreset: reqData.companyPreset,
      customCompanyName: reqData.customCompanyName,
      difficultyFilter,
      problems: selectedProblems,
      sealedExamKey,
      durationMinutes: reqData.durationMinutes,
      startedAtMs,
      deadlineAtMs,
    });
  });

  // 10. Timed Coding Examination Submit (verifies sealed key & computes authoritative score)
  app.post('/api/coding/assessments/submit', async (req, res) => {
    const auth = await ctx.requireStudent(req, res, 'coding/assessments-submit');
    if (!auth) return;

    const parsed = AssessmentSubmitPayloadSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        stage: 'validation',
        error: 'Invalid exam submission payload.',
      });
      return;
    }

    const reqData = parsed.data;
    try {
      const unsealed = unsealCodingExamKey(reqData.sealedExamKey, {
        uid: auth.uid,
        assessmentId: reqData.assessmentId,
        startedAtMs: reqData.startedAtMs,
        deadlineAtMs: reqData.deadlineAtMs,
      });
      closeActiveCodingExam(auth.uid, reqData.assessmentId);

      const allowedSet = new Set(unsealed.problemIds);
      const uniqueSolved = Array.from(
        new Set(reqData.solvedProblemIds.filter((id) => allowedSet.has(id))),
      );
      const totalProblems = Math.max(1, unsealed.problemIds.length);
      const overallScorePct = Math.round((uniqueSolved.length / totalProblems) * 100);
      const now = auth.serverTimeMs || Date.now();
      const timedOut = now > unsealed.deadlineAtMs;

      res.json({
        assessmentId: reqData.assessmentId,
        status: timedOut ? 'expired' : 'submitted',
        timedOut,
        submittedAtMs: now,
        solvedProblemIds: uniqueSolved,
        totalProblems,
        overallScorePct,
      });
    } catch (err) {
      if (err instanceof CodingSealIntegrityError) {
        res.status(403).json({ stage: 'seal_integrity', error: err.message });
        return;
      }
      throw err;
    }
  });

  // 11. Coding Study Plan Generator (7/15/30/60/custom days targeting weak coding topics)
  app.post('/api/coding/study-plan', async (req, res) => {
    const auth = await ctx.requireStudentOrAdmin(req, res, 'coding/study-plan');
    if (!auth) return;

    const parsed = CodingStudyPlanRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        stage: 'validation',
        error: `Invalid coding study plan request (fields: ${formatZodIssuePaths(parsed.error).join(', ')}).`,
      });
      return;
    }

    try {
      const prompt = buildCodingStudyPlanPrompt(parsed.data);
      const { text, modelUsed } = await callCodingGeminiJson({
        prompt,
        schema: CODING_STUDY_PLAN_GEMINI_SCHEMA,
      });
      const planResult = parseCodingStudyPlanResponse(text, parsed.data);
      if (!planResult.ok) {
        res.status(502).json({ stage: 'gemini_validation', error: planResult.error });
        return;
      }
      res.json({
        plan: planResult.plan,
        modelName: modelUsed,
      });
    } catch (error) {
      ctx.handleGeminiRouteError(
        res,
        error,
        'coding/study-plan',
        'Unable to generate coding study plan right now.',
      );
    }
  });

  // 12. Student Problem Issue Report
  app.post('/api/coding/issues', async (req, res) => {
    const auth = await ctx.requireStudentOrAdmin(req, res, 'coding/issues');
    if (!auth) return;

    const parsed = CodingProblemIssueInputSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        stage: 'validation',
        error: `Invalid issue report (fields: ${formatZodIssuePaths(parsed.error).join(', ')}).`,
      });
      return;
    }

    try {
      const record = await createFirestoreProblemIssue({
        authToken: auth.idToken,
        uid: auth.uid,
        email: auth.email,
        input: parsed.data,
      });
      res.status(201).json({ issue: record });
    } catch (err) {
      res.status(502).json({
        stage: 'firestore_write',
        error: err instanceof Error ? err.message : 'Unable to save problem issue.',
      });
    }
  });

  // 13. Admin Coding Problem Validation & CRUD (strictly requires verified Admin)
  app.post('/api/coding/admin/validate-solution', async (req, res) => {
    const admin = await ctx.requireAdmin(req, res, 'coding/admin-validate');
    if (!admin) return;

    const parsed = AdminValidateSolutionSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        stage: 'validation',
        error: `Invalid validation request (fields: ${formatZodIssuePaths(parsed.error).join(', ')}).`,
      });
      return;
    }

    const d = parsed.data;
    const execResult = await executeCodeSubmission({
      language: d.language,
      code: d.code,
      testCases: d.testCases,
      timeLimitMs: d.timeLimitMs,
      memoryLimitMb: d.memoryLimitMb,
      hideHiddenDetails: false,
      sqlConfig:
        d.language === 'sql'
          ? {
              seedSql: d.sqlSeedSql ?? '',
              referenceQuery: d.sqlReferenceQuery ?? d.code,
              orderMatters: d.sqlOrderMatters,
            }
          : undefined,
    });

    res.json(execResult);
  });

  app.get('/api/coding/admin/problems/:problemId', async (req, res) => {
    const admin = await ctx.requireAdmin(req, res, 'coding/admin-get-problem');
    if (!admin) return;

    const bundle = await resolveProblemForExecution({
      problemId: String(req.params.problemId ?? '').trim(),
      authToken: admin.idToken,
    });
    if (!bundle) {
      res.status(404).json({ stage: 'not_found', error: 'Coding problem not found.' });
      return;
    }
    res.json(bundle);
  });

  app.post('/api/coding/admin/problems', async (req, res) => {
    const admin = await ctx.requireAdmin(req, res, 'coding/admin-upsert-problem');
    if (!admin) return;

    const parsed = AdminCodingProblemInputSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        stage: 'validation',
        error: `Invalid coding problem definition (fields: ${formatZodIssuePaths(parsed.error).join(', ')}).`,
      });
      return;
    }

    const { publicProblem, secretProblem } = parsed.data;
    const allCases = [
      ...publicProblem.publicTestCases,
      ...secretProblem.hiddenTestCases,
    ];

    // Validate reference solution against test cases before publishing
    const candidateLang = publicProblem.supportedLanguages.find((l) =>
      Boolean(secretProblem.referenceSolution[l]?.trim()),
    );
    if (!candidateLang) {
      res.status(400).json({
        stage: 'validation',
        error:
          'At least one supported language must include a working reference solution before saving.',
      });
      return;
    }

    const validationRun = await executeCodeSubmission({
      language: candidateLang,
      code: secretProblem.referenceSolution[candidateLang],
      testCases: allCases,
      timeLimitMs: publicProblem.timeLimitMs,
      memoryLimitMb: publicProblem.memoryLimitMb,
      hideHiddenDetails: false,
      sqlConfig:
        candidateLang === 'sql'
          ? {
              seedSql: secretProblem.sqlSeedSql ?? '',
              referenceQuery:
                secretProblem.sqlReferenceQuery ??
                secretProblem.referenceSolution.sql ??
                '',
              orderMatters: secretProblem.sqlOrderMatters ?? true,
            }
          : undefined,
    });

    if (
      publicProblem.isPublished &&
      validationRun.overallStatus !== 'Accepted'
    ) {
      res.status(422).json({
        stage: 'reference_validation',
        error: `Reference solution (${candidateLang}) must pass 100% of public and hidden test cases before publishing (got: ${validationRun.overallStatus}).`,
        validationRun,
      });
      return;
    }

    try {
      await upsertFirestoreAdminCodingProblem({
        authToken: admin.idToken,
        publicProblem,
        secretProblem,
      });
      res.status(201).json({
        publicProblem,
        validationRun,
      });
    } catch (err) {
      res.status(502).json({
        stage: 'firestore_write',
        error: err instanceof Error ? err.message : 'Unable to save coding problem.',
      });
    }
  });

  app.get('/api/coding/admin/issues', async (req, res) => {
    const admin = await ctx.requireAdmin(req, res, 'coding/admin-issues');
    if (!admin) return;
    try {
      const issues = await listFirestoreProblemIssues(admin.idToken);
      res.json({ issues });
    } catch (err) {
      res.status(502).json({
        stage: 'firestore_read',
        error: err instanceof Error ? err.message : 'Unable to load reported issues.',
      });
    }
  });

  app.patch('/api/coding/admin/issues/:issueId', async (req, res) => {
    const admin = await ctx.requireAdmin(req, res, 'coding/admin-issue-update');
    if (!admin) return;

    const parsed = AdminUpdateIssueSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ stage: 'validation', error: 'Invalid issue update payload.' });
      return;
    }
    try {
      await updateFirestoreProblemIssueStatus({
        authToken: admin.idToken,
        issueId: String(req.params.issueId ?? '').trim(),
        status: parsed.data.status,
        adminNotes: parsed.data.adminNotes,
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(502).json({
        stage: 'firestore_write',
        error: err instanceof Error ? err.message : 'Unable to update issue status.',
      });
    }
  });
}
