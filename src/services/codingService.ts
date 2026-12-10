import { reload } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { z } from 'zod';
import { auth, db, firebaseConfigError } from '../firebase';
import {
  type AdminCodingProblemInput,
  type CodingAiReview,
  CodingAiReviewSchema,
  type CodingAssessmentStartRequest,
  type CodingCompanyPracticeRequest,
  type CodingDifficulty,
  type CodingHintRequest,
  type CodingHintResponse,
  CodingHintResponseSchema,
  type CodingLanguage,
  type CodingPracticeMode,
  type CodingProblemIssueInput,
  type CodingProblemPublic,
  CodingProblemPublicSchema,
  type CodingProblemSecret,
  type CodingReviewRequest,
  type CodingRunRequest,
  type CodingRunResponse,
  CodingRunResponseSchema,
  type CodingStudyPlanData,
  CodingStudyPlanDataSchema,
  type CodingStudyPlanPreset,
  type CodingStudyPlanRequest,
  type CodingSubmitRequest,
  type CodingSubmitResponse,
  CodingSubmitResponseSchema,
  type ExecutionProviderStatus,
} from '../schemas/codingSchema';
import {
  ResumeAnalyzeApiErrorSchema,
  formatZodIssuePaths,
} from '../schemas/resumeAnalysisSchema';
import type {
  CodingAssessmentSessionRecord,
  CodingDraftRecord,
  CodingProblemIssueRecord,
  CodingProgressRecord,
  CodingReportRecord,
  CodingStudyPlanRecord,
  CodingSubmissionRecord,
} from '../types';
import { OperationType, handleFirestoreError } from '../utils/firestoreErrors';

const USERS_COLLECTION = 'users';
const SUBMISSIONS_SUBCOLLECTION = 'codingSubmissions';
const DRAFTS_SUBCOLLECTION = 'codingDrafts';
const PROGRESS_SUBCOLLECTION = 'codingProgress';
const ASSESSMENTS_SUBCOLLECTION = 'codingAssessments';
const REPORTS_SUBCOLLECTION = 'codingReports';
const STUDY_PLANS_SUBCOLLECTION = 'codingStudyPlans';

function ensureDb() {
  if (!db) {
    throw new Error(
      firebaseConfigError ??
        'Cloud Firestore is not initialized. Verify Firebase configuration.',
    );
  }
  return db;
}

async function getFreshVerifiedIdToken(): Promise<string> {
  const currentUser = auth?.currentUser;
  if (!currentUser) {
    throw new Error('You must be signed in to access Coding Practice.');
  }
  await reload(currentUser);
  if (!currentUser.emailVerified) {
    throw new Error(
      'Email verification is required before using Coding Practice.',
    );
  }
  return currentUser.getIdToken(true);
}

export class CodingApiError extends Error {
  status: number;
  stage?: string;
  code?: string;
  unavailableReason?: string;
  validationRun?: unknown;

  constructor(
    message: string,
    opts: {
      status: number;
      stage?: string;
      code?: string;
      unavailableReason?: string;
      validationRun?: unknown;
    },
  ) {
    super(message);
    this.name = 'CodingApiError';
    this.status = opts.status;
    this.stage = opts.stage;
    this.code = opts.code;
    this.unavailableReason = opts.unavailableReason;
    this.validationRun = opts.validationRun;
  }
}

async function callCodingApi<T>(
  method: 'GET' | 'POST' | 'PATCH',
  endpoint: string,
  body: unknown | null,
  validator: z.ZodType<T> | null,
  actionLabel: string,
): Promise<T> {
  const idToken = await getFreshVerifiedIdToken();

  let response: globalThis.Response;
  try {
    response = await fetch(endpoint, {
      method,
      headers: {
        Authorization: `Bearer ${idToken}`,
        ...(body !== null ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== null ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new CodingApiError(
      `Network error while contacting the TalentIQ AI server for ${actionLabel}.`,
      { status: 503, stage: 'network' },
    );
  }

  const rawBody = await response.text();
  let payload: unknown = null;
  if (rawBody.trim()) {
    try {
      payload = JSON.parse(rawBody);
    } catch {
      if (!response.ok) {
        throw new CodingApiError(
          `${actionLabel} failed (HTTP ${response.status}).`,
          { status: response.status },
        );
      }
      throw new CodingApiError(`${actionLabel} returned malformed JSON.`, {
        status: 502,
      });
    }
  }

  if (!response.ok) {
    const parsedErr = ResumeAnalyzeApiErrorSchema.safeParse(payload);
    const obj =
      payload && typeof payload === 'object'
        ? (payload as Record<string, unknown>)
        : {};
    const msg = parsedErr.success
      ? parsedErr.data.error
      : typeof obj.error === 'string' && obj.error
        ? obj.error
        : `${actionLabel} failed (HTTP ${response.status}).`;

    throw new CodingApiError(msg, {
      status: response.status,
      stage: typeof obj.stage === 'string' ? obj.stage : undefined,
      code: typeof obj.code === 'string' ? obj.code : undefined,
      unavailableReason:
        typeof obj.unavailableReason === 'string'
          ? obj.unavailableReason
          : undefined,
      validationRun: obj.validationRun,
    });
  }

  if (!validator) {
    return payload as T;
  }

  const validated = validator.safeParse(payload);
  if (!validated.success) {
    const fields = formatZodIssuePaths(validated.error);
    throw new CodingApiError(
      `${actionLabel} response failed validation (fields: ${fields.join(', ')}).`,
      { status: 502, stage: 'response_validation' },
    );
  }
  return validated.data;
}

const ProblemsListResponseSchema = z.object({
  problems: z.array(CodingProblemPublicSchema),
});

const ReferenceSolutionResponseSchema = z.object({
  problemId: z.string(),
  referenceSolution: z.record(z.string(), z.string()),
  solutionExplanation: z.string(),
  referenceTimeComplexity: z.string(),
  referenceSpaceComplexity: z.string(),
});

const CompanyProblemResponseSchema = z.object({
  problem: CodingProblemPublicSchema,
  disclaimer: z.string(),
  modelName: z.string(),
});

const AssessmentStartResponseSchema = z.object({
  assessmentId: z.string(),
  title: z.string(),
  companyPreset: z.string(),
  customCompanyName: z.string().default(''),
  difficultyFilter: z.enum(['Easy', 'Medium', 'Hard', 'Mixed']),
  problems: z.array(CodingProblemPublicSchema),
  sealedExamKey: z.string(),
  durationMinutes: z.number(),
  startedAtMs: z.number(),
  deadlineAtMs: z.number(),
});

const AssessmentSubmitResponseSchema = z.object({
  assessmentId: z.string(),
  status: z.enum(['submitted', 'expired']),
  timedOut: z.boolean(),
  submittedAtMs: z.number(),
  solvedProblemIds: z.array(z.string()),
  totalProblems: z.number(),
  overallScorePct: z.number(),
});

const StudyPlanApiResponseSchema = z.object({
  plan: CodingStudyPlanDataSchema,
  modelName: z.string(),
});

export function buildIdempotencyKey(prefix = 'csub'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now()}_${rand}`;
}

export const codingService = {
  // ---------------- API CALLS ----------------
  async getExecutionStatus(): Promise<ExecutionProviderStatus> {
    return callCodingApi<ExecutionProviderStatus>(
      'GET',
      '/api/coding/execution-status',
      null,
      null,
      'Execution service status check',
    );
  },

  async listProblems(includeUnpublished = false): Promise<CodingProblemPublic[]> {
    const qs = includeUnpublished ? '?includeUnpublished=true' : '';
    const data = await callCodingApi(
      'GET',
      `/api/coding/problems${qs}`,
      null,
      ProblemsListResponseSchema,
      'Load coding problem library',
    );
    return data.problems;
  },

  async listPublishedProblemsFromFirestore(): Promise<CodingProblemPublic[]> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();
    const path = 'codingProblems';
    try {
      const snap = await getDocs(
        query(
          collection(firestore, path),
          where('isPublished', '==', true),
          limit(100),
        ),
      );
      const parsed: CodingProblemPublic[] = [];
      for (const dSnap of snap.docs) {
        const res = CodingProblemPublicSchema.safeParse({
          ...dSnap.data(),
          problemId:
            typeof dSnap.data()?.problemId === 'string'
              ? dSnap.data().problemId
              : dSnap.id,
        });
        if (res.success && res.data.isPublished) {
          parsed.push(res.data);
        }
      }
      return parsed;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async getReferenceSolution(params: {
    problemId: string;
    mode: CodingPracticeMode;
    assessmentId?: string | null;
  }) {
    const search = new URLSearchParams({ mode: params.mode });
    if (params.assessmentId) search.set('assessmentId', params.assessmentId);
    return callCodingApi(
      'GET',
      `/api/coding/problems/${encodeURIComponent(params.problemId)}/solution?${search.toString()}`,
      null,
      ReferenceSolutionResponseSchema,
      'Load reference solution',
    );
  },

  async runCode(request: CodingRunRequest): Promise<CodingRunResponse> {
    return callCodingApi(
      'POST',
      '/api/coding/run',
      request,
      CodingRunResponseSchema,
      'Code execution run',
    );
  },

  async submitSolution(request: CodingSubmitRequest): Promise<CodingSubmitResponse> {
    const reqWithKey = {
      ...request,
      idempotencyKey: request.idempotencyKey || buildIdempotencyKey('csub'),
    };
    return callCodingApi(
      'POST',
      '/api/coding/submit',
      reqWithKey,
      CodingSubmitResponseSchema,
      'Coding solution submission',
    );
  },

  async requestHint(request: CodingHintRequest): Promise<CodingHintResponse> {
    return callCodingApi(
      'POST',
      '/api/coding/hint',
      request,
      CodingHintResponseSchema,
      'AI coding hint',
    );
  },

  async requestAiReview(request: CodingReviewRequest): Promise<CodingAiReview> {
    return callCodingApi(
      'POST',
      '/api/coding/review',
      request,
      CodingAiReviewSchema,
      'AI code review',
    );
  },

  async generateCompanyProblem(request: CodingCompanyPracticeRequest) {
    return callCodingApi(
      'POST',
      '/api/coding/company-practice/generate',
      request,
      CompanyProblemResponseSchema,
      'Company-oriented coding problem generation',
    );
  },

  async startTimedAssessment(request: CodingAssessmentStartRequest) {
    return callCodingApi(
      'POST',
      '/api/coding/assessments/start',
      request,
      AssessmentStartResponseSchema,
      'Timed coding exam initialization',
    );
  },

  async submitTimedAssessment(params: {
    assessmentId: string;
    startedAtMs: number;
    deadlineAtMs: number;
    sealedExamKey: string;
    solvedProblemIds: string[];
  }) {
    return callCodingApi(
      'POST',
      '/api/coding/assessments/submit',
      params,
      AssessmentSubmitResponseSchema,
      'Timed coding exam submission',
    );
  },

  async generateStudyPlan(request: CodingStudyPlanRequest): Promise<{
    plan: CodingStudyPlanData;
    modelName: string;
  }> {
    return callCodingApi(
      'POST',
      '/api/coding/study-plan',
      request,
      StudyPlanApiResponseSchema,
      'Coding study plan generation',
    );
  },

  async reportProblemIssue(input: CodingProblemIssueInput) {
    return callCodingApi<{ issue: CodingProblemIssueRecord }>(
      'POST',
      '/api/coding/issues',
      input,
      null,
      'Report coding problem issue',
    );
  },

  // ---------------- ADMIN API CALLS ----------------
  async adminGetProblem(problemId: string): Promise<{
    publicProblem: CodingProblemPublic;
    secretProblem: CodingProblemSecret;
  }> {
    return callCodingApi(
      'GET',
      `/api/coding/admin/problems/${encodeURIComponent(problemId)}`,
      null,
      null,
      'Load problem details for editing',
    );
  },

  async adminValidateSolution(payload: {
    language: CodingLanguage;
    code: string;
    testCases: AdminCodingProblemInput['publicProblem']['publicTestCases'];
    timeLimitMs: number;
    memoryLimitMb: number;
    sqlSeedSql?: string;
    sqlReferenceQuery?: string;
    sqlOrderMatters?: boolean;
  }) {
    return callCodingApi<Record<string, unknown>>(
      'POST',
      '/api/coding/admin/validate-solution',
      payload,
      null,
      'Admin reference solution validation',
    );
  },

  async adminSaveProblem(input: AdminCodingProblemInput) {
    return callCodingApi<{ publicProblem: CodingProblemPublic; validationRun: unknown }>(
      'POST',
      '/api/coding/admin/problems',
      input,
      null,
      'Save coding problem',
    );
  },

  async adminListIssues(): Promise<CodingProblemIssueRecord[]> {
    const res = await callCodingApi<{ issues: CodingProblemIssueRecord[] }>(
      'GET',
      '/api/coding/admin/issues',
      null,
      null,
      'Load student problem issues',
    );
    return res.issues ?? [];
  },

  async adminUpdateIssue(
    issueId: string,
    status: 'open' | 'reviewed' | 'resolved',
    adminNotes: string,
  ): Promise<void> {
    await callCodingApi(
      'PATCH',
      `/api/coding/admin/issues/${encodeURIComponent(issueId)}`,
      { status, adminNotes },
      null,
      'Update problem issue status',
    );
  },

  // ---------------- FIRESTORE PERSISTENCE ----------------
  async saveSubmissionAndProgress(params: {
    uid: string;
    problem: CodingProblemPublic;
    language: CodingLanguage;
    mode: CodingPracticeMode;
    code: string;
    submitResponse: CodingSubmitResponse;
    assessmentId?: string | null;
    aiReview?: CodingAiReview | null;
  }): Promise<{
    submission: CodingSubmissionRecord;
    progress: CodingProgressRecord;
  }> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const { uid, problem, language, mode, code, submitResponse } = params;
    const nowMs = Date.now();

    const submissionRecord: CodingSubmissionRecord = {
      submissionId: submitResponse.submissionId,
      uid,
      problemId: problem.problemId,
      problemTitle: problem.title,
      topicGroup: problem.topicGroup,
      topicTags: problem.topicTags,
      difficulty: problem.difficulty,
      language,
      mode,
      code,
      status: submitResponse.status,
      passedTests: submitResponse.passedTests,
      totalTests: submitResponse.totalTests,
      executionTimeMs: submitResponse.executionTimeMs,
      memoryKb: submitResponse.memoryKb,
      compileError: submitResponse.compileError,
      runtimeError: submitResponse.runtimeError,
      aiReview: params.aiReview ?? null,
      assessmentId: params.assessmentId ?? null,
      submittedAtMs: nowMs,
    };

    const subPath = `${USERS_COLLECTION}/${uid}/${SUBMISSIONS_SUBCOLLECTION}/${submitResponse.submissionId}`;
    const subRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      SUBMISSIONS_SUBCOLLECTION,
      submitResponse.submissionId,
    );

    try {
      await setDoc(subRef, {
        ...submissionRecord,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, subPath);
    }

    const progPath = `${USERS_COLLECTION}/${uid}/${PROGRESS_SUBCOLLECTION}/${problem.problemId}`;
    const progRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      PROGRESS_SUBCOLLECTION,
      problem.problemId,
    );

    let prevProg: CodingProgressRecord | null = null;
    try {
      const snap = await getDoc(progRef);
      if (snap.exists()) {
        prevProg = snap.data() as CodingProgressRecord;
      }
    } catch {
      // Proceed cleanly to write fresh progress doc
    }

    const isAccepted = submitResponse.status === 'Accepted';
    const nextProgress: CodingProgressRecord = {
      progressId: problem.problemId,
      uid,
      problemId: problem.problemId,
      problemTitle: problem.title,
      topicGroup: problem.topicGroup,
      topicTags: problem.topicTags,
      difficulty: problem.difficulty,
      status:
        prevProg?.status === 'solved' || isAccepted ? 'solved' : 'attempted',
      attemptsCount: (prevProg?.attemptsCount ?? 0) + 1,
      successfulSubmissionsCount:
        (prevProg?.successfulSubmissionsCount ?? 0) + (isAccepted ? 1 : 0),
      bestExecutionTimeMs:
        isAccepted
          ? prevProg?.bestExecutionTimeMs != null
            ? Math.min(prevProg.bestExecutionTimeMs, submitResponse.executionTimeMs)
            : submitResponse.executionTimeMs
          : prevProg?.bestExecutionTimeMs ?? null,
      lastLanguage: language,
      firstAttemptAtMs: prevProg?.firstAttemptAtMs ?? nowMs,
      lastAttemptAtMs: nowMs,
      solvedAtMs:
        prevProg?.solvedAtMs ?? (isAccepted ? nowMs : null),
    };

    try {
      await setDoc(progRef, nextProgress);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, progPath);
    }

    return {
      submission: { ...submissionRecord, createdAt: Timestamp.now() },
      progress: nextProgress,
    };
  },

  async attachAiReviewToSubmission(
    uid: string,
    submissionId: string,
    aiReview: CodingAiReview,
  ): Promise<void> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();
    const path = `${USERS_COLLECTION}/${uid}/${SUBMISSIONS_SUBCOLLECTION}/${submissionId}`;
    try {
      await updateDoc(
        doc(firestore, USERS_COLLECTION, uid, SUBMISSIONS_SUBCOLLECTION, submissionId),
        { aiReview },
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async listSubmissions(uid: string): Promise<CodingSubmissionRecord[]> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();
    const path = `${USERS_COLLECTION}/${uid}/${SUBMISSIONS_SUBCOLLECTION}`;
    try {
      const snap = await getDocs(
        query(
          collection(firestore, USERS_COLLECTION, uid, SUBMISSIONS_SUBCOLLECTION),
          where('uid', '==', uid),
          limit(100),
        ),
      );
      const list: CodingSubmissionRecord[] = [];
      for (const dSnap of snap.docs) {
        const d = dSnap.data();
        if (!d || typeof d.problemId !== 'string') continue;
        list.push({
          submissionId:
            typeof d.submissionId === 'string' ? d.submissionId : dSnap.id,
          uid: typeof d.uid === 'string' ? d.uid : uid,
          problemId: d.problemId,
          problemTitle:
            typeof d.problemTitle === 'string' ? d.problemTitle : d.problemId,
          topicGroup:
            typeof d.topicGroup === 'string'
              ? d.topicGroup
              : 'Programming Fundamentals',
          topicTags: Array.isArray(d.topicTags) ? d.topicTags : [],
          difficulty: (d.difficulty as CodingDifficulty) || 'Easy',
          language: (d.language as CodingLanguage) || 'python',
          mode: (d.mode as CodingPracticeMode) || 'practice',
          code: typeof d.code === 'string' ? d.code : '',
          status:
            (d.status as CodingSubmissionRecord['status']) || 'Wrong Answer',
          passedTests: typeof d.passedTests === 'number' ? d.passedTests : 0,
          totalTests: typeof d.totalTests === 'number' ? d.totalTests : 0,
          executionTimeMs:
            typeof d.executionTimeMs === 'number' ? d.executionTimeMs : 0,
          memoryKb: typeof d.memoryKb === 'number' ? d.memoryKb : null,
          compileError: typeof d.compileError === 'string' ? d.compileError : '',
          runtimeError: typeof d.runtimeError === 'string' ? d.runtimeError : '',
          aiReview:
            d.aiReview && typeof d.aiReview === 'object'
              ? (d.aiReview as CodingAiReview)
              : null,
          assessmentId:
            typeof d.assessmentId === 'string' ? d.assessmentId : null,
          submittedAtMs:
            typeof d.submittedAtMs === 'number' ? d.submittedAtMs : 0,
          createdAt: d.createdAt instanceof Timestamp ? d.createdAt : null,
        });
      }
      return list.sort((a, b) => b.submittedAtMs - a.submittedAtMs);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async listProgress(uid: string): Promise<CodingProgressRecord[]> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();
    const path = `${USERS_COLLECTION}/${uid}/${PROGRESS_SUBCOLLECTION}`;
    try {
      const snap = await getDocs(
        query(
          collection(firestore, USERS_COLLECTION, uid, PROGRESS_SUBCOLLECTION),
          where('uid', '==', uid),
          limit(150),
        ),
      );
      return snap.docs.map((d) => {
        const x = d.data();
        return {
          progressId: typeof x.progressId === 'string' ? x.progressId : d.id,
          uid: typeof x.uid === 'string' ? x.uid : uid,
          problemId: typeof x.problemId === 'string' ? x.problemId : d.id,
          problemTitle:
            typeof x.problemTitle === 'string' ? x.problemTitle : d.id,
          topicGroup:
            typeof x.topicGroup === 'string'
              ? x.topicGroup
              : 'Programming Fundamentals',
          topicTags: Array.isArray(x.topicTags) ? x.topicTags : [],
          difficulty: (x.difficulty as CodingDifficulty) || 'Easy',
          status: x.status === 'solved' ? 'solved' : 'attempted',
          attemptsCount: typeof x.attemptsCount === 'number' ? x.attemptsCount : 0,
          successfulSubmissionsCount:
            typeof x.successfulSubmissionsCount === 'number'
              ? x.successfulSubmissionsCount
              : 0,
          bestExecutionTimeMs:
            typeof x.bestExecutionTimeMs === 'number'
              ? x.bestExecutionTimeMs
              : null,
          lastLanguage: (x.lastLanguage as CodingLanguage) || 'python',
          firstAttemptAtMs:
            typeof x.firstAttemptAtMs === 'number' ? x.firstAttemptAtMs : 0,
          lastAttemptAtMs:
            typeof x.lastAttemptAtMs === 'number' ? x.lastAttemptAtMs : 0,
          solvedAtMs: typeof x.solvedAtMs === 'number' ? x.solvedAtMs : null,
        };
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async saveDraft(
    uid: string,
    problemId: string,
    language: CodingLanguage,
    code: string,
    customInput = '',
  ): Promise<CodingDraftRecord> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();
    const draftId = `${problemId}__${language}`;
    const path = `${USERS_COLLECTION}/${uid}/${DRAFTS_SUBCOLLECTION}/${draftId}`;
    const record: CodingDraftRecord = {
      draftId,
      uid,
      problemId,
      language,
      code,
      customInput,
      updatedAtMs: Date.now(),
    };
    try {
      await setDoc(
        doc(firestore, USERS_COLLECTION, uid, DRAFTS_SUBCOLLECTION, draftId),
        record,
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
    return record;
  },

  async listDrafts(uid: string): Promise<CodingDraftRecord[]> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();
    const path = `${USERS_COLLECTION}/${uid}/${DRAFTS_SUBCOLLECTION}`;
    try {
      const snap = await getDocs(
        query(
          collection(firestore, USERS_COLLECTION, uid, DRAFTS_SUBCOLLECTION),
          where('uid', '==', uid),
          limit(100),
        ),
      );
      return snap.docs.map((d) => d.data() as CodingDraftRecord);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async saveTimedAssessmentSession(
    uid: string,
    session: Omit<CodingAssessmentSessionRecord, 'createdAt'>,
  ): Promise<CodingAssessmentSessionRecord> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();
    const path = `${USERS_COLLECTION}/${uid}/${ASSESSMENTS_SUBCOLLECTION}/${session.assessmentId}`;
    try {
      await setDoc(
        doc(
          firestore,
          USERS_COLLECTION,
          uid,
          ASSESSMENTS_SUBCOLLECTION,
          session.assessmentId,
        ),
        {
          ...session,
          createdAt: serverTimestamp(),
        },
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
    return { ...session, createdAt: Timestamp.now() };
  },

  async updateTimedAssessmentSession(
    uid: string,
    assessmentId: string,
    patch: Partial<CodingAssessmentSessionRecord>,
  ): Promise<void> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();
    const path = `${USERS_COLLECTION}/${uid}/${ASSESSMENTS_SUBCOLLECTION}/${assessmentId}`;
    try {
      await updateDoc(
        doc(
          firestore,
          USERS_COLLECTION,
          uid,
          ASSESSMENTS_SUBCOLLECTION,
          assessmentId,
        ),
        {
          ...patch,
          updatedAtMs: Date.now(),
        },
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async listTimedAssessments(
    uid: string,
  ): Promise<CodingAssessmentSessionRecord[]> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();
    const path = `${USERS_COLLECTION}/${uid}/${ASSESSMENTS_SUBCOLLECTION}`;
    try {
      const snap = await getDocs(
        query(
          collection(firestore, USERS_COLLECTION, uid, ASSESSMENTS_SUBCOLLECTION),
          where('uid', '==', uid),
          limit(40),
        ),
      );
      return snap.docs
        .map((d) => d.data() as CodingAssessmentSessionRecord)
        .sort((a, b) => b.startedAtMs - a.startedAtMs);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async saveCodingReport(
    uid: string,
    reportInput: Omit<CodingReportRecord, 'reportId' | 'uid' | 'createdAt' | 'createdAtMs'>,
  ): Promise<CodingReportRecord> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();
    const colRef = collection(
      firestore,
      USERS_COLLECTION,
      uid,
      REPORTS_SUBCOLLECTION,
    );
    const docRef = doc(colRef);
    const path = `${USERS_COLLECTION}/${uid}/${REPORTS_SUBCOLLECTION}/${docRef.id}`;
    const payload: Omit<CodingReportRecord, 'createdAt'> = {
      ...reportInput,
      reportId: docRef.id,
      uid,
      createdAtMs: Date.now(),
    };
    try {
      await setDoc(docRef, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
    return { ...payload, createdAt: Timestamp.now() };
  },

  async listCodingReports(uid: string): Promise<CodingReportRecord[]> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();
    const path = `${USERS_COLLECTION}/${uid}/${REPORTS_SUBCOLLECTION}`;
    try {
      const snap = await getDocs(
        query(
          collection(firestore, USERS_COLLECTION, uid, REPORTS_SUBCOLLECTION),
          where('uid', '==', uid),
          limit(40),
        ),
      );
      return snap.docs
        .map((d) => d.data() as CodingReportRecord)
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async saveCodingStudyPlan(
    uid: string,
    params: {
      targetRole: string;
      preset: CodingStudyPlanPreset;
      preferredLanguage: CodingLanguage;
      plan: CodingStudyPlanData;
    },
  ): Promise<CodingStudyPlanRecord> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();
    const colRef = collection(
      firestore,
      USERS_COLLECTION,
      uid,
      STUDY_PLANS_SUBCOLLECTION,
    );
    const docRef = doc(colRef);
    const path = `${USERS_COLLECTION}/${uid}/${STUDY_PLANS_SUBCOLLECTION}/${docRef.id}`;
    const nowMs = Date.now();
    const payload: Omit<CodingStudyPlanRecord, 'createdAt'> = {
      planId: docRef.id,
      uid,
      targetRole: params.targetRole,
      preset: params.preset,
      durationDays: params.plan.durationDays,
      preferredLanguage: params.preferredLanguage,
      plan: params.plan,
      completedDays: [],
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    };
    try {
      await setDoc(docRef, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
    return { ...payload, createdAt: Timestamp.now() };
  },

  async listCodingStudyPlans(uid: string): Promise<CodingStudyPlanRecord[]> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();
    const path = `${USERS_COLLECTION}/${uid}/${STUDY_PLANS_SUBCOLLECTION}`;
    try {
      const snap = await getDocs(
        query(
          collection(firestore, USERS_COLLECTION, uid, STUDY_PLANS_SUBCOLLECTION),
          where('uid', '==', uid),
          limit(30),
        ),
      );
      return snap.docs
        .map((d) => d.data() as Partial<CodingStudyPlanRecord>)
        .filter(
          (d): d is CodingStudyPlanRecord =>
            typeof d?.planId === 'string' &&
            typeof d?.targetRole === 'string' &&
            Boolean(d?.plan && Array.isArray(d.plan.days)),
        )
        .map((d) => ({
          ...d,
          completedDays: Array.isArray(d.completedDays) ? d.completedDays : [],
        }))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async updateCodingStudyPlanCompletedDays(
    uid: string,
    planId: string,
    completedDays: number[],
  ): Promise<void> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();
    const path = `${USERS_COLLECTION}/${uid}/${STUDY_PLANS_SUBCOLLECTION}/${planId}`;
    try {
      await updateDoc(
        doc(firestore, USERS_COLLECTION, uid, STUDY_PLANS_SUBCOLLECTION, planId),
        {
          completedDays,
          updatedAtMs: Date.now(),
        },
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async deleteCodingStudyPlan(uid: string, planId: string): Promise<void> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();
    const path = `${USERS_COLLECTION}/${uid}/${STUDY_PLANS_SUBCOLLECTION}/${planId}`;
    try {
      await deleteDoc(
        doc(firestore, USERS_COLLECTION, uid, STUDY_PLANS_SUBCOLLECTION, planId),
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },
};
