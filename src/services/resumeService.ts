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
import { auth, db, firebaseConfigError } from '../firebase';
import {
  ResumeAnalysisRecord,
  ResumeAnalysisResult,
  TargetJobRole,
} from '../types';
import {
  ResumeAnalysisResultSchema,
  ResumeAnalyzeApiErrorSchema,
  ResumeAnalyzeApiSuccessSchema,
  formatZodIssuePaths,
  recoverSavedResumeAnalysisResult,
} from '../schemas/resumeAnalysisSchema';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';
import { sanitizeResumeTextForAnalysis } from '../utils/resumePrivacy';

const USERS_COLLECTION = 'users';
const RESUME_ANALYSES_SUBCOLLECTION = 'resumeAnalyses';
const HISTORY_FETCH_LIMIT = 100;
const RECENT_SAVE_DEDUP_WINDOW_MS = 30_000;

const inFlightSaves = new Map<string, Promise<ResumeAnalysisRecord>>();
const recentSaves = new Map<string, { record: ResumeAnalysisRecord; expiresAt: number }>();

function ensureDb() {
  if (!db) {
    throw new Error(
      firebaseConfigError ?? 'Cloud Firestore is not initialized. Check Firebase configuration.',
    );
  }
  return db;
}

function normalizeFirestoreTimestamp(value: unknown): Timestamp | null {
  if (!value) return null;
  if (value instanceof Timestamp) {
    return value;
  }
  if (typeof value === 'object') {
    const maybeObj = value as {
      toMillis?: () => number;
      seconds?: unknown;
      nanoseconds?: unknown;
      _seconds?: unknown;
      _nanoseconds?: unknown;
    };
    if (typeof maybeObj.toMillis === 'function') {
      const ms = maybeObj.toMillis();
      if (Number.isFinite(ms)) {
        return Timestamp.fromMillis(ms);
      }
    }
    const seconds =
      typeof maybeObj.seconds === 'number'
        ? maybeObj.seconds
        : typeof maybeObj._seconds === 'number'
          ? maybeObj._seconds
          : null;
    const nanoseconds =
      typeof maybeObj.nanoseconds === 'number'
        ? maybeObj.nanoseconds
        : typeof maybeObj._nanoseconds === 'number'
          ? maybeObj._nanoseconds
          : 0;
    if (seconds !== null && Number.isFinite(seconds)) {
      return new Timestamp(Math.floor(seconds), Math.max(0, Math.floor(nanoseconds)));
    }
  }
  if (typeof value === 'string') {
    const parsedMs = Date.parse(value);
    if (Number.isFinite(parsedMs)) {
      return Timestamp.fromMillis(parsedMs);
    }
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Timestamp.fromMillis(value);
  }
  return null;
}

async function getFreshVerifiedIdToken(): Promise<string> {
  const currentUser = auth?.currentUser;
  if (!currentUser) {
    throw new Error('You must be signed in to perform this action.');
  }

  await reload(currentUser);
  if (!currentUser.emailVerified) {
    throw new Error('Email verification is required before using the AI Resume Analyzer.');
  }

  // Force refresh so the JWT contains the latest email_verified claim.
  return currentUser.getIdToken(true);
}

export interface AnalyzeResumeParams {
  resumeText: string;
  targetRole: TargetJobRole;
  customRoleTitle?: string;
  jobDescription?: string;
  consentConfirmed: boolean;
}

export interface AnalyzeResumeResponse {
  targetRole: string;
  analysis: ResumeAnalysisResult;
}

export const resumeService = {
  async analyzeResumeWithAI(
    params: AnalyzeResumeParams,
  ): Promise<AnalyzeResumeResponse> {
    const idToken = await getFreshVerifiedIdToken();
    const { sanitizedText } = sanitizeResumeTextForAnalysis(params.resumeText);

    let response: globalThis.Response;
    try {
      response = await fetch('/api/resume/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          resumeText: sanitizedText,
          targetRole: params.targetRole,
          customRoleTitle: params.customRoleTitle ?? '',
          jobDescription: params.jobDescription ?? '',
          consentConfirmed: params.consentConfirmed,
        }),
      });
    } catch {
      throw new Error(
        'Network error while contacting the TalentIQ AI server. Check your connection and try again.',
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
        payload = null;
      }
    }

    if (!response.ok) {
      const parsedError = ResumeAnalyzeApiErrorSchema.safeParse(payload);
      if (parsedError.success) {
        throw new Error(parsedError.data.error);
      }

      const fallbackDetail = rawBody
        ? rawBody.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180)
        : '';
      throw new Error(
        fallbackDetail
          ? `Analysis request failed (HTTP ${response.status}): ${fallbackDetail}`
          : `Analysis request failed (HTTP ${response.status}).`,
      );
    }

    if (!rawBody.trim()) {
      throw new Error(
        `Analysis server returned an empty response (HTTP ${response.status}). Please try again.`,
      );
    }

    if (jsonParseFailed) {
      const isHtml =
        contentType.includes('text/html') || /^\s*</.test(rawBody);
      const isAuthCookieRedirect =
        response.redirected && response.url.includes('__cookie_check');
      throw new Error(
        isHtml
          ? isAuthCookieRedirect
            ? `Analysis endpoint returned HTML instead of JSON (HTTP ${response.status}) due to a preview session cookie redirect. Refresh the page to restore your session and retry.`
            : `Analysis endpoint returned HTML instead of JSON (HTTP ${response.status}). Refresh the page or verify the backend API server is running.`
          : `Analysis server returned malformed JSON (HTTP ${response.status}). Please try again.`,
      );
    }

    const parsedErrorPayload = ResumeAnalyzeApiErrorSchema.safeParse(payload);
    if (
      parsedErrorPayload.success &&
      !(payload && typeof payload === 'object' && 'analysis' in payload)
    ) {
      throw new Error(parsedErrorPayload.data.error);
    }

    const validation = ResumeAnalyzeApiSuccessSchema.safeParse(payload);
    if (!validation.success) {
      const invalidFields = formatZodIssuePaths(validation.error);
      console.warn(
        `[resumeService] Response schema validation failed on fields: ${invalidFields.join(', ')}`,
      );
      throw new Error(
        `Analysis response did not match the expected structure (fields: ${invalidFields.join(', ')}). Please retry the analysis.`,
      );
    }

    return {
      targetRole: validation.data.targetRole,
      analysis: validation.data.analysis,
    };
  },

  async saveResumeAnalysis(
    uid: string,
    input: {
      fileName: string;
      targetRole: string;
      results: ResumeAnalysisResult;
      idempotencyKey?: string;
    },
  ): Promise<ResumeAnalysisRecord> {
    const dedupKey = input.idempotencyKey
      ? `${uid}:${input.idempotencyKey}`
      : null;

    if (dedupKey) {
      const cached = recentSaves.get(dedupKey);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.record;
      }
      const pending = inFlightSaves.get(dedupKey);
      if (pending) {
        return pending;
      }
    }

    const runSave = async (): Promise<ResumeAnalysisRecord> => {
      const firestore = ensureDb();
      await getFreshVerifiedIdToken();

      const validatedResults = ResumeAnalysisResultSchema.safeParse(input.results);
      if (!validatedResults.success) {
        const invalidFields = formatZodIssuePaths(validatedResults.error);
        throw new Error(
          `Refused to save incomplete analysis report (invalid fields: ${invalidFields.join(', ')}).`,
        );
      }

      const analysesCollection = collection(
        firestore,
        USERS_COLLECTION,
        uid,
        RESUME_ANALYSES_SUBCOLLECTION,
      );
      const analysisDocRef = doc(analysesCollection);
      const path = `${USERS_COLLECTION}/${uid}/${RESUME_ANALYSES_SUBCOLLECTION}/${analysisDocRef.id}`;

      const record = {
        analysisId: analysisDocRef.id,
        uid,
        fileName: input.fileName.trim().slice(0, 180) || 'Resume.pdf',
        targetRole: input.targetRole.trim().slice(0, 120) || 'Target Role',
        results: validatedResults.data,
        createdAt: serverTimestamp(),
      };

      try {
        await setDoc(analysisDocRef, record);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }

      const savedRecord: ResumeAnalysisRecord = {
        analysisId: record.analysisId,
        uid: record.uid,
        fileName: record.fileName,
        targetRole: record.targetRole,
        results: record.results,
        createdAt: Timestamp.now(),
      };

      if (dedupKey) {
        recentSaves.set(dedupKey, {
          record: savedRecord,
          expiresAt: Date.now() + RECENT_SAVE_DEDUP_WINDOW_MS,
        });
      }

      return savedRecord;
    };

    if (!dedupKey) {
      return runSave();
    }

    const promise = runSave().finally(() => {
      inFlightSaves.delete(dedupKey);
    });
    inFlightSaves.set(dedupKey, promise);
    return promise;
  },

  async getResumeAnalysisHistory(uid: string): Promise<ResumeAnalysisRecord[]> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${RESUME_ANALYSES_SUBCOLLECTION}`;
    const analysesCollection = collection(
      firestore,
      USERS_COLLECTION,
      uid,
      RESUME_ANALYSES_SUBCOLLECTION,
    );

    try {
      // Filter by uid to satisfy strict rule-side `resource.data.uid == request.auth.uid` checks
      // without requiring a manual composite index on (uid, createdAt).
      const q = query(
        analysesCollection,
        where('uid', '==', uid),
        limit(HISTORY_FETCH_LIMIT),
      );
      const snapshot = await getDocs(q);

      const items: ResumeAnalysisRecord[] = [];
      for (const docSnap of snapshot.docs) {
        const data = docSnap.data();
        const recoveredResult = recoverSavedResumeAnalysisResult(data.results);
        if (!recoveredResult) {
          console.warn(
            `[resumeService] Skipping unrecoverable resume analysis document ${docSnap.id}.`,
          );
          continue;
        }
        items.push({
          analysisId:
            typeof data.analysisId === 'string' && data.analysisId.trim()
              ? data.analysisId
              : docSnap.id,
          uid: typeof data.uid === 'string' && data.uid.trim() ? data.uid : uid,
          fileName:
            typeof data.fileName === 'string' && data.fileName.trim()
              ? data.fileName
              : 'Resume.pdf',
          targetRole:
            typeof data.targetRole === 'string' && data.targetRole.trim()
              ? data.targetRole
              : 'Target Role',
          results: recoveredResult,
          createdAt: normalizeFirestoreTimestamp(data.createdAt),
        });
      }

      return items.sort((a, b) => {
        const aTime = a.createdAt ? a.createdAt.toMillis() : 0;
        const bTime = b.createdAt ? b.createdAt.toMillis() : 0;
        return bTime - aTime;
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async deleteResumeAnalysis(uid: string, analysisId: string): Promise<void> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${RESUME_ANALYSES_SUBCOLLECTION}/${analysisId}`;
    const docRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      RESUME_ANALYSES_SUBCOLLECTION,
      analysisId,
    );

    try {
      await deleteDoc(docRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },
};
