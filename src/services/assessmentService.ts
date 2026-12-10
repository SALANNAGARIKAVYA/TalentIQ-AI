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
  writeBatch,
} from 'firebase/firestore';
import { z } from 'zod';
import { auth, db, firebaseConfigError } from '../firebase';
import {
  AssessmentConfig,
  AssessmentGenerateApiResponse,
  AssessmentGenerateApiResponseSchema,
  AssessmentQuestionReviewItem,
  AssessmentResponseInput,
  AssessmentStudyPlanApiResponseSchema,
  AssessmentStudyPlanData,
  AssessmentStudyPlanRequest,
  AssessmentSubmitApiResponse,
  AssessmentSubmitApiResponseSchema,
  AssessmentVerifyPracticeApiResponse,
  AssessmentVerifyPracticeApiResponseSchema,
  QuestionOptionId,
} from '../schemas/assessmentSchema';
import { ResumeAnalyzeApiErrorSchema, formatZodIssuePaths } from '../schemas/resumeAnalysisSchema';
import {
  AssessmentReportRecord,
  AssessmentResponseRecord,
  AssessmentSessionRecord,
  AssessmentStudyPlanRecord,
  BookmarkedQuestionRecord,
} from '../types';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';

const USERS_COLLECTION = 'users';
const SESSIONS_SUBCOLLECTION = 'assessmentSessions';
const RESPONSES_SUBCOLLECTION = 'responses';
const REPORTS_SUBCOLLECTION = 'assessmentReports';
const BOOKMARKS_SUBCOLLECTION = 'bookmarkedQuestions';
const STUDY_PLANS_SUBCOLLECTION = 'assessmentStudyPlans';

const pendingFinalizedResults = new Map<string, AssessmentSubmitApiResponse>();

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
    throw new Error('You must be signed in to access Placement Assessments.');
  }

  await reload(currentUser);
  if (!currentUser.emailVerified) {
    throw new Error(
      'Email verification is required before using Placement Assessments.',
    );
  }

  return currentUser.getIdToken(true);
}

async function postAssessmentApi<T>(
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

export function buildAssessmentTitle(config: AssessmentConfig): string {
  const companyTag =
    config.companyPreset === 'None'
      ? ''
      : config.companyPreset === 'Custom Company'
        ? ` · ${config.customCompanyName.trim()}`
        : ` · ${config.companyPreset}`;
  return `${config.category}${companyTag} (${config.difficulty})`.slice(0, 160);
}

export const assessmentService = {
  async generateAssessment(params: {
    config: AssessmentConfig;
    recentFingerprints?: string[];
  }): Promise<AssessmentGenerateApiResponse> {
    return postAssessmentApi(
      '/api/assessments/generate',
      {
        config: params.config,
        recentFingerprints: params.recentFingerprints ?? [],
      },
      AssessmentGenerateApiResponseSchema,
      'Assessment question generation',
    );
  },

  async createAssessmentSession(
    uid: string,
    config: AssessmentConfig,
    generated: AssessmentGenerateApiResponse,
  ): Promise<AssessmentSessionRecord> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const docRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      SESSIONS_SUBCOLLECTION,
      generated.sessionId,
    );
    const path = `${USERS_COLLECTION}/${uid}/${SESSIONS_SUBCOLLECTION}/${generated.sessionId}`;
    const title = buildAssessmentTitle(config);

    const payload = {
      sessionId: generated.sessionId,
      uid,
      title,
      config,
      effectiveCompanyLabel: generated.effectiveCompanyLabel,
      status: 'in_progress' as const,
      startedAtMs: generated.startedAtMs,
      deadlineAtMs: generated.deadlineAtMs,
      submittedAtMs: null,
      updatedAtMs: generated.startedAtMs,
      elapsedSeconds: 0,
      currentQuestionIndex: 0,
      questions: generated.questions,
      sealedAnswerKey: generated.sealedAnswerKey,
      timedOut: false,
      reportId: null,
      createdAt: serverTimestamp(),
    };

    try {
      await setDoc(docRef, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    return {
      ...payload,
      createdAt: Timestamp.now(),
    };
  },

  async saveQuestionResponse(
    uid: string,
    sessionId: string,
    responseInput: AssessmentResponseInput,
  ): Promise<void> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${SESSIONS_SUBCOLLECTION}/${sessionId}/${RESPONSES_SUBCOLLECTION}/${responseInput.questionId}`;
    const docRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      SESSIONS_SUBCOLLECTION,
      sessionId,
      RESPONSES_SUBCOLLECTION,
      responseInput.questionId,
    );

    const record = {
      questionId: responseInput.questionId,
      sessionId,
      uid,
      selectedOptionId: responseInput.selectedOptionId,
      markedForReview: responseInput.markedForReview,
      timeSpentSec: Math.max(0, Math.round(responseInput.timeSpentSec)),
      answeredAtMs: responseInput.answeredAtMs,
      updatedAtMs: Date.now(),
    };

    try {
      await setDoc(docRef, record);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async syncSessionCursor(
    uid: string,
    sessionId: string,
    currentQuestionIndex: number,
    elapsedSeconds: number,
  ): Promise<void> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${SESSIONS_SUBCOLLECTION}/${sessionId}`;
    const docRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      SESSIONS_SUBCOLLECTION,
      sessionId,
    );

    try {
      await updateDoc(docRef, {
        currentQuestionIndex: Math.max(0, currentQuestionIndex),
        elapsedSeconds: Math.max(0, Math.round(elapsedSeconds)),
        updatedAtMs: Date.now(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async verifyPracticeAnswer(params: {
    sessionId: string;
    questionId: string;
    selectedOptionId: QuestionOptionId | null;
    action: 'hint' | 'check';
    startedAtMs: number;
    deadlineAtMs: number;
    config: AssessmentConfig;
    sealedAnswerKey: string;
  }): Promise<AssessmentVerifyPracticeApiResponse> {
    return postAssessmentApi(
      '/api/assessments/verify-practice',
      params,
      AssessmentVerifyPracticeApiResponseSchema,
      'Practice verification',
    );
  },

  async submitAndFinalizeAssessment(
    uid: string,
    session: AssessmentSessionRecord,
    responses: AssessmentResponseInput[],
    elapsedSeconds: number,
    timedOut: boolean,
  ): Promise<{
    submitResult: AssessmentSubmitApiResponse;
    report: AssessmentReportRecord;
  }> {
    const firestore = ensureDb();
    const reportPath = `${USERS_COLLECTION}/${uid}/${REPORTS_SUBCOLLECTION}/${session.sessionId}`;
    const reportRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      REPORTS_SUBCOLLECTION,
      session.sessionId,
    );
    const sessionPath = `${USERS_COLLECTION}/${uid}/${SESSIONS_SUBCOLLECTION}/${session.sessionId}`;
    const sessionRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      SESSIONS_SUBCOLLECTION,
      session.sessionId,
    );

    const cacheKey = `${uid}::${session.sessionId}`;
    let submitResult = pendingFinalizedResults.get(cacheKey);
    let existingReportRecord: AssessmentReportRecord | null = null;

    try {
      await getFreshVerifiedIdToken();
      const existingSnap = await getDoc(reportRef);
      if (existingSnap.exists()) {
        const d = existingSnap.data();
        if (d && typeof d.metrics === 'object' && d.metrics && typeof d.config === 'object' && d.config) {
          existingReportRecord = {
            reportId: typeof d.reportId === 'string' ? d.reportId : existingSnap.id,
            sessionId: typeof d.sessionId === 'string' ? d.sessionId : existingSnap.id,
            uid: typeof d.uid === 'string' ? d.uid : uid,
            title: typeof d.title === 'string' ? d.title : session.title,
            config: d.config as AssessmentConfig,
            effectiveCompanyLabel:
              typeof d.effectiveCompanyLabel === 'string'
                ? d.effectiveCompanyLabel
                : session.effectiveCompanyLabel,
            status: d.status === 'expired' ? 'expired' : 'submitted',
            timedOut: d.timedOut === true,
            startedAtMs: typeof d.startedAtMs === 'number' ? d.startedAtMs : session.startedAtMs,
            submittedAtMs:
              typeof d.submittedAtMs === 'number'
                ? d.submittedAtMs
                : Math.max(Date.now(), session.startedAtMs),
            metrics: d.metrics as AssessmentReportRecord['metrics'],
            questionReviews: Array.isArray(d.questionReviews) ? d.questionReviews : [],
            createdAt: d.createdAt instanceof Timestamp ? d.createdAt : Timestamp.now(),
          };
          submitResult = {
            sessionId: existingReportRecord.sessionId,
            status: existingReportRecord.status,
            submittedAtMs: existingReportRecord.submittedAtMs,
            timedOut: existingReportRecord.timedOut,
            metrics: existingReportRecord.metrics,
            questionReviews: existingReportRecord.questionReviews,
          };
        }
      }
    } catch {
      // Fall through to normal grading path if pre-check read encounters transient error
    }

    if (!submitResult) {
      submitResult = await postAssessmentApi(
        '/api/assessments/submit',
        {
          sessionId: session.sessionId,
          startedAtMs: session.startedAtMs,
          deadlineAtMs: session.deadlineAtMs,
          config: session.config,
          responses,
          elapsedSeconds,
          timedOut,
          sealedAnswerKey: session.sealedAnswerKey,
        },
        AssessmentSubmitApiResponseSchema,
        'Assessment submission and scoring',
      );
      pendingFinalizedResults.set(cacheKey, submitResult);
    }

    const reportPayload = {
      reportId: session.sessionId,
      sessionId: session.sessionId,
      uid,
      title: session.title,
      config: session.config,
      effectiveCompanyLabel: session.effectiveCompanyLabel,
      status: submitResult.status,
      timedOut: submitResult.timedOut,
      startedAtMs: session.startedAtMs,
      submittedAtMs: Math.max(submitResult.submittedAtMs, session.startedAtMs),
      metrics: submitResult.metrics,
      questionReviews: submitResult.questionReviews,
      createdAt: serverTimestamp(),
    };

    if (!existingReportRecord) {
      try {
        await setDoc(reportRef, reportPayload);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, reportPath);
      }
    }

    try {
      const sessionSnap = await getDoc(sessionRef);
      const currentStatus = sessionSnap.exists() ? sessionSnap.data()?.status : session.status;
      if (currentStatus === 'in_progress') {
        await updateDoc(sessionRef, {
          status: submitResult.status,
          submittedAtMs: Math.max(submitResult.submittedAtMs, session.startedAtMs),
          updatedAtMs: Math.max(submitResult.submittedAtMs, session.startedAtMs),
          elapsedSeconds: submitResult.metrics.totalTimeSpentSec,
          timedOut: submitResult.timedOut,
          reportId: session.sessionId,
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, sessionPath);
    }

    pendingFinalizedResults.delete(cacheKey);

    return {
      submitResult,
      report:
        existingReportRecord ?? {
          ...reportPayload,
          createdAt: Timestamp.now(),
        },
    };
  },

  async getAssessmentSessions(uid: string): Promise<AssessmentSessionRecord[]> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${SESSIONS_SUBCOLLECTION}`;
    const colRef = collection(firestore, USERS_COLLECTION, uid, SESSIONS_SUBCOLLECTION);

    try {
      const q = query(colRef, where('uid', '==', uid), limit(50));
      const snap = await getDocs(q);
      const records: AssessmentSessionRecord[] = [];
      for (const dSnap of snap.docs) {
        const d = dSnap.data();
        if (!d || typeof d.config !== 'object' || !d.config || !Array.isArray(d.questions)) {
          continue;
        }
        records.push({
          sessionId: typeof d.sessionId === 'string' ? d.sessionId : dSnap.id,
          uid: typeof d.uid === 'string' ? d.uid : uid,
          title: typeof d.title === 'string' ? d.title : 'Placement Assessment',
          config: d.config as AssessmentConfig,
          effectiveCompanyLabel:
            typeof d.effectiveCompanyLabel === 'string' ? d.effectiveCompanyLabel : '',
          status:
            d.status === 'submitted' || d.status === 'expired'
              ? d.status
              : 'in_progress',
          startedAtMs: typeof d.startedAtMs === 'number' ? d.startedAtMs : 0,
          deadlineAtMs: typeof d.deadlineAtMs === 'number' ? d.deadlineAtMs : 0,
          submittedAtMs:
            typeof d.submittedAtMs === 'number' ? d.submittedAtMs : null,
          updatedAtMs: typeof d.updatedAtMs === 'number' ? d.updatedAtMs : 0,
          elapsedSeconds:
            typeof d.elapsedSeconds === 'number' ? d.elapsedSeconds : 0,
          currentQuestionIndex:
            typeof d.currentQuestionIndex === 'number'
              ? d.currentQuestionIndex
              : 0,
          questions: Array.isArray(d.questions) ? d.questions : [],
          sealedAnswerKey:
            typeof d.sealedAnswerKey === 'string' ? d.sealedAnswerKey : '',
          timedOut: d.timedOut === true,
          reportId: typeof d.reportId === 'string' ? d.reportId : null,
          createdAt: d.createdAt instanceof Timestamp ? d.createdAt : null,
        });
      }
      return records.sort((a, b) => b.startedAtMs - a.startedAtMs);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async getSessionResponses(
    uid: string,
    sessionId: string,
  ): Promise<Record<string, AssessmentResponseRecord>> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${SESSIONS_SUBCOLLECTION}/${sessionId}/${RESPONSES_SUBCOLLECTION}`;
    const colRef = collection(
      firestore,
      USERS_COLLECTION,
      uid,
      SESSIONS_SUBCOLLECTION,
      sessionId,
      RESPONSES_SUBCOLLECTION,
    );

    try {
      const q = query(colRef, where('uid', '==', uid), limit(120));
      const snap = await getDocs(q);
      const map: Record<string, AssessmentResponseRecord> = {};
      for (const dSnap of snap.docs) {
        const d = dSnap.data();
        const qId = typeof d.questionId === 'string' ? d.questionId : dSnap.id;
        map[qId] = {
          questionId: qId,
          sessionId,
          uid,
          selectedOptionId:
            d.selectedOptionId === 'A' ||
            d.selectedOptionId === 'B' ||
            d.selectedOptionId === 'C' ||
            d.selectedOptionId === 'D'
              ? d.selectedOptionId
              : null,
          markedForReview: d.markedForReview === true,
          timeSpentSec: typeof d.timeSpentSec === 'number' ? d.timeSpentSec : 0,
          answeredAtMs: typeof d.answeredAtMs === 'number' ? d.answeredAtMs : null,
          updatedAtMs: typeof d.updatedAtMs === 'number' ? d.updatedAtMs : 0,
        };
      }
      return map;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async getAssessmentReports(uid: string): Promise<AssessmentReportRecord[]> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${REPORTS_SUBCOLLECTION}`;
    const colRef = collection(firestore, USERS_COLLECTION, uid, REPORTS_SUBCOLLECTION);

    try {
      const q = query(colRef, where('uid', '==', uid), limit(50));
      const snap = await getDocs(q);
      const records: AssessmentReportRecord[] = [];
      for (const dSnap of snap.docs) {
        const d = dSnap.data();
        if (!d || typeof d.metrics !== 'object' || !d.metrics || typeof d.config !== 'object' || !d.config) {
          continue;
        }
        records.push({
          reportId: typeof d.reportId === 'string' ? d.reportId : dSnap.id,
          sessionId: typeof d.sessionId === 'string' ? d.sessionId : dSnap.id,
          uid: typeof d.uid === 'string' ? d.uid : uid,
          title: typeof d.title === 'string' ? d.title : 'Assessment Report',
          config: d.config as AssessmentConfig,
          effectiveCompanyLabel:
            typeof d.effectiveCompanyLabel === 'string' ? d.effectiveCompanyLabel : '',
          status: d.status === 'expired' ? 'expired' : 'submitted',
          timedOut: d.timedOut === true,
          startedAtMs: typeof d.startedAtMs === 'number' ? d.startedAtMs : 0,
          submittedAtMs: typeof d.submittedAtMs === 'number' ? d.submittedAtMs : 0,
          metrics: d.metrics as AssessmentReportRecord['metrics'],
          questionReviews: Array.isArray(d.questionReviews) ? d.questionReviews : [],
          createdAt: d.createdAt instanceof Timestamp ? d.createdAt : null,
        });
      }
      return records.sort((a, b) => b.submittedAtMs - a.submittedAtMs);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async deleteAssessmentSessionAndReport(
    uid: string,
    sessionId: string,
  ): Promise<void> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    try {
      const responsesCol = collection(
        firestore,
        USERS_COLLECTION,
        uid,
        SESSIONS_SUBCOLLECTION,
        sessionId,
        RESPONSES_SUBCOLLECTION,
      );
      const responsesSnap = await getDocs(query(responsesCol, where('uid', '==', uid), limit(120)));
      if (!responsesSnap.empty) {
        const batch = writeBatch(firestore);
        responsesSnap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
      await deleteDoc(
        doc(firestore, USERS_COLLECTION, uid, SESSIONS_SUBCOLLECTION, sessionId),
      );
      await deleteDoc(
        doc(firestore, USERS_COLLECTION, uid, REPORTS_SUBCOLLECTION, sessionId),
      ).catch(() => {});
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `${USERS_COLLECTION}/${uid}/${SESSIONS_SUBCOLLECTION}/${sessionId}`,
      );
    }
  },

  async bookmarkQuestion(
    uid: string,
    sourceReportId: string,
    assessmentTitle: string,
    reviewItem: AssessmentQuestionReviewItem,
    userNote = '',
  ): Promise<BookmarkedQuestionRecord> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const bookmarkId = `${sourceReportId}__${reviewItem.questionId}`;
    const path = `${USERS_COLLECTION}/${uid}/${BOOKMARKS_SUBCOLLECTION}/${bookmarkId}`;
    const docRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      BOOKMARKS_SUBCOLLECTION,
      bookmarkId,
    );

    const nowMs = Date.now();
    const sanitizedNote = userNote.slice(0, 1000);
    const payload = {
      bookmarkId,
      questionId: reviewItem.questionId,
      uid,
      sourceReportId,
      assessmentTitle: assessmentTitle.slice(0, 160),
      category: reviewItem.category,
      topic: reviewItem.topic,
      difficulty: reviewItem.difficulty,
      questionText: reviewItem.questionText,
      passageText: reviewItem.passageText ?? '',
      codeSnippet: reviewItem.codeSnippet ?? '',
      options: reviewItem.options,
      correctOptionId: reviewItem.correctOptionId,
      detailedSolution: reviewItem.detailedSolution,
      formula: reviewItem.formula ?? '',
      explanation: reviewItem.explanation,
      localizedExplanation: reviewItem.localizedExplanation ?? '',
      alternativeMethod: reviewItem.alternativeMethod ?? '',
      userNote: sanitizedNote,
      bookmarkedAtMs: nowMs,
      createdAt: serverTimestamp(),
    };

    try {
      const existingSnap = await getDoc(docRef);
      if (existingSnap.exists()) {
        const existingData = existingSnap.data();
        if (sanitizedNote !== (existingData?.userNote ?? '')) {
          await updateDoc(docRef, { userNote: sanitizedNote });
        }
        return {
          ...payload,
          userNote: sanitizedNote || (typeof existingData?.userNote === 'string' ? existingData.userNote : ''),
          bookmarkedAtMs:
            typeof existingData?.bookmarkedAtMs === 'number'
              ? existingData.bookmarkedAtMs
              : nowMs,
          createdAt:
            existingData?.createdAt instanceof Timestamp
              ? existingData.createdAt
              : Timestamp.now(),
        };
      }
      await setDoc(docRef, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    return {
      ...payload,
      createdAt: Timestamp.now(),
    };
  },

  async updateBookmarkNote(
    uid: string,
    bookmarkId: string,
    userNote: string,
  ): Promise<void> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();
    const path = `${USERS_COLLECTION}/${uid}/${BOOKMARKS_SUBCOLLECTION}/${bookmarkId}`;
    const docRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      BOOKMARKS_SUBCOLLECTION,
      bookmarkId,
    );

    try {
      await updateDoc(docRef, {
        userNote: userNote.slice(0, 1000),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async removeBookmark(uid: string, bookmarkId: string): Promise<void> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${BOOKMARKS_SUBCOLLECTION}/${bookmarkId}`;
    const docRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      BOOKMARKS_SUBCOLLECTION,
      bookmarkId,
    );

    try {
      await deleteDoc(docRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },

  async getBookmarkedQuestions(
    uid: string,
  ): Promise<BookmarkedQuestionRecord[]> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${BOOKMARKS_SUBCOLLECTION}`;
    const colRef = collection(
      firestore,
      USERS_COLLECTION,
      uid,
      BOOKMARKS_SUBCOLLECTION,
    );

    try {
      const q = query(colRef, where('uid', '==', uid), limit(100));
      const snap = await getDocs(q);
      const records: BookmarkedQuestionRecord[] = [];
      for (const dSnap of snap.docs) {
        const d = dSnap.data();
        if (!d || typeof d.questionId !== 'string' || !Array.isArray(d.options)) {
          continue;
        }
        records.push({
          bookmarkId: typeof d.bookmarkId === 'string' ? d.bookmarkId : dSnap.id,
          questionId: typeof d.questionId === 'string' ? d.questionId : '',
          uid: typeof d.uid === 'string' ? d.uid : uid,
          sourceReportId:
            typeof d.sourceReportId === 'string' ? d.sourceReportId : '',
          assessmentTitle:
            typeof d.assessmentTitle === 'string' ? d.assessmentTitle : '',
          category: d.category as AssessmentConfig['category'],
          topic: typeof d.topic === 'string' ? d.topic : '',
          difficulty: d.difficulty as AssessmentConfig['difficulty'],
          questionText: typeof d.questionText === 'string' ? d.questionText : '',
          passageText: typeof d.passageText === 'string' ? d.passageText : '',
          codeSnippet: typeof d.codeSnippet === 'string' ? d.codeSnippet : '',
          options: Array.isArray(d.options) ? d.options : [],
          correctOptionId: (d.correctOptionId as QuestionOptionId) || 'A',
          detailedSolution:
            typeof d.detailedSolution === 'string' ? d.detailedSolution : '',
          formula: typeof d.formula === 'string' ? d.formula : '',
          explanation: typeof d.explanation === 'string' ? d.explanation : '',
          localizedExplanation:
            typeof d.localizedExplanation === 'string'
              ? d.localizedExplanation
              : '',
          alternativeMethod:
            typeof d.alternativeMethod === 'string' ? d.alternativeMethod : '',
          userNote: typeof d.userNote === 'string' ? d.userNote : '',
          bookmarkedAtMs:
            typeof d.bookmarkedAtMs === 'number' ? d.bookmarkedAtMs : 0,
          createdAt: d.createdAt instanceof Timestamp ? d.createdAt : null,
        });
      }
      return records.sort((a, b) => b.bookmarkedAtMs - a.bookmarkedAtMs);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async generateStudyPlan(
    request: AssessmentStudyPlanRequest,
  ): Promise<AssessmentStudyPlanData> {
    const res = await postAssessmentApi(
      '/api/assessments/study-plan',
      request,
      AssessmentStudyPlanApiResponseSchema,
      'Assessment study plan generation',
    );
    return res.plan;
  },

  async saveAssessmentStudyPlan(
    uid: string,
    request: AssessmentStudyPlanRequest,
    plan: AssessmentStudyPlanData,
  ): Promise<AssessmentStudyPlanRecord> {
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

    const payload = {
      planId: docRef.id,
      uid,
      sourceReportId: request.sourceReportId,
      targetRole: request.targetRole,
      category: request.category,
      preset: request.preset,
      durationDays: request.durationDays,
      plan,
      completedDays: [] as number[],
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
      createdAt: serverTimestamp(),
    };

    try {
      await setDoc(docRef, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    return {
      ...payload,
      createdAt: Timestamp.now(),
    };
  },

  async getAssessmentStudyPlans(
    uid: string,
  ): Promise<AssessmentStudyPlanRecord[]> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${STUDY_PLANS_SUBCOLLECTION}`;
    const colRef = collection(
      firestore,
      USERS_COLLECTION,
      uid,
      STUDY_PLANS_SUBCOLLECTION,
    );

    try {
      const q = query(colRef, where('uid', '==', uid), limit(30));
      const snap = await getDocs(q);
      const records: AssessmentStudyPlanRecord[] = [];
      for (const dSnap of snap.docs) {
        const d = dSnap.data();
        if (!d || typeof d.plan !== 'object' || !d.plan || !Array.isArray((d.plan as Record<string, unknown>).days)) {
          continue;
        }
        records.push({
          planId: typeof d.planId === 'string' ? d.planId : dSnap.id,
          uid: typeof d.uid === 'string' ? d.uid : uid,
          sourceReportId:
            typeof d.sourceReportId === 'string' ? d.sourceReportId : '',
          targetRole: typeof d.targetRole === 'string' ? d.targetRole : '',
          category: d.category as AssessmentConfig['category'],
          preset: (d.preset as AssessmentStudyPlanRecord['preset']) || '7_days',
          durationDays: typeof d.durationDays === 'number' ? d.durationDays : 7,
          plan: d.plan as AssessmentStudyPlanData,
          completedDays: Array.isArray(d.completedDays)
            ? d.completedDays.filter((n): n is number => typeof n === 'number')
            : [],
          createdAtMs: typeof d.createdAtMs === 'number' ? d.createdAtMs : 0,
          updatedAtMs: typeof d.updatedAtMs === 'number' ? d.updatedAtMs : 0,
          createdAt: d.createdAt instanceof Timestamp ? d.createdAt : null,
        });
      }
      return records.sort((a, b) => b.createdAtMs - a.createdAtMs);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async updateStudyPlanCompletedDays(
    uid: string,
    planId: string,
    completedDays: number[],
  ): Promise<void> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${STUDY_PLANS_SUBCOLLECTION}/${planId}`;
    const docRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      STUDY_PLANS_SUBCOLLECTION,
      planId,
    );

    try {
      await updateDoc(docRef, {
        completedDays,
        updatedAtMs: Date.now(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async deleteStudyPlan(uid: string, planId: string): Promise<void> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${STUDY_PLANS_SUBCOLLECTION}/${planId}`;
    const docRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      STUDY_PLANS_SUBCOLLECTION,
      planId,
    );

    try {
      await deleteDoc(docRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },
};
