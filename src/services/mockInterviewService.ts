import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { reload } from 'firebase/auth';
import { z } from 'zod';
import { auth, db, firebaseConfigError } from '../firebase';
import {
  MOCK_INTERVIEW_ADVISORY_NOTICE,
  MockInterviewCompetencyScoreSchema,
  MockInterviewConfig,
  MockInterviewContextSummary,
  MockInterviewEvaluateApiSuccessSchema,
  MockInterviewEvaluation,
  MockInterviewGenerateApiSuccessSchema,
  MockInterviewQuestion,
  MockInterviewQuestionFeedbackSchema,
  MockInterviewSubmittedAnswer,
  resolveEffectiveInterviewRole,
} from '../schemas/mockInterviewSchema';
import {
  ResumeAnalyzeApiErrorSchema,
  formatZodIssuePaths,
} from '../schemas/resumeAnalysisSchema';
import {
  MockInterviewCategory,
  MockInterviewDifficulty,
  MockInterviewDurationMinutes,
  MockInterviewExperienceLevel,
  MockInterviewLanguage,
  MockInterviewQuestionCount,
  MockInterviewReadinessLevel,
  MockInterviewRole,
  MockInterviewSessionRecord,
} from '../types';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';

const USERS_COLLECTION = 'users';
const MOCK_INTERVIEWS_SUBCOLLECTION = 'mockInterviews';

function ensureDb() {
  if (!db) {
    throw new Error(
      firebaseConfigError ??
        'Cloud Firestore is not initialized. Check Firebase configuration.',
    );
  }
  return db;
}

async function getFreshVerifiedIdToken(): Promise<string> {
  const currentUser = auth?.currentUser;
  if (!currentUser) {
    throw new Error('You must be signed in to access AI Mock Interviews.');
  }

  await reload(currentUser);
  if (!currentUser.emailVerified) {
    throw new Error(
      'Email verification is required before using AI Mock Interviews.',
    );
  }

  return currentUser.getIdToken(true);
}

async function postInterviewApi<T>(
  endpoint: string,
  body: unknown,
  validator: z.ZodType<T>,
  actionLabel: string,
): Promise<T> {
  const idToken = await getFreshVerifiedIdToken();

  let response: globalThis.Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(
      `Network error while contacting the TalentIQ AI server for ${actionLabel}.`,
    );
  }

  const contentType = response.headers.get('content-type') ?? '';
  const rawBody = await response.text();
  let payload: unknown = null;
  let jsonParseFailed = false;

  if (rawBody.trim()) {
    try {
      payload = JSON.parse(rawBody);
    } catch {
      jsonParseFailed = true;
    }
  }

  if (!response.ok) {
    const parsedError = ResumeAnalyzeApiErrorSchema.safeParse(payload);
    if (parsedError.success) {
      throw new Error(parsedError.data.error);
    }
    const detail = rawBody
      ? rawBody.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180)
      : '';
    throw new Error(
      detail
        ? `${actionLabel} failed (HTTP ${response.status}): ${detail}`
        : `${actionLabel} failed (HTTP ${response.status}).`,
    );
  }

  if (!rawBody.trim()) {
    throw new Error(
      `${actionLabel} returned an empty response (HTTP ${response.status}).`,
    );
  }

  if (jsonParseFailed) {
    const isHtml = contentType.includes('text/html') || /^\s*</.test(rawBody);
    throw new Error(
      isHtml
        ? `${actionLabel} returned HTML instead of JSON. Ensure the API server is running.`
        : `${actionLabel} returned malformed JSON.`,
    );
  }

  const validated = validator.safeParse(payload);
  if (!validated.success) {
    const fields = formatZodIssuePaths(validated.error);
    throw new Error(
      `${actionLabel} response failed validation (fields: ${fields.join(', ')}).`,
    );
  }

  return validated.data;
}

export const mockInterviewService = {
  async generateInterviewQuestions(params: {
    config: MockInterviewConfig;
    context: MockInterviewContextSummary;
  }): Promise<{ effectiveRole: string; questions: MockInterviewQuestion[] }> {
    return postInterviewApi(
      '/api/mock-interview/generate',
      params,
      MockInterviewGenerateApiSuccessSchema,
      'Interview question generation',
    );
  },

  async evaluateInterviewSession(params: {
    config: MockInterviewConfig;
    questions: MockInterviewQuestion[];
    answers: MockInterviewSubmittedAnswer[];
    elapsedSeconds: number;
  }): Promise<{
    effectiveRole: string;
    answeredCount: number;
    evaluation: MockInterviewEvaluation;
  }> {
    return postInterviewApi(
      '/api/mock-interview/evaluate',
      params,
      MockInterviewEvaluateApiSuccessSchema,
      'Interview answer evaluation',
    );
  },

  async saveInterviewSession(
    uid: string,
    input: {
      config: MockInterviewConfig;
      effectiveRole: string;
      answeredCount: number;
      elapsedSeconds: number;
      evaluation: MockInterviewEvaluation;
    },
  ): Promise<MockInterviewSessionRecord> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const collectionRef = collection(
      firestore,
      USERS_COLLECTION,
      uid,
      MOCK_INTERVIEWS_SUBCOLLECTION,
    );
    const docRef = doc(collectionRef);
    const path = `${USERS_COLLECTION}/${uid}/${MOCK_INTERVIEWS_SUBCOLLECTION}/${docRef.id}`;
    const nowMs = Date.now();

    const recordPayload = {
      sessionId: docRef.id,
      uid,
      category: input.config.category,
      targetRole: input.config.targetRole,
      customRoleTitle: (input.config.customRoleTitle ?? '').trim().slice(0, 120),
      effectiveRole:
        input.effectiveRole.trim().slice(0, 120) ||
        resolveEffectiveInterviewRole(input.config),
      experienceLevel: input.config.experienceLevel,
      difficulty: input.config.difficulty,
      questionCount: input.config.questionCount,
      answeredCount: Math.max(
        0,
        Math.min(input.config.questionCount, Math.round(input.answeredCount)),
      ),
      durationMinutes: input.config.durationMinutes,
      elapsedSeconds: Math.max(0, Math.min(7200, Math.round(input.elapsedSeconds))),
      language: input.config.language,
      companyName: (input.config.companyName ?? '').trim().slice(0, 120),
      sourceResumeAnalysisId: input.config.sourceResumeAnalysisId || null,
      sourceSkillGapAnalysisId: input.config.sourceSkillGapAnalysisId || null,
      sourceSavedJobId: input.config.sourceSavedJobId || null,
      sourceSavedJobTitle: (input.config.sourceSavedJobTitle ?? '').trim().slice(0, 180),
      overallScore: input.evaluation.overallScore,
      readinessAssessment: input.evaluation.readinessAssessment,
      overallSummary: input.evaluation.overallSummary,
      strongestCompetencies: input.evaluation.strongestCompetencies,
      areasForImprovement: input.evaluation.areasForImprovement,
      recommendedNextSteps: input.evaluation.recommendedNextSteps,
      competencyScores: input.evaluation.competencyScores,
      questionFeedback: input.evaluation.questionFeedback,
      advisoryNotice: MOCK_INTERVIEW_ADVISORY_NOTICE,
      createdAtMs: nowMs,
      createdAt: serverTimestamp(),
    };

    try {
      await setDoc(docRef, recordPayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    return {
      ...recordPayload,
      createdAt: Timestamp.now(),
    };
  },

  async getInterviewHistory(uid: string): Promise<MockInterviewSessionRecord[]> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${MOCK_INTERVIEWS_SUBCOLLECTION}`;
    const collectionRef = collection(
      firestore,
      USERS_COLLECTION,
      uid,
      MOCK_INTERVIEWS_SUBCOLLECTION,
    );

    try {
      const q = query(collectionRef, where('uid', '==', uid), limit(30));
      const snapshot = await getDocs(q);
      const records: MockInterviewSessionRecord[] = [];

      for (const docSnap of snapshot.docs) {
        const d = docSnap.data();
        const competencyScores = Array.isArray(d.competencyScores)
          ? d.competencyScores
              .map((c) => MockInterviewCompetencyScoreSchema.safeParse(c))
              .filter((res) => res.success)
              .map((res) => res.data)
          : [];
        const questionFeedback = Array.isArray(d.questionFeedback)
          ? d.questionFeedback
              .map((qf) => MockInterviewQuestionFeedbackSchema.safeParse(qf))
              .filter((res) => res.success)
              .map((res) => res.data)
          : [];

        if (questionFeedback.length === 0 || competencyScores.length === 0) {
          continue;
        }

        records.push({
          sessionId: typeof d.sessionId === 'string' ? d.sessionId : docSnap.id,
          uid: typeof d.uid === 'string' ? d.uid : uid,
          category: d.category as MockInterviewCategory,
          targetRole: d.targetRole as MockInterviewRole,
          customRoleTitle: typeof d.customRoleTitle === 'string' ? d.customRoleTitle : '',
          effectiveRole:
            typeof d.effectiveRole === 'string' ? d.effectiveRole : 'Software Developer',
          experienceLevel: d.experienceLevel as MockInterviewExperienceLevel,
          difficulty: d.difficulty as MockInterviewDifficulty,
          questionCount: d.questionCount as MockInterviewQuestionCount,
          answeredCount: typeof d.answeredCount === 'number' ? d.answeredCount : 0,
          durationMinutes: d.durationMinutes as MockInterviewDurationMinutes,
          elapsedSeconds: typeof d.elapsedSeconds === 'number' ? d.elapsedSeconds : 0,
          language: d.language as MockInterviewLanguage,
          companyName: typeof d.companyName === 'string' ? d.companyName : '',
          sourceResumeAnalysisId:
            typeof d.sourceResumeAnalysisId === 'string' ? d.sourceResumeAnalysisId : null,
          sourceSkillGapAnalysisId:
            typeof d.sourceSkillGapAnalysisId === 'string'
              ? d.sourceSkillGapAnalysisId
              : null,
          sourceSavedJobId:
            typeof d.sourceSavedJobId === 'string' ? d.sourceSavedJobId : null,
          sourceSavedJobTitle:
            typeof d.sourceSavedJobTitle === 'string' ? d.sourceSavedJobTitle : '',
          overallScore: typeof d.overallScore === 'number' ? d.overallScore : 0,
          readinessAssessment:
            d.readinessAssessment as MockInterviewReadinessLevel,
          overallSummary: typeof d.overallSummary === 'string' ? d.overallSummary : '',
          strongestCompetencies: Array.isArray(d.strongestCompetencies)
            ? d.strongestCompetencies.filter((s): s is string => typeof s === 'string')
            : [],
          areasForImprovement: Array.isArray(d.areasForImprovement)
            ? d.areasForImprovement.filter((s): s is string => typeof s === 'string')
            : [],
          recommendedNextSteps: Array.isArray(d.recommendedNextSteps)
            ? d.recommendedNextSteps.filter((s): s is string => typeof s === 'string')
            : [],
          competencyScores,
          questionFeedback,
          advisoryNotice:
            typeof d.advisoryNotice === 'string'
              ? d.advisoryNotice
              : MOCK_INTERVIEW_ADVISORY_NOTICE,
          createdAtMs:
            typeof d.createdAtMs === 'number'
              ? d.createdAtMs
              : d.createdAt instanceof Timestamp
                ? d.createdAt.toMillis()
                : 0,
          createdAt: d.createdAt instanceof Timestamp ? d.createdAt : null,
        });
      }

      return records.sort((a, b) => b.createdAtMs - a.createdAtMs);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async deleteInterviewSession(uid: string, sessionId: string): Promise<void> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${MOCK_INTERVIEWS_SUBCOLLECTION}/${sessionId}`;
    const docRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      MOCK_INTERVIEWS_SUBCOLLECTION,
      sessionId,
    );

    try {
      await deleteDoc(docRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },
};
